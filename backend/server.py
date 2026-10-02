from dotenv import load_dotenv
from pathlib import Path
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import logging
import uuid
import jwt
import bcrypt
from datetime import datetime, timezone, timedelta, date
from zoneinfo import ZoneInfo
import calendar
from typing import List, Optional, Literal
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

# ------------------- DB -------------------
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="LUMI MANAGER API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("lumi")

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGO = "HS256"
APP_ENV = os.environ.get("APP_ENV", "development").lower()
ALLOW_PUBLIC_REGISTRATION = os.environ.get("ALLOW_PUBLIC_REGISTRATION", "false").lower() == "true"
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "true" if APP_ENV == "production" else "false").lower() == "true"

SCHEMA_VERSION = "v2-2026-02"

# ------------------- Helpers -------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

LOCAL_TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")

def today() -> date:
    """Business date for LUMI STAY operations in Vietnam."""
    return datetime.now(LOCAL_TIMEZONE).date()

def new_id() -> str:
    return str(uuid.uuid4())

def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()

def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False

def create_token(user_id: str, email: str, role: str, days: int = 7) -> str:
    payload = {"sub": user_id, "email": email, "role": role,
               "exp": datetime.now(timezone.utc) + timedelta(days=days)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Chưa đăng nhập")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token không hợp lệ")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="Người dùng không tồn tại")
    return user

def require_owner(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Chỉ chủ nhà mới được thực hiện")
    return user

def set_auth_cookies(response: Response, token: str):
    # Frontend and API are served from the same origin in production.
    # SameSite=Lax is safer and still works for same-origin authentication.
    response.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=60 * 60 * 24 * 7,
        path="/",
    )

# ------------------- Models -------------------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str
    role: Literal["owner", "manager"] = "manager"

class LoginIn(BaseModel):
    email: EmailStr
    password: str

# Property
class PropertyIn(BaseModel):
    name: str
    address: str
    note: Optional[str] = ""
    status: Literal["active", "inactive"] = "active"
    # Invoice branding + payment info (per-property)
    invoice_title: Optional[str] = ""
    invoice_logo_text: Optional[str] = "LUMI STAY"
    payment_bank_name: Optional[str] = ""
    payment_account_number: Optional[str] = ""
    payment_account_holder: Optional[str] = ""
    payment_transfer_note: Optional[str] = ""
    payment_qr_image: Optional[str] = ""  # data: URL or absolute URL
    payment_notes: Optional[str] = ""  # multiline notes shown above payment info

# Room (per workflow: water_price_per_person, service_fee_per_room)
class RoomIn(BaseModel):
    property_id: str
    room_name: str
    rent_price: float = 3500000
    electricity_price_per_kwh: float = 3500
    water_price_per_person: float = 100000
    service_fee_per_room: float = 100000
    # Recurring monthly invoice day for this room. Day 31 is clamped to the
    # last calendar day in shorter months. Default is the 1st of each month.
    invoice_issue_day: int = Field(default=1, ge=1, le=31)
    status: Literal["available", "occupied", "maintenance", "inactive"] = "available"
    note: Optional[str] = ""

# Tenant - belongs to a room
class TenantIn(BaseModel):
    room_id: Optional[str] = None
    full_name: str
    phone: Optional[str] = ""
    identity_number: Optional[str] = ""
    birth_date: Optional[str] = ""
    permanent_address: Optional[str] = ""
    move_in_date: Optional[str] = ""
    move_out_date: Optional[str] = ""
    status: Literal["staying", "left"] = "staying"

# Contract - multiple tenants
class ContractIn(BaseModel):
    room_id: str
    contract_code: Optional[str] = ""
    tenant_ids: List[str] = []
    start_date: str
    end_date: str
    deposit_amount: float = 0
    rent_price: float = 0
    # Snapshot of the room's monthly invoice day for this contract term.
    # It can be changed when a new contract/renewal starts.
    invoice_issue_day: Optional[int] = Field(default=None, ge=1, le=31)
    note: Optional[str] = ""

class ContractRenewIn(BaseModel):
    new_end_date: str
    new_rent_price: Optional[float] = None
    new_invoice_issue_day: Optional[int] = Field(default=None, ge=1, le=31)

# Meter reading
class MeterReadingIn(BaseModel):
    room_id: str
    billing_month: str  # "2026-02"
    previous_reading: float
    current_reading: float
    unit_price: Optional[float] = None  # fallback to room price if None

# Invoice
class InvoiceGenerateIn(BaseModel):
    room_id: str
    billing_month: str
    extra_amount: float = 0
    discount_amount: float = 0
    note: Optional[str] = ""

class InvoiceStatusIn(BaseModel):
    status: Literal["draft", "issued", "paid", "overdue", "cancelled"]

class InvoiceDueDateIn(BaseModel):
    due_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")

class InvoicePaymentIn(BaseModel):
    amount: float = Field(gt=0)
    payment_date: Optional[str] = None
    note: Optional[str] = ""

class InvoiceScheduleIn(BaseModel):
    billing_month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    issue_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")

# Property operating expenses / monthly profit
ExpenseCategory = Literal[
    "electricity", "water", "wifi", "repair", "rent",
    "cleaning", "salary", "tax", "other"
]

class PropertyExpenseIn(BaseModel):
    billing_month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    category: ExpenseCategory
    amount: float = Field(ge=0)
    description: Optional[str] = ""
    expense_date: Optional[str] = ""

# ------------------- Business helpers -------------------
async def compute_contract_status(c: dict) -> dict:
    """Add computed fields (days_remaining, display_status) to contract."""
    try:
        end = datetime.strptime(c["end_date"], "%Y-%m-%d").date()
        days = (end - today()).days
    except Exception:
        days = None
    c["days_remaining"] = days
    base = c.get("status", "active")
    if base == "active" and days is not None:
        if days < 0:
            c["display_status"] = "expired"
        elif days <= 30:
            c["display_status"] = "expiring_soon"
        else:
            c["display_status"] = "active"
    else:
        c["display_status"] = base
    return c

async def active_tenant_count(room_id: str) -> int:
    return await db.tenants.count_documents({"room_id": room_id, "status": "staying"})

async def active_contract_for_room(room_id: str) -> Optional[dict]:
    return await db.contracts.find_one(
        {"room_id": room_id, "status": {"$in": ["active"]}},
        {"_id": 0}
    )

def _invoice_date_for_month(billing_month: str, issue_day: int) -> date:
    """Return the configured monthly issue date, clamping 29-31 in short months."""
    y, m = map(int, billing_month.split("-"))
    last_day = calendar.monthrange(y, m)[1]
    day = min(max(int(issue_day or 1), 1), last_day)
    return date(y, m, day)

def _previous_billing_month(billing_month: str) -> str:
    y, m = map(int, billing_month.split("-"))
    if m == 1:
        return f"{y - 1}-12"
    return f"{y}-{m - 1:02d}"

async def contract_for_room_month(room_id: str, billing_month: str) -> Optional[dict]:
    """Find the latest contract that effectively overlaps a billing month."""
    first, last = _month_bounds(billing_month)
    candidates = await db.contracts.find(
        {
            "room_id": room_id,
            "start_date": {"$lte": last},
            "end_date": {"$gte": first},
            "status": {"$in": ["active", "terminated"]},
        },
        {"_id": 0},
    ).sort([("start_date", -1), ("created_at", -1)]).to_list(50)
    for contract in candidates:
        effective_end = contract.get("end_date", last)
        if contract.get("status") == "terminated" and contract.get("terminated_at"):
            effective_end = min(effective_end, contract["terminated_at"][:10])
        if effective_end >= first:
            return contract
    return None

async def room_invoice_schedule(room_id: str, billing_month: str) -> dict:
    """Resolve invoice schedule from the contract term, falling back to room default."""
    room = await db.rooms.find_one({"id": room_id}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    contract = await contract_for_room_month(room_id, billing_month)
    issue_day = (contract or {}).get("invoice_issue_day") or room.get("invoice_issue_day") or 1
    issue_date = _invoice_date_for_month(billing_month, issue_day)
    # For the first contract month, never require an invoice before the contract starts.
    if contract and contract.get("start_date", "")[:7] == billing_month:
        try:
            contract_start = datetime.strptime(contract["start_date"], "%Y-%m-%d").date()
            if contract_start > issue_date:
                issue_date = contract_start
        except (ValueError, TypeError):
            pass
    due_date = issue_date + timedelta(days=5)
    return {
        "room": room,
        "contract": contract,
        "invoice_issue_day": int(issue_day),
        "scheduled_issue_date": issue_date.isoformat(),
        "default_due_date": due_date.isoformat(),
    }

# ------------------- Auth -------------------
@api.post("/auth/register")
async def register(data: RegisterIn, response: Response):
    if not ALLOW_PUBLIC_REGISTRATION:
        raise HTTPException(status_code=403, detail="Đăng ký công khai đang tắt. Vui lòng liên hệ chủ hệ thống.")
    email = data.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "Email đã tồn tại")
    user = {"id": new_id(), "email": email, "name": data.name, "role": data.role,
            "password_hash": hash_password(data.password), "created_at": now_iso()}
    await db.users.insert_one(user)
    token = create_token(user["id"], user["email"], user["role"])
    set_auth_cookies(response, token)
    return {"user": {k: v for k, v in user.items() if k != "password_hash"}, "token": token}

@api.post("/auth/login")
async def login(data: LoginIn, response: Response):
    email = data.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Email hoặc mật khẩu không đúng")
    token = create_token(user["id"], user["email"], user["role"])
    set_auth_cookies(response, token)
    user.pop("_id", None); user.pop("password_hash", None)
    return {"user": user, "token": token}

@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}

@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user

# ------------------- Properties -------------------
@api.get("/properties")
async def list_properties(user: dict = Depends(get_current_user)):
    props = await db.properties.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    # add room counts
    for p in props:
        p["rooms_total"] = await db.rooms.count_documents({"property_id": p["id"]})
        p["rooms_occupied"] = await db.rooms.count_documents({"property_id": p["id"], "status": "occupied"})
        p["rooms_available"] = await db.rooms.count_documents({"property_id": p["id"], "status": "available"})
    return props

@api.post("/properties")
async def create_property(data: PropertyIn, user: dict = Depends(require_owner)):
    doc = {"id": new_id(), "created_at": now_iso(), **data.model_dump()}
    await db.properties.insert_one(doc)
    doc.pop("_id", None); return doc

@api.put("/properties/{pid}")
async def update_property(pid: str, data: PropertyIn, user: dict = Depends(require_owner)):
    await db.properties.update_one({"id": pid}, {"$set": data.model_dump()})
    return await db.properties.find_one({"id": pid}, {"_id": 0})

@api.delete("/properties/{pid}")
async def archive_property(pid: str, user: dict = Depends(require_owner)):
    """Soft archive: if has rooms/contracts/invoices → set inactive."""
    has_rooms = await db.rooms.count_documents({"property_id": pid}) > 0
    if has_rooms:
        await db.properties.update_one({"id": pid}, {"$set": {"status": "inactive"}})
        return {"ok": True, "archived": True}
    await db.properties.delete_one({"id": pid})
    return {"ok": True, "archived": False}

# ------------------- Rooms -------------------
@api.get("/properties/{pid}/rooms")
async def list_rooms_of_property(pid: str, user: dict = Depends(get_current_user)):
    rooms = await db.rooms.find({"property_id": pid}, {"_id": 0}).sort("room_name", 1).to_list(500)
    for r in rooms:
        r["active_tenants_count"] = await active_tenant_count(r["id"])
    return rooms

@api.get("/rooms")
async def list_rooms(property_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    filt = {"property_id": property_id} if property_id else {}
    rooms = await db.rooms.find(filt, {"_id": 0}).sort("room_name", 1).to_list(1000)
    for r in rooms:
        r["active_tenants_count"] = await active_tenant_count(r["id"])
    return rooms

@api.post("/properties/{pid}/rooms")
async def create_room(pid: str, data: RoomIn, user: dict = Depends(get_current_user)):
    d = data.model_dump(); d["property_id"] = pid
    doc = {"id": new_id(), "created_at": now_iso(), **d}
    await db.rooms.insert_one(doc)
    doc.pop("_id", None); return doc

@api.put("/rooms/{rid}")
async def update_room(rid: str, data: RoomIn, user: dict = Depends(get_current_user)):
    previous = await db.rooms.find_one({"id": rid}, {"_id": 0})
    if not previous:
        raise HTTPException(404, "Không tìm thấy phòng")
    payload = data.model_dump()
    await db.rooms.update_one({"id": rid}, {"$set": payload})
    # Editing the room's invoice day from Room Management also changes the
    # current active contract's billing day. Historic issued invoices are untouched.
    if int(previous.get("invoice_issue_day") or 1) != int(data.invoice_issue_day):
        await db.contracts.update_one(
            {"room_id": rid, "status": "active"},
            {"$set": {"invoice_issue_day": int(data.invoice_issue_day)}},
        )
    return await db.rooms.find_one({"id": rid}, {"_id": 0})

@api.delete("/rooms/{rid}")
async def archive_room(rid: str, user: dict = Depends(require_owner)):
    has_contract = await db.contracts.count_documents({"room_id": rid}) > 0
    has_invoice = await db.invoices.count_documents({"room_id": rid}) > 0
    if has_contract or has_invoice:
        await db.rooms.update_one({"id": rid}, {"$set": {"status": "inactive"}})
        return {"ok": True, "archived": True}
    await db.rooms.delete_one({"id": rid})
    return {"ok": True, "archived": False}

# ------------------- Tenants -------------------
@api.get("/tenants")
async def list_tenants(user: dict = Depends(get_current_user)):
    return await db.tenants.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)

@api.get("/rooms/{rid}/tenants")
async def list_tenants_of_room(rid: str, user: dict = Depends(get_current_user)):
    return await db.tenants.find({"room_id": rid}, {"_id": 0}).sort("move_in_date", -1).to_list(500)

@api.post("/tenants")
async def create_tenant(data: TenantIn, user: dict = Depends(get_current_user)):
    doc = {"id": new_id(), "created_at": now_iso(), **data.model_dump()}
    if not doc.get("move_in_date"):
        doc["move_in_date"] = today().isoformat()
    await db.tenants.insert_one(doc)
    doc.pop("_id", None); return doc

@api.put("/tenants/{tid}")
async def update_tenant(tid: str, data: TenantIn, user: dict = Depends(get_current_user)):
    await db.tenants.update_one({"id": tid}, {"$set": data.model_dump()})
    return await db.tenants.find_one({"id": tid}, {"_id": 0})

@api.post("/tenants/{tid}/move-out")
async def move_out(tid: str, user: dict = Depends(get_current_user)):
    await db.tenants.update_one({"id": tid}, {"$set": {
        "status": "left", "move_out_date": today().isoformat()
    }})
    return await db.tenants.find_one({"id": tid}, {"_id": 0})

@api.delete("/tenants/{tid}")
async def archive_tenant(tid: str, user: dict = Depends(require_owner)):
    """Nếu đã từng ở (có contract) → chỉ đổi trạng thái."""
    t = await db.tenants.find_one({"id": tid})
    if not t:
        return {"ok": True}
    in_contract = await db.contracts.count_documents({"tenant_ids": tid}) > 0
    if in_contract:
        await db.tenants.update_one({"id": tid}, {"$set": {
            "status": "left", "move_out_date": today().isoformat()
        }})
        return {"ok": True, "archived": True}
    await db.tenants.delete_one({"id": tid})
    return {"ok": True, "archived": False}

# ------------------- Contracts -------------------
@api.get("/contracts")
async def list_contracts(user: dict = Depends(get_current_user)):
    contracts = await db.contracts.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    out = []
    for c in contracts:
        c = await compute_contract_status(c)
        out.append(c)
    return out

@api.post("/contracts")
async def create_contract(data: ContractIn, user: dict = Depends(get_current_user)):
    # Check: 1 room should only have 1 active contract
    existing = await db.contracts.find_one({"room_id": data.room_id, "status": "active"})
    if existing:
        raise HTTPException(400, "Phòng này đã có hợp đồng còn hiệu lực. Hãy kết thúc hợp đồng cũ trước.")
    code = data.contract_code or f"HD-{int(datetime.now().timestamp())}"
    room = await db.rooms.find_one({"id": data.room_id}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    contract_payload = data.model_dump()
    contract_payload["invoice_issue_day"] = int(data.invoice_issue_day or room.get("invoice_issue_day") or 1)
    doc = {"id": new_id(), "created_at": now_iso(), "status": "active",
           **contract_payload, "contract_code": code}
    await db.contracts.insert_one(doc)
    # The room screen always reflects the invoice day of the current contract term.
    await db.rooms.update_one({"id": data.room_id}, {"$set": {
        "status": "occupied",
        "invoice_issue_day": contract_payload["invoice_issue_day"],
    }})
    if data.tenant_ids:
        await db.tenants.update_many(
            {"id": {"$in": data.tenant_ids}},
            {"$set": {"room_id": data.room_id, "status": "staying"}}
        )
    doc.pop("_id", None); return doc

@api.put("/contracts/{cid}")
async def update_contract(cid: str, data: ContractIn, user: dict = Depends(get_current_user)):
    c = await db.contracts.find_one({"id": cid})
    if not c:
        raise HTTPException(404, "Không tìm thấy hợp đồng")
    payload = data.model_dump()
    room = await db.rooms.find_one({"id": data.room_id}, {"_id": 0})
    payload["invoice_issue_day"] = int(data.invoice_issue_day or (room or {}).get("invoice_issue_day") or 1)
    await db.contracts.update_one({"id": cid}, {"$set": payload})
    if c.get("status") == "active":
        await db.rooms.update_one({"id": data.room_id}, {"$set": {"invoice_issue_day": payload["invoice_issue_day"]}})
    if data.tenant_ids:
        await db.tenants.update_many(
            {"id": {"$in": data.tenant_ids}},
            {"$set": {"room_id": data.room_id, "status": "staying"}}
        )
    doc = await db.contracts.find_one({"id": cid}, {"_id": 0})
    return await compute_contract_status(doc)

@api.post("/contracts/{cid}/renew")
async def renew_contract(cid: str, data: ContractRenewIn, user: dict = Depends(get_current_user)):
    current = await db.contracts.find_one({"id": cid}, {"_id": 0})
    if not current:
        raise HTTPException(404, "Không tìm thấy hợp đồng")
    room = await db.rooms.find_one({"id": current["room_id"]}, {"_id": 0})
    issue_day = int(data.new_invoice_issue_day or current.get("invoice_issue_day") or (room or {}).get("invoice_issue_day") or 1)
    patch = {"end_date": data.new_end_date, "status": "active", "invoice_issue_day": issue_day}
    if data.new_rent_price is not None:
        patch["rent_price"] = data.new_rent_price
    await db.contracts.update_one({"id": cid}, {"$set": patch})
    await db.rooms.update_one({"id": current["room_id"]}, {"$set": {"invoice_issue_day": issue_day}})
    doc = await db.contracts.find_one({"id": cid}, {"_id": 0})
    return await compute_contract_status(doc)

@api.post("/contracts/{cid}/terminate")
async def terminate_contract(cid: str, user: dict = Depends(get_current_user)):
    c = await db.contracts.find_one({"id": cid})
    if not c:
        raise HTTPException(404, "Không tìm thấy hợp đồng")
    await db.contracts.update_one({"id": cid}, {"$set": {
        "status": "terminated", "terminated_at": now_iso()
    }})
    # Return room to available & move out linked tenants
    await db.rooms.update_one({"id": c["room_id"]}, {"$set": {"status": "available"}})
    for tid in c.get("tenant_ids", []):
        await db.tenants.update_one({"id": tid}, {"$set": {
            "status": "left", "move_out_date": today().isoformat()
        }})
    return {"ok": True}

@api.post("/contracts/check-expiring")
async def check_expiring(user: dict = Depends(get_current_user)):
    """Chạy thủ công (hoặc cron) để sinh thông báo cho các hợp đồng còn <=30 ngày."""
    contracts = await db.contracts.find({"status": "active"}, {"_id": 0}).to_list(2000)
    created = 0
    for c in contracts:
        c2 = await compute_contract_status(c)
        if c2["display_status"] == "expiring_soon":
            # dedupe: skip if a notification for this contract exists in last 24h
            existing = await db.notifications.find_one({
                "reference_id": c["id"],
                "type": "contract_expiring",
            })
            if existing:
                continue
            room = await db.rooms.find_one({"id": c["room_id"]})
            await db.notifications.insert_one({
                "id": new_id(), "created_at": now_iso(),
                "type": "contract_expiring", "reference_id": c["id"],
                "title": "Hợp đồng sắp hết hạn",
                "message": f"Hợp đồng {c.get('contract_code','')} phòng {room.get('room_name') if room else ''} còn {c2['days_remaining']} ngày sẽ hết hạn.",
                "kind": "warning", "read": False,
            })
            created += 1
    return {"created": created}

# ------------------- Meter Readings -------------------
@api.get("/rooms/{rid}/meter-readings")
async def list_meter_readings(rid: str, user: dict = Depends(get_current_user)):
    return await db.meter_readings.find({"room_id": rid}, {"_id": 0}).sort("billing_month", -1).to_list(500)

@api.get("/meter-readings")
async def list_all_meters(billing_month: Optional[str] = None, user: dict = Depends(get_current_user)):
    filt = {"billing_month": billing_month} if billing_month else {}
    return await db.meter_readings.find(filt, {"_id": 0}).sort("billing_month", -1).to_list(2000)

@api.post("/rooms/{rid}/meter-readings")
async def create_meter_reading(rid: str, data: MeterReadingIn, user: dict = Depends(get_current_user)):
    if data.current_reading < data.previous_reading:
        raise HTTPException(400, "Chỉ số cuối kỳ phải >= chỉ số đầu kỳ")
    existing = await db.meter_readings.find_one({"room_id": rid, "billing_month": data.billing_month})
    if existing:
        raise HTTPException(400, "Đã có bản ghi điện cho phòng này trong tháng")
    room = await db.rooms.find_one({"id": rid})
    unit = data.unit_price if data.unit_price is not None else room.get("electricity_price_per_kwh", 3500)
    consumed = data.current_reading - data.previous_reading
    doc = {
        "id": new_id(), "created_at": now_iso(), "room_id": rid,
        "billing_month": data.billing_month,
        "previous_reading": data.previous_reading,
        "current_reading": data.current_reading,
        "consumed_kwh": consumed,
        "unit_price": unit,
        "amount": consumed * unit,
    }
    await db.meter_readings.insert_one(doc)
    doc.pop("_id", None); return doc

@api.put("/meter-readings/{mid}")
async def update_meter_reading(mid: str, data: MeterReadingIn, user: dict = Depends(get_current_user)):
    if data.current_reading < data.previous_reading:
        raise HTTPException(400, "Chỉ số cuối kỳ phải >= chỉ số đầu kỳ")

    existing = await db.meter_readings.find_one({"id": mid})
    if not existing:
        raise HTTPException(404, "Không tìm thấy bản ghi điện")

    room = await db.rooms.find_one({"id": data.room_id})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")

    unit = data.unit_price if data.unit_price is not None else room.get("electricity_price_per_kwh", 3500)
    consumed = data.current_reading - data.previous_reading
    patch = {**data.model_dump(), "consumed_kwh": consumed, "unit_price": unit, "amount": consumed * unit}
    await db.meter_readings.update_one({"id": mid}, {"$set": patch})

    # Nếu sửa chỉ số cuối của một tháng, tự đồng bộ chỉ số đầu của tháng kế tiếp
    # CHỈ khi tháng kế tiếp vẫn đang dùng đúng chỉ số cuối cũ. Nếu người dùng đã
    # chỉnh tay chỉ số đầu tháng kế tiếp, hệ thống tôn trọng giá trị đó và không ghi đè.
    old_current = existing.get("current_reading")
    if old_current is not None and data.current_reading != old_current:
        next_meter = await db.meter_readings.find_one(
            {
                "room_id": data.room_id,
                "billing_month": {"$gt": data.billing_month},
            },
            sort=[("billing_month", 1)],
        )
        if next_meter is not None:
            next_previous = next_meter.get("previous_reading")
            if next_previous is not None and abs(float(next_previous) - float(old_current)) < 1e-9:
                next_current = float(next_meter.get("current_reading", 0))
                new_previous = float(data.current_reading)
                if next_current >= new_previous:
                    next_consumed = next_current - new_previous
                    next_unit = float(next_meter.get("unit_price", 0))
                    await db.meter_readings.update_one(
                        {"id": next_meter["id"]},
                        {"$set": {
                            "previous_reading": new_previous,
                            "consumed_kwh": next_consumed,
                            "amount": next_consumed * next_unit,
                        }},
                    )

    return await db.meter_readings.find_one({"id": mid}, {"_id": 0})

@api.delete("/meter-readings/{mid}")
async def delete_meter_reading(mid: str, user: dict = Depends(require_owner)):
    await db.meter_readings.delete_one({"id": mid})
    return {"ok": True}

def _invoice_amount_paid(inv: dict) -> float:
    """Return collected amount, including a safe fallback for legacy paid invoices."""
    if inv.get("amount_paid") is not None:
        return max(0.0, float(inv.get("amount_paid") or 0))
    if inv.get("status") == "paid":
        return max(0.0, float(inv.get("total_amount") or 0))
    return 0.0


def _invoice_outstanding(inv: dict) -> float:
    return max(0.0, float(inv.get("total_amount") or 0) - _invoice_amount_paid(inv))


def _invoice_response(inv: dict) -> dict:
    """Expose consistent payment/debt fields for both legacy and new invoices."""
    if not inv:
        return inv
    inv = dict(inv)
    inv.pop("_id", None)
    previous_debt = max(0.0, float(inv.get("previous_debt_amount") or 0))
    total = max(0.0, float(inv.get("total_amount") or 0))
    amount_paid = min(total, _invoice_amount_paid(inv))
    inv["previous_debt_amount"] = previous_debt
    inv["current_charges_amount"] = float(inv.get("current_charges_amount") if inv.get("current_charges_amount") is not None else max(0.0, total - previous_debt))
    inv["amount_paid"] = amount_paid
    inv["outstanding_amount"] = max(0.0, total - amount_paid)
    inv["payment_history"] = inv.get("payment_history") or []
    return inv


async def _active_carry_target(inv: dict) -> Optional[dict]:
    """Return the live invoice that already received this invoice's remaining debt."""
    target_id = inv.get("debt_carried_to_invoice_id")
    if not target_id:
        return None
    target = await db.invoices.find_one({"id": target_id, "status": {"$ne": "cancelled"}}, {"_id": 0})
    return target


async def _previous_invoice_debt(room_id: str, billing_month: str) -> tuple[float, Optional[dict]]:
    """Find the latest issued invoice before billing_month whose debt has not already been carried."""
    prev = await db.invoices.find_one(
        {
            "room_id": room_id,
            "billing_month": {"$lt": billing_month},
            "status": {"$in": ["issued", "overdue", "paid"]},
        },
        {"_id": 0},
        sort=[("billing_month", -1), ("created_at", -1)],
    )
    if not prev:
        return 0.0, None
    if await _active_carry_target(prev):
        return 0.0, prev
    return _invoice_outstanding(prev), prev


async def _backfill_invoice_payment_fields():
    """Make legacy invoices compatible with partial payments without changing their economic meaning."""
    invoices = await db.invoices.find({}, {"_id": 0}).to_list(10000)
    for inv in invoices:
        total = max(0.0, float(inv.get("total_amount") or 0))
        previous_debt = max(0.0, float(inv.get("previous_debt_amount") or 0))
        amount_paid = _invoice_amount_paid(inv)
        patch = {}
        if "previous_debt_amount" not in inv:
            patch["previous_debt_amount"] = 0.0
        if "current_charges_amount" not in inv:
            patch["current_charges_amount"] = max(0.0, total - previous_debt)
        if "amount_paid" not in inv:
            patch["amount_paid"] = min(total, amount_paid)
        if "outstanding_amount" not in inv or abs(float(inv.get("outstanding_amount") or 0) - max(0.0, total - amount_paid)) > 0.01:
            patch["outstanding_amount"] = max(0.0, total - amount_paid)
        if "payment_history" not in inv:
            patch["payment_history"] = []
        if patch:
            await db.invoices.update_one({"id": inv["id"]}, {"$set": patch})


# ------------------- Invoice schedules -------------------
@api.get("/invoice-schedules")
async def list_invoice_schedules(
    property_id: Optional[str] = None,
    billing_month: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    filt = {}
    if property_id:
        filt["property_id"] = property_id
    if billing_month:
        filt["billing_month"] = billing_month
    return await db.invoice_schedules.find(filt, {"_id": 0}).sort([("billing_month", -1), ("issue_date", 1)]).to_list(5000)

@api.put("/properties/{pid}/invoice-schedules/{billing_month}")
async def upsert_invoice_schedule(
    pid: str, billing_month: str, data: InvoiceScheduleIn,
    user: dict = Depends(get_current_user),
):
    if data.billing_month != billing_month:
        raise HTTPException(400, "Tháng trong đường dẫn và dữ liệu không khớp")
    prop = await db.properties.find_one({"id": pid}, {"_id": 0})
    if not prop:
        raise HTTPException(404, "Không tìm thấy căn nhà")
    if not data.issue_date.startswith(billing_month + "-"):
        raise HTTPException(400, "Ngày xuất hoá đơn phải nằm trong tháng đã chọn")
    try:
        datetime.strptime(data.issue_date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Ngày xuất hoá đơn không hợp lệ")
    doc = {
        "id": new_id(),
        "property_id": pid,
        "billing_month": billing_month,
        "issue_date": data.issue_date,
        "updated_at": now_iso(),
    }
    existing = await db.invoice_schedules.find_one({"property_id": pid, "billing_month": billing_month})
    if existing:
        await db.invoice_schedules.update_one(
            {"id": existing["id"]},
            {"$set": {"issue_date": data.issue_date, "updated_at": now_iso()}},
        )
    else:
        doc["created_at"] = now_iso()
        await db.invoice_schedules.insert_one(doc)
    return await db.invoice_schedules.find_one({"property_id": pid, "billing_month": billing_month}, {"_id": 0})

@api.delete("/properties/{pid}/invoice-schedules/{billing_month}")
async def delete_invoice_schedule(pid: str, billing_month: str, user: dict = Depends(get_current_user)):
    await db.invoice_schedules.delete_one({"property_id": pid, "billing_month": billing_month})
    return {"ok": True}

# ------------------- Invoices -------------------
@api.get("/invoices")
async def list_invoices(user: dict = Depends(get_current_user)):
    docs = await db.invoices.find({}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [_invoice_response(doc) for doc in docs]

@api.get("/invoices/{iid}")
async def get_invoice(iid: str, user: dict = Depends(get_current_user)):
    doc = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Không tìm thấy hoá đơn")
    return _invoice_response(doc)

@api.get("/invoices-preview")
async def preview_invoice(room_id: str, billing_month: str, extra_amount: float = 0,
                         discount_amount: float = 0, user: dict = Depends(get_current_user)):
    """Preview current-month charges plus any unpaid debt from the latest issued invoice."""
    room = await db.rooms.find_one({"id": room_id}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    meter = await db.meter_readings.find_one({"room_id": room_id, "billing_month": billing_month})
    tenants_count = await active_tenant_count(room_id)
    contract = await contract_for_room_month(room_id, billing_month)
    room_rent = contract.get("rent_price") if contract else room.get("rent_price", 0)
    water_price = room.get("water_price_per_person", 0)
    water_amount = tenants_count * water_price
    electricity_amount = meter["amount"] if meter else 0
    service_amount = room.get("service_fee_per_room", 0)
    subtotal = room_rent + electricity_amount + water_amount + service_amount
    auto_disc, auto_ext, applied = await compute_room_promotions(room_id, billing_month, subtotal)
    final_extra = extra_amount + auto_ext
    final_disc = discount_amount + auto_disc
    current_charges = max(0.0, subtotal + final_extra - final_disc)
    previous_debt, debt_source = await _previous_invoice_debt(room_id, billing_month)
    total = current_charges + previous_debt
    schedule = await room_invoice_schedule(room_id, billing_month)
    dup = await db.invoices.find_one({"room_id": room_id, "billing_month": billing_month,
                                     "status": {"$ne": "cancelled"}})
    return {
        "invoice_issue_day": schedule["invoice_issue_day"],
        "scheduled_issue_date": schedule["scheduled_issue_date"],
        "default_due_date": schedule["default_due_date"],
        "room_rent": room_rent, "service_amount": service_amount,
        "water_price_per_person": water_price, "tenants_count": tenants_count,
        "water_amount": water_amount,
        "electricity_consumed_kwh": meter["consumed_kwh"] if meter else 0,
        "electricity_unit_price": meter["unit_price"] if meter else room.get("electricity_price_per_kwh", 0),
        "electricity_amount": electricity_amount,
        "has_meter_reading": bool(meter),
        "extra_amount": final_extra, "discount_amount": final_disc,
        "manual_extra": extra_amount, "manual_discount": discount_amount,
        "auto_promo_extra": auto_ext, "auto_promo_discount": auto_disc,
        "applied_promotions": applied,
        "current_charges_amount": current_charges,
        "previous_debt_amount": previous_debt,
        "previous_debt_invoice_id": debt_source.get("id") if debt_source and previous_debt > 0 else None,
        "previous_debt_billing_month": debt_source.get("billing_month") if debt_source and previous_debt > 0 else None,
        "total_amount": total,
        "has_existing_invoice": bool(dup),
    }

@api.post("/invoices/generate")
async def generate_invoice(data: InvoiceGenerateIn, user: dict = Depends(get_current_user)):
    """Create a draft monthly invoice. Outstanding debt is rechecked again at issue time."""
    room = await db.rooms.find_one({"id": data.room_id})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    dup = await db.invoices.find_one({"room_id": data.room_id, "billing_month": data.billing_month,
                                     "status": {"$ne": "cancelled"}})
    if dup:
        raise HTTPException(400, "Đã có hoá đơn cho phòng trong tháng này")
    meter = await db.meter_readings.find_one({"room_id": data.room_id, "billing_month": data.billing_month})
    electricity_amount = meter["amount"] if meter else 0
    tenants_count = await active_tenant_count(data.room_id)
    water_amount = tenants_count * room.get("water_price_per_person", 0)
    service_amount = room.get("service_fee_per_room", 0)
    room_rent = room.get("rent_price", 0)
    contract = await contract_for_room_month(data.room_id, data.billing_month)
    if contract:
        room_rent = contract.get("rent_price", room_rent)
    subtotal = room_rent + electricity_amount + water_amount + service_amount
    auto_disc, auto_ext, applied = await compute_room_promotions(data.room_id, data.billing_month, subtotal)
    final_extra = data.extra_amount + auto_ext
    final_disc = data.discount_amount + auto_disc
    current_charges = max(0.0, subtotal + final_extra - final_disc)
    previous_debt, debt_source = await _previous_invoice_debt(data.room_id, data.billing_month)
    total = current_charges + previous_debt
    schedule = await room_invoice_schedule(data.room_id, data.billing_month)
    doc = {
        "id": new_id(), "created_at": now_iso(),
        "room_id": data.room_id, "contract_id": contract["id"] if contract else None,
        "billing_month": data.billing_month,
        "invoice_issue_day": schedule["invoice_issue_day"],
        "scheduled_issue_date": schedule["scheduled_issue_date"],
        "room_rent": room_rent,
        "electricity_amount": electricity_amount,
        "electricity_consumed_kwh": meter["consumed_kwh"] if meter else 0,
        "water_amount": water_amount,
        "tenants_count": tenants_count,
        "service_amount": service_amount,
        "extra_amount": final_extra,
        "discount_amount": final_disc,
        "manual_extra": data.extra_amount,
        "manual_discount": data.discount_amount,
        "auto_promo_extra": auto_ext,
        "auto_promo_discount": auto_disc,
        "applied_promotions": applied,
        "current_charges_amount": current_charges,
        "previous_debt_amount": previous_debt,
        "previous_debt_invoice_id": debt_source.get("id") if debt_source and previous_debt > 0 else None,
        "total_amount": total,
        "amount_paid": 0.0,
        "outstanding_amount": total,
        "payment_history": [],
        "status": "draft",
        "note": data.note,
        "issued_at": None, "due_date": None, "paid_at": None,
        "debt_carried_to_invoice_id": None,
        "debt_carried_amount": 0.0,
    }
    await db.invoices.insert_one(doc)
    return _invoice_response(doc)

@api.put("/invoices/{iid}/status")
async def update_invoice_status(iid: str, data: InvoiceStatusIn, user: dict = Depends(get_current_user)):
    inv = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not inv:
        raise HTTPException(404, "Không tìm thấy hoá đơn")
    inv = _invoice_response(inv)
    if inv.get("status") == "cancelled":
        raise HTTPException(400, "Hoá đơn đã huỷ")

    patch = {"status": data.status}
    push_payment = None

    if data.status == "issued" and not inv.get("issued_at"):
        issued_at = now_iso()
        patch["issued_at"] = issued_at
        schedule = await room_invoice_schedule(inv["room_id"], inv["billing_month"])
        patch["invoice_issue_day"] = schedule["invoice_issue_day"]
        patch["scheduled_issue_date"] = schedule["scheduled_issue_date"]
        if not inv.get("due_date"):
            # Default due date follows the room/contract billing cycle: issue date + 5 days.
            # Users can still manually adjust due_date after issuance.
            patch["due_date"] = schedule["default_due_date"]

        # Recheck previous debt at the moment the invoice is actually issued.
        previous_debt, debt_source = await _previous_invoice_debt(inv["room_id"], inv["billing_month"])
        current_charges = float(inv.get("current_charges_amount") or max(0.0, inv["total_amount"] - inv.get("previous_debt_amount", 0)))
        total = current_charges + previous_debt
        patch.update({
            "previous_debt_amount": previous_debt,
            "previous_debt_invoice_id": debt_source.get("id") if debt_source and previous_debt > 0 else None,
            "total_amount": total,
            "outstanding_amount": max(0.0, total - inv.get("amount_paid", 0)),
        })
        if debt_source and previous_debt > 0:
            await db.invoices.update_one(
                {"id": debt_source["id"]},
                {"$set": {"debt_carried_to_invoice_id": iid, "debt_carried_amount": previous_debt}},
            )

    if data.status == "paid":
        carry_target = await _active_carry_target(inv)
        if carry_target:
            raise HTTPException(400, f"Khoản nợ đã được chuyển sang hoá đơn tháng {carry_target.get('billing_month')}; không thể thu trùng trên hoá đơn cũ")
        # Legacy/manual "paid" action means collect the entire remaining balance.
        remaining = inv.get("outstanding_amount", _invoice_outstanding(inv))
        if remaining > 0.01:
            push_payment = {
                "id": new_id(), "amount": remaining, "payment_date": today().isoformat(),
                "created_at": now_iso(), "note": "Thu đủ qua thao tác đánh dấu đã thanh toán",
            }
            patch["amount_paid"] = inv.get("amount_paid", 0) + remaining
            patch["outstanding_amount"] = 0.0
        patch["paid_at"] = now_iso()
        patch["status"] = "paid"

    update = {"$set": patch}
    if push_payment:
        update["$push"] = {"payment_history": push_payment}
    await db.invoices.update_one({"id": iid}, update)
    return _invoice_response(await db.invoices.find_one({"id": iid}, {"_id": 0}))

@api.post("/invoices/{iid}/payments")
async def add_invoice_payment(iid: str, data: InvoicePaymentIn, user: dict = Depends(get_current_user)):
    """Record an actual collection. Supports repeated partial payments until the invoice is fully settled."""
    inv = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not inv:
        raise HTTPException(404, "Không tìm thấy hoá đơn")
    inv = _invoice_response(inv)
    if inv.get("status") == "draft":
        raise HTTPException(400, "Phải phát hành hoá đơn trước khi thu tiền")
    if inv.get("status") == "cancelled":
        raise HTTPException(400, "Không thể thu tiền cho hoá đơn đã huỷ")
    carry_target = await _active_carry_target(inv)
    if carry_target:
        raise HTTPException(400, f"Khoản nợ của hoá đơn này đã được chuyển sang hoá đơn tháng {carry_target.get('billing_month')}. Hãy thu tiền trên hoá đơn đó.")

    remaining = inv["outstanding_amount"]
    if remaining <= 0.01:
        raise HTTPException(400, "Hoá đơn đã thu đủ")
    amount = round(float(data.amount), 2)
    if amount > remaining + 0.01:
        raise HTTPException(400, f"Số tiền thu không được vượt quá số còn nợ ({remaining:,.0f} ₫)")

    payment_date = data.payment_date or today().isoformat()
    try:
        datetime.strptime(payment_date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Ngày thu tiền không hợp lệ")

    payment = {
        "id": new_id(),
        "amount": amount,
        "payment_date": payment_date,
        "created_at": now_iso(),
        "note": data.note or "",
        "recorded_by": user.get("email", ""),
    }
    new_paid = min(inv["total_amount"], inv["amount_paid"] + amount)
    new_outstanding = max(0.0, inv["total_amount"] - new_paid)
    new_status = "paid" if new_outstanding <= 0.01 else "issued"
    if new_outstanding > 0.01 and inv.get("due_date"):
        try:
            if datetime.strptime(inv["due_date"], "%Y-%m-%d").date() < today():
                new_status = "overdue"
        except ValueError:
            pass
    patch = {
        "amount_paid": new_paid,
        "outstanding_amount": new_outstanding,
        "status": new_status,
        "paid_at": now_iso() if new_status == "paid" else None,
    }
    await db.invoices.update_one({"id": iid}, {"$set": patch, "$push": {"payment_history": payment}})
    return _invoice_response(await db.invoices.find_one({"id": iid}, {"_id": 0}))

@api.put("/invoices/{iid}/due-date")
async def update_invoice_due_date(iid: str, data: InvoiceDueDateIn, user: dict = Depends(get_current_user)):
    inv = await db.invoices.find_one({"id": iid})
    if not inv:
        raise HTTPException(404, "Không tìm thấy hoá đơn")
    if inv.get("status") == "cancelled":
        raise HTTPException(400, "Không thể cập nhật hạn thu cho hoá đơn đã huỷ")
    try:
        due = datetime.strptime(data.due_date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Ngày tới hạn không hợp lệ")
    issued_at = inv.get("issued_at")
    if issued_at:
        issued_date = datetime.fromisoformat(issued_at.replace("Z", "+00:00")).date()
        if due < issued_date:
            raise HTTPException(400, "Hạn thu không thể trước ngày phát hành")
    status = inv.get("status")
    outstanding = _invoice_outstanding(inv)
    if outstanding > 0.01 and status in ("issued", "overdue"):
        status = "overdue" if due < today() else "issued"
    await db.invoices.update_one({"id": iid}, {"$set": {"due_date": data.due_date, "status": status}})
    return _invoice_response(await db.invoices.find_one({"id": iid}, {"_id": 0}))

@api.delete("/invoices/{iid}")
async def cancel_invoice(iid: str, user: dict = Depends(require_owner)):
    inv = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not inv:
        return {"ok": True}
    inv = _invoice_response(inv)
    if inv.get("amount_paid", 0) > 0.01:
        raise HTTPException(400, "Hoá đơn đã ghi nhận thu tiền nên không thể huỷ")
    target = await _active_carry_target(inv)
    if target:
        raise HTTPException(400, f"Không thể huỷ vì công nợ đã được chuyển sang hoá đơn tháng {target.get('billing_month')}")
    source_id = inv.get("previous_debt_invoice_id")
    if source_id:
        await db.invoices.update_one(
            {"id": source_id, "debt_carried_to_invoice_id": iid},
            {"$set": {"debt_carried_to_invoice_id": None, "debt_carried_amount": 0.0}},
        )
    await db.invoices.update_one({"id": iid}, {"$set": {"status": "cancelled"}})
    return {"ok": True, "cancelled": True}

# ------------------- Property expenses & profitability -------------------
@api.get("/property-expenses")
async def list_property_expenses(
    property_id: Optional[str] = None,
    billing_month: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    filt = {}
    if property_id:
        filt["property_id"] = property_id
    if billing_month:
        filt["billing_month"] = billing_month
    return await db.property_expenses.find(filt, {"_id": 0}).sort([("billing_month", -1), ("expense_date", -1), ("created_at", -1)]).to_list(5000)


@api.post("/properties/{pid}/expenses")
async def create_property_expense(pid: str, data: PropertyExpenseIn, user: dict = Depends(get_current_user)):
    prop = await db.properties.find_one({"id": pid}, {"_id": 0})
    if not prop:
        raise HTTPException(404, "Không tìm thấy căn hộ / nhà trọ")
    doc = {
        "id": new_id(),
        "created_at": now_iso(),
        "updated_at": now_iso(),
        "property_id": pid,
        "created_by": user.get("id"),
        **data.model_dump(),
    }
    if not doc.get("expense_date"):
        doc["expense_date"] = today().isoformat()
    await db.property_expenses.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/property-expenses/{eid}")
async def update_property_expense(eid: str, data: PropertyExpenseIn, user: dict = Depends(get_current_user)):
    old = await db.property_expenses.find_one({"id": eid})
    if not old:
        raise HTTPException(404, "Không tìm thấy khoản chi")
    patch = {**data.model_dump(), "updated_at": now_iso(), "updated_by": user.get("id")}
    if not patch.get("expense_date"):
        patch["expense_date"] = old.get("expense_date") or today().isoformat()
    await db.property_expenses.update_one({"id": eid}, {"$set": patch})
    return await db.property_expenses.find_one({"id": eid}, {"_id": 0})


@api.delete("/property-expenses/{eid}")
async def delete_property_expense(eid: str, user: dict = Depends(get_current_user)):
    result = await db.property_expenses.delete_one({"id": eid})
    if result.deleted_count == 0:
        raise HTTPException(404, "Không tìm thấy khoản chi")
    return {"ok": True}


@api.get("/finance/monthly")
async def monthly_property_finance(billing_month: str, user: dict = Depends(get_current_user)):
    """Monthly income/expense/profit by property.

    billed_revenue: all non-cancelled invoices for the billing month.
    paid_revenue: invoices marked paid.
    operating_profit: billed_revenue - recorded property expenses.
    cash_profit: paid_revenue - recorded property expenses.
    """
    props = await db.properties.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    rooms = await db.rooms.find({}, {"_id": 0, "id": 1, "property_id": 1}).to_list(5000)
    room_to_property = {r["id"]: r.get("property_id") for r in rooms}

    invoices = await db.invoices.find(
        {"billing_month": billing_month, "status": {"$ne": "cancelled"}},
        {"_id": 0, "room_id": 1, "total_amount": 1, "current_charges_amount": 1, "previous_debt_amount": 1, "amount_paid": 1, "outstanding_amount": 1, "status": 1},
    ).to_list(10000)
    expenses = await db.property_expenses.find(
        {"billing_month": billing_month}, {"_id": 0}
    ).to_list(10000)

    invoice_stats = {}
    for inv in invoices:
        pid = room_to_property.get(inv.get("room_id"))
        if not pid:
            continue
        stat = invoice_stats.setdefault(pid, {"billed": 0.0, "paid": 0.0, "invoice_count": 0, "paid_count": 0})
        total = float(inv.get("total_amount") or 0)
        previous_debt = float(inv.get("previous_debt_amount") or 0)
        current_charges = float(inv.get("current_charges_amount") if inv.get("current_charges_amount") is not None else max(0.0, total - previous_debt))
        paid_amount = _invoice_amount_paid(inv)
        stat["billed"] += current_charges
        stat["paid"] += paid_amount
        stat["invoice_count"] += 1
        if _invoice_outstanding(inv) <= 0.01 and inv.get("status") != "draft":
            stat["paid_count"] += 1

    expense_stats = {}
    for exp in expenses:
        pid = exp.get("property_id")
        stat = expense_stats.setdefault(pid, {"total": 0.0, "count": 0, "by_category": {}})
        amount = float(exp.get("amount") or 0)
        stat["total"] += amount
        stat["count"] += 1
        category = exp.get("category") or "other"
        stat["by_category"][category] = stat["by_category"].get(category, 0.0) + amount

    rows = []
    for prop in props:
        pid = prop["id"]
        inv = invoice_stats.get(pid, {"billed": 0.0, "paid": 0.0, "invoice_count": 0, "paid_count": 0})
        exp = expense_stats.get(pid, {"total": 0.0, "count": 0, "by_category": {}})
        billed = inv["billed"]
        paid = inv["paid"]
        total_expense = exp["total"]
        rows.append({
            "property_id": pid,
            "property_name": prop.get("name", ""),
            "property_address": prop.get("address", ""),
            "billing_month": billing_month,
            "billed_revenue": billed,
            "paid_revenue": paid,
            "unpaid_revenue": max(0.0, billed - paid),
            "invoice_count": inv["invoice_count"],
            "paid_invoice_count": inv["paid_count"],
            "total_expense": total_expense,
            "expense_count": exp["count"],
            "expense_by_category": exp["by_category"],
            "operating_profit": billed - total_expense,
            "cash_profit": paid - total_expense,
        })

    totals = {
        "billed_revenue": sum(r["billed_revenue"] for r in rows),
        "paid_revenue": sum(r["paid_revenue"] for r in rows),
        "unpaid_revenue": sum(r["unpaid_revenue"] for r in rows),
        "total_expense": sum(r["total_expense"] for r in rows),
        "operating_profit": sum(r["operating_profit"] for r in rows),
        "cash_profit": sum(r["cash_profit"] for r in rows),
    }
    return {"billing_month": billing_month, "properties": rows, "totals": totals}


# ------------------- Notifications -------------------
@api.get("/notifications")
async def list_notifications(user: dict = Depends(get_current_user)):
    return await db.notifications.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)

@api.post("/notifications/{nid}/read")
async def mark_read(nid: str, user: dict = Depends(get_current_user)):
    await db.notifications.update_one({"id": nid}, {"$set": {"read": True}})
    return {"ok": True}

# Promotion/Discount per room
class PromotionIn(BaseModel):
    room_id: Optional[str] = None
    name: str
    kind: Literal["discount", "extra"] = "discount"
    value_type: Literal["fixed", "percent"] = "fixed"
    amount: float
    start_date: str
    end_date: str
    note: Optional[str] = ""

# Payment override — per property per month
class PaymentOverrideIn(BaseModel):
    billing_month: str  # "2026-10"
    payment_bank_name: Optional[str] = ""
    payment_account_number: Optional[str] = ""
    payment_account_holder: Optional[str] = ""
    payment_transfer_note: Optional[str] = ""
    payment_qr_image: Optional[str] = ""
    payment_notes: Optional[str] = ""
    invoice_title: Optional[str] = ""

# ------------------- Payment overrides (per property per month) -------------------
@api.get("/properties/{pid}/payment-overrides")
async def list_overrides(pid: str, user: dict = Depends(get_current_user)):
    return await db.payment_overrides.find({"property_id": pid}, {"_id": 0}).sort("billing_month", -1).to_list(500)

@api.post("/properties/{pid}/payment-overrides")
async def upsert_override(pid: str, data: PaymentOverrideIn, user: dict = Depends(get_current_user)):
    doc = {"property_id": pid, "updated_at": now_iso(), **data.model_dump()}
    await db.payment_overrides.update_one(
        {"property_id": pid, "billing_month": data.billing_month},
        {"$set": doc, "$setOnInsert": {"id": new_id(), "created_at": now_iso()}},
        upsert=True,
    )
    return await db.payment_overrides.find_one(
        {"property_id": pid, "billing_month": data.billing_month}, {"_id": 0}
    )

@api.delete("/properties/{pid}/payment-overrides/{month}")
async def delete_override(pid: str, month: str, user: dict = Depends(get_current_user)):
    await db.payment_overrides.delete_one({"property_id": pid, "billing_month": month})
    return {"ok": True}

@api.get("/invoices/{iid}/payment-info")
async def invoice_payment_info(iid: str, user: dict = Depends(get_current_user)):
    """Trả về thông tin thanh toán hiệu lực cho hoá đơn (ưu tiên override theo tháng)."""
    inv = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not inv:
        raise HTTPException(404, "Không tìm thấy hoá đơn")
    room = await db.rooms.find_one({"id": inv["room_id"]}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    prop = await db.properties.find_one({"id": room["property_id"]}, {"_id": 0}) or {}
    ov = await db.payment_overrides.find_one(
        {"property_id": prop.get("id"), "billing_month": inv["billing_month"]}, {"_id": 0}
    ) or {}
    def pick(k, default=""):
        v = ov.get(k)
        if v: return v
        return prop.get(k) or default
    return {
        "invoice_title": pick("invoice_title") or f"HÓA ĐƠN TIỀN NHÀ {prop.get('address', '')}",
        "invoice_logo_text": prop.get("invoice_logo_text") or "LUMI STAY",
        "payment_bank_name": pick("payment_bank_name"),
        "payment_account_number": pick("payment_account_number"),
        "payment_account_holder": pick("payment_account_holder"),
        "payment_transfer_note": pick("payment_transfer_note"),
        "payment_qr_image": pick("payment_qr_image"),
        "payment_notes": pick("payment_notes"),
        "has_override": bool(ov),
    }

# ------------------- Promotions (per room, auto-apply by date range) -------------------
def _month_bounds(ym: str):
    y, m = map(int, ym.split("-"))
    first = date(y, m, 1)
    last = date(y, 12, 31) if m == 12 else date(y, m + 1, 1) - timedelta(days=1)
    return first.isoformat(), last.isoformat()

async def compute_room_promotions(room_id: str, billing_month: str, subtotal: float):
    """Trả về (auto_discount, auto_extra, applied_list) cho tháng billing_month."""
    first, last = _month_bounds(billing_month)
    promos = await db.promotions.find({"room_id": room_id}, {"_id": 0}).to_list(500)
    disc_total = 0.0; ext_total = 0.0; applied = []
    for p in promos:
        sd, ed = p.get("start_date"), p.get("end_date")
        if not sd or not ed: continue
        # overlap: not (ed < first OR sd > last)
        if ed < first or sd > last: continue
        if p.get("value_type") == "percent":
            amt = round(subtotal * (p.get("amount", 0) / 100.0))
        else:
            amt = p.get("amount", 0)
        rec = {"promotion_id": p["id"], "name": p["name"], "kind": p["kind"],
               "value_type": p["value_type"], "amount": amt,
               "start_date": sd, "end_date": ed}
        if p["kind"] == "discount":
            disc_total += amt
        else:
            ext_total += amt
        applied.append(rec)
    return disc_total, ext_total, applied

@api.get("/rooms/{rid}/promotions")
async def list_promotions(rid: str, user: dict = Depends(get_current_user)):
    return await db.promotions.find({"room_id": rid}, {"_id": 0}).sort("created_at", -1).to_list(500)

@api.post("/rooms/{rid}/promotions")
async def create_promotion(rid: str, data: PromotionIn, user: dict = Depends(get_current_user)):
    d = data.model_dump(); d["room_id"] = rid
    doc = {"id": new_id(), "created_at": now_iso(), **d}
    await db.promotions.insert_one(doc)
    doc.pop("_id", None); return doc

@api.put("/promotions/{pid}")
async def update_promotion(pid: str, data: PromotionIn, user: dict = Depends(get_current_user)):
    await db.promotions.update_one({"id": pid}, {"$set": data.model_dump()})
    return await db.promotions.find_one({"id": pid}, {"_id": 0})

@api.delete("/promotions/{pid}")
async def delete_promotion(pid: str, user: dict = Depends(get_current_user)):
    await db.promotions.delete_one({"id": pid})
    return {"ok": True}

# ------------------- Users (settings) -------------------
@api.get("/users")
async def list_users(user: dict = Depends(require_owner)):
    return await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(500)

@api.put("/users/{uid}/role")
async def update_role(uid: str, body: dict, user: dict = Depends(require_owner)):
    role = body.get("role")
    if role not in ("owner", "manager"):
        raise HTTPException(400, "Role không hợp lệ")
    await db.users.update_one({"id": uid}, {"$set": {"role": role}})
    return {"ok": True}

# ------------------- Alerts -------------------
def _month_diff(m1: str, m2: str) -> int:
    try:
        y1, mo1 = map(int, m1.split("-"))
        y2, mo2 = map(int, m2.split("-"))
        return (y2 - y1) * 12 + (mo2 - mo1)
    except Exception:
        return 0

@api.get("/alerts")
async def get_alerts(user: dict = Depends(get_current_user)):
    """Operational alerts using Vietnam local date.

    Invoice alerts are separated into four states so the dashboard can make the
    action required explicit for every room:
      1) invoice issue date is today and no issued invoice exists;
      2) invoice issue date has passed and no issued invoice exists;
      3) payment due date is today and the invoice still has an outstanding balance;
      4) payment due date has passed and the invoice still has an outstanding balance.
    """
    # Expiring contracts (<= 30 days)
    contracts = await db.contracts.find({"status": "active"}, {"_id": 0}).to_list(2000)
    expiring = []
    for c in contracts:
        c2 = await compute_contract_status(c)
        if c2["display_status"] == "expiring_soon":
            room = await db.rooms.find_one({"id": c["room_id"]}, {"_id": 0})
            prop = await db.properties.find_one({"id": room.get("property_id")}, {"_id": 0}) if room else None
            tenant_names = []
            for tid in c.get("tenant_ids", []):
                t = await db.tenants.find_one({"id": tid}, {"_id": 0})
                if t:
                    tenant_names.append(t.get("full_name"))
            expiring.append({
                "contract_id": c["id"], "contract_code": c.get("contract_code"),
                "end_date": c["end_date"], "days_remaining": c2["days_remaining"],
                "room_id": room["id"] if room else None,
                "room_name": room.get("room_name") if room else "—",
                "property_name": prop.get("name") if prop else "",
                "tenant_names": tenant_names,
            })
    expiring.sort(key=lambda x: x.get("days_remaining") or 999)

    today_date = today()
    current_month = today_date.strftime("%Y-%m")

    # ------------------------------------------------------------------
    # Invoice issue alerts, resolved per room / contract cycle.
    # ------------------------------------------------------------------
    invoice_issue_due_today = []
    invoice_issue_overdue = []
    candidate_months = [current_month, _previous_billing_month(current_month)]
    rooms = await db.rooms.find({"status": {"$ne": "inactive"}}, {"_id": 0}).to_list(5000)

    for room in rooms:
        prop = await db.properties.find_one({"id": room.get("property_id")}, {"_id": 0})
        if not prop or prop.get("status") == "inactive":
            continue

        for month in candidate_months:
            contract = await contract_for_room_month(room["id"], month)
            if not contract:
                continue

            schedule = await room_invoice_schedule(room["id"], month)
            issue_date = datetime.strptime(schedule["scheduled_issue_date"], "%Y-%m-%d").date()
            if issue_date > today_date:
                continue

            issued = await db.invoices.find_one({
                "room_id": room["id"],
                "billing_month": month,
                "status": {"$in": ["issued", "paid", "overdue"]},
            }, {"_id": 0})
            if issued:
                continue

            draft = await db.invoices.find_one({
                "room_id": room["id"],
                "billing_month": month,
                "status": "draft",
            }, {"_id": 0})

            item = {
                "property_id": room.get("property_id"),
                "property_name": prop.get("name", ""),
                "room_id": room["id"],
                "room_name": room.get("room_name", "—"),
                "contract_id": contract.get("id"),
                "billing_month": month,
                "invoice_issue_day": schedule["invoice_issue_day"],
                "issue_date": schedule["scheduled_issue_date"],
                "default_due_date": schedule["default_due_date"],
                "days_late": max(0, (today_date - issue_date).days),
                "draft_invoice_id": draft.get("id") if draft else None,
                "has_draft": bool(draft),
            }
            if issue_date == today_date:
                invoice_issue_due_today.append(item)
            else:
                invoice_issue_overdue.append(item)

    issue_sort = lambda x: (x["property_name"], x["room_name"], x["billing_month"])
    invoice_issue_due_today.sort(key=issue_sort)
    invoice_issue_overdue.sort(key=lambda x: (-x["days_late"], *issue_sort(x)))

    # ------------------------------------------------------------------
    # Collection alerts for already-issued invoices with money outstanding.
    # ------------------------------------------------------------------
    invs = await db.invoices.find(
        {"status": {"$in": ["issued", "overdue"]}}, {"_id": 0}
    ).to_list(5000)
    payment_due_today = []
    payment_overdue = []

    for inv in invs:
        inv = _invoice_response(inv)
        outstanding = inv.get("outstanding_amount", 0)
        if outstanding <= 0.01:
            continue

        # Once debt is carried into a later issued invoice, the newer invoice owns
        # the receivable and only it should generate collection alerts.
        if await _active_carry_target(inv):
            continue

        due_date_raw = inv.get("due_date")
        if not due_date_raw and inv.get("issued_at"):
            try:
                if inv.get("scheduled_issue_date"):
                    scheduled_issue = datetime.strptime(inv["scheduled_issue_date"], "%Y-%m-%d").date()
                    due_date_raw = (scheduled_issue + timedelta(days=5)).isoformat()
                else:
                    schedule = await room_invoice_schedule(inv["room_id"], inv["billing_month"])
                    due_date_raw = schedule["default_due_date"]
                await db.invoices.update_one({"id": inv["id"]}, {"$set": {"due_date": due_date_raw}})
            except (ValueError, TypeError, HTTPException):
                due_date_raw = None
        if not due_date_raw:
            continue

        try:
            due_date = datetime.strptime(due_date_raw, "%Y-%m-%d").date()
        except ValueError:
            continue

        if due_date > today_date:
            continue

        room = await db.rooms.find_one({"id": inv["room_id"]}, {"_id": 0})
        prop = await db.properties.find_one({"id": room.get("property_id")}, {"_id": 0}) if room else None
        item = {
            "invoice_id": inv["id"],
            "billing_month": inv["billing_month"],
            "total_amount": inv["total_amount"],
            "amount_paid": inv.get("amount_paid", 0),
            "outstanding_amount": outstanding,
            "issued_at": inv.get("issued_at"),
            "due_date": due_date_raw,
            "days_overdue": max(0, (today_date - due_date).days),
            "room_id": inv["room_id"],
            "room_name": room.get("room_name") if room else "—",
            "property_name": prop.get("name") if prop else "",
        }

        if due_date == today_date:
            # A manually changed due date can move an invoice back from overdue to due today.
            if inv.get("status") == "overdue":
                await db.invoices.update_one({"id": inv["id"]}, {"$set": {"status": "issued"}})
            payment_due_today.append(item)
        else:
            if inv.get("status") != "overdue":
                await db.invoices.update_one({"id": inv["id"]}, {"$set": {"status": "overdue"}})
            payment_overdue.append(item)

    payment_due_today.sort(key=lambda x: (x["property_name"], x["room_name"], x["billing_month"]))
    payment_overdue.sort(key=lambda x: (-x["days_overdue"], x["property_name"], x["room_name"]))

    # Keep the previous response keys for compatibility with any older frontend.
    missing_invoices = invoice_issue_due_today + invoice_issue_overdue
    overdue_invoices = payment_overdue

    return {
        "as_of_date": today_date.isoformat(),
        "timezone": "Asia/Ho_Chi_Minh",
        "expiring_contracts": expiring,
        "invoice_issue_due_today": invoice_issue_due_today,
        "invoice_issue_overdue": invoice_issue_overdue,
        "payment_due_today": payment_due_today,
        "payment_overdue": payment_overdue,
        "missing_invoices": missing_invoices,
        "overdue_invoices": overdue_invoices,
    }

# ------------------- Dashboard -------------------
@api.get("/dashboard/summary")
async def dashboard(user: dict = Depends(get_current_user)):
    props = await db.properties.count_documents({"status": "active"})
    rooms_total = await db.rooms.count_documents({})
    rooms_occupied = await db.rooms.count_documents({"status": "occupied"})
    rooms_available = await db.rooms.count_documents({"status": "available"})
    rooms_maintenance = await db.rooms.count_documents({"status": "maintenance"})

    # expiring contracts
    contracts = await db.contracts.find({"status": "active"}, {"_id": 0}).to_list(2000)
    expiring = 0
    for c in contracts:
        c2 = await compute_contract_status(c)
        if c2["display_status"] == "expiring_soon":
            expiring += 1

    finance_invoices = await db.invoices.find({"status": {"$ne": "cancelled"}}, {"_id": 0}).to_list(10000)
    revenue_paid = 0.0
    revenue_unpaid = 0.0
    unpaid_count = 0
    monthly_map = {}
    for raw_inv in finance_invoices:
        inv = _invoice_response(raw_inv)
        if inv.get("status") == "draft":
            continue
        revenue_paid += inv.get("amount_paid", 0)
        carry_target = await _active_carry_target(inv)
        active_outstanding = 0.0 if carry_target else inv.get("outstanding_amount", 0)
        if active_outstanding > 0.01:
            revenue_unpaid += active_outstanding
            unpaid_count += 1
        month = inv.get("billing_month")
        if month:
            m = monthly_map.setdefault(month, {"total": 0.0, "paid": 0.0})
            # Revenue by month excludes debt brought forward to avoid double-counting billed revenue.
            m["total"] += inv.get("current_charges_amount", max(0.0, inv.get("total_amount", 0) - inv.get("previous_debt_amount", 0)))
            m["paid"] += inv.get("amount_paid", 0)
    monthly = [{"month": month, **vals} for month, vals in sorted(monthly_map.items())]

    tenants_staying = await db.tenants.count_documents({"status": "staying"})
    occupancy = round(rooms_occupied / rooms_total * 100) if rooms_total else 0

    return {
        "properties": props,
        "rooms_total": rooms_total,
        "rooms_occupied": rooms_occupied,
        "rooms_available": rooms_available,
        "rooms_maintenance": rooms_maintenance,
        "tenants_staying": tenants_staying,
        "occupancy_pct": occupancy,
        "contracts_expiring": expiring,
        "revenue_paid": revenue_paid,
        "revenue_unpaid": revenue_unpaid,
        "unpaid_count": unpaid_count,
        "monthly": monthly,
    }

# ------------------- App setup -------------------
@api.get("/health", include_in_schema=False)
async def health():
    return {"status": "ok", "service": "lumi-manager"}

app.include_router(api)

# Same-origin requests do not require CORS. These origins are mainly for local
# development when React runs on :3000 and FastAPI runs on :8001.
cors_origins = [
    origin.strip()
    for origin in os.environ.get(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip() and origin.strip() != "*"
]
if cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_credentials=True,
        allow_origins=cors_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

# ------------------- Seed -------------------
DEFAULT_PAYMENT_NOTES = (
    "Lưu ý: Vui lòng thanh toán trong 3 ngày (từ ngày 1 đến ngày 3 của tháng trên phiếu ghi)\n"
    "*Sau ngày 06 sẽ phạt thêm 500k/ngày\n"
    "*Sau ngày 08 sẽ xóa vân tay khỏi tòa nhà\n"
    "*Sau 10 ngày sẽ cho nhân viên qua dọn đồ và thu hồi lại phòng."
)


async def seed_users():
    await db.users.create_index("email", unique=True)

    admin_email = os.environ.get("ADMIN_EMAIL", "").strip().lower()
    admin_pw = os.environ.get("ADMIN_PASSWORD", "")
    if admin_email and admin_pw:
        existing = await db.users.find_one({"email": admin_email})
        if not existing:
            await db.users.insert_one({
                "id": new_id(), "email": admin_email, "name": "Chủ nhà LUMI",
                "role": "owner", "password_hash": hash_password(admin_pw),
                "created_at": now_iso(),
            })
        elif not verify_password(admin_pw, existing["password_hash"]):
            await db.users.update_one(
                {"email": admin_email},
                {"$set": {"password_hash": hash_password(admin_pw), "role": "owner"}},
            )
    else:
        logger.warning("ADMIN_EMAIL/ADMIN_PASSWORD are not set; no owner account was seeded.")

    mgr_email = os.environ.get("MANAGER_EMAIL", "").strip().lower()
    mgr_pw = os.environ.get("MANAGER_PASSWORD", "")
    if mgr_email and mgr_pw:
        existing = await db.users.find_one({"email": mgr_email})
        if not existing:
            await db.users.insert_one({
                "id": new_id(), "email": mgr_email, "name": "Quản lý vận hành",
                "role": "manager", "password_hash": hash_password(mgr_pw),
                "created_at": now_iso(),
            })
        elif not verify_password(mgr_pw, existing["password_hash"]):
            await db.users.update_one(
                {"email": mgr_email},
                {"$set": {"password_hash": hash_password(mgr_pw), "role": "manager"}},
            )


async def migrate_schema_if_needed():
    """Record schema version without destructive production migrations.

    The original development build dropped operational collections whenever the
    schema marker changed. That is unsafe for a deployed property-management
    system, so production upgrades must use explicit, non-destructive migrations.
    """
    meta = await db.meta.find_one({"key": "schema"})
    if meta and meta.get("value") == SCHEMA_VERSION:
        return
    await db.meta.update_one(
        {"key": "schema"},
        {"$set": {"value": SCHEMA_VERSION, "updated_at": now_iso()}},
        upsert=True,
    )
    logger.info("Schema marker updated to %s without deleting operational data.", SCHEMA_VERSION)


async def backfill_property_payment_fields():
    """Backfill payment fields on existing properties (idempotent)."""
    await db.properties.update_many({"payment_bank_name": {"$exists": False}}, {"$set": {
        "invoice_title": "", "invoice_logo_text": "LUMI STAY",
        "payment_bank_name": "", "payment_account_number": "", "payment_account_holder": "",
        "payment_transfer_note": "", "payment_qr_image": "", "payment_notes": DEFAULT_PAYMENT_NOTES,
    }})


async def seed_properties():
    p1 = {"id": new_id(), "created_at": now_iso(), "name": "Lumi House Tân Bình",
          "address": "128 Hoàng Hoa Thám, Q. Tân Bình, TP.HCM", "note": "Nhà trọ 2 tầng, 6 phòng",
          "status": "active",
          "invoice_title": "HÓA ĐƠN TIỀN NHÀ 128 HOÀNG HOA THÁM",
          "invoice_logo_text": "LUMI STAY",
          "payment_bank_name": "VPBANK", "payment_account_number": "564759945",
          "payment_account_holder": "CÔNG TY TNHH LUMI STAY",
          "payment_transfer_note": "Ghi tên + số phòng + HHT",
          "payment_qr_image": "", "payment_notes": DEFAULT_PAYMENT_NOTES}
    p2 = {"id": new_id(), "created_at": now_iso(), "name": "Lumi Tower Bình Thạnh",
          "address": "88 Điện Biên Phủ, Q. Bình Thạnh, TP.HCM", "note": "Căn hộ dịch vụ 4 phòng",
          "status": "active",
          "invoice_title": "HÓA ĐƠN TIỀN NHÀ 88 ĐIỆN BIÊN PHỦ",
          "invoice_logo_text": "LUMI STAY",
          "payment_bank_name": "VIETCOMBANK", "payment_account_number": "0071000876543",
          "payment_account_holder": "CÔNG TY TNHH LUMI STAY",
          "payment_transfer_note": "Ghi tên + số phòng + DBP",
          "payment_qr_image": "", "payment_notes": DEFAULT_PAYMENT_NOTES}
    await db.properties.insert_many([p1, p2])
    return p1, p2


async def seed_rooms(p1, p2):
    rooms_data = []
    for prop, rents in [(p1, [3500000, 3800000, 4000000, 4200000, 4500000, 5000000]),
                       (p2, [5500000, 6000000, 6500000, 7000000])]:
        for i, rent in enumerate(rents, start=1):
            rooms_data.append({
                "id": new_id(), "created_at": now_iso(),
                "property_id": prop["id"], "room_name": f"P{i:02d}",
                "rent_price": rent, "electricity_price_per_kwh": 3500,
                "water_price_per_person": 100000, "service_fee_per_room": 100000,
                "invoice_issue_day": 1, "status": "available", "note": ""
            })
    await db.rooms.insert_many(rooms_data)
    return rooms_data


async def seed_tenants(occupied_rooms):
    tenant_data = [
        ("Nguyễn Văn An", "0901234567", "079201234567", "1995-03-12", "Hà Nội"),
        ("Trần Thị Mai", "0909876543", "079192234567", "1998-07-21", "Nghệ An"),
        ("Lê Hoàng Nam", "0912345678", "079195445566", "1992-11-05", "Đà Nẵng"),
        ("Phạm Thu Hà", "0938111222", "079198334455", "2000-02-18", "Cần Thơ"),
        ("Đỗ Minh Khang", "0978555666", "079200112233", "1997-09-30", "Bình Dương"),
        ("Vũ Thị Lan", "0988112233", "079199778899", "1999-05-14", "Long An"),
        ("Hoàng Quốc Anh", "0909001100", "079197223344", "1996-01-09", "Hải Phòng"),
        ("Bùi Thuỳ Dung", "0932445566", "079198556677", "1998-10-27", "Vũng Tàu"),
    ]
    tenants = []
    ti = 0
    for r in occupied_rooms:
        for _ in range(2):
            if ti >= len(tenant_data):
                break
            n, p, c, b, a = tenant_data[ti]
            ti += 1
            tenants.append({
                "id": new_id(), "created_at": now_iso(),
                "full_name": n, "phone": p, "identity_number": c, "birth_date": b,
                "permanent_address": a, "room_id": r["id"],
                "move_in_date": "2025-09-01", "move_out_date": "",
                "status": "staying",
            })
    await db.tenants.insert_many(tenants)
    for r in occupied_rooms:
        await db.rooms.update_one({"id": r["id"]}, {"$set": {"status": "occupied"}})
    return tenants


async def seed_contracts(occupied_rooms, tenants):
    exp_soon = (today() + timedelta(days=15)).isoformat()
    end_dates = ["2026-08-31", "2026-11-30", exp_soon, "2027-02-28"]
    contracts = []
    for i, r in enumerate(occupied_rooms):
        tids = [t["id"] for t in tenants if t["room_id"] == r["id"]]
        contracts.append({
            "id": new_id(), "created_at": now_iso(),
            "room_id": r["id"], "contract_code": f"HD-2025-{i+1:03d}",
            "tenant_ids": tids, "start_date": "2025-09-01",
            "end_date": end_dates[i], "deposit_amount": r["rent_price"],
            "rent_price": r["rent_price"], "invoice_issue_day": r.get("invoice_issue_day", 1),
            "status": "active", "note": "",
        })
    await db.contracts.insert_many(contracts)
    return contracts


async def seed_meters(occupied_rooms, months):
    meters = []
    for r in occupied_rooms:
        base_prev = 1000
        for i, m in enumerate(months):
            prev = base_prev + i * 110
            curr = prev + 110 + (i * 5)
            consumed = curr - prev
            meters.append({
                "id": new_id(), "created_at": now_iso(),
                "room_id": r["id"], "billing_month": m,
                "previous_reading": prev, "current_reading": curr,
                "consumed_kwh": consumed,
                "unit_price": r["electricity_price_per_kwh"],
                "amount": consumed * r["electricity_price_per_kwh"],
            })
    await db.meter_readings.insert_many(meters)
    return meters


async def seed_invoices(occupied_rooms, tenants, contracts, meters, months):
    invoices = []
    for r in occupied_rooms:
        tenants_cnt = sum(1 for t in tenants if t["room_id"] == r["id"] and t["status"] == "staying")
        for m in months:
            meter = next((x for x in meters if x["room_id"] == r["id"] and x["billing_month"] == m), None)
            e = meter["amount"] if meter else 0
            w = tenants_cnt * r["water_price_per_person"]
            s = r["service_fee_per_room"]
            rent = r["rent_price"]
            total = rent + e + w + s
            status = "paid" if m != "2026-02" else "issued"
            invoices.append({
                "id": new_id(), "created_at": now_iso(),
                "room_id": r["id"], "contract_id": next((c["id"] for c in contracts if c["room_id"] == r["id"]), None),
                "billing_month": m, "room_rent": rent,
                "electricity_amount": e, "electricity_consumed_kwh": meter["consumed_kwh"] if meter else 0,
                "water_amount": w, "tenants_count": tenants_cnt,
                "service_amount": s, "extra_amount": 0, "discount_amount": 0,
                "total_amount": total, "status": status,
                "issued_at": now_iso(), "paid_at": now_iso() if status == "paid" else None,
                "note": "",
            })
    await db.invoices.insert_many(invoices)


async def seed_notifications(contracts, occupied_rooms):
    await db.notifications.insert_many([
        {"id": new_id(), "created_at": now_iso(), "type": "info",
         "reference_id": None, "title": "Chào mừng đến với LUMI MANAGER",
         "message": "Đã có dữ liệu demo gồm 2 căn hộ, 10 phòng, hợp đồng và hoá đơn mẫu.",
         "kind": "info", "read": False},
    ])
    for c in contracts:
        c2 = await compute_contract_status(c)
        if c2["display_status"] == "expiring_soon":
            room = next((r for r in occupied_rooms if r["id"] == c["room_id"]), None)
            await db.notifications.insert_one({
                "id": new_id(), "created_at": now_iso(),
                "type": "contract_expiring", "reference_id": c["id"],
                "title": "Hợp đồng sắp hết hạn",
                "message": f"Hợp đồng {c['contract_code']} phòng {room['room_name'] if room else ''} còn {c2['days_remaining']} ngày sẽ hết hạn.",
                "kind": "warning", "read": False,
            })


async def backfill_room_invoice_days():
    """One-time-compatible defaults for data created before room billing cycles existed."""
    await db.rooms.update_many(
        {"invoice_issue_day": {"$exists": False}},
        {"$set": {"invoice_issue_day": 1}},
    )
    contracts = await db.contracts.find({"invoice_issue_day": {"$exists": False}}, {"_id": 0}).to_list(10000)
    for contract in contracts:
        room = await db.rooms.find_one({"id": contract.get("room_id")}, {"_id": 0})
        issue_day = int((room or {}).get("invoice_issue_day") or 1)
        await db.contracts.update_one({"id": contract["id"]}, {"$set": {"invoice_issue_day": issue_day}})


async def seed_data():
    await seed_users()
    await migrate_schema_if_needed()
    await backfill_property_payment_fields()

    if os.environ.get("SEED_DEMO_DATA", "false").lower() != "true":
        return

    if await db.properties.count_documents({}) > 0:
        return

    p1, p2 = await seed_properties()
    rooms_data = await seed_rooms(p1, p2)
    occupied_rooms = rooms_data[:4]
    tenants = await seed_tenants(occupied_rooms)
    contracts = await seed_contracts(occupied_rooms, tenants)
    months = ["2025-12", "2026-01", "2026-02"]
    meters = await seed_meters(occupied_rooms, months)
    await seed_invoices(occupied_rooms, tenants, contracts, meters, months)
    await seed_notifications(contracts, occupied_rooms)

    logger.info("Seed v2 completed.")

@app.on_event("startup")
async def startup():
    await seed_data()
    await backfill_room_invoice_days()
    await _backfill_invoice_payment_fields()

@app.on_event("shutdown")
async def shutdown():
    client.close()

# ------------------- Production frontend -------------------
# The Docker build copies the React production build here so frontend and API
# share one HTTPS origin. This avoids cross-domain cookie/CORS complexity.
FRONTEND_BUILD_DIR = ROOT_DIR.parent / "frontend_build"
if FRONTEND_BUILD_DIR.exists():
    static_dir = FRONTEND_BUILD_DIR / "static"
    if static_dir.exists():
        app.mount("/static", StaticFiles(directory=static_dir), name="frontend-static")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")

        requested = (FRONTEND_BUILD_DIR / full_path).resolve()
        build_root = FRONTEND_BUILD_DIR.resolve()

        # Serve real files from the CRA build (manifest, logo, etc.) but prevent
        # path traversal outside the build directory.
        if requested.is_relative_to(build_root) and requested.is_file():
            return FileResponse(requested)

        # BrowserRouter client-side routes fall back to index.html.
        return FileResponse(FRONTEND_BUILD_DIR / "index.html")

