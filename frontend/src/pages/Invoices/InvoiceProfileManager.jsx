import { useCallback, useEffect, useState } from "react";
import { CreditCard, Plus, Pencil, Trash2, Copy } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../../components/ui/dialog";
import { InvoicePaymentFields, emptyInvoicePaymentInfo, paymentFieldsFrom } from "./InvoicePaymentFields";

export function InvoiceProfileManager({ profiles, reloadProfiles }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [info, setInfo] = useState(emptyInvoicePaymentInfo);
  const [defaults, setDefaults] = useState([]);
  const [importPid, setImportPid] = useState("");
  const [saving, setSaving] = useState(false);

  const loadDefaults = useCallback(async () => {
    try { const { data } = await api.get("/invoice-profiles/defaults"); setDefaults(data || []); }
    catch (e) { toast.error("Không tải được cấu hình nhà"); }
  }, []);

  useEffect(() => { if (open) { reloadProfiles(); loadDefaults(); } }, [open, reloadProfiles, loadDefaults]);

  const clear = () => { setEditing(null); setName(""); setInfo(emptyInvoicePaymentInfo); };
  const edit = async (profile) => {
    try {
      const { data } = await api.get(`/invoice-profiles/${profile.id}`);
      setEditing(profile.id); setName(data.name); setInfo(paymentFieldsFrom(data));
    } catch (e) { toast.error(e.response?.data?.detail || "Không tải được mẫu"); }
  };
  const importFromHouse = async () => {
    if (!importPid) return toast.error("Hãy chọn nhà để lấy thông tin hiện có");
    try {
      const { data } = await api.get(`/properties/${importPid}`);
      setInfo(paymentFieldsFrom(data));
      if (!name.trim()) setName(`Thông tin ${data.name}`);
      toast.success("Đã lấy thông tin đang lưu của nhà. Chọn Lưu mẫu để thêm vào thư viện.");
    } catch (e) { toast.error("Không lấy được thông tin của nhà"); }
  };
  const save = async () => {
    if (name.trim().length < 2) return toast.error("Nhập tên mẫu (ít nhất 2 ký tự)");
    setSaving(true);
    try {
      const payload = { ...paymentFieldsFrom(info), name: name.trim() };
      if (editing) await api.put(`/invoice-profiles/${editing}`, payload);
      else await api.post('/invoice-profiles', payload);
      toast.success("Đã lưu mẫu dùng chung");
      clear(); await reloadProfiles();
    } catch (e) { toast.error(e.response?.data?.detail || "Không lưu được mẫu"); }
    finally { setSaving(false); }
  };
  const remove = async (item) => {
    if (!window.confirm(`Xóa mẫu “${item.name}”? Các hóa đơn đã tạo sẽ không bị thay đổi.`)) return;
    try { await api.delete(`/invoice-profiles/${item.id}`); await Promise.all([reloadProfiles(), loadDefaults()]); if (editing === item.id) clear(); toast.success("Đã xóa mẫu"); }
    catch (e) { toast.error(e.response?.data?.detail || "Không xóa được mẫu"); }
  };
  const assignDefault = async (pid, profileId) => {
    try {
      await api.put(`/properties/${pid}/invoice-profile-default`, { invoice_profile_id: profileId || null });
      setDefaults((prev) => prev.map((p) => p.id === pid ? { ...p, invoice_profile_id: profileId } : p));
      toast.success("Đã cập nhật mẫu mặc định cho nhà");
    } catch (e) { toast.error(e.response?.data?.detail || "Không lưu được mặc định"); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" size="sm"><CreditCard className="h-4 w-4 mr-1.5"/>Thông tin HĐ & chuyển khoản</Button></DialogTrigger>
      <DialogContent className="!flex w-[calc(100vw-1rem)] max-w-3xl max-h-[calc(100vh-1rem)] flex-col gap-0 overflow-hidden p-0 bg-white">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12"><DialogTitle>Thư viện thông tin hóa đơn & chuyển khoản</DialogTitle></DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-5">
          <p className="text-sm text-slate-600">Các mẫu có thể dùng cho mọi nhà. Chỉnh sửa mẫu không làm thay đổi hóa đơn đã tạo.</p>
          <section className="space-y-2">
            <h3 className="font-bold text-sm">Mẫu đã lưu ({profiles.length})</h3>
            {profiles.length === 0 && <p className="text-xs text-slate-500">Chưa có mẫu. Bạn có thể lấy thông tin từ một nhà đang có để tạo mẫu đầu tiên.</p>}
            {profiles.map((p) => (
              <div key={p.id} className="flex gap-2 justify-between items-center rounded-lg border border-slate-200 p-3">
                <div className="min-w-0"><b className="block text-sm">{p.name}</b><span className="text-xs text-slate-500 break-words">{p.payment_bank_name || 'Chưa chọn ngân hàng'} · {p.payment_account_number || '—'} · {p.payment_account_holder || '—'}</span></div>
                <div className="flex shrink-0 gap-1"><Button type="button" variant="outline" size="sm" onClick={() => edit(p)}><Pencil className="h-3.5 w-3.5"/></Button><Button type="button" variant="ghost" size="sm" onClick={() => remove(p)}><Trash2 className="h-3.5 w-3.5 text-rose-600"/></Button></div>
              </div>
            ))}
          </section>
          <section className="rounded-xl border border-blue-200 bg-blue-50/30 p-3 space-y-3">
            <div className="flex justify-between items-center gap-3"><h3 className="font-bold text-sm">{editing ? 'Sửa mẫu dùng chung' : 'Tạo mẫu dùng chung'}</h3><Button type="button" variant="outline" size="sm" onClick={clear}><Plus className="h-3.5 w-3.5 mr-1"/>Mẫu mới</Button></div>
            <div><Label>Tên mẫu để lựa chọn</Label><Input maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Tài khoản công ty VPBank · Nhà 86 TQD" /></div>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Lấy thông tin từ nhà" className="h-9 flex-1 min-w-0 rounded-md border bg-white px-2 text-sm" value={importPid} onChange={(e) => setImportPid(e.target.value)}>
                <option value="">— Lấy thông tin từ một nhà đã có —</option>
                {defaults.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <Button type="button" variant="outline" size="sm" onClick={importFromHouse}><Copy className="h-3.5 w-3.5 mr-1"/>Nhập từ nhà</Button>
            </div>
            <InvoicePaymentFields value={info} onChange={setInfo}/>
            <div className="flex justify-end"><Button type="button" onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700">{saving ? 'Đang lưu...' : 'Lưu mẫu'}</Button></div>
          </section>
          <section className="space-y-2">
            <h3 className="font-bold text-sm">Mẫu mặc định theo từng nhà</h3>
            <p className="text-xs text-slate-500">Mẫu mặc định được gợi ý khi tạo hóa đơn. Bạn vẫn có thể chọn mẫu khác cho bất kỳ tháng nào.</p>
            {defaults.map((p) => <div className="flex flex-col sm:flex-row sm:items-center gap-2" key={p.id}>
              <span className="sm:w-[40%] text-sm font-medium">{p.name}</span>
              <select aria-label={`Mẫu mặc định ${p.name}`} className="h-9 flex-1 min-w-0 rounded-md border bg-white px-2 text-sm" value={p.invoice_profile_id || ''} onChange={(e) => assignDefault(p.id, e.target.value)}>
                <option value="">Thông tin riêng lưu trong nhà</option>
                {profiles.map((prof) => <option key={prof.id} value={prof.id}>{prof.name}</option>)}
              </select>
            </div>)}
          </section>
        </div>
        <DialogFooter className="shrink-0 border-t px-5 py-3"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Đóng</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
