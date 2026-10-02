import { Plus, CalendarClock } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../../components/ui/dialog";

export function RoomFormDialog({ open, setOpen, STATUS, form, setForm, editId, submit, emptyRoom, setEditId }) {
  const issueDay = Number(form.invoice_issue_day || 1);
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setForm(emptyRoom); setEditId(null); } }}>
      <DialogTrigger asChild><Button data-testid="add-room-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Thêm phòng</Button></DialogTrigger>
      <DialogContent className="bg-white max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{editId ? "Sửa" : "Thêm"} phòng</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Tên / Mã phòng</Label><Input data-testid="room-name" value={form.room_name} onChange={(e) => setForm({ ...form, room_name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Giá thuê (₫/tháng)</Label><Input type="number" value={form.rent_price} onChange={(e) => setForm({ ...form, rent_price: +e.target.value })} /></div>
            <div><Label>Giá điện (₫/kWh)</Label><Input type="number" value={form.electricity_price_per_kwh} onChange={(e) => setForm({ ...form, electricity_price_per_kwh: +e.target.value })} /></div>
            <div><Label>Giá nước (₫/người)</Label><Input type="number" value={form.water_price_per_person} onChange={(e) => setForm({ ...form, water_price_per_person: +e.target.value })} /></div>
            <div><Label>Phí dịch vụ (₫/phòng)</Label><Input type="number" value={form.service_fee_per_room} onChange={(e) => setForm({ ...form, service_fee_per_room: +e.target.value })} /></div>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
            <div className="flex items-center gap-2 text-sky-900 font-semibold text-sm mb-3"><CalendarClock className="h-4 w-4" />Chu kỳ xuất hoá đơn của phòng</div>
            <div>
              <Label>Ngày xuất hoá đơn hàng tháng</Label>
              <Input
                type="number"
                min={1}
                max={31}
                value={form.invoice_issue_day ?? 1}
                onChange={(e) => setForm({ ...form, invoice_issue_day: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })}
                data-testid="room-invoice-issue-day"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Mặc định ngày 1. Nếu chọn ngày 29–31, tháng ngắn hơn sẽ dùng ngày cuối tháng.
              </p>
              <div className="mt-2 rounded-lg bg-white border border-sky-100 px-3 py-2 text-xs text-slate-600">
                Hiện tại: xuất hoá đơn vào <b>ngày {issueDay}</b> hàng tháng · hạn thanh toán mặc định <b>+5 ngày</b>.
              </div>
            </div>
          </div>

          <div><Label>Trạng thái</Label>
            <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div><Label>Ghi chú</Label><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
        </div>
        <DialogFooter><Button data-testid="room-submit" onClick={submit} className="bg-blue-600 hover:bg-blue-700">Lưu</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
