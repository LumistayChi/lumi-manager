import { Plus } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../../components/ui/dialog";

export function ContractFormDialog({ open, setOpen, availRooms, tenants, form, setForm, onRoomChange, toggleTenant, submit }) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button data-testid="add-contract-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Tạo hợp đồng</Button></DialogTrigger>
      <DialogContent className="bg-white max-w-2xl">
        <DialogHeader><DialogTitle>Tạo hợp đồng mới</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Phòng (còn trống)</Label>
              <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={form.room_id} onChange={(e) => onRoomChange(e.target.value)}>
                <option value="">— Chọn —</option>
                {availRooms.map((r) => <option key={r.id} value={r.id}>{r.room_name} · {fmtVND(r.rent_price)}</option>)}
              </select>
            </div>
            <div><Label>Mã hợp đồng (tuỳ chọn)</Label><Input placeholder="Tự sinh nếu để trống" value={form.contract_code} onChange={(e) => setForm({ ...form, contract_code: e.target.value })} /></div>
            <div><Label>Ngày bắt đầu</Label><Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
            <div><Label>Ngày kết thúc</Label><Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
            <div><Label>Giá thuê (₫/tháng)</Label><Input type="number" value={form.rent_price} onChange={(e) => setForm({ ...form, rent_price: +e.target.value })} /></div>
            <div><Label>Tiền cọc (₫)</Label><Input type="number" value={form.deposit_amount} onChange={(e) => setForm({ ...form, deposit_amount: +e.target.value })} /></div>
          </div>
          <div>
            <Label>Khách thuê (chọn nhiều)</Label>
            <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 p-2 space-y-1">
              {tenants.filter((t) => t.status === "staying" || !t.room_id).map((t) => (
                <label key={t.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-50 cursor-pointer text-sm">
                  <input type="checkbox" checked={form.tenant_ids.includes(t.id)} onChange={() => toggleTenant(t.id)} />
                  <span>{t.full_name}</span>
                  <span className="text-xs text-slate-500 ml-auto">{t.phone}</span>
                </label>
              ))}
              {tenants.length === 0 && <div className="text-xs text-slate-400 p-2">Chưa có khách thuê — thêm từ trang Chi tiết phòng trước</div>}
            </div>
          </div>
          <div><Label>Ghi chú</Label><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
        </div>
        <DialogFooter><Button data-testid="contract-submit" onClick={submit} className="bg-blue-600 hover:bg-blue-700">Tạo hợp đồng</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
