import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api, fmtVND } from "../lib/api";
import { Plus, Zap, Filter, Pencil, Trash2, ShieldCheck } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../components/ui/dialog";
import { useAuth } from "../context/AuthContext";
import { currentVietnamMonth, getMeterWriteAccess, getPreferredManagerBillingMonth, isMeterAdmin } from "../lib/meterPermissions";

export default function MeterReadings() {
  const { user } = useAuth();
  const isAdmin = isMeterAdmin(user);
  const [list, setList] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [props, setProps] = useState([]);
  const [filterMonth, setFilterMonth] = useState("all");
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [form, setForm] = useState({
    room_id: "", billing_month: currentVietnamMonth(),
    previous_reading: 0, current_reading: 0,
  });

  const load = useCallback(async () => {
    const [m, r, p] = await Promise.all([api.get("/meter-readings"), api.get("/rooms"), api.get("/properties")]);
    setList(m.data); setRooms(r.data); setProps(p.data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const roomMap = useMemo(() => Object.fromEntries(rooms.map((r) => [r.id, r])), [rooms]);
  const propMap = useMemo(() => Object.fromEntries(props.map((p) => [p.id, p.name])), [props]);
  const months = useMemo(() => Array.from(new Set(list.map((m) => m.billing_month))).sort().reverse(), [list]);
  const filtered = useMemo(
    () => (filterMonth === "all" ? list : list.filter((m) => m.billing_month === filterMonth)),
    [list, filterMonth]
  );

  const getSuggestedPrevious = (rid, billingMonth) => {
    if (!rid || !billingMonth) return 0;
    const priorMeters = list
      .filter((m) => m.room_id === rid && m.billing_month < billingMonth)
      .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
    return priorMeters[0]?.current_reading ?? 0;
  };

  const onRoomChange = (rid) => {
    const room = roomMap[rid];
    const billingMonth = isAdmin ? form.billing_month : getPreferredManagerBillingMonth(room);
    const prev = getSuggestedPrevious(rid, billingMonth);
    setForm((f) => ({ ...f, room_id: rid, billing_month: billingMonth, previous_reading: prev }));
  };

  const onMonthChange = (billingMonth) => {
    const prev = getSuggestedPrevious(form.room_id, billingMonth);
    setForm((f) => ({ ...f, billing_month: billingMonth, previous_reading: prev }));
  };

  const selectedRoom = roomMap[form.room_id];
  const createAccess = getMeterWriteAccess(user, selectedRoom, form.billing_month);

  const submit = async () => {
    try {
      if (!form.room_id) return toast.error("Chọn phòng");
      if (!createAccess.allowed) return toast.error("Ngoài thời gian quản lý được phép ghi chỉ số điện");
      await api.post(`/rooms/${form.room_id}/meter-readings`, form);
      toast.success("Đã ghi chỉ số điện");
      setOpen(false); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const openEdit = (meter) => {
    const room = roomMap[meter.room_id];
    const access = getMeterWriteAccess(user, room, meter.billing_month);
    if (!access.allowed) {
      return toast.error(`Bạn không được sửa kỳ ${meter.billing_month} ngoài cửa sổ ghi chỉ số`);
    }
    setEditId(meter.id);
    setEditForm({
      room_id: meter.room_id,
      billing_month: meter.billing_month,
      previous_reading: meter.previous_reading,
      current_reading: meter.current_reading,
      unit_price: meter.unit_price,
    });
    setEditOpen(true);
  };

  const submitEdit = async () => {
    try {
      if (!editId || !editForm) return;
      await api.put(`/meter-readings/${editId}`, editForm);
      toast.success("Đã cập nhật chỉ số điện");
      setEditOpen(false);
      setEditId(null);
      setEditForm(null);
      load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const deleteMeter = async (meter) => {
    if (!isAdmin) return;
    const room = roomMap[meter.room_id];
    if (!window.confirm(`Xoá chỉ số điện ${meter.billing_month} của ${room?.room_name || "phòng này"}?\n\nHóa đơn đã phát hành (nếu có) sẽ không tự bị xoá.`)) return;
    try {
      await api.delete(`/meter-readings/${meter.id}`);
      toast.success("Đã xoá chỉ số điện");
      load();
    } catch (e) { toast.error(e.response?.data?.detail || "Không thể xoá chỉ số điện"); }
  };

  const consumed = Math.max(0, form.current_reading - form.previous_reading);
  const unit = roomMap[form.room_id]?.electricity_price_per_kwh || 3500;
  const selectableRooms = isAdmin ? rooms : rooms.filter((r) => r.status === "occupied");

  return (
    <div className="space-y-6" data-testid="meter-readings-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Ghi chỉ số điện</h1>
          <p className="text-sm text-slate-500 mt-1">Mỗi phòng – 1 bản ghi/tháng. Tiền điện = (Chỉ số cuối − Chỉ số đầu) × Đơn giá.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button data-testid="add-meter-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Ghi chỉ số</Button></DialogTrigger>
          <DialogContent className="bg-white max-w-md">
            <DialogHeader><DialogTitle>Ghi chỉ số điện</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Phòng</Label>
                <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={form.room_id} onChange={(e) => onRoomChange(e.target.value)} data-testid="meter-room">
                  <option value="">— Chọn —</option>
                  {selectableRooms.map((r) => <option key={r.id} value={r.id}>{propMap[r.property_id]} · {r.room_name}</option>)}
                </select>
              </div>
              <div>
                <Label>Tháng</Label>
                <Input type="month" value={form.billing_month} onChange={(e) => onMonthChange(e.target.value)} disabled={!isAdmin} />
                {!isAdmin && selectedRoom && (
                  <p className={`text-[11px] mt-1 ${createAccess.allowed ? "text-emerald-700" : "text-rose-600"}`}>
                    {createAccess.allowed
                      ? `Quản lý được ghi kỳ này từ ${createAccess.windowStart} đến ${createAccess.windowEnd} (ngày xuất HĐ ${createAccess.issueDate}).`
                      : `Hiện ngoài cửa sổ ±3 ngày quanh ngày xuất HĐ của phòng. Quản lý chưa thể ghi kỳ này.`}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Chỉ số đầu kỳ</Label>
                  <Input type="number" value={form.previous_reading} onChange={(e) => setForm({ ...form, previous_reading: +e.target.value })} />
                  <p className="text-[11px] text-slate-500 mt-1">Tự lấy từ chỉ số cuối gần nhất trước tháng này. Có thể sửa nếu số liệu cũ bị sai.</p>
                </div>
                <div><Label>Chỉ số cuối kỳ</Label><Input type="number" value={form.current_reading} onChange={(e) => setForm({ ...form, current_reading: +e.target.value })} data-testid="meter-current" /></div>
              </div>
              <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-sm space-y-1">
                <div>Tiêu thụ: <b className="font-mono-tabular">{consumed} kWh</b></div>
                <div>Đơn giá: <b className="font-mono-tabular">{fmtVND(unit)}/kWh</b></div>
                <div className="pt-1 border-t border-blue-200">Thành tiền: <b className="font-mono-tabular text-blue-700 text-base">{fmtVND(consumed * unit)}</b></div>
              </div>
            </div>
            <DialogFooter><Button data-testid="meter-submit" onClick={submit} disabled={!form.room_id || !createAccess.allowed} className="bg-blue-600 hover:bg-blue-700">Lưu</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className={`rounded-xl border p-4 text-sm ${isAdmin ? "bg-blue-50 border-blue-100 text-blue-800" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
        <div className="font-semibold flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{isAdmin ? "Quyền Admin / Chủ nhà" : "Quyền Quản lý"}</div>
        <div className="mt-1">
          {isAdmin
            ? "Được ghi và sửa chỉ số cho tất cả các phòng ở mọi tháng; được xoá bản ghi chỉ số điện."
            : "Chỉ được ghi/sửa đúng kỳ hóa đơn trong khoảng 3 ngày trước đến 3 ngày sau ngày xuất hóa đơn của từng phòng. Không có quyền xoá."}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3 flex gap-3 items-center">
        <Filter className="h-4 w-4 text-slate-400" />
        <select data-testid="filter-month" className="h-9 rounded-md border border-slate-200 px-3 bg-white text-sm" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}>
          <option value="all">Tất cả tháng</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <div className="ml-auto text-sm text-slate-500">Hiển thị <b>{filtered.length}</b> bản ghi</div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500"><tr>
              <th className="text-left px-4 py-3">Phòng</th><th className="text-left px-4 py-3">Căn hộ</th>
              <th className="text-left px-4 py-3">Tháng</th><th className="text-right px-4 py-3">Chỉ số đầu</th>
              <th className="text-right px-4 py-3">Chỉ số cuối</th><th className="text-right px-4 py-3">Tiêu thụ</th>
              <th className="text-right px-4 py-3">Đơn giá</th><th className="text-right px-4 py-3">Thành tiền</th><th className="text-right px-4 py-3">Thao tác</th>
            </tr></thead>
            <tbody>
              {filtered.map((m) => {
                const r = roomMap[m.room_id];
                const access = getMeterWriteAccess(user, r, m.billing_month);
                return (
                  <tr key={m.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold">{r?.room_name || "—"}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{propMap[r?.property_id]}</td>
                    <td className="px-4 py-3 font-mono-tabular">{m.billing_month}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{m.previous_reading}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{m.current_reading}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold"><Zap className="h-3 w-3 inline text-amber-500" /> {m.consumed_kwh} kWh</td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-xs">{fmtVND(m.unit_price)}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-blue-700">{fmtVND(m.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => openEdit(m)} disabled={!access.allowed}><Pencil className="h-3.5 w-3.5 mr-1" />Sửa</Button>
                        {isAdmin && <Button variant="outline" size="sm" className="text-rose-600 hover:text-rose-700 hover:bg-rose-50" onClick={() => deleteMeter(m)}><Trash2 className="h-3.5 w-3.5 mr-1" />Xoá</Button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && <tr><td colSpan={9} className="text-center py-12 text-slate-400">Chưa có bản ghi điện</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="bg-white max-w-md">
          <DialogHeader><DialogTitle>Sửa chỉ số điện</DialogTitle></DialogHeader>
          {editForm && (
            <div className="space-y-3">
              <div><Label>Tháng</Label><Input type="month" value={editForm.billing_month} disabled /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Chỉ số đầu kỳ</Label>
                  <Input type="number" value={editForm.previous_reading} onChange={(e) => setEditForm({ ...editForm, previous_reading: +e.target.value })} />
                  <p className="text-[11px] text-slate-500 mt-1">Có thể điều chỉnh nếu chỉ số đầu kỳ thực tế khác số hệ thống tự lấy.</p>
                </div>
                <div><Label>Chỉ số cuối kỳ</Label><Input type="number" value={editForm.current_reading} onChange={(e) => setEditForm({ ...editForm, current_reading: +e.target.value })} /></div>
              </div>
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                Nếu bạn sửa chỉ số cuối kỳ, hệ thống chỉ tự cập nhật chỉ số đầu kỳ của tháng kế tiếp khi tháng kế tiếp vẫn đang dùng đúng số cũ này. Nếu tháng kế tiếp đã được chỉnh tay, hệ thống sẽ giữ nguyên.
              </div>
            </div>
          )}
          <DialogFooter><Button onClick={submitEdit} className="bg-blue-600 hover:bg-blue-700">Lưu thay đổi</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
