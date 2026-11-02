"""Owner-managed, MongoDB-backed knowledge documents for LUMI AI.

The model never receives raw database access. Every snippet is restricted to
approved knowledge and the requesting staff member's building permissions.
No external vector store is used: keep authorization local and costs predictable.
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import json
import logging
import re
import secrets
import unicodedata
import zipfile
from datetime import datetime, timezone

from docx import Document
from fastapi import Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from gridfs.errors import NoFile
from motor.motor_asyncio import AsyncIOMotorGridFSBucket
from pydantic import BaseModel, Field
from pypdf import PdfReader

log = logging.getLogger("lumi.kb")
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_DOCUMENT_CHARS = 180_000
MAX_PDF_PAGES = 120
SUPPORTED = {".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
             ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8"}
DEFAULT_CATEGORIES = ("Quy trình SOP", "Nội quy", "Chính sách", "Kỹ thuật", "Nhân sự", "Vận hành", "Khác")
STOP_WORDS = set("la va cua cho voi theo tu nhung cac co duoc khong tai nha lumi stay ve tren nay do trong can toi minh mot hai so hay nhan vien".split())
_db = None


def _utc() -> datetime:
    return datetime.now(timezone.utc)


def _fold(value: str) -> str:
    txt = unicodedata.normalize("NFKD", str(value or ""))
    return "".join(c for c in txt if not unicodedata.combining(c)).lower().replace("đ", "d")


def _terms(value: str) -> list[str]:
    return [t for t in dict.fromkeys(re.findall(r"[a-z0-9]{2,}", _fold(value))) if t not in STOP_WORDS][:90]


def _slice_text(text: str, size: int = 1150, overlap: int = 150) -> list[str]:
    """Fixed-size chunks with overlap, preferring paragraph/sentence boundaries."""
    if not text.strip():
        return []
    result = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            for separator in ("\n\n", "\n", ". ", "; "):
                cut = text.rfind(separator, start + size // 2, end)
                if cut > 0:
                    end = cut + len(separator)
                    break
        chunk = text[start:end].strip()
        if chunk:
            result.append(chunk)
        if end >= len(text):
            break
        start = max(start + 1, end - overlap)
    return result


def _safe_name(original: str) -> str:
    # Never trust browser-provided paths or HTML-embedded filenames.
    filename = str(original or "").replace("\\", "/").split("/")[-1].strip()
    return re.sub(r"[\x00-\x1f\x7f]", "", filename)[:160]


def _extract(raw: bytes, filename: str) -> str:
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in SUPPORTED:
        raise ValueError("Chỉ hỗ trợ PDF, DOCX, TXT và MD")
    if ext == ".pdf":
        if not raw.startswith(b"%PDF"):
            raise ValueError("File PDF không hợp lệ")
        reader = PdfReader(io.BytesIO(raw))
        if reader.is_encrypted:
            raise ValueError("Không hỗ trợ PDF đặt mật khẩu")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise ValueError(f"PDF có quá {MAX_PDF_PAGES} trang")
        parts = []
        for i, page in enumerate(reader.pages):
            txt = (page.extract_text() or "").strip()
            if txt:
                parts.append(f"[Trang {i + 1}]\n{txt}")
            if sum(map(len, parts)) > MAX_DOCUMENT_CHARS:
                raise ValueError("Tài liệu quá dài; hãy chia thành nhiều file")
        text = "\n\n".join(parts)
    elif ext == ".docx":
        if not zipfile.is_zipfile(io.BytesIO(raw)):
            raise ValueError("File Word không hợp lệ")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if len(archive.infolist()) > 600 or sum(x.file_size for x in archive.infolist()) > 30_000_000:
                raise ValueError("File Word quá phức tạp hoặc vượt giới hạn an toàn")
        doc = Document(io.BytesIO(raw))
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cell_text = " | ".join(cell.text.strip() for cell in row.cells)
                if cell_text.strip(" |"):
                    parts.append(cell_text)
        text = "\n".join(parts)
    else:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeError as exc:
            raise ValueError("TXT/MD phải được lưu bằng UTF-8") from exc
    text = text.replace("\x00", "").strip()
    if not text:
        raise ValueError("Không tìm được văn bản. PDF scan/ảnh cần OCR trước khi tải lên")
    if len(text) > MAX_DOCUMENT_CHARS:
        raise ValueError("Tài liệu quá dài; hãy chia thành nhiều file")
    return text


def _parse_scope(value: str) -> list[str]:
    try:
        items = json.loads(value or "[]")
    except (TypeError, ValueError) as exc:
        raise HTTPException(422, "Danh sách nhà phải là JSON array") from exc
    if not isinstance(items, list) or len(items) > 100 or any(not isinstance(p, str) for p in items):
        raise HTTPException(422, "Danh sách nhà không hợp lệ")
    return list(dict.fromkeys(items))


async def _validate_properties(ids: list[str]) -> None:
    if ids and await _db.properties.count_documents({"id": {"$in": ids}}) != len(ids):
        raise HTTPException(422, "Có nhà được chọn không tồn tại")


def _metadata(doc: dict) -> dict:
    fields = ("id", "title", "filename", "content_type", "file_size", "category", "visibility", "property_ids",
              "status", "created_at", "updated_at", "approved_at", "chunk_count", "char_count", "source_type", "version")
    return {k: doc.get(k) for k in fields}


async def _persist(title: str, category: str, visibility: str, property_ids: list[str],
                   content: str, filename: str, raw: bytes | None, uploaded_by: str) -> dict:
    doc_id = secrets.token_hex(12)
    now = _utc()
    chunks = _slice_text(content)
    doc = {"id": doc_id, "title": title, "category": category, "visibility": visibility,
           "property_ids": property_ids, "status": "draft", "created_at": now, "updated_at": now,
           "approved_at": None, "source_type": "file" if raw is not None else "note", "filename": filename,
           "content_type": SUPPORTED.get("." + filename.rsplit(".", 1)[-1].lower(), "text/plain"),
           "file_size": len(raw) if raw is not None else len(content.encode()), "sha256": hashlib.sha256(raw or content.encode()).hexdigest(),
           "uploaded_by": uploaded_by, "chunk_count": len(chunks), "char_count": len(content), "version": 1,
           "preview_text": content[:10000],
           "gridfs_id": None}
    grid = AsyncIOMotorGridFSBucket(_db, bucket_name="lumi_kb_files")
    try:
        if raw is not None:
            doc["gridfs_id"] = await grid.upload_from_stream(filename, io.BytesIO(raw), metadata={"document_id": doc_id})
        await _db.lumi_kb_documents.insert_one(doc)
        if chunks:
            await _db.lumi_kb_chunks.insert_many([
                {"document_id": doc_id, "position": i, "text": chunk,
                 "terms": _terms(f"{title} {category} {chunk}")}
                for i, chunk in enumerate(chunks)])
    except Exception:
        await _db.lumi_kb_documents.delete_one({"id": doc_id})
        await _db.lumi_kb_chunks.delete_many({"document_id": doc_id})
        if doc["gridfs_id"] is not None:
            try:
                await grid.delete(doc["gridfs_id"])
            except Exception:
                log.warning("Unable to clean orphan knowledge blob")
        raise
    return _metadata(doc)


async def _upload_handler(files: list[UploadFile], category: str, visibility: str, property_ids: str,
                          user: dict) -> dict:
    if not 1 <= len(files) <= 12:
        raise HTTPException(422, "Mỗi lần chỉ được tải từ 1 đến 12 file")
    category = category.strip()[:60]
    if not category:
        raise HTTPException(422, "Chưa chọn nhóm tài liệu")
    if visibility not in {"owner_only", "all_internal"}:
        raise HTTPException(422, "Phạm vi xem không hợp lệ")
    ids = _parse_scope(property_ids)
    await _validate_properties(ids)
    done, failed = [], []
    for file in files:
        filename = _safe_name(file.filename)
        try:
            ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
            if ext not in SUPPORTED:
                raise ValueError("Định dạng không hỗ trợ")
            pieces, byte_count = [], 0
            while chunk := await file.read(1024 * 1024):
                byte_count += len(chunk)
                if byte_count > MAX_FILE_BYTES:
                    raise ValueError("File vượt giới hạn 8 MB")
                pieces.append(chunk)
            raw = b"".join(pieces)
            try:
                content = await asyncio.to_thread(_extract, raw, filename)
            except ValueError:
                raise
            except Exception as exc:
                log.warning("Knowledge file parse failed: %s", type(exc).__name__)
                raise ValueError("Không đọc được văn bản từ file; hãy kiểm tra file hoặc chuyển sang PDF/TXT chuẩn") from exc
            record = await _persist(filename.rsplit(".", 1)[0], category, visibility, ids, content,
                                    filename, raw, user["id"])
            done.append(record)
        except (ValueError, RuntimeError, zipfile.BadZipFile) as exc:
            failed.append({"filename": filename, "error": str(exc)[:180]})
        finally:
            await file.close()
    return {"created": done, "failed": failed, "count": len(done)}


class NoteIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    content: str = Field(min_length=10, max_length=MAX_DOCUMENT_CHARS)
    category: str = Field(default="Quy trình SOP", max_length=60)
    visibility: str = Field(default="all_internal", pattern="^(all_internal|owner_only)$")
    property_ids: list[str] = Field(default_factory=list, max_length=100)


class UpdateIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    category: str = Field(min_length=1, max_length=60)
    visibility: str = Field(pattern="^(all_internal|owner_only)$")
    property_ids: list[str] = Field(default_factory=list, max_length=100)


async def _get_doc(doc_id: str, include_archived=False) -> dict:
    filt = {"id": doc_id}
    if not include_archived:
        filt["status"] = {"$ne": "archived"}
    doc = await _db.lumi_kb_documents.find_one(filt)
    if not doc:
        raise HTTPException(404, "Không tìm thấy tài liệu")
    return doc


async def _list(status: str = "all", search: str = "", limit: int = 200):
    filt = {}
    if status != "all":
        if status not in {"draft", "approved", "archived"}:
            raise HTTPException(422, "Trạng thái không hợp lệ")
        filt["status"] = status
    if search.strip():
        filt["title"] = {"$regex": re.escape(search.strip()[:80]), "$options": "i"}
    docs = await _db.lumi_kb_documents.find(filt, {"_id": 0, "gridfs_id": 0, "sha256": 0}).sort("created_at", -1).limit(min(limit, 300)).to_list(min(limit, 300))
    return {"items": docs, "total": await _db.lumi_kb_documents.count_documents(filt)}


async def _preview(doc_id: str):
    doc = await _get_doc(doc_id, include_archived=True)
    parts = await _db.lumi_kb_chunks.find({"document_id": doc_id}, {"_id": 0, "text": 1}).sort("position", 1).limit(25).to_list(25)
    # Chunk overlap is intentional, but preview should not repeat excerpts.
    return {**_metadata(doc), "preview": doc.get("preview_text") or "\n\n".join(p["text"] for p in parts)[:10000]}


async def _download(doc_id: str):
    doc = await _get_doc(doc_id, include_archived=True)
    if doc.get("gridfs_id") is None:
        raise HTTPException(404, "Ghi chú không có file gốc")
    try:
        grid = AsyncIOMotorGridFSBucket(_db, bucket_name="lumi_kb_files")
        stream = await grid.open_download_stream(doc["gridfs_id"])
        data = await stream.read()
    except NoFile as exc:
        raise HTTPException(404, "File gốc không còn") from exc
    from urllib.parse import quote
    return Response(data, media_type=doc["content_type"].split(";")[0], headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(doc["filename"]),
        "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})


async def _update(doc_id: str, payload: UpdateIn):
    doc = await _get_doc(doc_id)
    ids = list(dict.fromkeys(payload.property_ids))
    await _validate_properties(ids)
    updates = {"title": payload.title.strip(), "category": payload.category.strip(),
               "visibility": payload.visibility, "property_ids": ids, "status": "draft",
               "approved_at": None, "updated_at": _utc(), "version": doc.get("version", 1) + 1}
    if not updates["title"] or not updates["category"]:
        raise HTTPException(422, "Tiêu đề hoặc danh mục trống")
    await _db.lumi_kb_documents.update_one({"id": doc_id}, {"$set": updates})
    # Update title/category in searchable tokens too; reads always check document state.
    cursor = _db.lumi_kb_chunks.find({"document_id": doc_id}, {"_id": 1, "text": 1})
    async for chunk in cursor:
        await _db.lumi_kb_chunks.update_one({"_id": chunk["_id"]},
             {"$set": {"terms": _terms(f'{updates["title"]} {updates["category"]} {chunk["text"]}')}})
    return {"ok": True, "status": "draft", "version": updates["version"]}


async def _set_status(doc_id: str, status: str):
    doc = await _get_doc(doc_id, include_archived=True)
    if status == "approved" and doc["status"] == "archived":
        raise HTTPException(409, "Khôi phục tài liệu về bản nháp trước khi phê duyệt")
    if status == "draft" and doc["status"] != "archived":
        raise HTTPException(409, "Chỉ tài liệu lưu trữ mới cần khôi phục")
    updates = {"status": status, "updated_at": _utc(),
               "approved_at": _utc() if status == "approved" else None}
    await _db.lumi_kb_documents.update_one({"id": doc_id}, {"$set": updates})
    return {"ok": True, "status": status}


async def _delete(doc_id: str):
    doc = await _get_doc(doc_id, include_archived=True)
    # Reject retrieval immediately before deleting the blob/chunks.
    await _db.lumi_kb_documents.update_one({"id": doc_id}, {"$set": {"status": "archived"}})
    await _db.lumi_kb_chunks.delete_many({"document_id": doc_id})
    if doc.get("gridfs_id") is not None:
        try:
            await AsyncIOMotorGridFSBucket(_db, bucket_name="lumi_kb_files").delete(doc["gridfs_id"])
        except NoFile:
            pass
    await _db.lumi_kb_documents.delete_one({"id": doc_id})
    return {"ok": True}


def _can_read(doc: dict, staff: dict, allowed_ids: set[str]) -> bool:
    if doc.get("status") != "approved":
        return False
    owner = staff.get("role") == "owner"
    if doc.get("visibility") == "owner_only" and not owner:
        return False
    targets = set(doc.get("property_ids") or [])
    return owner or not targets or bool(targets & allowed_ids)


async def search_approved(staff: dict, query: str, limit: int = 4) -> str:
    """Retrieve snippets without consulting OpenAI or leaking unapproved/private docs."""
    words = _terms(query)
    if not words:
        return ""
    # Query candidates using multikey index, then verify each document's status
    # and access in Python. Never send unchecked content to the model.
    chunks = await _db.lumi_kb_chunks.find({"terms": {"$in": words}},
         {"_id": 0, "document_id": 1, "text": 1, "position": 1, "terms": 1}).limit(400).to_list(400)
    if not chunks:
        return ""
    permitted = set()
    if staff.get("role") != "owner":
        import zalo_internal as ops
        permitted = {p["id"] for p in await ops._properties(staff)}
    doc_ids = list(dict.fromkeys(c["document_id"] for c in chunks))
    docs = await _db.lumi_kb_documents.find({"id": {"$in": doc_ids}, "status": "approved"},
        {"_id": 0, "id": 1, "title": 1, "category": 1, "visibility": 1, "property_ids": 1, "status": 1}).to_list(len(doc_ids))
    by_id = {d["id"]: d for d in docs if _can_read(d, staff, permitted)}
    candidates = []
    q = set(words)
    for chunk in chunks:
        doc = by_id.get(chunk["document_id"])
        if not doc:
            continue
        matches = q & set(chunk.get("terms") or [])
        if not matches:
            continue
        title_matches = q & set(_terms(f'{doc["title"]} {doc["category"]}'))
        rank = len(matches) + len(title_matches) * 2
        candidates.append((rank, doc, chunk))
    candidates.sort(key=lambda x: (-x[0], x[1]["title"], x[2]["position"]))
    selected = []
    used = set()
    for _, doc, chunk in candidates:
        key = (doc["id"], chunk["position"])
        if key in used:
            continue
        used.add(key)
        selected.append(f'[LUMI KB | {doc["category"]} | {doc["title"]}]\n{chunk["text"][:1050]}')
        if len(selected) >= limit:
            break
    return "\n\n".join(selected)[:4800]


def initialize(router, owner_dependency, db):
    """Mounted under /api/zalo/knowledge; all management endpoints Owner-only."""
    global _db
    _db = db
    deps = [Depends(owner_dependency)]

    async def upload(files: list[UploadFile] = File(...), category: str = Form("Quy trình SOP"),
                     visibility: str = Form("all_internal"), property_ids: str = Form("[]"),
                     user: dict = Depends(owner_dependency)):
        return await _upload_handler(files, category, visibility, property_ids, user)

    async def create_note(payload: NoteIn, user: dict = Depends(owner_dependency)):
        if not payload.title.strip() or not payload.category.strip() or len(payload.content.strip()) < 10:
            raise HTTPException(422, "Tiêu đề hoặc nội dung ghi chú không hợp lệ")
        await _validate_properties(list(dict.fromkeys(payload.property_ids)))
        return await _persist(payload.title.strip(), payload.category.strip(), payload.visibility,
                              list(dict.fromkeys(payload.property_ids)), payload.content.strip(), "ghi-chu.md", None, user["id"])

    async def list_docs(status: str = "all", search: str = ""):
        return await _list(status, search)

    async def search(q: str = Query(..., min_length=2, max_length=300),
                     user: dict = Depends(owner_dependency)):
        return {"query": q, "result": await search_approved({**user, "role": "owner"}, q)}

    router.add_api_route("/knowledge/documents", list_docs, methods=["GET"], dependencies=deps, tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/upload", upload, methods=["POST"], tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/notes", create_note, methods=["POST"], tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/search", search, methods=["GET"], tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/{doc_id}", _preview, methods=["GET"], dependencies=deps, tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/{doc_id}/download", _download, methods=["GET"], dependencies=deps, tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/{doc_id}", _update, methods=["PATCH"], dependencies=deps, tags=["LUMI Knowledge"])

    async def approve(doc_id: str): return await _set_status(doc_id, "approved")
    async def archive(doc_id: str): return await _set_status(doc_id, "archived")
    async def restore(doc_id: str): return await _set_status(doc_id, "draft")
    router.add_api_route("/knowledge/documents/{doc_id}/approve", approve, methods=["POST"], dependencies=deps, tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/{doc_id}/archive", archive, methods=["POST"], dependencies=deps, tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/{doc_id}/restore", restore, methods=["POST"], dependencies=deps, tags=["LUMI Knowledge"])
    router.add_api_route("/knowledge/documents/{doc_id}", _delete, methods=["DELETE"], dependencies=deps, tags=["LUMI Knowledge"])


async def setup_indexes(db):
    await db.lumi_kb_documents.create_index("id", unique=True)
    await db.lumi_kb_documents.create_index([("status", 1), ("created_at", -1)])
    await db.lumi_kb_chunks.create_index([("document_id", 1), ("position", 1)])
    await db.lumi_kb_chunks.create_index("terms")
