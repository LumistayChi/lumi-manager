from dotenv import load_dotenv
from pathlib import Path
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import logging
import asyncio
import uuid
import secrets
import jwt
import bcrypt
import base64
import json
import io
import urllib.request
import urllib.error
from datetime import datetime, timezone, timedelta, date
from zoneinfo import ZoneInfo
import calendar
import math
import hashlib
import re
from typing import List, Optional, Literal
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, UploadFile, File, Form
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import UpdateOne
from pymongo.errors import DuplicateKeyError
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

SCHEMA_VERSION = "v2-2026-10-meter-permissions"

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

def _is_meter_admin(user: dict) -> bool:
    # The current product stores the administrator role as "owner". Keep
    # "admin" as a forward-compatible alias if the role name changes later.
    return user.get("role") in {"owner", "admin"}

def require_meter_admin(user: dict = Depends(get_current_user)) -> dict:
    if not _is_meter_admin(user):
        raise HTTPException(status_code=403, detail="Chỉ Admin/Chủ nhà mới được xoá chỉ số điện")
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

class NewOwnerIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=2, max_length=100)


class CreateTwoOwnersIn(BaseModel):
    owners: List[NewOwnerIn] = Field(min_length=2, max_length=2)


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=12, max_length=128)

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
class ContractExtraFeeIn(BaseModel):
    id: Optional[str] = None
    name: str
    amount: float = Field(ge=0)
    start_date: str
    end_date: str
    note: Optional[str] = ""

class ContractIn(BaseModel):
    room_id: str
    contract_code: Optional[str] = ""
    tenant_ids: List[str] = Field(default_factory=list)
    start_date: str
    end_date: str
    deposit_amount: float = 0
    rent_price: float = 0
    # Snapshot of the room's monthly invoice day for this contract term.
    # It can be changed when a new contract/renewal starts.
    invoice_issue_day: Optional[int] = Field(default=None, ge=1, le=31)
    # Recurring monthly contract charges (free-form names such as A/B/C),
    # active only within each fee's own date range.
    extra_fees: List[ContractExtraFeeIn] = Field(default_factory=list)
    note: Optional[str] = ""

class ContractRenewIn(BaseModel):
    new_end_date: str
    new_rent_price: Optional[float] = None
    new_invoice_issue_day: Optional[int] = Field(default=None, ge=1, le=31)
    new_extra_fees: Optional[List[ContractExtraFeeIn]] = None

class ContractExtraFeesUpdateIn(BaseModel):
    extra_fees: List[ContractExtraFeeIn] = Field(default_factory=list)

# Meter reading
class MeterReadingIn(BaseModel):
    room_id: str
    billing_month: str  # "2026-02"
    previous_reading: float
    current_reading: float
    unit_price: Optional[float] = None  # fallback to room price if None
    reading_date: Optional[str] = None  # YYYY-MM-DD; batch AI defaults to Vietnam business date

# Shared invoice/payment details (not monetary invoice line items).
INVOICE_PAYMENT_KEYS = (
    "invoice_title", "invoice_logo_text", "payment_bank_name",
    "payment_account_number", "payment_account_holder",
    "payment_transfer_note", "payment_qr_image", "payment_notes",
)

class InvoicePaymentInfoIn(BaseModel):
    invoice_title: str = Field(default="", max_length=240)
    invoice_logo_text: str = Field(default="LUMI STAY", max_length=90)
    payment_bank_name: str = Field(default="", max_length=120)
    payment_account_number: str = Field(default="", max_length=90)
    payment_account_holder: str = Field(default="", max_length=200)
    payment_transfer_note: str = Field(default="", max_length=300)
    payment_qr_image: str = Field(default="", max_length=2_100_000)
    payment_notes: str = Field(default="", max_length=3500)

class SharedInvoiceProfileIn(InvoicePaymentInfoIn):
    name: str = Field(min_length=2, max_length=160)

class AssignInvoiceProfileIn(BaseModel):
    invoice_profile_id: Optional[str] = None

# Invoice
class InvoiceManualDiscountIn(BaseModel):
    name: str = Field(default="", max_length=160)
    amount: float = Field(ge=0)


class InvoiceManualExtraIn(BaseModel):
    name: str = Field(default="", max_length=160)
    amount: float = Field(ge=0)


class InvoiceGenerateIn(BaseModel):
    room_id: str
    billing_month: str
    extra_amount: float = 0  # Legacy manual extra; or sum of manual_extra_items
    manual_extra_items: List[InvoiceManualExtraIn] = Field(default_factory=list)
    manual_extra_name: Optional[str] = Field(default="", max_length=160)  # Legacy single-line label
    discount_amount: float = 0  # Legacy manual discount; or sum of manual_discount_items
    manual_discount_items: List[InvoiceManualDiscountIn] = Field(default_factory=list)
    manual_discount_name: Optional[str] = Field(default="", max_length=160)  # Legacy single-line label
    # Optional per-invoice payment deadline selected before the draft is created.
    # When omitted, the room/contract default (scheduled issue date + 5 days) is used.
    due_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    note: Optional[str] = ""
    # Shared template selected for this invoice; an empty ID means use the
    # monthly override -> house default profile -> legacy house settings.
    invoice_profile_id: Optional[str] = None
    # Optional editable snapshot of invoice/payment fields for just this invoice.
    payment_info: Optional[InvoicePaymentInfoIn] = None
    # Owner may reuse selected fields as this building's monthly default.
    remember_payment_for_month: bool = False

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
    """Return only the contract that is actually effective today.

    Legacy records can still have status="active" after their end_date. Those
    records are historical and must not block a new contract.
    """
    day = today().isoformat()
    return await db.contracts.find_one(
        {
            "room_id": room_id,
            "status": "active",
            "start_date": {"$lte": day},
            "end_date": {"$gte": day},
        },
        {"_id": 0},
    )


def _normalize_contract_extra_fees(fees, contract_start: str, contract_end: str) -> list:
    """Validate and freeze recurring contract fees as plain MongoDB documents."""
    if len(fees or []) > 30:
        raise HTTPException(400, "Mỗi hợp đồng tối đa 30 khoản phí ngoài")
    try:
        c_start = datetime.strptime(contract_start, "%Y-%m-%d").date()
        c_end = datetime.strptime(contract_end, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise HTTPException(400, "Thời hạn hợp đồng không hợp lệ")

    out = []
    for raw in fees or []:
        item = raw.model_dump() if hasattr(raw, "model_dump") else dict(raw)
        name = (item.get("name") or "").strip()
        if not name:
            raise HTTPException(400, "Tên phí ngoài không được để trống")
        try:
            start = datetime.strptime(item.get("start_date") or "", "%Y-%m-%d").date()
            end = datetime.strptime(item.get("end_date") or "", "%Y-%m-%d").date()
        except (TypeError, ValueError):
            raise HTTPException(400, f"Thời hạn của phí '{name}' không hợp lệ")
        if end < start:
            raise HTTPException(400, f"Ngày kết thúc của phí '{name}' phải sau ngày bắt đầu")
        if start < c_start or end > c_end:
            raise HTTPException(400, f"Thời hạn phí '{name}' phải nằm trong thời hạn hợp đồng")
        out.append({
            "id": item.get("id") or new_id(),
            "name": name,
            "amount": float(item.get("amount") or 0),
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            "note": (item.get("note") or "").strip(),
        })
    return out


def _contract_extra_fees_for_month(contract: Optional[dict], billing_month: str) -> tuple[list, float]:
    """Return recurring contract fees whose own date range overlaps the billing month.

    A fee is charged once for every billing month that overlaps its configured
    period. We intentionally do not prorate partial months; this keeps the rule
    explicit and predictable for operations.
    """
    if not contract:
        return [], 0.0
    first, last = _month_bounds(billing_month)
    applied = []
    total = 0.0
    for fee in contract.get("extra_fees") or []:
        sd, ed = fee.get("start_date"), fee.get("end_date")
        if not sd or not ed or ed < first or sd > last:
            continue
        rec = {
            "id": fee.get("id") or new_id(),
            "name": fee.get("name") or "Phí ngoài",
            "amount": float(fee.get("amount") or 0),
            "start_date": sd,
            "end_date": ed,
            "note": fee.get("note") or "",
        }
        applied.append(rec)
        total += rec["amount"]
    return applied, total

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

def _invoice_schedule_from_loaded(room: dict, contract: Optional[dict], billing_month: str) -> dict:
    issue_day = (contract or {}).get("invoice_issue_day") or room.get("invoice_issue_day") or 1
    issue_date = _invoice_date_for_month(billing_month, issue_day)
    if contract and contract.get("start_date", "")[:7] == billing_month:
        try:
            contract_start = datetime.strptime(contract["start_date"], "%Y-%m-%d").date()
            if contract_start > issue_date: issue_date = contract_start
        except (ValueError, TypeError):
            pass
    due_date = issue_date + timedelta(days=5)
    return {"room": room, "contract": contract, "invoice_issue_day": int(issue_day),
            "scheduled_issue_date": issue_date.isoformat(), "default_due_date": due_date.isoformat()}

async def room_invoice_schedule(room_id: str, billing_month: str) -> dict:
    """Resolve invoice schedule from the contract term, falling back to room default."""
    room_task = db.rooms.find_one({"id": room_id}, {"_id": 0})
    contract_task = contract_for_room_month(room_id, billing_month)
    room, contract = await asyncio.gather(room_task, contract_task)
    if not room: raise HTTPException(404, "Không tìm thấy phòng")
    return _invoice_schedule_from_loaded(room, contract, billing_month)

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

@api.post("/auth/change-password")
async def change_password(data: ChangePasswordIn, user: dict = Depends(get_current_user)):
    existing = await db.users.find_one({"id": user["id"]})
    if not existing or not verify_password(data.current_password, existing.get("password_hash", "")):
        raise HTTPException(403, "Mật khẩu hiện tại không chính xác")
    if verify_password(data.new_password, existing["password_hash"]):
        raise HTTPException(400, "Mật khẩu mới phải khác mật khẩu hiện tại")
    result = await db.users.update_one(
        {"id": user["id"], "password_hash": existing["password_hash"]},
        {"$set": {"password_hash": hash_password(data.new_password), "password_changed_at": now_iso()}},
    )
    if not result.matched_count:
        raise HTTPException(409, "Mật khẩu đã được đổi từ phiên khác. Vui lòng thử lại")
    return {"ok": True}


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
    """Property cards with room counts in two bulk queries (no per-property N+1)."""
    props_task = db.properties.find(
        {}, {"_id": 0, "id": 1, "created_at": 1, "name": 1, "address": 1, "note": 1, "status": 1}
    ).sort("created_at", -1).to_list(1000)
    counts_task = db.rooms.aggregate([
        {"$group": {
            "_id": {"property_id": "$property_id", "status": "$status"},
            "count": {"$sum": 1},
        }}
    ]).to_list(10000)
    props, counts = await asyncio.gather(props_task, counts_task)
    summary = {}
    for row in counts:
        key = (row.get("_id") or {}).get("property_id")
        status = (row.get("_id") or {}).get("status")
        if not key:
            continue
        stat = summary.setdefault(key, {"total": 0, "occupied": 0, "available": 0})
        n = int(row.get("count") or 0)
        stat["total"] += n
        if status == "occupied": stat["occupied"] += n
        if status == "available": stat["available"] += n
    for p in props:
        stat = summary.get(p.get("id"), {})
        p["rooms_total"] = stat.get("total", 0)
        p["rooms_occupied"] = stat.get("occupied", 0)
        p["rooms_available"] = stat.get("available", 0)
    return props

@api.get("/properties/{pid}")
async def get_property(pid: str, user: dict = Depends(get_current_user)):
    prop = await db.properties.find_one({"id": pid}, {"_id": 0})
    if not prop:
        raise HTTPException(404, "Không tìm thấy căn hộ / nhà trọ")
    return prop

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
    rooms = await db.rooms.find({"property_id": pid}, {"_id": 0}).sort("room_name", 1).to_list(2000)
    if not rooms:
        return []
    ids = [r["id"] for r in rooms]
    counts = await db.tenants.aggregate([
        {"$match": {"room_id": {"$in": ids}, "status": "staying"}},
        {"$group": {"_id": "$room_id", "count": {"$sum": 1}}},
    ]).to_list(len(ids))
    count_map = {x["_id"]: int(x.get("count") or 0) for x in counts}
    for r in rooms: r["active_tenants_count"] = count_map.get(r["id"], 0)
    return rooms

@api.get("/rooms")
async def list_rooms(property_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    filt = {"property_id": property_id} if property_id else {}
    rooms = await db.rooms.find(filt, {"_id": 0}).sort([("property_id", 1), ("room_name", 1)]).to_list(10000)
    if not rooms:
        return []
    ids = [r["id"] for r in rooms]
    counts = await db.tenants.aggregate([
        {"$match": {"room_id": {"$in": ids}, "status": "staying"}},
        {"$group": {"_id": "$room_id", "count": {"$sum": 1}}},
    ]).to_list(len(ids))
    count_map = {x["_id"]: int(x.get("count") or 0) for x in counts}
    for r in rooms: r["active_tenants_count"] = count_map.get(r["id"], 0)
    return rooms

@api.get("/rooms/{rid}")
async def get_room(rid: str, user: dict = Depends(get_current_user)):
    room_task = db.rooms.find_one({"id": rid}, {"_id": 0})
    count_task = db.tenants.count_documents({"room_id": rid, "status": "staying"})
    room, count = await asyncio.gather(room_task, count_task)
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    room["active_tenants_count"] = int(count or 0)
    return room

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
        day = today().isoformat()
        await db.contracts.update_one(
            {
                "room_id": rid,
                "status": "active",
                "start_date": {"$lte": day},
                "end_date": {"$gte": day},
            },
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
@api.get("/contracts/meta")
async def contracts_meta(user: dict = Depends(get_current_user)):
    """Lightweight data needed to create/filter contracts, without room tenant counts."""
    day = today().isoformat()
    props_task = db.properties.find({}, {"_id": 0, "id": 1, "name": 1, "status": 1}).sort("name", 1).to_list(1000)
    rooms_task = db.rooms.find(
        {"status": {"$ne": "inactive"}},
        {"_id": 0, "id": 1, "room_name": 1, "property_id": 1, "rent_price": 1, "invoice_issue_day": 1, "status": 1},
    ).sort([("property_id", 1), ("room_name", 1)]).to_list(10000)
    tenants_task = db.tenants.find(
        {"status": "staying"}, {"_id": 0, "id": 1, "full_name": 1, "phone": 1, "room_id": 1, "status": 1}
    ).sort("full_name", 1).to_list(10000)
    active_task = db.contracts.distinct("room_id", {
        "status": "active", "start_date": {"$lte": day}, "end_date": {"$gte": day}
    })
    properties, rooms, tenants, blocked = await asyncio.gather(props_task, rooms_task, tenants_task, active_task)
    blocked = set(blocked)
    for room in rooms:
        room["has_effective_contract"] = room.get("id") in blocked
    return {"properties": properties, "rooms": rooms, "tenants": tenants}

@api.get("/rooms/{rid}/contracts")
async def list_contracts_of_room(rid: str, user: dict = Depends(get_current_user)):
    contracts = await db.contracts.find({"room_id": rid}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [await compute_contract_status(c) for c in contracts]

@api.get("/contracts")
async def list_contracts(
    property_id: Optional[str] = None,
    status: Optional[str] = None,
    page: int = 1,
    page_size: int = 30,
    paginated: bool = False,
    user: dict = Depends(get_current_user),
):
    """Contract list with optional server-side filtering/pagination.

    Legacy callers can omit paginated and still receive an array. The Contracts
    management screen uses paginated=true to avoid loading thousands of records.
    """
    filt = {}
    if property_id and property_id != "all":
        filt["property_id"] = property_id
    day = today().isoformat()
    soon = (today() + timedelta(days=30)).isoformat()
    if status and status != "all":
        if status == "active":
            filt.update({"status": "active", "end_date": {"$gt": soon}})
        elif status == "expiring_soon":
            filt.update({"status": "active", "end_date": {"$gte": day, "$lte": soon}})
        elif status == "expired":
            filt.update({"status": "active", "end_date": {"$lt": day}})
        elif status == "terminated":
            filt["status"] = "terminated"
        else:
            raise HTTPException(400, "Trạng thái hợp đồng không hợp lệ")

    if not paginated:
        docs = await db.contracts.find(filt, {"_id": 0}).sort("created_at", -1).to_list(2000)
        return [await compute_contract_status(c) for c in docs]

    page = max(1, int(page or 1)); page_size = min(100, max(10, int(page_size or 30)))
    cursor = db.contracts.find(filt, {"_id": 0}).sort("created_at", -1).skip((page-1)*page_size).limit(page_size)
    total_task = db.contracts.count_documents(filt)
    docs_task = cursor.to_list(page_size)
    total, docs = await asyncio.gather(total_task, docs_task)

    room_ids = list({c.get("room_id") for c in docs if c.get("room_id")})
    tenant_ids = list({tid for c in docs for tid in (c.get("tenant_ids") or [])})
    rooms_task = db.rooms.find({"id": {"$in": room_ids}}, {"_id": 0, "id": 1, "room_name": 1, "property_id": 1}).to_list(len(room_ids) or 1)
    tenants_task = db.tenants.find({"id": {"$in": tenant_ids}}, {"_id": 0, "id": 1, "full_name": 1}).to_list(len(tenant_ids) or 1)
    rooms, tenants = await asyncio.gather(rooms_task, tenants_task)
    room_map = {r["id"]: r for r in rooms}; tenant_map = {t["id"]: t.get("full_name") for t in tenants}
    prop_ids = list({(room_map.get(rid) or {}).get("property_id") for rid in room_ids if (room_map.get(rid) or {}).get("property_id")})
    props = await db.properties.find({"id": {"$in": prop_ids}}, {"_id": 0, "id": 1, "name": 1}).to_list(len(prop_ids) or 1)
    prop_map = {p["id"]: p.get("name") for p in props}
    out=[]
    for c in docs:
        c = await compute_contract_status(c)
        r = room_map.get(c.get("room_id")) or {}
        c["room_name"] = r.get("room_name")
        c["property_name"] = prop_map.get(r.get("property_id"))
        c["tenant_names"] = [tenant_map.get(tid) for tid in (c.get("tenant_ids") or []) if tenant_map.get(tid)]
        out.append(c)
    total_pages = max(1, (total + page_size - 1)//page_size) if total else 1
    return {"items": out, "page": page, "page_size": page_size, "total": total, "total_pages": total_pages}

@api.post("/contracts")
async def create_contract(data: ContractIn, user: dict = Depends(get_current_user)):
    # Contract history is preserved. An old record may still have status="active"
    # even though its end_date is in the past, so only overlapping date ranges
    # are allowed to block a new contract.
    try:
        start = datetime.strptime(data.start_date, "%Y-%m-%d").date()
        end = datetime.strptime(data.end_date, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise HTTPException(400, "Ngày bắt đầu/kết thúc hợp đồng không hợp lệ")
    if end < start:
        raise HTTPException(400, "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu")

    existing = await db.contracts.find_one(
        {
            "room_id": data.room_id,
            "status": "active",
            "start_date": {"$lte": data.end_date},
            "end_date": {"$gte": data.start_date},
        },
        {"_id": 0},
    )
    if existing:
        raise HTTPException(
            400,
            f"Khoảng thời gian hợp đồng bị trùng với {existing.get('contract_code') or 'hợp đồng hiện có'} "
            f"({existing.get('start_date')} → {existing.get('end_date')}).",
        )
    code = data.contract_code or f"HD-{int(datetime.now().timestamp())}"
    room = await db.rooms.find_one({"id": data.room_id}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    contract_payload = data.model_dump()
    contract_payload["invoice_issue_day"] = int(data.invoice_issue_day or room.get("invoice_issue_day") or 1)
    contract_payload["extra_fees"] = _normalize_contract_extra_fees(data.extra_fees, data.start_date, data.end_date)
    contract_payload["property_id"] = room.get("property_id")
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
    payload["extra_fees"] = _normalize_contract_extra_fees(data.extra_fees, data.start_date, data.end_date)
    payload["property_id"] = (room or {}).get("property_id")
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
    if data.new_extra_fees is not None:
        patch["extra_fees"] = _normalize_contract_extra_fees(data.new_extra_fees, current.get("start_date"), data.new_end_date)
    await db.contracts.update_one({"id": cid}, {"$set": patch})
    await db.rooms.update_one({"id": current["room_id"]}, {"$set": {"invoice_issue_day": issue_day}})
    doc = await db.contracts.find_one({"id": cid}, {"_id": 0})
    return await compute_contract_status(doc)

@api.put("/contracts/{cid}/extra-fees")
async def update_contract_extra_fees(cid: str, data: ContractExtraFeesUpdateIn, user: dict = Depends(get_current_user)):
    contract = await db.contracts.find_one({"id": cid}, {"_id": 0})
    if not contract:
        raise HTTPException(404, "Không tìm thấy hợp đồng")
    fees = _normalize_contract_extra_fees(data.extra_fees, contract.get("start_date"), contract.get("end_date"))
    await db.contracts.update_one({"id": cid}, {"$set": {"extra_fees": fees, "updated_at": now_iso()}})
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

async def _enforce_meter_write_access(user: dict, room: dict, billing_month: str) -> dict:
    """Authorize meter creation/editing for a billing month.

    Admin/owner can write any room and any month. Managers may only write the
    billing month whose scheduled invoice date is within +/- 3 business days
    of today (Asia/Ho_Chi_Minh). The schedule follows the contract term first
    and falls back to the room invoice_issue_day.
    """
    if _is_meter_admin(user):
        return {"allowed": True, "role": "admin"}
    if user.get("role") != "manager":
        raise HTTPException(status_code=403, detail="Bạn không có quyền ghi chỉ số điện")

    contract = await contract_for_room_month(room["id"], billing_month)
    issue_day = (contract or {}).get("invoice_issue_day") or room.get("invoice_issue_day") or 1
    issue_date = _invoice_date_for_month(billing_month, int(issue_day))
    window_start = issue_date - timedelta(days=3)
    window_end = issue_date + timedelta(days=3)
    business_today = today()
    if not (window_start <= business_today <= window_end):
        raise HTTPException(
            status_code=403,
            detail=(
                f"Quản lý chỉ được ghi/sửa chỉ số cho kỳ {billing_month} từ "
                f"{window_start.isoformat()} đến {window_end.isoformat()} "
                f"(±3 ngày quanh ngày xuất HĐ {issue_date.isoformat()})."
            ),
        )
    return {
        "allowed": True,
        "role": "manager",
        "billing_month": billing_month,
        "scheduled_issue_date": issue_date.isoformat(),
        "window_start": window_start.isoformat(),
        "window_end": window_end.isoformat(),
    }



def _parse_lumi_meter_qr(payload: str) -> Optional[dict]:
    """Parse a non-secret LUMI room QR payload.

    Format: LUMI|V1|P:<property_id>|R:<room_id>
    Only internal IDs are encoded; no tenant/customer data is included.
    """
    if not payload or not payload.startswith("LUMI|V1|"):
        return None
    parts = {}
    for piece in payload.split("|")[2:]:
        if ":" in piece:
            key, value = piece.split(":", 1)
            parts[key] = value
    if not parts.get("P") or not parts.get("R"):
        return None
    return {"property_id": parts["P"], "room_id": parts["R"]}


def _extract_openai_output_text(response_json: dict) -> str:
    # Raw Responses API JSON does not need the SDK convenience `output_text`.
    if isinstance(response_json.get("output_text"), str):
        return response_json["output_text"]
    chunks = []
    for item in response_json.get("output", []) or []:
        if item.get("type") != "message":
            continue
        for content in item.get("content", []) or []:
            if content.get("type") == "output_text" and isinstance(content.get("text"), str):
                chunks.append(content["text"])
    return "".join(chunks)


def _call_openai_meter_vision(image_bytes: bytes, mime_type: str, expected_qr: str = "") -> dict:
    """Read one meter image without persisting it. Runs in a worker thread."""
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY chưa được cấu hình trên Render")

    model = os.environ.get("OPENAI_METER_MODEL", "gpt-6-luna").strip() or "gpt-6-luna"
    b64 = base64.b64encode(image_bytes).decode("ascii")
    data_url = f"data:{mime_type};base64,{b64}"
    qr_instruction = (
        f"The browser already decoded this exact LUMI QR payload: {expected_qr}. Return it unchanged. "
        if expected_qr else
        "Also read the LUMI room QR code visible next to the meter. It starts with 'LUMI|V1|'. "
        "If no readable LUMI QR is visible, return an empty qr_payload. "
    )
    prompt = (
        "You are reading an electricity meter photo for a rental-management system. "
        "Read ONLY the cumulative electricity consumption value displayed by the meter. "
        "Do not confuse it with serial numbers, voltage, current, frequency, barcode digits, QR contents, or labels. "
        "Mechanical meters may have differently colored decimal wheels; preserve the displayed numeric value. "
        + qr_instruction +
        "If the electricity reading is not clearly readable, set success=false and reading=-1. "
        "confidence must be between 0 and 1. Keep warning short. Return only the requested structured data."
    )
    schema = {
        "type": "object",
        "properties": {
            "success": {"type": "boolean"},
            "reading": {"type": "number"},
            "reading_text": {"type": "string"},
            "confidence": {"type": "number", "minimum": 0, "maximum": 1},
            "qr_payload": {"type": "string"},
            "meter_type": {"type": "string", "enum": ["digital", "mechanical", "unknown"]},
            "warning": {"type": "string"},
        },
        "required": ["success", "reading", "reading_text", "confidence", "qr_payload", "meter_type", "warning"],
        "additionalProperties": False,
    }
    body = {
        "model": model,
        "reasoning": {"effort": "none"},
        "input": [{
            "role": "user",
            "content": [
                {"type": "input_text", "text": prompt},
                {"type": "input_image", "image_url": data_url, "detail": "high"},
            ],
        }],
        "text": {
            "format": {
                "type": "json_schema",
                "name": "lumi_meter_scan",
                "strict": True,
                "schema": schema,
            }
        },
        "max_output_tokens": 250,
    }
    req = urllib.request.Request(
        "https://api.openai.com/v1/responses",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            response_json = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:1200]
        logger.error("OpenAI meter scan HTTP %s: %s", exc.code, detail)
        raise RuntimeError(f"OpenAI API trả lỗi {exc.code}") from exc
    except Exception as exc:
        logger.exception("OpenAI meter scan failed")
        raise RuntimeError("Không thể kết nối dịch vụ AI đọc công tơ") from exc

    output_text = _extract_openai_output_text(response_json)
    if not output_text:
        raise RuntimeError("AI không trả về kết quả đọc công tơ")
    try:
        return json.loads(output_text)
    except json.JSONDecodeError as exc:
        logger.error("Invalid meter scan JSON: %s", output_text[:1000])
        raise RuntimeError("Kết quả AI không đúng định dạng") from exc


@api.get("/meter-qr/{rid}.png")
async def meter_qr_png(rid: str, user: dict = Depends(get_current_user)):
    """Generate a room QR on demand. The image is not stored anywhere."""
    room = await db.rooms.find_one({"id": rid}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")
    try:
        import qrcode
    except ImportError as exc:
        raise HTTPException(500, "Thiếu thư viện tạo QR trên máy chủ") from exc
    payload = f"LUMI|V1|P:{room['property_id']}|R:{room['id']}"
    qr = qrcode.QRCode(version=None, error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=3)
    qr.add_data(payload)
    qr.make(fit=True)
    image = qr.make_image(fill_color="black", back_color="white")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    buffer.seek(0)
    safe_room = "".join(c if c.isalnum() or c in "-_" else "_" for c in room.get("room_name", "room"))
    return StreamingResponse(
        buffer,
        media_type="image/png",
        headers={"Content-Disposition": f'inline; filename="LUMI-{safe_room}-meter-qr.png"', "Cache-Control": "private, max-age=3600"},
    )


@api.post("/meter-readings/ai-read")
async def ai_read_meter(
    image: UploadFile = File(...),
    billing_month: str = Form(...),
    reading_date: Optional[str] = Form(None),
    qr_payload: Optional[str] = Form(None),
    user: dict = Depends(get_current_user),
):
    """Read one uploaded meter photo in memory and discard the bytes after the request.

    The browser tries to decode the room QR locally first. If it cannot, the vision
    model also reads the QR. No uploaded image or base64 representation is persisted.
    """
    if not billing_month or len(billing_month) != 7 or billing_month[4] != "-":
        raise HTTPException(400, "Kỳ điện không hợp lệ")
    mime = (image.content_type or "").lower()
    if mime not in {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"}:
        raise HTTPException(400, "Chỉ hỗ trợ ảnh JPEG, PNG, WEBP hoặc GIF")
    image_bytes = await image.read()
    if not image_bytes:
        raise HTTPException(400, "Ảnh rỗng")
    if len(image_bytes) > 8 * 1024 * 1024:
        raise HTTPException(413, "Ảnh sau nén vượt quá 8 MB")

    local_qr = _parse_lumi_meter_qr(qr_payload or "")
    room = None
    if local_qr:
        room = await db.rooms.find_one({"id": local_qr["room_id"]}, {"_id": 0})
        if not room or room.get("property_id") != local_qr["property_id"]:
            raise HTTPException(400, "Mã QR phòng không hợp lệ hoặc không còn tồn tại")
        await _enforce_meter_write_access(user, room, billing_month)

    try:
        ai_result = await asyncio.to_thread(_call_openai_meter_vision, image_bytes, mime, qr_payload or "")
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    finally:
        # Explicitly drop the request bytes; the application never writes them to storage.
        image_bytes = b""

    effective_qr = qr_payload or ai_result.get("qr_payload", "")
    qr_info = _parse_lumi_meter_qr(effective_qr)
    if not qr_info:
        raise HTTPException(422, "Không đọc được QR LUMI trong ảnh. Hãy chụp để QR và màn hình công tơ cùng rõ nét.")
    if room is None:
        room = await db.rooms.find_one({"id": qr_info["room_id"]}, {"_id": 0})
        if not room or room.get("property_id") != qr_info["property_id"]:
            raise HTTPException(400, "QR nhận diện không khớp với phòng đang có trên hệ thống")
        await _enforce_meter_write_access(user, room, billing_month)
    elif room.get("id") != qr_info["room_id"] or room.get("property_id") != qr_info["property_id"]:
        raise HTTPException(400, "QR do AI đọc không khớp với QR trình duyệt đã nhận diện")

    property_doc, existing, prior_rows = await asyncio.gather(
        db.properties.find_one({"id": room["property_id"]}, {"_id": 0, "name": 1}),
        db.meter_readings.find_one({"room_id": room["id"], "billing_month": billing_month}, {"_id": 0}),
        db.meter_readings.find(
            {"room_id": room["id"], "billing_month": {"$lt": billing_month}},
            {"_id": 0, "billing_month": 1, "current_reading": 1, "consumed_kwh": 1},
        ).sort("billing_month", -1).to_list(4),
    )
    previous = float(prior_rows[0].get("current_reading", 0)) if prior_rows else 0.0
    reading = float(ai_result.get("reading", -1))
    confidence = float(ai_result.get("confidence", 0) or 0)
    warnings = []
    ai_warning = (ai_result.get("warning") or "").strip()
    if ai_warning:
        warnings.append(ai_warning)
    if not ai_result.get("success") or reading < 0:
        warnings.append("AI chưa đọc chắc chắn được chỉ số. Vui lòng nhập tay hoặc chụp lại.")
    if reading >= 0 and reading < previous:
        warnings.append("Chỉ số AI đọc nhỏ hơn chỉ số cuối kỳ trước.")
    if confidence < 0.85:
        warnings.append("Độ tin cậy thấp hơn 85%; nên kiểm tra lại ảnh.")
    consumed = reading - previous if reading >= previous else None
    history_consumptions = [float(x.get("consumed_kwh") or 0) for x in prior_rows if float(x.get("consumed_kwh") or 0) > 0]
    avg_recent = sum(history_consumptions[:3]) / len(history_consumptions[:3]) if history_consumptions[:3] else 0
    if consumed is not None and avg_recent > 0 and consumed > avg_recent * 3:
        warnings.append(f"Mức tiêu thụ {consumed:g} kWh lớn hơn 3 lần trung bình gần đây ({avg_recent:.0f} kWh).")
    if existing:
        warnings.append("Phòng này đã có chỉ số điện cho kỳ đã chọn.")

    return {
        "room_id": room["id"],
        "room_name": room.get("room_name", ""),
        "property_id": room.get("property_id"),
        "property_name": (property_doc or {}).get("name", ""),
        "billing_month": billing_month,
        "reading_date": reading_date or today().isoformat(),
        "previous_reading": previous,
        "current_reading": reading if reading >= 0 else None,
        "consumed_kwh": consumed,
        "confidence": confidence,
        "meter_type": ai_result.get("meter_type", "unknown"),
        "reading_text": ai_result.get("reading_text", ""),
        "qr_payload": effective_qr,
        "qr_source": "browser" if qr_payload else "ai",
        "existing": bool(existing),
        "warnings": warnings,
        "can_save": bool(ai_result.get("success") and reading >= previous and not existing),
    }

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
    if data.room_id != rid:
        raise HTTPException(400, "Phòng trong dữ liệu không khớp với đường dẫn")
    if data.current_reading < data.previous_reading:
        raise HTTPException(400, "Chỉ số cuối kỳ phải >= chỉ số đầu kỳ")
    room = await db.rooms.find_one({"id": rid}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")

    # Permission is enforced by the API, not only by the React UI.
    await _enforce_meter_write_access(user, room, data.billing_month)

    existing = await db.meter_readings.find_one({"room_id": rid, "billing_month": data.billing_month})
    if existing:
        raise HTTPException(400, "Đã có bản ghi điện cho phòng này trong tháng")
    unit = data.unit_price if data.unit_price is not None else room.get("electricity_price_per_kwh", 3500)
    consumed = data.current_reading - data.previous_reading
    doc = {
        "id": new_id(), "created_at": now_iso(), "room_id": rid,
        "billing_month": data.billing_month,
        "reading_date": data.reading_date or today().isoformat(),
        "previous_reading": data.previous_reading,
        "current_reading": data.current_reading,
        "consumed_kwh": consumed,
        "unit_price": unit,
        "amount": consumed * unit,
        "created_by": user.get("id"),
        "created_by_email": user.get("email"),
    }
    await db.meter_readings.insert_one(doc)
    doc.pop("_id", None)
    return doc

@api.put("/meter-readings/{mid}")
async def update_meter_reading(mid: str, data: MeterReadingIn, user: dict = Depends(get_current_user)):
    if data.current_reading < data.previous_reading:
        raise HTTPException(400, "Chỉ số cuối kỳ phải >= chỉ số đầu kỳ")

    existing = await db.meter_readings.find_one({"id": mid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Không tìm thấy bản ghi điện")

    # A meter record belongs permanently to its original room/month. This also
    # prevents a manager from moving an old reading into an allowed window.
    if data.room_id != existing.get("room_id") or data.billing_month != existing.get("billing_month"):
        raise HTTPException(400, "Không thể thay đổi phòng hoặc tháng của bản ghi điện đã tạo")

    room = await db.rooms.find_one({"id": existing["room_id"]}, {"_id": 0})
    if not room:
        raise HTTPException(404, "Không tìm thấy phòng")

    await _enforce_meter_write_access(user, room, existing["billing_month"])

    unit = data.unit_price if data.unit_price is not None else room.get("electricity_price_per_kwh", 3500)
    consumed = data.current_reading - data.previous_reading
    patch = {
        **data.model_dump(exclude_none=True),
        "consumed_kwh": consumed,
        "unit_price": unit,
        "amount": consumed * unit,
        "updated_at": now_iso(),
        "updated_by": user.get("id"),
        "updated_by_email": user.get("email"),
    }
    await db.meter_readings.update_one({"id": mid}, {"$set": patch})

    # If the ending reading changes, sync the next reading only when its opening
    # reading still equals the old ending value. A manually corrected opening
    # value is never overwritten.
    old_current = existing.get("current_reading")
    if old_current is not None and data.current_reading != old_current:
        next_meter = await db.meter_readings.find_one(
            {"room_id": existing["room_id"], "billing_month": {"$gt": existing["billing_month"]}},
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
async def delete_meter_reading(mid: str, user: dict = Depends(require_meter_admin)):
    existing = await db.meter_readings.find_one({"id": mid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Không tìm thấy bản ghi điện")

    # Keep the meter chain sensible after deletion. Only adjust the next month
    # when it still references the deleted month's ending value.
    previous_meter, next_meter = await asyncio.gather(
        db.meter_readings.find_one(
            {"room_id": existing["room_id"], "billing_month": {"$lt": existing["billing_month"]}},
            sort=[("billing_month", -1)],
        ),
        db.meter_readings.find_one(
            {"room_id": existing["room_id"], "billing_month": {"$gt": existing["billing_month"]}},
            sort=[("billing_month", 1)],
        ),
    )
    await db.meter_readings.delete_one({"id": mid})

    if next_meter is not None and previous_meter is not None:
        deleted_current = existing.get("current_reading")
        next_previous = next_meter.get("previous_reading")
        if deleted_current is not None and next_previous is not None and abs(float(next_previous) - float(deleted_current)) < 1e-9:
            new_previous = float(previous_meter.get("current_reading") or 0)
            next_current = float(next_meter.get("current_reading") or 0)
            if next_current >= new_previous:
                next_consumed = next_current - new_previous
                next_unit = float(next_meter.get("unit_price") or 0)
                await db.meter_readings.update_one(
                    {"id": next_meter["id"]},
                    {"$set": {
                        "previous_reading": new_previous,
                        "consumed_kwh": next_consumed,
                        "amount": next_consumed * next_unit,
                    }},
                )

    return {"ok": True, "deleted_id": mid}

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
    """Backfill legacy payment fields efficiently and idempotently.

    Only invoices that are missing one of the new fields are loaded, then all
    changes are written in one unordered bulk operation. This keeps Render cold
    starts fast after the first migration.
    """
    missing_filter = {
        "$or": [
            {"previous_debt_amount": {"$exists": False}},
            {"current_charges_amount": {"$exists": False}},
            {"amount_paid": {"$exists": False}},
            {"outstanding_amount": {"$exists": False}},
            {"payment_history": {"$exists": False}},
        ]
    }
    invoices = await db.invoices.find(missing_filter, {"_id": 0}).to_list(10000)
    ops = []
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
        if "outstanding_amount" not in inv:
            patch["outstanding_amount"] = max(0.0, total - amount_paid)
        if "payment_history" not in inv:
            patch["payment_history"] = []
        if patch and inv.get("id"):
            ops.append(UpdateOne({"id": inv["id"]}, {"$set": patch}))
    if ops:
        await db.invoices.bulk_write(ops, ordered=False)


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
@api.get("/invoices/meta")
async def invoice_list_meta(user: dict = Depends(get_current_user)):
    """Lightweight reference data for the invoice screen.

    This avoids calling /rooms, which also calculates tenant counts for every room,
    when the invoice list only needs room/property labels.
    """
    properties_task = db.properties.find(
        {}, {"_id": 0, "id": 1, "name": 1, "address": 1, "status": 1}
    ).sort("name", 1).to_list(1000)
    rooms_task = db.rooms.find(
        {}, {"_id": 0, "id": 1, "room_name": 1, "property_id": 1, "status": 1, "invoice_issue_day": 1}
    ).sort([("property_id", 1), ("room_name", 1)]).to_list(10000)
    months_task = db.invoices.distinct("billing_month")
    properties, rooms, months = await asyncio.gather(properties_task, rooms_task, months_task)
    months = sorted([m for m in months if isinstance(m, str) and len(m) == 7], reverse=True)
    return {"properties": properties, "rooms": rooms, "months": months}


@api.get("/invoices")
async def list_invoices(
    billing_month: Optional[str] = None,
    status: Optional[str] = None,
    property_id: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
    user: dict = Depends(get_current_user),
):
    """Server-side filtered and paginated invoice list.

    The old screen downloaded thousands of complete invoice documents (including
    payment history) and filtered them in the browser. This endpoint only returns
    the requested page and leaves large detail fields for GET /invoices/{id}.
    """
    page = max(1, int(page or 1))
    page_size = min(200, max(10, int(page_size or 50)))
    filt = {}
    if billing_month and billing_month != "all":
        filt["billing_month"] = billing_month
    if status and status != "all":
        if status not in {"draft", "issued", "paid", "overdue", "cancelled"}:
            raise HTTPException(400, "Trạng thái hoá đơn không hợp lệ")
        filt["status"] = status
    if property_id and property_id != "all":
        filt["property_id"] = property_id

    projection = {
        "_id": 0,
        # These arrays can grow over time and are only needed in the detail dialog.
        "payment_history": 0,
        "applied_promotions": 0,
        "contract_extra_fees": 0,
    }
    cursor = (
        db.invoices.find(filt, projection)
        .sort([("billing_month", -1), ("created_at", -1)])
        .skip((page - 1) * page_size)
        .limit(page_size)
    )
    total_task = db.invoices.count_documents(filt)
    docs_task = cursor.to_list(page_size)
    total, docs = await asyncio.gather(total_task, docs_task)
    total_pages = max(1, (total + page_size - 1) // page_size) if total else 1
    return {
        "items": [_invoice_response(doc) for doc in docs],
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": total_pages,
    }


@api.get("/invoices/{iid}")
async def get_invoice(iid: str, user: dict = Depends(get_current_user)):
    doc = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Không tìm thấy hoá đơn")
    return _invoice_response(doc)

@api.get("/invoices-preview")
async def preview_invoice(room_id: str, billing_month: str, extra_amount: float = 0,
                         discount_amount: float = 0, user: dict = Depends(get_current_user)):
    """Fast invoice preview: parallelise independent reads and avoid duplicate schedule queries."""
    room_task = db.rooms.find_one({"id": room_id}, {"_id": 0})
    meter_task = db.meter_readings.find_one({"room_id": room_id, "billing_month": billing_month}, {"_id": 0})
    tenants_task = active_tenant_count(room_id)
    contract_task = contract_for_room_month(room_id, billing_month)
    dup_task = db.invoices.find_one({"room_id": room_id, "billing_month": billing_month, "status": {"$ne": "cancelled"}}, {"_id": 0, "id": 1})
    room, meter, tenants_count, contract, dup = await asyncio.gather(room_task, meter_task, tenants_task, contract_task, dup_task)
    if not room: raise HTTPException(404, "Không tìm thấy phòng")

    room_rent = contract.get("rent_price") if contract else room.get("rent_price", 0)
    water_price = room.get("water_price_per_person", 0)
    water_amount = tenants_count * water_price
    electricity_amount = meter["amount"] if meter else 0
    service_amount = room.get("service_fee_per_room", 0)
    subtotal = room_rent + electricity_amount + water_amount + service_amount
    contract_extra_fees, contract_extra_amount = _contract_extra_fees_for_month(contract, billing_month)
    promo_task = compute_room_promotions(room_id, billing_month, subtotal)
    debt_task = _previous_invoice_debt(room_id, billing_month)
    (auto_disc, auto_ext, applied), (previous_debt, debt_source) = await asyncio.gather(promo_task, debt_task)
    final_extra = extra_amount + auto_ext
    final_disc = discount_amount + auto_disc
    current_charges = max(0.0, subtotal + contract_extra_amount + final_extra - final_disc)
    total = current_charges + previous_debt
    schedule = _invoice_schedule_from_loaded(room, contract, billing_month)
    return {
        "invoice_issue_day": schedule["invoice_issue_day"], "scheduled_issue_date": schedule["scheduled_issue_date"],
        "default_due_date": schedule["default_due_date"], "room_rent": room_rent, "service_amount": service_amount,
        "contract_extra_fees": contract_extra_fees, "contract_extra_amount": contract_extra_amount,
        "water_price_per_person": water_price, "tenants_count": tenants_count, "water_amount": water_amount,
        "electricity_consumed_kwh": meter["consumed_kwh"] if meter else 0,
        "electricity_unit_price": meter["unit_price"] if meter else room.get("electricity_price_per_kwh", 0),
        "electricity_amount": electricity_amount, "has_meter_reading": bool(meter),
        "extra_amount": final_extra, "discount_amount": final_disc, "manual_extra": extra_amount,
        "manual_discount": discount_amount, "auto_promo_extra": auto_ext, "auto_promo_discount": auto_disc,
        "applied_promotions": applied, "current_charges_amount": current_charges,
        "previous_debt_amount": previous_debt,
        "previous_debt_invoice_id": debt_source.get("id") if debt_source and previous_debt > 0 else None,
        "previous_debt_billing_month": debt_source.get("billing_month") if debt_source and previous_debt > 0 else None,
        "total_amount": total, "has_existing_invoice": bool(dup),
    }

def _manual_invoice_discount_snapshot(data: InvoiceGenerateIn):
    """Store a per-invoice snapshot; never recalculate issued invoices from live promotions.

    The legacy discount_amount field continues to work for old API callers.
    For new clients, the field must equal the sum of the named manual items.
    """
    if not data.manual_discount_items:
        if data.discount_amount < 0:
            raise HTTPException(400, "Giảm trừ nhập tay không được âm")
        if data.discount_amount <= 0:
            return 0.0, []
        name = (data.manual_discount_name or "").strip() or "Giảm trừ nhập tay"
        return float(data.discount_amount), [{"name": name, "amount": float(data.discount_amount)}]

    items = []
    for item in data.manual_discount_items:
        amount = float(item.amount)
        if amount <= 0:
            continue
        name = (item.name or "").strip()
        if not name:
            raise HTTPException(400, "Mỗi khoản giảm trừ nhập tay phải có tên/lý do")
        items.append({"name": name, "amount": amount})
    total = sum(item["amount"] for item in items)
    if abs(total - float(data.discount_amount)) > 0.01:
        raise HTTPException(400, "Tổng giảm trừ nhập tay không khớp với từng khoản")
    return total, items


def _manual_invoice_extra_snapshot(data: InvoiceGenerateIn):
    """Validate named extra charges, retaining old clients that send only extra_amount.

    The snapshot is frozen into the invoice, so future changes to a promotion or
    input form never alter what the tenant sees for an already-created invoice.
    """
    if not math.isfinite(data.extra_amount) or data.extra_amount < 0:
        raise HTTPException(400, "Khoản thu thêm không hợp lệ")
    if len(data.manual_extra_items) > 30:
        raise HTTPException(400, "Tối đa 30 khoản thu thêm trong một hóa đơn")
    if not data.manual_extra_items:
        if data.extra_amount <= 0:
            return 0.0, []
        name = (data.manual_extra_name or "").strip() or "Thu thêm (chưa có tên chi tiết)"
        return float(data.extra_amount), [{"name": name, "amount": float(data.extra_amount)}]

    items = []
    for item in data.manual_extra_items:
        amount = float(item.amount)
        if amount <= 0:
            continue
        name = (item.name or "").strip()
        if not name:
            raise HTTPException(400, "Mỗi khoản thu thêm phải có tên/lý do")
        items.append({"name": name, "amount": amount})
    total = sum(item["amount"] for item in items)
    if abs(total - float(data.extra_amount)) > 0.01:
        raise HTTPException(400, "Tổng thu thêm không khớp với từng khoản")
    return total, items


@api.post("/invoices/generate")
async def generate_invoice(data: InvoiceGenerateIn, user: dict = Depends(get_current_user)):
    """Create a draft monthly invoice using parallel lookups and frozen fee snapshots."""
    room_task = db.rooms.find_one({"id": data.room_id}, {"_id": 0})
    dup_task = db.invoices.find_one({"room_id": data.room_id, "billing_month": data.billing_month, "status": {"$ne": "cancelled"}}, {"_id": 0, "id": 1})
    meter_task = db.meter_readings.find_one({"room_id": data.room_id, "billing_month": data.billing_month}, {"_id": 0})
    tenants_task = active_tenant_count(data.room_id)
    contract_task = contract_for_room_month(data.room_id, data.billing_month)
    room, dup, meter, tenants_count, contract = await asyncio.gather(room_task, dup_task, meter_task, tenants_task, contract_task)
    if not room: raise HTTPException(404, "Không tìm thấy phòng")
    if dup: raise HTTPException(400, "Đã có hoá đơn cho phòng trong tháng này")

    prop = await db.properties.find_one({"id": room.get("property_id")}, {"_id": 0})
    if not prop:
        raise HTTPException(404, "Nhà của phòng đã bị xóa")
    if data.invoice_profile_id:
        selected_profile = await db.invoice_profiles.find_one({"id": data.invoice_profile_id}, {"_id": 0})
        if not selected_profile:
            raise HTTPException(404, "Mẫu hoá đơn được chọn không còn tồn tại")
        pay_info = _invoice_payment_fields(selected_profile)
        selected_source = "selected_profile"
    else:
        pay_info, selected_source, _ = await _resolve_property_invoice_payment(prop, data.billing_month)
    if data.payment_info is not None:
        pay_info = _invoice_payment_fields(data.payment_info.model_dump())
        selected_source = "custom"  # Per-invoice manual override
    if not pay_info.get("invoice_title"):
        pay_info["invoice_title"] = f"HÓA ĐƠN TIỀN NHÀ {prop.get('address') or prop.get('name') or ''}"
    if not pay_info.get("invoice_logo_text"):
        pay_info["invoice_logo_text"] = "LUMI STAY"
    _validate_invoice_qr(pay_info.get("payment_qr_image", ""))
    if data.remember_payment_for_month and user.get("role") != "owner":
        raise HTTPException(403, "Chỉ Owner mới được đặt mặc định cho toàn nhà trong tháng")
    pay_snapshot = await _freeze_invoice_payment_info(pay_info)
    pay_snapshot["invoice_profile_id"] = data.invoice_profile_id or None
    pay_snapshot["source"] = selected_source

    electricity_amount = meter["amount"] if meter else 0
    water_amount = tenants_count * room.get("water_price_per_person", 0)
    service_amount = room.get("service_fee_per_room", 0)
    room_rent = contract.get("rent_price", room.get("rent_price", 0)) if contract else room.get("rent_price", 0)
    subtotal = room_rent + electricity_amount + water_amount + service_amount
    contract_extra_fees, contract_extra_amount = _contract_extra_fees_for_month(contract, data.billing_month)
    promo_task = compute_room_promotions(data.room_id, data.billing_month, subtotal)
    debt_task = _previous_invoice_debt(data.room_id, data.billing_month)
    (auto_disc, auto_ext, applied), (previous_debt, debt_source) = await asyncio.gather(promo_task, debt_task)
    manual_discount_total, manual_discount_items = _manual_invoice_discount_snapshot(data)
    manual_extra_total, manual_extra_items = _manual_invoice_extra_snapshot(data)
    final_extra = manual_extra_total + auto_ext; final_disc = manual_discount_total + auto_disc
    current_charges = max(0.0, subtotal + contract_extra_amount + final_extra - final_disc)
    total = current_charges + previous_debt
    schedule = _invoice_schedule_from_loaded(room, contract, data.billing_month)
    # Freeze the payment deadline on the draft so the user can review/print it
    # before issuance. Issuing the invoice will preserve this chosen date.
    due_date = data.due_date or schedule["default_due_date"]
    try:
        due = datetime.strptime(due_date, "%Y-%m-%d").date()
        scheduled_issue = datetime.strptime(schedule["scheduled_issue_date"], "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise HTTPException(400, "Hạn thanh toán không hợp lệ")
    if due < scheduled_issue:
        raise HTTPException(400, "Hạn thanh toán không thể trước ngày xuất hoá đơn dự kiến")

    doc = {
        "id": new_id(), "created_at": now_iso(), "room_id": data.room_id, "property_id": room.get("property_id"),
        "contract_id": contract["id"] if contract else None, "billing_month": data.billing_month,
        "payment_info_snapshot": pay_snapshot,
        "invoice_issue_day": schedule["invoice_issue_day"], "scheduled_issue_date": schedule["scheduled_issue_date"],
        "room_rent": room_rent, "electricity_amount": electricity_amount,
        "electricity_consumed_kwh": meter["consumed_kwh"] if meter else 0,
        "water_amount": water_amount, "tenants_count": tenants_count, "service_amount": service_amount,
        "contract_extra_fees": contract_extra_fees, "contract_extra_amount": contract_extra_amount,
        "extra_amount": final_extra, "discount_amount": final_disc, "manual_extra": manual_extra_total,
        "manual_extra_items": manual_extra_items,
        "manual_extra_name": manual_extra_items[0]["name"] if len(manual_extra_items) == 1 else "",
        "manual_discount": manual_discount_total,
        "manual_discount_items": manual_discount_items,
        "manual_discount_name": manual_discount_items[0]["name"] if len(manual_discount_items) == 1 else "",
        "auto_promo_extra": auto_ext, "auto_promo_discount": auto_disc,
        "applied_promotions": applied, "current_charges_amount": current_charges,
        "previous_debt_amount": previous_debt,
        "previous_debt_invoice_id": debt_source.get("id") if debt_source and previous_debt > 0 else None,
        "total_amount": total, "amount_paid": 0.0, "outstanding_amount": total, "payment_history": [],
        "status": "draft", "note": data.note, "issued_at": None, "due_date": due_date, "paid_at": None,
        "debt_carried_to_invoice_id": None, "debt_carried_amount": 0.0,
    }
    await db.invoices.insert_one(doc)
    payment_month_save_warning = None
    if data.remember_payment_for_month:
        # Explicitly configured by Owner. Other invoices for this property/month
        # pick it as the default; previously created invoices keep their snapshot.
        month_fields = _invoice_payment_fields(pay_info)
        try:
            await db.payment_overrides.update_one(
                {"property_id": prop["id"], "billing_month": data.billing_month},
                {"$set": {**month_fields, "invoice_profile_id": data.invoice_profile_id or "",
                          "full_payment_snapshot": True, "updated_at": now_iso()},
                 "$setOnInsert": {"id": new_id(), "created_at": now_iso()}},
                upsert=True,
            )
        except Exception:
            logger.exception("Invoice %s created but monthly payment preset could not be saved", doc["id"])
            payment_month_save_warning = "Hóa đơn đã tạo, nhưng chưa lưu được cấu hình dùng chung cho tháng. Kiểm tra cấu hình tháng trước khi tạo hóa đơn kế tiếp."
    response = _invoice_response(doc)
    if payment_month_save_warning:
        response["payment_month_save_warning"] = payment_month_save_warning
    return response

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
    elif inv.get("scheduled_issue_date"):
        try:
            scheduled_issue = datetime.strptime(inv["scheduled_issue_date"], "%Y-%m-%d").date()
            if due < scheduled_issue:
                raise HTTPException(400, "Hạn thu không thể trước ngày xuất hoá đơn dự kiến")
        except ValueError:
            pass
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
    """Monthly revenue, expense and profitability by property.

    Revenue is based on the current month's non-cancelled invoice line items and
    deliberately excludes debt carried from an earlier month. The three core
    operating margins are separated as requested:
      - room rent revenue - property rent expense
      - electricity revenue - total electricity expense
      - water revenue - total water expense
    All remaining invoice charges/expenses are grouped under "other" so the
    detailed breakdown still reconciles with total operating profit.
    """
    props_task = db.properties.find(
        {}, {"_id": 0, "id": 1, "name": 1, "address": 1}
    ).sort("name", 1).to_list(1000)
    invoices_task = db.invoices.find(
        {"billing_month": billing_month, "status": {"$ne": "cancelled"}},
        {
            "_id": 0, "property_id": 1, "room_id": 1,
            "room_rent": 1, "electricity_amount": 1, "water_amount": 1,
            "service_amount": 1, "extra_amount": 1, "discount_amount": 1,
            "total_amount": 1, "current_charges_amount": 1, "previous_debt_amount": 1,
            "amount_paid": 1, "outstanding_amount": 1, "status": 1,
        },
    ).to_list(20000)
    expenses_task = db.property_expenses.find(
        {"billing_month": billing_month}, {"_id": 0, "property_id": 1, "category": 1, "amount": 1}
    ).to_list(20000)
    props, invoices, expenses = await asyncio.gather(props_task, invoices_task, expenses_task)

    # Fallback map only for a legacy invoice that somehow missed property_id.
    missing_room_ids = list({inv.get("room_id") for inv in invoices if not inv.get("property_id") and inv.get("room_id")})
    legacy_room_map = {}
    if missing_room_ids:
        legacy_rooms = await db.rooms.find(
            {"id": {"$in": missing_room_ids}}, {"_id": 0, "id": 1, "property_id": 1}
        ).to_list(len(missing_room_ids))
        legacy_room_map = {r.get("id"): r.get("property_id") for r in legacy_rooms}

    invoice_stats = {}
    for inv in invoices:
        pid = inv.get("property_id") or legacy_room_map.get(inv.get("room_id"))
        if not pid:
            continue
        stat = invoice_stats.setdefault(pid, {
            "billed": 0.0, "paid": 0.0, "invoice_count": 0, "paid_count": 0,
            "rent_revenue": 0.0, "electricity_revenue": 0.0, "water_revenue": 0.0,
            "other_revenue": 0.0,
        })
        total = float(inv.get("total_amount") or 0)
        previous_debt = float(inv.get("previous_debt_amount") or 0)
        current_charges = float(
            inv.get("current_charges_amount")
            if inv.get("current_charges_amount") is not None
            else max(0.0, total - previous_debt)
        )
        rent_revenue = float(inv.get("room_rent") or 0)
        electricity_revenue = float(inv.get("electricity_amount") or 0)
        water_revenue = float(inv.get("water_amount") or 0)
        # Service fees, extras, promotions and discounts remain in the balancing bucket.
        other_revenue = current_charges - rent_revenue - electricity_revenue - water_revenue

        stat["billed"] += current_charges
        stat["paid"] += _invoice_amount_paid(inv)
        stat["invoice_count"] += 1
        stat["rent_revenue"] += rent_revenue
        stat["electricity_revenue"] += electricity_revenue
        stat["water_revenue"] += water_revenue
        stat["other_revenue"] += other_revenue
        if _invoice_outstanding(inv) <= 0.01 and inv.get("status") != "draft":
            stat["paid_count"] += 1

    expense_stats = {}
    for exp in expenses:
        pid = exp.get("property_id")
        if not pid:
            continue
        stat = expense_stats.setdefault(pid, {"total": 0.0, "count": 0, "by_category": {}})
        amount = float(exp.get("amount") or 0)
        category = exp.get("category") or "other"
        stat["total"] += amount
        stat["count"] += 1
        stat["by_category"][category] = stat["by_category"].get(category, 0.0) + amount

    rows = []
    for prop in props:
        pid = prop["id"]
        inv = invoice_stats.get(pid, {
            "billed": 0.0, "paid": 0.0, "invoice_count": 0, "paid_count": 0,
            "rent_revenue": 0.0, "electricity_revenue": 0.0, "water_revenue": 0.0,
            "other_revenue": 0.0,
        })
        exp = expense_stats.get(pid, {"total": 0.0, "count": 0, "by_category": {}})
        by_cat = exp["by_category"]
        rent_cost = float(by_cat.get("rent", 0.0))
        electricity_cost = float(by_cat.get("electricity", 0.0))
        water_cost = float(by_cat.get("water", 0.0))
        core_cost = rent_cost + electricity_cost + water_cost
        other_cost = exp["total"] - core_cost

        breakdown = {
            "rent": {
                "revenue": inv["rent_revenue"],
                "cost": rent_cost,
                "profit": inv["rent_revenue"] - rent_cost,
            },
            "electricity": {
                "revenue": inv["electricity_revenue"],
                "cost": electricity_cost,
                "profit": inv["electricity_revenue"] - electricity_cost,
            },
            "water": {
                "revenue": inv["water_revenue"],
                "cost": water_cost,
                "profit": inv["water_revenue"] - water_cost,
            },
            "other": {
                "revenue": inv["other_revenue"],
                "cost": other_cost,
                "profit": inv["other_revenue"] - other_cost,
            },
        }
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
            "expense_by_category": by_cat,
            "breakdown": breakdown,
            "operating_profit": billed - total_expense,
            "cash_profit": paid - total_expense,
        })

    def sum_breakdown(key: str, field: str) -> float:
        return sum(float(r["breakdown"][key][field]) for r in rows)

    totals_breakdown = {
        key: {
            "revenue": sum_breakdown(key, "revenue"),
            "cost": sum_breakdown(key, "cost"),
            "profit": sum_breakdown(key, "profit"),
        }
        for key in ("rent", "electricity", "water", "other")
    }
    totals = {
        "billed_revenue": sum(r["billed_revenue"] for r in rows),
        "paid_revenue": sum(r["paid_revenue"] for r in rows),
        "unpaid_revenue": sum(r["unpaid_revenue"] for r in rows),
        "total_expense": sum(r["total_expense"] for r in rows),
        "operating_profit": sum(r["operating_profit"] for r in rows),
        "cash_profit": sum(r["cash_profit"] for r in rows),
        "breakdown": totals_breakdown,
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

# ------------------- Shared invoice / bank templates -------------------
def _invoice_payment_fields(source: dict) -> dict:
    return {key: str((source or {}).get(key) or "") for key in INVOICE_PAYMENT_KEYS}


def _validate_invoice_qr(value: str) -> None:
    if not value:
        return
    valid = (value.startswith("data:image/png;base64,") or
             value.startswith("data:image/jpeg;base64,") or
             value.startswith("data:image/webp;base64,") or
             value.startswith("https://"))
    if not valid or len(value) > 2_100_000:
        raise HTTPException(400, "QR phải là ảnh PNG/JPG/WebP dưới 1,5 MB hoặc liên kết HTTPS")
    if value.startswith("data:"):
        try:
            raw = base64.b64decode(value.partition(",")[2], validate=True)
            if len(raw) > 1_500_000:
                raise ValueError("oversized")
        except Exception as exc:
            raise HTTPException(400, "Ảnh QR không hợp lệ hoặc vượt 1,5 MB") from exc


async def _freeze_invoice_payment_info(info: dict) -> dict:
    """Store a stable text snapshot, deduplicating uploaded QR images by content."""
    snapshot = _invoice_payment_fields(info)
    qr = snapshot.get("payment_qr_image", "")
    _validate_invoice_qr(qr)
    if qr.startswith("data:"):
        digest = hashlib.sha256(qr.encode("utf-8")).hexdigest()
        await db.invoice_payment_qr_assets.update_one(
            {"id": digest}, {"$setOnInsert": {"id": digest, "image": qr}}, upsert=True,
        )
        snapshot["payment_qr_image"] = ""
        snapshot["payment_qr_asset_id"] = digest
    return snapshot


async def _inflate_invoice_payment_info(snapshot: dict) -> dict:
    result = dict(snapshot)
    asset_id = snapshot.get("payment_qr_asset_id")
    if asset_id:
        asset = await db.invoice_payment_qr_assets.find_one({"id": asset_id}, {"_id": 0, "image": 1})
        result["payment_qr_image"] = (asset or {}).get("image", "")
    return result


async def _resolve_property_invoice_payment(prop: dict, billing_month: str) -> tuple:
    """Monthly override > global house profile > legacy property fields."""
    info = _invoice_payment_fields(prop)
    src, profile_id = "property", ""
    selected = prop.get("invoice_profile_id")
    if selected:
        profile = await db.invoice_profiles.find_one({"id": selected}, {"_id": 0})
        if profile:
            info.update(_invoice_payment_fields(profile))
            src, profile_id = "house_profile", selected
    ov = await db.payment_overrides.find_one(
        {"property_id": prop.get("id"), "billing_month": billing_month}, {"_id": 0}
    ) or {}
    if ov:
        if ov.get("full_payment_snapshot"):
            # Explicit monthly settings may intentionally clear a field.
            info = _invoice_payment_fields(ov)
        else:
            # Legacy monthly overrides only replaced populated fields.
            for field in INVOICE_PAYMENT_KEYS:
                if ov.get(field) is not None and ov.get(field) != "":
                    info[field] = ov[field]
        src = "monthly"
        profile_id = ov.get("invoice_profile_id") or profile_id
    if not info["invoice_title"]:
        info["invoice_title"] = f"HÓA ĐƠN TIỀN NHÀ {prop.get('address') or prop.get('name') or ''}"
    if not info["invoice_logo_text"]:
        info["invoice_logo_text"] = "LUMI STAY"
    return info, src, profile_id


@api.get("/invoice-profiles")
async def list_invoice_profiles(user: dict = Depends(get_current_user)):
    """Shared system library, excluding potentially large QR images from list view."""
    return await db.invoice_profiles.find({}, {"_id": 0, "payment_qr_image": 0}).sort("name", 1).to_list(500)


@api.get("/invoice-profiles/defaults")
async def invoice_profile_defaults(user: dict = Depends(get_current_user)):
    return await db.properties.find({}, {"_id": 0, "id": 1, "name": 1, "invoice_profile_id": 1}).sort("name", 1).to_list(1000)


@api.get("/invoice-profiles/resolved")
async def resolved_invoice_profile(property_id: str, billing_month: str, user: dict = Depends(get_current_user)):
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", billing_month):
        raise HTTPException(400, "Tháng không hợp lệ")
    prop = await db.properties.find_one({"id": property_id}, {"_id": 0})
    if not prop:
        raise HTTPException(404, "Không tìm thấy nhà")
    info, source, profile_id = await _resolve_property_invoice_payment(prop, billing_month)
    return {"info": info, "source": source, "profile_id": profile_id}


@api.get("/invoice-profiles/{profile_id}")
async def get_invoice_profile(profile_id: str, user: dict = Depends(get_current_user)):
    item = await db.invoice_profiles.find_one({"id": profile_id}, {"_id": 0})
    if not item:
        raise HTTPException(404, "Không tìm thấy mẫu hóa đơn / chuyển khoản")
    return item


@api.post("/invoice-profiles")
async def create_invoice_profile(data: SharedInvoiceProfileIn, user: dict = Depends(require_owner)):
    payload = data.model_dump()
    _validate_invoice_qr(payload["payment_qr_image"])
    payload.update({"id": new_id(), "created_at": now_iso(), "updated_at": now_iso(), "updated_by": user["id"]})
    await db.invoice_profiles.insert_one(payload)
    payload.pop("_id", None)
    return payload


@api.put("/invoice-profiles/{profile_id}")
async def edit_invoice_profile(profile_id: str, data: SharedInvoiceProfileIn, user: dict = Depends(require_owner)):
    payload = data.model_dump()
    _validate_invoice_qr(payload["payment_qr_image"])
    result = await db.invoice_profiles.update_one({"id": profile_id}, {"$set": {
        **payload, "updated_at": now_iso(), "updated_by": user["id"]
    }})
    if not result.matched_count:
        raise HTTPException(404, "Không tìm thấy mẫu")
    return await db.invoice_profiles.find_one({"id": profile_id}, {"_id": 0})


@api.delete("/invoice-profiles/{profile_id}")
async def delete_invoice_profile(profile_id: str, user: dict = Depends(require_owner)):
    # Monthly and invoice snapshots are independent of shared profiles.
    deleted = await db.invoice_profiles.delete_one({"id": profile_id})
    if not deleted.deleted_count:
        raise HTTPException(404, "Không tìm thấy mẫu")
    await db.properties.update_many({"invoice_profile_id": profile_id}, {"$set": {"invoice_profile_id": ""}})
    return {"ok": True}


@api.put("/properties/{pid}/invoice-profile-default")
async def assign_invoice_profile(pid: str, data: AssignInvoiceProfileIn, user: dict = Depends(require_owner)):
    profile_id = (data.invoice_profile_id or "").strip()
    if profile_id and not await db.invoice_profiles.find_one({"id": profile_id}, {"_id": 0, "id": 1}):
        raise HTTPException(404, "Mẫu dùng chung không tồn tại")
    updated = await db.properties.update_one({"id": pid}, {"$set": {"invoice_profile_id": profile_id}})
    if not updated.matched_count:
        raise HTTPException(404, "Không tìm thấy nhà")
    return {"ok": True, "property_id": pid, "invoice_profile_id": profile_id}


# ------------------- Payment overrides (per property per month) -------------------
@api.get("/properties/{pid}/payment-overrides")
async def list_overrides(pid: str, user: dict = Depends(get_current_user)):
    """Lightweight monthly payment override list; large QR images are loaded only on edit/print."""
    return await db.payment_overrides.find(
        {"property_id": pid},
        {"_id": 0, "id": 1, "property_id": 1, "billing_month": 1, "invoice_title": 1,
         "payment_bank_name": 1, "payment_account_number": 1, "payment_account_holder": 1,
         "payment_transfer_note": 1},
    ).sort("billing_month", -1).to_list(500)

@api.get("/properties/{pid}/payment-overrides/{month}")
async def get_override(pid: str, month: str, user: dict = Depends(get_current_user)):
    doc = await db.payment_overrides.find_one({"property_id": pid, "billing_month": month}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Không tìm thấy cấu hình thanh toán tháng")
    return doc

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
    if inv.get("payment_info_snapshot"):
        # Immutable when a shared template, property default or monthly config changes.
        frozen = await _inflate_invoice_payment_info(inv["payment_info_snapshot"])
        return {**_invoice_payment_fields(frozen), "has_override": True,
                "snapshot_source": frozen.get("source", "invoice"),
                "invoice_profile_id": frozen.get("invoice_profile_id")}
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

@api.post("/users/owners/create-two", tags=["User Administration"])
async def create_two_owner_accounts(data: CreateTwoOwnersIn, user: dict = Depends(require_owner)):
    """Provision exactly two independent Owner users. Credentials returned only once.

    This does not enable public registration and does not overwrite existing accounts.
    POST body: {"owners":[{"name":"...","email":"..."}, {"name":"...","email":"..."}]}
    """
    emails = [item.email.strip().lower() for item in data.owners]
    if len(set(emails)) != 2:
        raise HTTPException(400, "Hai tài khoản phải có email khác nhau")
    existing = await db.users.find({"email": {"$in": emails}}, {"email": 1, "_id": 0}).to_list(2)
    if existing:
        raise HTTPException(409, "Email đã được sử dụng. Không ghi đè tài khoản hiện có")
    created_at = now_iso()
    credentials = []
    docs = []
    for item, email in zip(data.owners, emails):
        password = secrets.token_urlsafe(18)
        account_id = new_id()
        docs.append({"id": account_id, "email": email, "name": item.name.strip(),
                     "role": "owner", "password_hash": hash_password(password),
                     "created_at": created_at})
        credentials.append({"id": account_id, "email": email, "name": item.name.strip(),
                            "role": "owner", "temporary_password": password})
    try:
        await db.users.insert_many(docs, ordered=True)
    except DuplicateKeyError as exc:
        raise HTTPException(409, "Có email vừa được tạo bởi yêu cầu khác; hãy kiểm tra GET /api/users") from exc
    # Never log credentials, never include them in any subsequent GET endpoint.
    return {"created": 2, "accounts": credentials,
            "notice": "Sao chép mật khẩu ngay; chỉ hiển thị một lần. Đổi mật khẩu qua POST /api/auth/change-password."}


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


TERMINAL_CONTRACT_STATUSES = {
    "terminated", "cancelled", "canceled", "liquidated", "expired", "ended", "closed"
}


def _contract_is_live_today(contract: Optional[dict], business_date: Optional[date] = None) -> bool:
    """Return True only when a contract is genuinely effective on the business date.

    This is intentionally stricter than trusting the persisted ``status`` field.
    Older records can remain ``active`` even after their end date, and some legacy
    liquidation/cancellation flows may leave a termination timestamp behind.  Such
    records are history and must never create missing-invoice reminders.
    """
    if not contract:
        return False
    business_date = business_date or today()
    status = str(contract.get("status") or "active").strip().lower()
    if status != "active" or status in TERMINAL_CONTRACT_STATUSES:
        return False
    try:
        start = datetime.strptime(str(contract.get("start_date") or ""), "%Y-%m-%d").date()
        end = datetime.strptime(str(contract.get("end_date") or ""), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return False
    if not (start <= business_date <= end):
        return False

    # Defensive support for legacy records where a terminal timestamp exists but
    # status was not updated correctly.
    for field in ("terminated_at", "cancelled_at", "canceled_at", "liquidated_at", "ended_at"):
        raw = contract.get(field)
        if not raw:
            continue
        try:
            terminal_day = datetime.fromisoformat(str(raw).replace("Z", "+00:00")).date()
        except (TypeError, ValueError):
            try:
                terminal_day = datetime.strptime(str(raw)[:10], "%Y-%m-%d").date()
            except (TypeError, ValueError):
                continue
        if terminal_day <= business_date:
            return False
    return True


def _contract_for_month_loaded(
    contracts_by_room: dict,
    room_id: str,
    billing_month: str,
    business_date: Optional[date] = None,
) -> Optional[dict]:
    """Resolve a contract for invoice-issue alerts.

    Missing-invoice alerts are only operational for the tenancy that is live
    *today*.  An expired/liquidated/cancelled contract must not keep warning about
    an old or current billing month.  Payment/debt alerts are handled separately
    from already-issued invoices and remain visible until settled.
    """
    first, last = _month_bounds(billing_month)
    business_date = business_date or today()
    for contract in contracts_by_room.get(room_id, []):
        if not _contract_is_live_today(contract, business_date):
            continue
        start = contract.get("start_date") or "9999-12-31"
        end = contract.get("end_date") or "0000-01-01"
        if start > last or end < first:
            continue
        return contract
    return None


def _room_schedule_loaded(room: dict, contract: Optional[dict], billing_month: str) -> dict:
    """Compute the billing schedule from loaded room/contract data."""
    issue_day = (contract or {}).get("invoice_issue_day") or room.get("invoice_issue_day") or 1
    issue_date = _invoice_date_for_month(billing_month, issue_day)
    if contract and contract.get("start_date", "")[:7] == billing_month:
        try:
            contract_start = datetime.strptime(contract["start_date"], "%Y-%m-%d").date()
            if contract_start > issue_date:
                issue_date = contract_start
        except (ValueError, TypeError):
            pass
    return {
        "invoice_issue_day": int(issue_day),
        "scheduled_issue_date": issue_date.isoformat(),
        "default_due_date": (issue_date + timedelta(days=5)).isoformat(),
    }

@api.get("/alerts")
async def get_alerts(user: dict = Depends(get_current_user)):
    """Fast operational alert snapshot for the dashboard.

    Important behavior:
    - Business date is Asia/Ho_Chi_Minh.
    - Missing invoice warnings are kept only through day 30 after the scheduled
      issue date. From day 31 onward they are intentionally removed from the
      dashboard so old missing invoices do not crowd out current work.
    - Data is loaded in a handful of bulk MongoDB queries instead of performing
      one query per room/invoice (the previous N+1 pattern).
    """
    today_date = today()
    current_month = today_date.strftime("%Y-%m")
    candidate_months = [current_month, _previous_billing_month(current_month)]

    # Load only the fields required by the dashboard. In particular, invoice-issue
    # reminders use only contracts that are still active *today*. Expired or
    # terminated/cancelled contracts are history and are intentionally excluded.
    today_iso = today_date.isoformat()
    current_month_last = _month_bounds(current_month)[1]
    props, rooms, contracts, issue_invoices, collection_invoices = await asyncio.gather(
        db.properties.find(
            {}, {"_id": 0, "id": 1, "name": 1, "status": 1}
        ).to_list(2000),
        db.rooms.find(
            {}, {"_id": 0, "id": 1, "property_id": 1, "room_name": 1, "status": 1, "invoice_issue_day": 1}
        ).to_list(5000),
        db.contracts.find(
            {
                "status": "active",
                "end_date": {"$gte": today_iso},
                "start_date": {"$lte": current_month_last},
            },
            {
                "_id": 0, "id": 1, "contract_code": 1, "room_id": 1,
                "tenant_ids": 1, "start_date": 1, "end_date": 1,
                "status": 1, "invoice_issue_day": 1, "created_at": 1,
                "terminated_at": 1, "cancelled_at": 1, "canceled_at": 1,
                "liquidated_at": 1, "ended_at": 1,
            },
        ).to_list(10000),
        db.invoices.find(
            {
                "billing_month": {"$in": candidate_months},
                "status": {"$in": ["draft", "issued", "paid", "overdue"]},
            },
            {"_id": 0, "id": 1, "room_id": 1, "billing_month": 1, "status": 1},
        ).to_list(10000),
        db.invoices.find(
            {
                "status": {"$in": ["issued", "overdue"]},
                "$or": [
                    {"due_date": {"$lte": today_iso}},
                    {"due_date": {"$in": [None, ""]}},
                ],
            },
            {
                "_id": 0, "id": 1, "room_id": 1, "property_id": 1,
                "billing_month": 1, "status": 1, "due_date": 1, "issued_at": 1,
                "scheduled_issue_date": 1, "total_amount": 1, "amount_paid": 1,
                "outstanding_amount": 1, "previous_debt_amount": 1,
                "current_charges_amount": 1, "debt_carried_to_invoice_id": 1,
            },
        ).to_list(10000),
    )

    prop_by_id = {p.get("id"): p for p in props}
    room_by_id = {r.get("id"): r for r in rooms}
    contracts_by_room = {}
    for contract in contracts:
        contracts_by_room.setdefault(contract.get("room_id"), []).append(contract)
    for room_contracts in contracts_by_room.values():
        room_contracts.sort(
            key=lambda c: (c.get("start_date") or "", c.get("created_at") or ""),
            reverse=True,
        )

    # ---------------- Contract expiry alerts ----------------
    # Contract records above are already restricted to active, non-expired terms.
    expiring = []
    expiring_tenant_ids = set()
    for contract in contracts:
        c2 = await compute_contract_status(dict(contract))
        if c2.get("display_status") != "expiring_soon":
            continue
        room = room_by_id.get(contract.get("room_id"))
        prop = prop_by_id.get((room or {}).get("property_id"))
        tenant_ids = list(contract.get("tenant_ids") or [])
        expiring_tenant_ids.update(tenant_ids)
        expiring.append({
            "contract_id": contract.get("id"),
            "contract_code": contract.get("contract_code"),
            "end_date": contract.get("end_date"),
            "days_remaining": c2.get("days_remaining"),
            "room_id": (room or {}).get("id"),
            "room_name": (room or {}).get("room_name", "—"),
            "property_name": (prop or {}).get("name", ""),
            "tenant_ids": tenant_ids,
        })

    tenant_by_id = {}
    if expiring_tenant_ids:
        tenant_docs = await db.tenants.find(
            {"id": {"$in": list(expiring_tenant_ids)}},
            {"_id": 0, "id": 1, "full_name": 1},
        ).to_list(len(expiring_tenant_ids))
        tenant_by_id = {t.get("id"): t for t in tenant_docs}
    for item in expiring:
        item["tenant_names"] = [
            tenant_by_id[tid].get("full_name")
            for tid in item.pop("tenant_ids", [])
            if tid in tenant_by_id
        ]
    expiring.sort(key=lambda x: x.get("days_remaining") if x.get("days_remaining") is not None else 999)

    # ---------------- Invoice issue alerts ----------------
    # One lookup table replaces two invoice queries for every room/month.
    issue_state = {}
    for inv in issue_invoices:
        key = (inv.get("room_id"), inv.get("billing_month"))
        state = issue_state.setdefault(key, {"issued": None, "draft": None})
        if inv.get("status") == "draft":
            state["draft"] = inv
        elif inv.get("status") in ("issued", "paid", "overdue"):
            state["issued"] = inv

    invoice_issue_due_today = []
    invoice_issue_overdue = []
    for room in rooms:
        if room.get("status") == "inactive":
            continue
        prop = prop_by_id.get(room.get("property_id"))
        if not prop or prop.get("status") == "inactive":
            continue

        for month in candidate_months:
            contract = _contract_for_month_loaded(contracts_by_room, room.get("id"), month, today_date)
            if not contract:
                continue
            schedule = _room_schedule_loaded(room, contract, month)
            issue_date = datetime.strptime(schedule["scheduled_issue_date"], "%Y-%m-%d").date()
            days_late = (today_date - issue_date).days
            if days_late < 0:
                continue
            # Requirement: remove missing-invoice warnings after they are >30 days overdue.
            if days_late > 30:
                continue

            state = issue_state.get((room.get("id"), month), {})
            if state.get("issued"):
                continue
            draft = state.get("draft")
            item = {
                "property_id": room.get("property_id"),
                "property_name": prop.get("name", ""),
                "room_id": room.get("id"),
                "room_name": room.get("room_name", "—"),
                "contract_id": contract.get("id"),
                "contract_status": contract.get("status"),
                "contract_start_date": contract.get("start_date"),
                "contract_end_date": contract.get("end_date"),
                "billing_month": month,
                "invoice_issue_day": schedule["invoice_issue_day"],
                "issue_date": schedule["scheduled_issue_date"],
                "default_due_date": schedule["default_due_date"],
                "days_late": max(0, days_late),
                "draft_invoice_id": draft.get("id") if draft else None,
                "has_draft": bool(draft),
            }
            if days_late == 0:
                invoice_issue_due_today.append(item)
            else:
                invoice_issue_overdue.append(item)

    issue_sort = lambda x: (x["property_name"], x["room_name"], x["billing_month"])
    invoice_issue_due_today.sort(key=issue_sort)
    invoice_issue_overdue.sort(key=lambda x: (-x["days_late"], *issue_sort(x)))

    # Final defensive filter: even if a legacy record slipped through an upstream
    # query, never return an invoice-issue alert unless its contract is live today.
    live_contract_ids = {
        c.get("id") for c in contracts if _contract_is_live_today(c, today_date)
    }
    invoice_issue_due_today = [
        item for item in invoice_issue_due_today if item.get("contract_id") in live_contract_ids
    ]
    invoice_issue_overdue = [
        item for item in invoice_issue_overdue if item.get("contract_id") in live_contract_ids
    ]

    # ---------------- Collection alerts ----------------
    # Resolve carry-forward targets with one bulk query instead of one lookup per invoice.
    carry_target_ids = {
        inv.get("debt_carried_to_invoice_id")
        for inv in collection_invoices
        if inv.get("debt_carried_to_invoice_id")
    }
    live_carry_target_ids = set()
    if carry_target_ids:
        targets = await db.invoices.find(
            {"id": {"$in": list(carry_target_ids)}, "status": {"$ne": "cancelled"}},
            {"_id": 0, "id": 1},
        ).to_list(len(carry_target_ids))
        live_carry_target_ids = {t.get("id") for t in targets}

    payment_due_today = []
    payment_overdue = []
    invoice_patches = {}

    for raw_inv in collection_invoices:
        inv = _invoice_response(raw_inv)
        outstanding = inv.get("outstanding_amount", 0)
        if outstanding <= 0.01:
            continue
        if inv.get("debt_carried_to_invoice_id") in live_carry_target_ids:
            continue

        due_date_raw = inv.get("due_date")
        if not due_date_raw and inv.get("issued_at"):
            try:
                if inv.get("scheduled_issue_date"):
                    scheduled_issue = datetime.strptime(inv["scheduled_issue_date"], "%Y-%m-%d").date()
                    due_date_raw = (scheduled_issue + timedelta(days=5)).isoformat()
                else:
                    room = room_by_id.get(inv.get("room_id"))
                    if room:
                        contract = _contract_for_month_loaded(contracts_by_room, room.get("id"), inv.get("billing_month"))
                        due_date_raw = _room_schedule_loaded(room, contract, inv.get("billing_month"))["default_due_date"]
                if due_date_raw:
                    invoice_patches.setdefault(inv.get("id"), {})["due_date"] = due_date_raw
            except (ValueError, TypeError):
                due_date_raw = None
        if not due_date_raw:
            continue

        try:
            due_date = datetime.strptime(due_date_raw, "%Y-%m-%d").date()
        except ValueError:
            continue
        if due_date > today_date:
            continue

        room = room_by_id.get(inv.get("room_id"))
        prop = prop_by_id.get((room or {}).get("property_id"))
        item = {
            "invoice_id": inv.get("id"),
            "billing_month": inv.get("billing_month"),
            "total_amount": inv.get("total_amount", 0),
            "amount_paid": inv.get("amount_paid", 0),
            "outstanding_amount": outstanding,
            "issued_at": inv.get("issued_at"),
            "due_date": due_date_raw,
            "days_overdue": max(0, (today_date - due_date).days),
            "room_id": inv.get("room_id"),
            "room_name": (room or {}).get("room_name", "—"),
            "property_name": (prop or {}).get("name", ""),
        }

        if due_date == today_date:
            if inv.get("status") == "overdue":
                invoice_patches.setdefault(inv.get("id"), {})["status"] = "issued"
            payment_due_today.append(item)
        else:
            if inv.get("status") != "overdue":
                invoice_patches.setdefault(inv.get("id"), {})["status"] = "overdue"
            payment_overdue.append(item)

    if invoice_patches:
        await db.invoices.bulk_write([
            UpdateOne({"id": iid}, {"$set": patch})
            for iid, patch in invoice_patches.items()
            if iid and patch
        ], ordered=False)

    payment_due_today.sort(key=lambda x: (x["property_name"], x["room_name"], x["billing_month"]))
    payment_overdue.sort(key=lambda x: (-x["days_overdue"], x["property_name"], x["room_name"]))

    missing_invoices = invoice_issue_due_today + invoice_issue_overdue
    return {
        "as_of_date": today_date.isoformat(),
        "timezone": "Asia/Ho_Chi_Minh",
        "issue_overdue_retention_days": 30,
        "invoice_issue_contract_policy": "live_today_only",
        "expiring_contracts": expiring,
        "invoice_issue_due_today": invoice_issue_due_today,
        "invoice_issue_overdue": invoice_issue_overdue,
        "payment_due_today": payment_due_today,
        "payment_overdue": payment_overdue,
        "missing_invoices": missing_invoices,
        "overdue_invoices": payment_overdue,
    }

# ------------------- Dashboard -------------------
@api.get("/dashboard/summary")
async def dashboard(user: dict = Depends(get_current_user)):
    # Independent reads run concurrently to minimize Atlas network latency.
    (
        props, rooms_total, rooms_occupied, rooms_available, rooms_maintenance,
        contracts, finance_invoices, tenants_staying,
    ) = await asyncio.gather(
        db.properties.count_documents({"status": "active"}),
        db.rooms.count_documents({}),
        db.rooms.count_documents({"status": "occupied"}),
        db.rooms.count_documents({"status": "available"}),
        db.rooms.count_documents({"status": "maintenance"}),
        db.contracts.find(
            {"status": "active", "end_date": {"$gte": today().isoformat()}},
            {"_id": 0, "id": 1, "status": 1, "end_date": 1},
        ).to_list(5000),
        db.invoices.find(
            {"status": {"$ne": "cancelled"}},
            {
                "_id": 0, "id": 1, "status": 1, "billing_month": 1,
                "total_amount": 1, "amount_paid": 1, "outstanding_amount": 1,
                "previous_debt_amount": 1, "current_charges_amount": 1,
                "debt_carried_to_invoice_id": 1,
            },
        ).to_list(10000),
        db.tenants.count_documents({"status": "staying"}),
    )

    expiring = 0
    for contract in contracts:
        c2 = await compute_contract_status(contract)
        if c2.get("display_status") == "expiring_soon":
            expiring += 1

    # Resolve every carry-forward target in one query instead of one query per invoice.
    carry_target_ids = {
        inv.get("debt_carried_to_invoice_id")
        for inv in finance_invoices
        if inv.get("debt_carried_to_invoice_id")
    }
    live_carry_target_ids = set()
    if carry_target_ids:
        targets = await db.invoices.find(
            {"id": {"$in": list(carry_target_ids)}, "status": {"$ne": "cancelled"}},
            {"_id": 0, "id": 1},
        ).to_list(len(carry_target_ids))
        live_carry_target_ids = {t.get("id") for t in targets}

    revenue_paid = 0.0
    revenue_unpaid = 0.0
    unpaid_count = 0
    monthly_map = {}
    for raw_inv in finance_invoices:
        inv = _invoice_response(raw_inv)
        if inv.get("status") == "draft":
            continue
        revenue_paid += inv.get("amount_paid", 0)
        active_outstanding = (
            0.0
            if inv.get("debt_carried_to_invoice_id") in live_carry_target_ids
            else inv.get("outstanding_amount", 0)
        )
        if active_outstanding > 0.01:
            revenue_unpaid += active_outstanding
            unpaid_count += 1
        month = inv.get("billing_month")
        if month:
            m = monthly_map.setdefault(month, {"total": 0.0, "paid": 0.0})
            m["total"] += inv.get(
                "current_charges_amount",
                max(0.0, inv.get("total_amount", 0) - inv.get("previous_debt_amount", 0)),
            )
            m["paid"] += inv.get("amount_paid", 0)
    monthly = [{"month": month, **vals} for month, vals in sorted(monthly_map.items())]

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

# Zalo OA integration (separate module to avoid touching existing features)
from zalo_integration import initialize as initialize_zalo, start_worker as start_zalo_worker, stop_worker as stop_zalo_worker
api.include_router(initialize_zalo(db, require_owner))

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


async def seed_extra_owners():
    """Optionally provision exactly two additional owners from Render secrets.

    Secrets are used only when creating a new account. Never silently reset an
    existing password or promote another account during startup.
    """
    for slot in (2, 3):
        prefix = f"LUMI_OWNER_{slot}_"
        email = os.environ.get(prefix + "EMAIL", "").strip().lower()
        password = os.environ.get(prefix + "PASSWORD", "")
        name = os.environ.get(prefix + "NAME", f"LUMI Owner {slot}").strip()
        if not email and not password:
            continue
        if not email or "@" not in email or len(password) < 12:
            logger.error("Invalid extra owner configuration for slot %s: require email and password of 12+ chars", slot)
            continue
        if await db.users.find_one({"email": email}):
            # Deliberately do not modify password or role of an existing user.
            continue
        try:
            await db.users.insert_one({"id": new_id(), "email": email, "name": name,
                "role": "owner", "password_hash": hash_password(password),
                "created_at": now_iso()})
            logger.info("Provisioned additional owner slot %s", slot)
        except DuplicateKeyError:
            pass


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
                "room_id": r["id"], "property_id": r.get("property_id"),
                "contract_id": next((c["id"] for c in contracts if c["room_id"] == r["id"]), None),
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
    """Set legacy room/contract billing days without N+1 database queries."""
    await db.rooms.update_many(
        {"invoice_issue_day": {"$exists": False}},
        {"$set": {"invoice_issue_day": 1}},
    )
    contracts = await db.contracts.find(
        {"invoice_issue_day": {"$exists": False}}, {"_id": 0, "id": 1, "room_id": 1}
    ).to_list(10000)
    if not contracts:
        return
    room_ids = list({c.get("room_id") for c in contracts if c.get("room_id")})
    rooms = await db.rooms.find(
        {"id": {"$in": room_ids}}, {"_id": 0, "id": 1, "invoice_issue_day": 1}
    ).to_list(len(room_ids) or 1)
    issue_day_by_room = {r.get("id"): int(r.get("invoice_issue_day") or 1) for r in rooms}
    ops = [
        UpdateOne(
            {"id": contract["id"]},
            {"$set": {"invoice_issue_day": issue_day_by_room.get(contract.get("room_id"), 1)}},
        )
        for contract in contracts
        if contract.get("id")
    ]
    if ops:
        await db.contracts.bulk_write(ops, ordered=False)


async def backfill_contract_property_ids():
    """Denormalise property_id and initialise legacy recurring-fee arrays."""
    await db.contracts.update_many({"extra_fees": {"$exists": False}}, {"$set": {"extra_fees": []}})
    legacy = await db.contracts.find(
        {"$or": [{"property_id": {"$exists": False}}, {"property_id": None}]},
        {"_id": 0, "id": 1, "room_id": 1},
    ).to_list(20000)
    if not legacy: return
    room_ids = list({x.get("room_id") for x in legacy if x.get("room_id")})
    rooms = await db.rooms.find({"id": {"$in": room_ids}}, {"_id": 0, "id": 1, "property_id": 1}).to_list(len(room_ids) or 1)
    pmap = {r.get("id"): r.get("property_id") for r in rooms}
    ops = [UpdateOne({"id": c["id"]}, {"$set": {"property_id": pmap.get(c.get("room_id"))}})
           for c in legacy if c.get("id") and pmap.get(c.get("room_id"))]
    if ops: await db.contracts.bulk_write(ops, ordered=False)

async def backfill_invoice_property_ids():
    """Denormalise property_id onto legacy invoices for fast filtering/reporting."""
    legacy = await db.invoices.find(
        {"$or": [{"property_id": {"$exists": False}}, {"property_id": None}]},
        {"_id": 0, "id": 1, "room_id": 1},
    ).to_list(20000)
    if not legacy:
        return
    room_ids = list({x.get("room_id") for x in legacy if x.get("room_id")})
    if not room_ids:
        return
    rooms = await db.rooms.find(
        {"id": {"$in": room_ids}}, {"_id": 0, "id": 1, "property_id": 1}
    ).to_list(len(room_ids))
    property_by_room = {r.get("id"): r.get("property_id") for r in rooms}
    ops = [
        UpdateOne(
            {"id": inv["id"]},
            {"$set": {"property_id": property_by_room.get(inv.get("room_id"))}},
        )
        for inv in legacy
        if inv.get("id") and property_by_room.get(inv.get("room_id"))
    ]
    if ops:
        await db.invoices.bulk_write(ops, ordered=False)
        logger.info("Backfilled property_id for %s invoices.", len(ops))


async def seed_data():
    await seed_users()
    await seed_extra_owners()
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

async def ensure_query_indexes():
    """Create query indexes once per index layout version.

    Calling create_index for every collection on every Render cold start adds
    avoidable Atlas round-trips. A small marker lets normal cold starts skip the
    work while a future index-layout change can simply bump INDEX_LAYOUT_VERSION.
    """
    INDEX_LAYOUT_VERSION = "2026-12-01-invoice-profiles-v3"
    marker = await db.meta.find_one(
        {"key": "query_indexes_version"}, {"_id": 0, "value": 1}
    )
    if marker and marker.get("value") == INDEX_LAYOUT_VERSION:
        return

    await asyncio.gather(
        db.rooms.create_index([("id", 1)]),
        db.rooms.create_index([("property_id", 1), ("status", 1)]),
        db.properties.create_index([("id", 1)]),
        db.contracts.create_index([("room_id", 1), ("status", 1), ("start_date", -1), ("end_date", 1)]),
        db.contracts.create_index([("status", 1), ("end_date", 1), ("start_date", 1)]),
        db.contracts.create_index([("property_id", 1), ("status", 1), ("end_date", 1), ("created_at", -1)]),
        db.invoices.create_index([("room_id", 1), ("billing_month", 1), ("status", 1)]),
        db.invoices.create_index([("property_id", 1), ("billing_month", -1), ("status", 1), ("created_at", -1)]),
        db.invoices.create_index([("billing_month", -1), ("status", 1), ("created_at", -1)]),
        db.invoices.create_index([("status", 1), ("due_date", 1)]),
        db.invoices.create_index([("id", 1)]),
        db.meter_readings.create_index([("room_id", 1), ("billing_month", -1)]),
        db.meter_readings.create_index([("id", 1)]),
        db.property_expenses.create_index([("property_id", 1), ("billing_month", -1), ("category", 1)]),
        db.payment_overrides.create_index([("property_id", 1), ("billing_month", -1)]),
        db.invoice_profiles.create_index([("id", 1)], unique=True),
        db.invoice_profiles.create_index([("name", 1)]),
        db.invoice_payment_qr_assets.create_index([("id", 1)], unique=True),
        db.tenants.create_index([("id", 1)]),
        db.tenants.create_index([("room_id", 1), ("status", 1)]),
    )
    await db.meta.update_one(
        {"key": "query_indexes_version"},
        {"$set": {"value": INDEX_LAYOUT_VERSION, "updated_at": now_iso()}},
        upsert=True,
    )


@app.on_event("startup")
async def startup():
    # Index creation is idempotent. Backfills only touch legacy records that still
    # miss fields, keeping subsequent Render cold starts lightweight.
    await ensure_query_indexes()
    await seed_data()
    await backfill_room_invoice_days()
    await backfill_contract_property_ids()
    await backfill_invoice_property_ids()
    await _backfill_invoice_payment_fields()
    await start_zalo_worker()

@app.on_event("shutdown")
async def shutdown():
    await stop_zalo_worker()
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

