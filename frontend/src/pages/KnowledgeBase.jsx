import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { api, formatApiError } from "../lib/api";
import { BookOpen, UploadCloud, FileText, Search, CheckCircle2, Archive, RotateCcw, Download,
  Trash2, Plus, X, Eye, ShieldCheck, AlertTriangle, RefreshCw, Lock,
  Pencil, Loader2 } from "lucide-react";

const CATEGORIES = ["Quy trình SOP", "Nội quy", "Chính sách", "Kỹ thuật", "Nhân sự", "Vận hành", "Khác"];
const STATUS = {
  draft: { text: "Chờ duyệt", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  approved: { text: "Đang áp dụng", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  archived: { text: "Ngừng áp dụng", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};
const emptyMeta = { title: "", category: CATEGORIES[0], visibility: "all_internal", property_ids: [] };
const fmtSize = (n) => (n || 0) < 1024 ? `${n || 0} B` : (n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const errText = (e) => formatApiError(e?.response?.data?.detail || e?.message);

function HouseSelector({ houses, selected, setSelected }) {
  return <div>
    <div className="text-sm font-semibold text-slate-700 mb-2">Phạm vi áp dụng theo nhà</div>
    <div className="text-xs text-slate-500 mb-2">Không chọn nhà nào = áp dụng chung cho tất cả nhà được cấp quyền.</div>
    <div className="border border-slate-200 rounded-xl p-3 max-h-36 overflow-y-auto space-y-2 bg-slate-50">
      {houses.length === 0 && <div className="text-xs text-slate-500">Không có nhà để chọn.</div>}
      {houses.map((h) => <label key={h.id} className="flex items-center gap-2 text-sm cursor-pointer">
        <input type="checkbox" className="accent-teal-600" checked={selected.includes(h.id)}
          onChange={(e) => setSelected(e.target.checked ? [...selected, h.id] : selected.filter((v) => v !== h.id))} />
        <span>{h.name}</span>
      </label>)}
    </div>
  </div>;
}

function AccessForm({ meta, setMeta, houses }) {
  const update = (key, value) => setMeta((m) => ({ ...m, [key]: value }));
  return <div className="space-y-3">
    <label className="block text-sm font-semibold text-slate-700">Nhóm kiến thức
      <select value={meta.category} onChange={(e) => update("category", e.target.value)}
        className="block mt-1 w-full rounded-lg border border-slate-200 p-2.5 bg-white font-normal text-sm">
        {CATEGORIES.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
    </label>
    <label className="block text-sm font-semibold text-slate-700">Ai được phép xem?
      <select value={meta.visibility} onChange={(e) => update("visibility", e.target.value)}
        className="block mt-1 w-full rounded-lg border border-slate-200 p-2.5 bg-white font-normal text-sm">
        <option value="all_internal">Tất cả nhân viên đã liên kết Zalo (theo nhà phụ trách)</option>
        <option value="owner_only">Chỉ Owner</option>
      </select>
    </label>
    <HouseSelector houses={houses} selected={meta.property_ids} setSelected={(v) => update("property_ids", v)} />
  </div>;
}

export default function KnowledgeBase() {
  const { user } = useAuth();
  const fileInput = useRef();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [houses, setHouses] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [tab, setTab] = useState("upload");
  const [uploadFiles, setUploadFiles] = useState([]);
  const [meta, setMeta] = useState({ ...emptyMeta });
  const [noteTitle, setNoteTitle] = useState("");
  const [noteText, setNoteText] = useState("");
  const [current, setCurrent] = useState(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [editMeta, setEditMeta] = useState(null);
  const [testQuery, setTestQuery] = useState("");
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);
  const isOwner = user?.role === "owner";

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/zalo/knowledge/documents", { params: { status, search } });
      setItems(data.items || []); setTotal(data.total || 0);
    } catch (e) { toast.error(errText(e)); }
    finally { setLoading(false); }
  }, [status, search]);
  useEffect(() => { if (isOwner) load(); }, [load, isOwner]);
  useEffect(() => {
    if (isOwner) api.get("/properties").then(({ data }) => setHouses(Array.isArray(data) ? data : []))
      .catch(() => toast.error("Không tải được danh sách nhà"));
  }, [isOwner]);

  const summary = useMemo(() => ({ approved: items.filter((d) => d.status === "approved").length,
    drafts: items.filter((d) => d.status === "draft").length }), [items]);
  const reload = async () => { setLoading(true); await load(); };
  const resetForm = () => { setUploadFiles([]); setMeta({ ...emptyMeta }); setNoteTitle(""); setNoteText(""); if (fileInput.current) fileInput.current.value = ""; };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (tab === "upload") {
        if (!uploadFiles.length) { toast.error("Chọn ít nhất một file trước"); return; }
        if (uploadFiles.length > 12) { toast.error("Tối đa 12 file mỗi lần"); return; }
        if (uploadFiles.some((f) => f.size > 8 * 1024 * 1024)) { toast.error("Mỗi file tối đa 8 MB"); return; }
        const body = new FormData();
        uploadFiles.forEach((file) => body.append("files", file));
        body.append("category", meta.category); body.append("visibility", meta.visibility);
        body.append("property_ids", JSON.stringify(meta.property_ids));
        const { data } = await api.post("/zalo/knowledge/documents/upload", body);
        if (data.count) toast.success(`Đã nhập ${data.count} tài liệu ở trạng thái chờ duyệt`);
        (data.failed || []).forEach((f) => toast.error(`${f.filename}: ${f.error}`));
      } else {
        if (!noteTitle.trim() || noteText.trim().length < 10) { toast.error("Nhập tiêu đề và nội dung ít nhất 10 ký tự"); return; }
        await api.post("/zalo/knowledge/notes", { title: noteTitle.trim(), content: noteText.trim(), ...meta });
        toast.success("Đã lưu ghi chú chờ duyệt");
      }
      resetForm(); await reload();
    } catch (err) { toast.error(errText(err)); }
    finally { setBusy(false); }
  };

  const action = async (id, type) => {
    if (busy) return;
    const label = type === "approve" ? "phê duyệt tài liệu này để bot sử dụng" :
      type === "archive" ? "ngừng áp dụng tài liệu này" : type === "restore" ? "khôi phục bản nháp" : "xóa vĩnh viễn file và nội dung đã trích xuất";
    if (!window.confirm(`Bạn chắc chắn muốn ${label}?`)) return;
    setBusy(true);
    try {
      if (type === "delete") await api.delete(`/zalo/knowledge/documents/${id}`);
      else await api.post(`/zalo/knowledge/documents/${id}/${type}`);
      toast.success("Đã cập nhật tài liệu"); setCurrent(null); await reload();
    } catch (err) { toast.error(errText(err)); }
    finally { setBusy(false); }
  };

  const openPreview = async (doc) => {
    setCurrent(null); setPreviewBusy(true); setEditMeta(null);
    try { const { data } = await api.get(`/zalo/knowledge/documents/${doc.id}`); setCurrent(data); }
    catch (err) { toast.error(errText(err)); }
    finally { setPreviewBusy(false); }
  };
  const download = async (doc) => {
    try {
      const { data } = await api.get(`/zalo/knowledge/documents/${doc.id}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(data); const link = document.createElement("a"); link.href = url;
      link.download = doc.filename || "tai-lieu"; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) { toast.error("Không thể tải file gốc. " + errText(err)); }
  };
  const saveMeta = async () => {
    if (!current || !editMeta) return;
    setBusy(true);
    try {
      await api.patch(`/zalo/knowledge/documents/${current.id}`, editMeta);
      toast.success("Đã lưu thay đổi. Cần phê duyệt lại để bot sử dụng.");
      setCurrent(null); setEditMeta(null); await reload();
    } catch (err) { toast.error(errText(err)); }
    finally { setBusy(false); }
  };
  const searchKnowledge = async (e) => {
    e.preventDefault(); if (!testQuery.trim()) return;
    setTesting(true); setTestResult(null);
    try { const { data } = await api.get("/zalo/knowledge/search", { params: { q: testQuery } });
      setTestResult(data.result || "Chưa tìm thấy đoạn phù hợp trong các tài liệu đã phê duyệt."); }
    catch (e) { toast.error(errText(e)); }
    finally { setTesting(false); }
  };

  if (!isOwner) return <div className="max-w-xl mx-auto p-8 bg-white rounded-2xl border border-slate-200 text-center">
    <Lock className="h-8 w-8 text-slate-400 mx-auto mb-3"/><h2 className="font-bold text-lg">Chỉ Owner được quản lý Knowledge Base</h2>
    <p className="text-sm text-slate-500 mt-2">Nhân viên vẫn có thể hỏi AI về kiến thức đã được phê duyệt theo quyền của mình.</p></div>;

  return <div className="space-y-6" data-testid="knowledge-base-page">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <div className="flex items-center gap-2 mb-1"><span className="bg-teal-50 text-teal-700 text-xs font-bold px-2.5 py-1 rounded-full">LUMI AI</span><span className="text-xs text-slate-400">Owner Console</span></div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Kho kiến thức AI</h1>
        <p className="text-sm text-slate-500 mt-1">Đưa tài liệu nội bộ vào LUMI AI, duyệt trước khi bot sử dụng trên Zalo OA.</p>
      </div>
      <button type="button" onClick={reload} className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-white text-sm text-slate-700 hover:bg-slate-50"><RefreshCw size={16}/>Làm mới</button>
    </div>

    <div className="grid sm:grid-cols-3 gap-3">
      <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-sm text-slate-500">Tài liệu trong bộ lọc</div><div className="text-2xl font-bold mt-1">{total}</div></div>
      <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-sm text-slate-500">Đang áp dụng</div><div className="text-2xl font-bold text-emerald-700 mt-1">{summary.approved}</div></div>
      <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-sm text-slate-500">Chờ duyệt</div><div className="text-2xl font-bold text-amber-700 mt-1">{summary.drafts}</div></div>
    </div>

    <div className="grid xl:grid-cols-[410px_minmax(0,1fr)] gap-5 items-start">
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100"><h2 className="font-bold text-slate-900 flex items-center gap-2"><UploadCloud size={18} className="text-teal-600"/>Thêm kiến thức</h2>
          <p className="text-xs text-slate-500 mt-1">Mọi tài liệu mới đều chờ Owner phê duyệt.</p></div>
        <div className="grid grid-cols-2 p-2 bg-slate-50 gap-2 text-sm">
          <button onClick={() => setTab("upload")} className={`rounded-lg px-3 py-2 font-semibold ${tab === "upload" ? "bg-white shadow-sm text-teal-700" : "text-slate-500"}`}>Tải file</button>
          <button onClick={() => setTab("note")} className={`rounded-lg px-3 py-2 font-semibold ${tab === "note" ? "bg-white shadow-sm text-teal-700" : "text-slate-500"}`}>Ghi chú văn bản</button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4">
          {tab === "upload" ? <div>
            <label className="flex flex-col items-center text-center gap-2 p-6 border-2 border-dashed border-teal-200 rounded-xl bg-teal-50/40 cursor-pointer hover:bg-teal-50">
              <UploadCloud className="text-teal-700" size={28}/><span className="font-semibold text-sm text-slate-700">Nhấn để chọn tài liệu</span>
              <span className="text-xs text-slate-500">PDF, DOCX, TXT, MD · tối đa 8 MB/file · 12 file/lần</span>
              <input ref={fileInput} type="file" className="sr-only" accept=".pdf,.docx,.txt,.md" multiple
                onChange={(e) => setUploadFiles(Array.from(e.target.files || []))}/>
            </label>
            {uploadFiles.length > 0 && <div className="mt-2 rounded-lg bg-slate-50 p-3 space-y-1">
              <div className="flex justify-between items-center text-xs font-semibold text-slate-600"><span>{uploadFiles.length} file đã chọn</span>
                <button type="button" onClick={() => {setUploadFiles([]); if(fileInput.current) fileInput.current.value=""; }} className="text-rose-600">Bỏ chọn</button></div>
              {uploadFiles.map((f, idx) => <div key={`${f.name}-${idx}`} className="flex gap-2 items-start text-xs text-slate-600"><FileText size={13} className="shrink-0 mt-0.5"/><span className="break-all flex-1">{f.name}</span><span className="shrink-0">{fmtSize(f.size)}</span></div>)}
            </div>}
          </div> : <div className="space-y-3">
            <label className="block text-sm font-semibold">Tiêu đề ghi chú<input required maxLength={160} value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Ví dụ: Quy trình nhận bàn giao phòng" className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal"/></label>
            <label className="block text-sm font-semibold">Nội dung<textarea required minLength={10} value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={7} placeholder="Dán quy định, hướng dẫn, nguyên tắc cần AI áp dụng..." className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal resize-y"/></label>
          </div>}
          <AccessForm meta={meta} setMeta={setMeta} houses={houses}/>
          <button disabled={busy} type="submit" className="w-full bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl px-4 py-3 font-semibold text-sm flex justify-center gap-2 items-center">
            {busy ? <Loader2 className="animate-spin" size={17}/> : <Plus size={17}/>} {busy ? "Đang xử lý..." : tab === "upload" ? "Tải lên và chờ duyệt" : "Lưu ghi chú chờ duyệt"}
          </button>
          <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3"><AlertTriangle size={13} className="inline mr-1"/>Không tải lên CCCD, mật khẩu, tài khoản ngân hàng hoặc tài liệu khách thuê nhạy cảm. PDF scan chỉ có ảnh cần OCR trước.</p>
        </form>
      </section>

      <section className="space-y-4 min-w-0">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[190px]"><Search size={16} className="absolute left-3 top-2.5 text-slate-400"/>
              <input aria-label="Tìm tài liệu" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm theo tên tài liệu..." className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm"/></div>
            <select aria-label="Lọc trạng thái" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 p-2 bg-white text-sm">
              <option value="all">Tất cả trạng thái</option><option value="draft">Chờ duyệt</option><option value="approved">Đang áp dụng</option><option value="archived">Ngừng áp dụng</option>
            </select>
          </div>
          {loading ? <div className="py-12 text-center text-slate-500 text-sm">Đang tải kiến thức...</div> : items.length === 0 ?
            <div className="py-14 text-center text-slate-500 text-sm"><BookOpen size={32} className="mx-auto mb-2 text-slate-300"/>Chưa có tài liệu nào phù hợp bộ lọc.</div> :
            <div className="divide-y divide-slate-100">{items.map((doc) => <div key={doc.id} className="p-4 sm:p-5 hover:bg-slate-50/60">
              <div className="flex flex-wrap gap-3 items-start justify-between">
                <div className="flex gap-3 min-w-0 flex-1"><div className="rounded-lg bg-teal-50 p-2 h-fit text-teal-700"><FileText size={18}/></div>
                  <div className="min-w-0 flex-1"><div className="font-semibold text-sm text-slate-900 break-words">{doc.title}</div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-2 gap-y-1"><span>{doc.category}</span><span>·</span><span>{doc.source_type === "note" ? "Ghi chú" : fmtSize(doc.file_size)}</span>
                      <span>·</span><span>{doc.property_ids?.length ? `${doc.property_ids.length} nhà` : "Toàn bộ nhà"}</span>
                      {doc.visibility === "owner_only" && <span className="text-violet-700 flex items-center gap-1"><Lock size={11}/>Owner</span>}
                    </div>
                  </div></div>
                <span className={`inline-flex items-center px-2 py-1 text-[11px] font-bold rounded-full border ${STATUS[doc.status]?.cls || ""}`}>{STATUS[doc.status]?.text || doc.status}</span>
              </div>
              <div className="flex flex-wrap gap-2 mt-3 pl-0 sm:pl-11">
                <button type="button" className="text-xs border rounded-lg px-2.5 py-1.5 flex items-center gap-1 hover:bg-white" onClick={() => openPreview(doc)}><Eye size={13}/> Xem & sửa</button>
                {doc.source_type === "file" && <button type="button" className="text-xs border rounded-lg px-2.5 py-1.5 flex items-center gap-1 hover:bg-white" onClick={() => download(doc)}><Download size={13}/> File gốc</button>}
                {doc.status === "draft" && <button disabled={busy} type="button" className="text-xs rounded-lg px-2.5 py-1.5 bg-emerald-50 text-emerald-700 flex items-center gap-1 hover:bg-emerald-100" onClick={() => action(doc.id, "approve")}><CheckCircle2 size={13}/> Phê duyệt</button>}
                {doc.status !== "archived" && <button disabled={busy} type="button" className="text-xs rounded-lg px-2.5 py-1.5 text-slate-600 flex items-center gap-1 hover:bg-slate-100" onClick={() => action(doc.id, "archive")}><Archive size={13}/> Ngừng áp dụng</button>}
                {doc.status === "archived" && <button disabled={busy} type="button" className="text-xs rounded-lg px-2.5 py-1.5 text-slate-600 flex items-center gap-1 hover:bg-slate-100" onClick={() => action(doc.id, "restore")}><RotateCcw size={13}/> Khôi phục</button>}
                <button disabled={busy} type="button" className="text-xs rounded-lg px-2.5 py-1.5 text-rose-600 flex items-center gap-1 hover:bg-rose-50" onClick={() => action(doc.id, "delete")}><Trash2 size={13}/> Xóa</button>
              </div>
            </div>)}</div>}
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2"><ShieldCheck size={18} className="text-teal-700"/>Kiểm tra AI sẽ tìm được gì?</h3>
          <p className="text-xs text-slate-500">Thử tìm trong tài liệu đã phê duyệt theo quyền Owner. Không gọi OpenAI hay Web Search.</p>
          <form onSubmit={searchKnowledge} className="flex gap-2"><input aria-label="Câu hỏi thử" value={testQuery} onChange={(e) => setTestQuery(e.target.value)} placeholder="Ví dụ: Ai chịu chi phí sửa máy lạnh?" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"/>
            <button disabled={testing || !testQuery.trim()} className="bg-slate-900 text-white rounded-lg px-3 text-sm font-semibold disabled:opacity-50">{testing ? "Đang tìm..." : "Thử tìm"}</button></form>
          {testResult !== null && <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-xs whitespace-pre-wrap break-words max-h-64 overflow-y-auto text-slate-700">{testResult}</div>}
        </div>
      </section>
    </div>

    {(previewBusy || current) && <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4" onClick={() => {setCurrent(null);setEditMeta(null);}}>
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b px-5 py-4 flex justify-between gap-3"><div><h2 className="font-bold text-lg">{current?.title || "Đang tải..."}</h2><div className="text-xs text-slate-500 mt-1">{current?.filename} · {STATUS[current?.status]?.text}</div></div>
          <button type="button" onClick={() => {setCurrent(null);setEditMeta(null);}} className="p-1 self-start rounded-md hover:bg-slate-100"><X size={20}/></button></div>
        {previewBusy ? <div className="p-10 text-center text-sm">Đang tải...</div> : <div className="p-5 overflow-y-auto space-y-4">
          {!editMeta ? <>
            <div className="flex flex-wrap gap-2 text-xs"><span className="px-2.5 py-1 rounded bg-slate-100">{current.category}</span>
              <span className="px-2.5 py-1 rounded bg-slate-100">{current.visibility === "owner_only" ? "Chỉ Owner" : "Nội bộ"}</span>
              <span className="px-2.5 py-1 rounded bg-slate-100">{current.property_ids?.length ? `${current.property_ids.length} nhà` : "Tất cả nhà"}</span>
              <span className="px-2.5 py-1 rounded bg-slate-100">{(current.char_count || 0).toLocaleString("vi-VN")} ký tự</span></div>
            <div className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3">Nội dung hiển thị là bản trích xuất, giới hạn 10.000 ký tự. Chỉ tài liệu đã duyệt mới được AI dùng.</div>
            <pre className="text-sm leading-6 text-slate-700 whitespace-pre-wrap font-sans break-words bg-slate-50 rounded-xl p-4 border max-h-96 overflow-y-auto">{current.preview}</pre>
            {current.status !== "archived" && <button type="button" onClick={() => setEditMeta({ title: current.title, category: current.category, visibility: current.visibility, property_ids: current.property_ids || [] })}
              className="flex items-center gap-2 text-sm border rounded-lg px-3 py-2"><Pencil size={15}/> Sửa tiêu đề và quyền xem</button>}
          </> : <div className="space-y-3"><label className="block text-sm font-semibold">Tiêu đề<input value={editMeta.title} maxLength={160} onChange={(e) => setEditMeta({...editMeta,title:e.target.value})} className="mt-1 block w-full rounded-lg border p-2.5 font-normal"/></label>
            <AccessForm meta={editMeta} setMeta={setEditMeta} houses={houses}/>
            <div className="flex gap-2"><button disabled={busy} onClick={saveMeta} type="button" className="px-4 py-2 text-sm rounded-lg bg-teal-700 text-white font-semibold">Lưu (chuyển về chờ duyệt)</button>
              <button onClick={() => setEditMeta(null)} type="button" className="px-4 py-2 text-sm rounded-lg border">Hủy</button></div>
          </div>}
        </div>}
      </div>
    </div>}
  </div>;
}
