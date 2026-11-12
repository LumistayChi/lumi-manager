"""Task-only project locations: separate from rental properties/rooms/contracts.

All project mutations through the API require Owner authorization. Zalo changes are
staged in zalo_agent.py and committed only on the owner's ĐỒNG Ý reply.
"""
import re
import secrets
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError
import zalo_internal as ops

class ProjectCreate(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    description: str = Field(default="", max_length=600)
    member_user_ids: list[str] = Field(default_factory=list, max_length=50)

class ProjectMembers(BaseModel):
    member_user_ids: list[str] = Field(default_factory=list, max_length=50)


def _normal(name):
    return ops._norm(name)


async def _validate_members(ids):
    ids = list(dict.fromkeys(str(x).strip() for x in ids if str(x).strip()))
    if not ids:
        return []
    n = await ops._db.users.count_documents({"id": {"$in": ids}, "role": "manager"})
    if n != len(ids):
        raise HTTPException(400, "Danh sách phân quyền chứa user không tồn tại hoặc không phải Manager")
    return ids


async def visible(staff, include_archived=False):
    query = {} if include_archived else {"status": "active"}
    if not ops._is_owner(staff):
        query["member_user_ids"] = staff.get("id")
    return await ops._db.zalo_task_projects.find(query, {"_id": 0}).sort("name_norm", 1).to_list(500)


async def allowed(staff, project_id):
    if not project_id:
        return False
    if ops._is_owner(staff):
        return bool(await ops._db.zalo_task_projects.find_one({"id": project_id}, {"_id": 1}))
    return bool(await ops._db.zalo_task_projects.find_one(
        {"id": project_id, "member_user_ids": staff.get("id"), "status": "active"}, {"_id": 1}))


async def match(text, staff, projects=None):
    projects = projects if projects is not None else await visible(staff)
    needle = _normal(text)
    if not needle:
        return None, "missing"
    # Accept 'nhà 110A', 'dự án 110A' as natural task-location references.
    variants = [needle]
    shorter = re.sub(r"^(?:duan|congtrinh|diadiem|nha)", "", needle)
    if shorter and shorter != needle:
        variants.append(shorter)
    for candidate in variants:
        direct = [p for p in projects if candidate in {_normal(p.get("name")), _normal(p.get("id"))}]
        if len(direct) == 1:
            return direct[0], "ok"
        if len(direct) > 1:
            return None, "ambiguous"
        # A complete initial street number ('110A') can identify a unique
        # project, but do not use arbitrary substring matches for short text.
        numbered = [p for p in projects if len(candidate) >= 3 and
                    re.match(r"^\d+[a-z]?", _normal(p.get("name"))) and
                    re.match(r"^\d+[a-z]?", _normal(p.get("name"))).group() == candidate]
        if len(numbered) == 1:
            return numbered[0], "ok"
        if len(numbered) > 1:
            return None, "ambiguous"
        weak = [p for p in projects if len(candidate) >= 5 and
                (candidate in p.get("name_norm", "") or p.get("name_norm", "") in candidate)]
        if len(weak) == 1:
            return weak[0], "ok"
        if len(weak) > 1:
            return None, "ambiguous"
    return None, "not_found"


async def create(name, created_by, description="", member_user_ids=None):
    name = re.sub(r"\s+", " ", str(name or "")).strip()
    if not 3 <= len(name) <= 120:
        raise HTTPException(400, "Tên dự án phải dài từ 3 đến 120 ký tự")
    name_norm = _normal(name)
    if len(name_norm) < 3:
        raise HTTPException(400, "Tên dự án không hợp lệ")
    # Keep rental houses and task-only project locations distinct and unambiguous.
    if await ops._db.properties.find_one({"status": {"$ne": "inactive"},
            "name_norm": name_norm}, {"_id": 1}):
        raise HTTPException(409, "Đã có tòa nhà cho thuê cùng tên")
    # Legacy rental records may not have name_norm: compare normalized names.
    houses = await ops._db.properties.find({"status": {"$ne": "inactive"}},
                                            {"_id": 0, "name": 1}).to_list(1000)
    if any(_normal(p.get("name")) == name_norm for p in houses):
        raise HTTPException(409, "Tên dự án trùng với nhà đang quản lý")
    members = await _validate_members(member_user_ids or [])
    doc = {"id": "PRJ-" + secrets.token_hex(6).upper(), "name": name,
           "name_norm": name_norm, "description": str(description or "")[:600],
           "member_user_ids": members, "status": "active",
           "created_by": created_by, "created_at": ops._now(), "updated_at": ops._now()}
    try:
        await ops._db.zalo_task_projects.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "Dự án đã tồn tại")
    doc.pop("_id", None)
    return doc


async def _list_api():
    return await ops._db.zalo_task_projects.find({}, {"_id": 0}).sort("name_norm", 1).to_list(500)


async def _create_api(data: ProjectCreate):
    return await create(data.name, "owner_api", data.description, data.member_user_ids)


async def _members_api(project_id: str, data: ProjectMembers):
    members = await _validate_members(data.member_user_ids)
    result = await ops._db.zalo_task_projects.update_one({"id": project_id, "status": "active"},
        {"$set": {"member_user_ids": members, "updated_at": ops._now()}})
    if not result.matched_count:
        raise HTTPException(404, "Không tìm thấy dự án đang hoạt động")
    return {"ok": True, "project_id": project_id, "member_user_ids": members}


async def _archive_api(project_id: str):
    result = await ops._db.zalo_task_projects.update_one({"id": project_id},
        {"$set": {"status": "archived", "updated_at": ops._now()}})
    if not result.matched_count:
        raise HTTPException(404, "Không tìm thấy dự án")
    return {"ok": True, "project_id": project_id, "status": "archived"}


async def list_for_zalo(staff):
    data = await visible(staff)
    if not data:
        return "Chưa có dự án/công trình độc lập nào được cấp quyền. Owner có thể nhắn: TẠO DỰ ÁN 110A Chu Văn An."
    lines = [f"DỰ ÁN/CÔNG TRÌNH ĐANG THEO DÕI: {len(data)}"]
    for p in data[:35]:
        lines.append(f"• {p['name']}" + (f" — {p['description'][:70]}" if p.get('description') else ""))
    return "\n".join(lines)[:1850]


def initialize(router, owner_dependency):
    deps = [Depends(owner_dependency)]
    router.add_api_route("/projects", _list_api, methods=["GET"], dependencies=deps, tags=["LUMI Projects"])
    router.add_api_route("/projects", _create_api, methods=["POST"], dependencies=deps, tags=["LUMI Projects"])
    router.add_api_route("/projects/{project_id}/members", _members_api, methods=["PATCH"], dependencies=deps, tags=["LUMI Projects"])
    router.add_api_route("/projects/{project_id}/archive", _archive_api, methods=["POST"], dependencies=deps, tags=["LUMI Projects"])


async def setup_indexes():
    await ops._db.zalo_task_projects.create_index("id", unique=True)
    await ops._db.zalo_task_projects.create_index("name_norm", unique=True)
    await ops._db.zalo_task_projects.create_index([("status", 1), ("member_user_ids", 1)])
