import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "../lib/api";
import { Bell } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../components/ui/dialog";
import { ContractFormDialog } from "./Contracts/ContractFormDialog";
import { ContractCard } from "./Contracts/ContractCard";

const empty = {
  room_id: "", contract_code: "", tenant_ids: [],
  start_date: new Date().toISOString().slice(0, 10),
  end_date: "", deposit_amount: 0, rent_price: 0, note: "",
};

export default function Contracts() {
  const [list, setList] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [renewOpen, setRenewOpen] = useState(null);
  const [renewForm, setRenewForm] = useState({ new_end_date: "", new_rent_price: 0 });

  const load = useCallback(async () => {
    const [c, r, t] = await Promise.all([api.get("/contracts"), api.get("/rooms"), api.get("/tenants")]);
    setList(c.data); setRooms(r.data); setTenants(t.data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const roomMap = useMemo(() => Object.fromEntries(rooms.map((r) => [r.id, r])), [rooms]);
  const tenantMap = useMemo(() => Object.fromEntries(tenants.map((t) => [t.id, t])), [tenants]);
  const availRooms = useMemo(() => {
    const blockedRoomIds = new Set(
      list
        .filter((c) => c.display_status === "active" || c.display_status === "expiring_soon")
        .map((c) => c.room_id)
    );
    // A room may still be marked occupied because the tenant remains in place
    // after the old contract expires. That must not prevent a replacement contract.
    return rooms.filter((r) => r.status !== "inactive" && !blockedRoomIds.has(r.id));
  }, [rooms, list]);

  const onRoomChange = (rid) => {
    const r = roomMap[rid];
    setForm({ ...form, room_id: rid, rent_price: r?.rent_price || 0, deposit_amount: r?.rent_price || 0 });
  };

  const submit = async () => {
    try {
      if (!form.room_id || !form.end_date) return toast.error("Chọn phòng và ngày kết thúc");
      await api.post("/contracts", form);
      toast.success("Đã tạo hợp đồng");
      setOpen(false); setForm(empty); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const terminate = async (c) => {
    if (!window.confirm("Kết thúc hợp đồng này? Phòng sẽ chuyển sang trạng thái Trống.")) return;
    await api.post(`/contracts/${c.id}/terminate`); toast.success("Đã thanh lý"); load();
  };
  const openRenew = (c) => { setRenewOpen(c); setRenewForm({ new_end_date: "", new_rent_price: c.rent_price }); };
  const doRenew = async () => {
    if (!renewForm.new_end_date) return toast.error("Chọn ngày hết hạn mới");
    await api.post(`/contracts/${renewOpen.id}/renew`, renewForm);
    toast.success("Đã gia hạn"); setRenewOpen(null); load();
  };
  const checkExpiring = async () => {
    const { data } = await api.post("/contracts/check-expiring");
    toast.success(`Đã tạo ${data.created} cảnh báo`);
    load();
  };

  const toggleTenant = (tid) => {
    setForm((f) => ({ ...f, tenant_ids: f.tenant_ids.includes(tid) ? f.tenant_ids.filter((x) => x !== tid) : [...f.tenant_ids, tid] }));
  };

  return (
    <div className="space-y-6" data-testid="contracts-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Hợp đồng thuê</h1>
          <p className="text-sm text-slate-500 mt-1">Tạo hợp đồng cho phòng, gán nhiều khách thuê, theo dõi hạn và cảnh báo tự động.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={checkExpiring} data-testid="check-expiring-btn"><Bell className="h-4 w-4 mr-2" />Kiểm tra hết hạn</Button>
          <ContractFormDialog
            open={open} setOpen={setOpen}
            availRooms={availRooms} tenants={tenants}
            form={form} setForm={setForm}
            onRoomChange={onRoomChange} toggleTenant={toggleTenant}
            submit={submit}
          />
        </div>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {list.map((c) => (
          <ContractCard
            key={c.id}
            c={c}
            room={roomMap[c.room_id]}
            tenantMap={tenantMap}
            openRenew={openRenew}
            terminate={terminate}
          />
        ))}
        {list.length === 0 && <div className="col-span-full text-center py-16 text-slate-400">Chưa có hợp đồng nào</div>}
      </div>

      <Dialog open={!!renewOpen} onOpenChange={(o) => !o && setRenewOpen(null)}>
        <DialogContent className="bg-white max-w-md">
          <DialogHeader><DialogTitle>Gia hạn hợp đồng</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Ngày hết hạn mới</Label><Input type="date" value={renewForm.new_end_date} onChange={(e) => setRenewForm({ ...renewForm, new_end_date: e.target.value })} /></div>
            <div><Label>Giá thuê mới (₫)</Label><Input type="number" value={renewForm.new_rent_price} onChange={(e) => setRenewForm({ ...renewForm, new_rent_price: +e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={doRenew} className="bg-blue-600 hover:bg-blue-700">Lưu gia hạn</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
