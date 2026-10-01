import { Plus } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../../components/ui/dialog";

export function RoomFormDialog({ open, setOpen, STATUS, form, setForm, editId, submit, emptyRoom, setEditId }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setForm(emptyRoom); setEditId(null); } }}>
      <DialogTrigger asChild><Button data-testid="add-room-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Thêm phòng</Button></DialogTrigger>
      <DialogContent className="bg-white max-w-lg">
        <DialogHeader><DialogTitle>{editId ? "Sửa" : "Thêm"} phòng</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Tên / Mã phòng</Label><Input data-testid="room-name" value={form.room_name} onChange={(e) => setForm({ ...form, room_name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Giá thuê (₫/tháng)</Label><Input type="number" value={form.rent_price} onChange={(e) => setForm({ ...form, rent_price: +e.target.value })} /></div>
            <div><Label>Giá điện (₫/kWh)</Label><Input type="number" value={form.electricity_price_per_kwh} onChange={(e) => setForm({ ...form, electricity_price_per_kwh: +e.target.value })} /></div>
            <div><Label>Giá nước (₫/người)</Label><Input type="number" value={form.water_price_per_person} onChange={(e) => setForm({ ...form, water_price_per_person: +e.target.value })} /></div>
            <div><Label>Phí dịch vụ (₫/phòng)</Label><Input type="number" value={form.service_fee_per_room} onChange={(e) => setForm({ ...form, service_fee_per_room: +e.target.value })} /></div>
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
