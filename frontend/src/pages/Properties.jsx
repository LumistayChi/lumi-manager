import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../lib/api";
import { Plus, Building2, Archive, Edit, ArrowRight, MapPin, Copy } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../components/ui/dialog";
import { useAuth } from "../context/AuthContext";
import { copyPropertyPaymentDetails } from "../lib/propertyPaymentPresets";

const empty = {
  name: "", address: "", note: "", status: "active",
  invoice_title: "", invoice_logo_text: "LUMI STAY",
  payment_bank_name: "", payment_account_number: "", payment_account_holder: "",
  payment_transfer_note: "", payment_qr_image: "", payment_notes: "",
};

export default function Properties() {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [paymentSource, setPaymentSource] = useState("");
  const [importedPaymentSource, setImportedPaymentSource] = useState("");
  const [importingPayment, setImportingPayment] = useState(false);
  const [saving, setSaving] = useState(false);
  const isOwner = user?.role === "owner";

  const load = useCallback(async () => { setLoading(true); try { const { data } = await api.get("/properties"); setList(data); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!open || !isOwner) return undefined;
    let active = true;
    // The library is optional: copying directly from another property still works
    // on installations where invoice profiles have not yet been configured.
    api.get("/invoice-profiles")
      .then(({ data }) => { if (active) setSavedProfiles(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setSavedProfiles([]); });
    return () => { active = false; };
  }, [open, isOwner]);

  const resetEditor = () => {
    setForm(empty);
    setEditId(null);
    setPaymentSource("");
    setImportedPaymentSource("");
  };

  const applySavedPayment = async () => {
    if (!paymentSource) return toast.error("Hãy chọn một căn hộ hoặc mẫu thanh toán đã lưu");
    const separator = paymentSource.indexOf(":");
    const kind = paymentSource.slice(0, separator);
    const sourceId = paymentSource.slice(separator + 1);
    if (!sourceId || !["property", "profile"].includes(kind)) return toast.error("Nguồn thanh toán không hợp lệ");
    setImportingPayment(true);
    try {
      let saved;
      let title;
      if (kind === "property") {
        const { data: sourceHouse } = await api.get(`/properties/${encodeURIComponent(sourceId)}`);
        title = sourceHouse.name;
        // Invoice generation prefers a globally assigned profile over legacy
        // fields. Import the effective default of the source property.
        if (sourceHouse.invoice_profile_id) {
          const { data: effectiveProfile } = await api.get(`/invoice-profiles/${encodeURIComponent(sourceHouse.invoice_profile_id)}`);
          saved = effectiveProfile;
        } else {
          saved = sourceHouse;
        }
      } else {
        const { data: profile } = await api.get(`/invoice-profiles/${encodeURIComponent(sourceId)}`);
        saved = profile;
        title = profile.name;
      }
      setForm((previous) => copyPropertyPaymentDetails(previous, saved));
      setImportedPaymentSource(title || "Mẫu đã lưu");
      toast.success("Đã sao chép thông tin thanh toán. Kiểm tra và nhấn Lưu để áp dụng cho căn hộ này.");
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không lấy được thông tin thanh toán đã lưu");
    } finally {
      setImportingPayment(false);
    }
  };

  const submit = async () => {
    setSaving(true);
    try {
      if (editId) {
        await api.put(`/properties/${encodeURIComponent(editId)}`, form);
        // If this house was linked to a shared invoice profile, simply updating
        // the legacy payment fields would NOT take effect on invoices. Detach
        // that link only after the user deliberately imports another source.
        if (importedPaymentSource && form.invoice_profile_id) {
          await api.put(`/properties/${encodeURIComponent(editId)}/invoice-profile-default`, { invoice_profile_id: null });
        }
        toast.success("Đã cập nhật căn hộ và thông tin thanh toán");
      } else {
        await api.post("/properties", form);
        toast.success("Đã thêm căn hộ");
      }
      setOpen(false); resetEditor(); load();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Chưa lưu được đầy đủ thông tin, vui lòng kiểm tra lại");
    } finally {
      setSaving(false);
    }
  };
  const archive = async (p) => {
    if (!window.confirm(`Ngưng hoạt động "${p.name}"?`)) return;
    await api.delete(`/properties/${p.id}`); toast.success("Đã cập nhật trạng thái"); load();
  };
  const openEdit = async (p) => {
    try {
      const { data } = await api.get(`/properties/${p.id}`);
      setForm(data); setEditId(p.id);
      setPaymentSource(""); setImportedPaymentSource(""); setOpen(true);
    } catch (e) { toast.error(e.response?.data?.detail || "Không tải được thông tin căn hộ"); }
  };

  return (
    <div className="space-y-6" data-testid="properties-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Căn hộ / Nhà trọ</h1>
          <p className="text-sm text-slate-500 mt-1">Thêm căn hộ, sau đó bấm vào để quản lý phòng bên trong.</p>
        </div>
        {isOwner && (
          <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) resetEditor(); }}>
            <DialogTrigger asChild><Button onClick={resetEditor} data-testid="add-property-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Thêm căn hộ</Button></DialogTrigger>
            <DialogContent className="bg-white max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
              <DialogHeader className="shrink-0"><DialogTitle>{editId ? "Sửa" : "Thêm"} căn hộ</DialogTitle></DialogHeader>
              <div className="space-y-3 min-h-0 flex-1 overflow-y-auto pr-1">
                <div><Label>Tên căn hộ / nhà trọ</Label><Input data-testid="property-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div><Label>Địa chỉ</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
                <div><Label>Ghi chú</Label><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
                <div><Label>Trạng thái</Label>
                  <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    <option value="active">Hoạt động</option><option value="inactive">Ngưng hoạt động</option>
                  </select>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <div className="font-display font-bold text-sm mb-2 text-slate-900">Thông tin hoá đơn & chuyển khoản</div>
                  <p className="text-xs text-slate-500 mb-3">Dùng khi xuất hoá đơn in. Mỗi căn hộ có thể cấu hình riêng.</p>
                  <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 mb-4 space-y-2" data-testid="property-payment-preset-panel">
                    <Label className="font-semibold text-blue-900">Sao chép phương án thanh toán đã lưu</Label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        aria-label="Chọn thông tin thanh toán từ căn hộ khác hoặc mẫu dùng chung"
                        data-testid="property-payment-preset-select"
                        className="h-10 w-full min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-3 text-sm"
                        value={paymentSource}
                        onChange={(e) => setPaymentSource(e.target.value)}
                      >
                        <option value="">— Chọn căn hộ khác hoặc mẫu dùng chung —</option>
                        <optgroup label="Thông tin từ căn hộ khác">
                          {list.filter((p) => p.id !== editId).map((p) => (
                            <option key={p.id} value={`property:${p.id}`}>{p.name}{p.status === "inactive" ? " (ngưng hoạt động)" : ""}</option>
                          ))}
                        </optgroup>
                        {savedProfiles.length > 0 && (
                          <optgroup label="Mẫu thanh toán dùng chung">
                            {savedProfiles.map((p) => <option key={p.id} value={`profile:${p.id}`}>{p.name}</option>)}
                          </optgroup>
                        )}
                      </select>
                      <Button type="button" variant="outline" onClick={applySavedPayment} disabled={!paymentSource || importingPayment} data-testid="property-payment-preset-apply">
                        <Copy className="h-4 w-4 mr-1" />{importingPayment ? "Đang lấy..." : "Áp dụng"}
                      </Button>
                    </div>
                    <p className="text-xs text-slate-600">Chỉ sao chép ngân hàng, số tài khoản, chủ tài khoản, nội dung chuyển khoản, QR và ghi chú. Giữ nguyên tên căn hộ, tiêu đề hóa đơn và dòng logo. Không thay đổi căn hộ nguồn; các cấu hình riêng đã lưu theo từng tháng vẫn được ưu tiên khi xuất hóa đơn.</p>
                    {importedPaymentSource && (
                      <p className="text-xs font-medium text-emerald-700" data-testid="property-payment-preset-preview">
                        Đã lấy từ “{importedPaymentSource}”. Bạn có thể chỉnh các ô bên dưới trước khi nhấn Lưu. Kiểm tra mã nhà trong nội dung chuyển khoản.
                        {editId && form.invoice_profile_id ? " Khi lưu, mẫu dùng chung mặc định cũ của căn hộ này sẽ được ngắt để áp dụng thông tin vừa chọn." : ""}
                      </p>
                    )}
                  </div>
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div><Label>Tiêu đề hoá đơn</Label><Input placeholder="HÓA ĐƠN TIỀN NHÀ 86/1 THÍCH QUẢNG ĐỨC" value={form.invoice_title} onChange={(e) => setForm({ ...form, invoice_title: e.target.value })} /></div>
                      <div><Label>Dòng chữ logo (dưới chữ LUMI)</Label><Input value={form.invoice_logo_text} onChange={(e) => setForm({ ...form, invoice_logo_text: e.target.value })} /></div>
                      <div><Label>Tên ngân hàng</Label><Input placeholder="VPBANK" value={form.payment_bank_name} onChange={(e) => setForm({ ...form, payment_bank_name: e.target.value })} data-testid="property-bank" /></div>
                      <div><Label>Số tài khoản</Label><Input value={form.payment_account_number} onChange={(e) => setForm({ ...form, payment_account_number: e.target.value })} data-testid="property-account" /></div>
                      <div className="sm:col-span-2"><Label>Chủ tài khoản</Label><Input placeholder="CÔNG TY TNHH LUMI STAY" value={form.payment_account_holder} onChange={(e) => setForm({ ...form, payment_account_holder: e.target.value })} /></div>
                      <div className="sm:col-span-2"><Label>Nội dung chuyển khoản (mẫu)</Label><Input placeholder="Ghi tên + số phòng + 86TQD" value={form.payment_transfer_note} onChange={(e) => setForm({ ...form, payment_transfer_note: e.target.value })} /></div>
                    </div>
                    <div>
                      <Label>Ảnh QR chuyển khoản</Label>
                      <input type="file" accept="image/*" data-testid="property-qr-upload" onChange={async (e) => {
                        const f = e.target.files?.[0]; if (!f) return;
                        if (f.size > 1500000) { toast.error("Ảnh < 1.5MB"); return; }
                        const reader = new FileReader();
                        reader.onload = () => setForm((prev) => ({ ...prev, payment_qr_image: reader.result }));
                        reader.readAsDataURL(f);
                      }} className="block w-full text-sm text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
                      <p className="text-[11px] text-slate-500 mt-1">Nếu bỏ trống hệ thống sẽ tự sinh QR VietQR từ Ngân hàng + Số TK.</p>
                      {form.payment_qr_image && (
                        <div className="mt-2 flex items-start gap-3">
                          <img src={form.payment_qr_image} alt="QR" className="h-24 w-24 object-contain border rounded" />
                          <Button type="button" variant="outline" size="sm" onClick={() => setForm({ ...form, payment_qr_image: "" })}>Xoá ảnh</Button>
                        </div>
                      )}
                    </div>
                    <div>
                      <Label>Ghi chú trên hoá đơn (nhiều dòng)</Label>
                      <textarea rows={5} className="w-full rounded-md border border-slate-200 p-3 text-sm font-mono" value={form.payment_notes} onChange={(e) => setForm({ ...form, payment_notes: e.target.value })} placeholder="Lưu ý: Vui lòng thanh toán..."></textarea>
                    </div>
                  </div>
                </div>
              </div>
              <DialogFooter className="shrink-0 border-t border-slate-100 pt-3">
                <Button variant="outline" onClick={() => { setOpen(false); resetEditor(); }} disabled={saving}>Huỷ</Button>
                <Button data-testid="property-submit" onClick={submit} disabled={saving || importingPayment} className="bg-blue-600 hover:bg-blue-700">{saving ? "Đang lưu..." : "Lưu"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {list.map((p) => (
          <div key={p.id} className={`bg-white rounded-2xl border p-5 hover:shadow-md transition-shadow ${p.status === "inactive" ? "opacity-60 border-slate-200" : "border-slate-200"}`} data-testid={`property-card-${p.id}`}>
            <div className="flex items-start justify-between">
              <div className="h-11 w-11 rounded-xl bg-blue-50 text-blue-600 grid place-items-center"><Building2 className="h-5 w-5" /></div>
              {isOwner && (
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" onClick={() => openEdit(p)}><Edit className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => archive(p)}><Archive className="h-4 w-4 text-slate-500" /></Button>
                </div>
              )}
            </div>
            <h3 className="font-display font-bold text-lg mt-3">{p.name}</h3>
            <p className="text-sm text-slate-500 mt-1 flex items-start gap-1"><MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0" /><span className="line-clamp-2">{p.address}</span></p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 rounded-lg py-2"><div className="text-[10px] text-slate-500 uppercase tracking-wider">Tổng</div><div className="font-bold">{p.rooms_total}</div></div>
              <div className="bg-emerald-50 rounded-lg py-2"><div className="text-[10px] text-emerald-700 uppercase tracking-wider">Đang thuê</div><div className="font-bold text-emerald-700">{p.rooms_occupied}</div></div>
              <div className="bg-blue-50 rounded-lg py-2"><div className="text-[10px] text-blue-700 uppercase tracking-wider">Trống</div><div className="font-bold text-blue-700">{p.rooms_available}</div></div>
            </div>
            <Link to={`/app/properties/${p.id}`} data-testid={`view-property-${p.id}`}>
              <Button variant="outline" className="w-full mt-4">Quản lý phòng <ArrowRight className="h-4 w-4 ml-2" /></Button>
            </Link>
            {p.status === "inactive" && <div className="mt-3 text-center text-[11px] font-semibold text-slate-500 uppercase tracking-wider">● Ngưng hoạt động</div>}
          </div>
        ))}
        {loading && <div className="col-span-full text-center py-16 text-slate-400">Đang tải danh sách căn hộ...</div>}
        {!loading && list.length === 0 && <div className="col-span-full text-center py-16 text-slate-400">Chưa có căn hộ nào. Bấm "Thêm căn hộ" để bắt đầu.</div>}
      </div>
    </div>
  );
}
