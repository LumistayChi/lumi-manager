import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../lib/api";
import { Plus, Building2, Archive, Edit, ArrowRight, MapPin } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../components/ui/dialog";
import { useAuth } from "../context/AuthContext";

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
  const isOwner = user?.role === "owner";

  const load = useCallback(async () => { setLoading(true); try { const { data } = await api.get("/properties"); setList(data); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    try {
      if (editId) { await api.put(`/properties/${editId}`, form); toast.success("Đã cập nhật"); }
      else { await api.post("/properties", form); toast.success("Đã thêm căn hộ"); }
      setOpen(false); setForm(empty); setEditId(null); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Thao tác thất bại"); }
  };
  const archive = async (p) => {
    if (!window.confirm(`Ngưng hoạt động "${p.name}"?`)) return;
    await api.delete(`/properties/${p.id}`); toast.success("Đã cập nhật trạng thái"); load();
  };
  const openEdit = async (p) => {
    try {
      const { data } = await api.get(`/properties/${p.id}`);
      setForm(data); setEditId(p.id); setOpen(true);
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
          <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setForm(empty); setEditId(null); } }}>
            <DialogTrigger asChild><Button data-testid="add-property-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Thêm căn hộ</Button></DialogTrigger>
            <DialogContent className="bg-white max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>{editId ? "Sửa" : "Thêm"} căn hộ</DialogTitle></DialogHeader>
              <div className="space-y-3">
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
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div><Label>Tiêu đề hoá đơn</Label><Input placeholder="HÓA ĐƠN TIỀN NHÀ 86/1 THÍCH QUẢNG ĐỨC" value={form.invoice_title} onChange={(e) => setForm({ ...form, invoice_title: e.target.value })} /></div>
                      <div><Label>Dòng chữ logo (dưới chữ LUMI)</Label><Input value={form.invoice_logo_text} onChange={(e) => setForm({ ...form, invoice_logo_text: e.target.value })} /></div>
                      <div><Label>Tên ngân hàng</Label><Input placeholder="VPBANK" value={form.payment_bank_name} onChange={(e) => setForm({ ...form, payment_bank_name: e.target.value })} data-testid="property-bank" /></div>
                      <div><Label>Số tài khoản</Label><Input value={form.payment_account_number} onChange={(e) => setForm({ ...form, payment_account_number: e.target.value })} data-testid="property-account" /></div>
                      <div className="col-span-2"><Label>Chủ tài khoản</Label><Input placeholder="CÔNG TY TNHH LUMI STAY" value={form.payment_account_holder} onChange={(e) => setForm({ ...form, payment_account_holder: e.target.value })} /></div>
                      <div className="col-span-2"><Label>Nội dung chuyển khoản (mẫu)</Label><Input placeholder="Ghi tên + số phòng + 86TQD" value={form.payment_transfer_note} onChange={(e) => setForm({ ...form, payment_transfer_note: e.target.value })} /></div>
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
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Huỷ</Button>
                <Button data-testid="property-submit" onClick={submit} className="bg-blue-600 hover:bg-blue-700">Lưu</Button>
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
