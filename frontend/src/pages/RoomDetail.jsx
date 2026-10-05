import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../lib/api";
import { ArrowLeft, Zap, FileText, Users, Gift } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import { RoomHeader } from "./RoomDetail/RoomHeader";
import { TenantsTab } from "./RoomDetail/TenantsTab";
import { ContractsTab } from "./RoomDetail/ContractsTab";
import { MetersTab } from "./RoomDetail/MetersTab";
import { PromosTab } from "./RoomDetail/PromosTab";
import { RenewContractDialog } from "./RoomDetail/RenewContractDialog";
import { ContractFeesDialog } from "./Contracts/ContractFeesDialog";
import { useAuth } from "../context/AuthContext";
import { currentVietnamMonth, getMeterWriteAccess, getPreferredManagerBillingMonth, isMeterAdmin } from "../lib/meterPermissions";

const emptyTenant = {
  full_name: "", phone: "", identity_number: "", birth_date: "",
  permanent_address: "", move_in_date: new Date().toISOString().slice(0, 10),
  status: "staying",
};
const emptyMeter = { billing_month: currentVietnamMonth(), previous_reading: 0, current_reading: 0 };
const emptyContract = {
  contract_code: "", start_date: new Date().toISOString().slice(0, 10),
  end_date: "", deposit_amount: 0, rent_price: 0, invoice_issue_day: 1, extra_fees: [], note: "", tenant_ids: [],
};
const emptyPromo = {
  name: "", kind: "discount", value_type: "fixed", amount: 0,
  start_date: new Date().toISOString().slice(0, 10), end_date: "", note: "",
};

export default function RoomDetail() {
  const { rid } = useParams();
  const { user } = useAuth();
  const isAdmin = isMeterAdmin(user);
  const [room, setRoom] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [meters, setMeters] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [tenantOpen, setTenantOpen] = useState(false);
  const [tenantForm, setTenantForm] = useState(emptyTenant);
  const [tenantEditId, setTenantEditId] = useState(null);
  const [meterOpen, setMeterOpen] = useState(false);
  const [meterForm, setMeterForm] = useState(emptyMeter);
  const [contractOpen, setContractOpen] = useState(false);
  const [contractForm, setContractForm] = useState(emptyContract);
  const [renewOpen, setRenewOpen] = useState(null);
  const [renewForm, setRenewForm] = useState({ new_end_date: "", new_rent_price: 0, new_invoice_issue_day: 1, new_extra_fees: [] });
  const [feesContract, setFeesContract] = useState(null);
  const [promos, setPromos] = useState([]);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoForm, setPromoForm] = useState(emptyPromo);
  const [promoEditId, setPromoEditId] = useState(null);

  const load = useCallback(async () => {
    const [r, t, m, c, pr] = await Promise.all([
      api.get(`/rooms/${rid}`),
      api.get(`/rooms/${rid}/tenants`),
      api.get(`/rooms/${rid}/meter-readings`),
      api.get(`/rooms/${rid}/contracts`),
      api.get(`/rooms/${rid}/promotions`),
    ]);
    const room = r.data;
    setRoom(room);
    setTenants(t.data);
    setMeters(m.data);
    setContracts(c.data);
    setPromos(pr.data);
    const preferredMonth = isAdmin ? currentVietnamMonth() : getPreferredManagerBillingMonth(room);
    const priorMeters = m.data
      .filter((x) => x.billing_month < preferredMonth)
      .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
    setMeterForm((f) => ({
      ...f,
      billing_month: preferredMonth,
      previous_reading: priorMeters[0]?.current_reading ?? 0,
    }));
    if (room) setContractForm((f) => ({ ...f, rent_price: room.rent_price, deposit_amount: room.rent_price, invoice_issue_day: room.invoice_issue_day || 1 }));
  }, [rid, isAdmin]);
  useEffect(() => { load(); }, [load]);

  const openAddTenant = () => { setTenantForm(emptyTenant); setTenantEditId(null); setTenantOpen(true); };
  const openEditTenant = (t) => { setTenantForm({ ...t }); setTenantEditId(t.id); setTenantOpen(true); };

  const submitTenant = async () => {
    try {
      if (tenantEditId) {
        await api.put(`/tenants/${tenantEditId}`, { ...tenantForm, room_id: rid });
        toast.success("Đã cập nhật khách");
      } else {
        await api.post("/tenants", { ...tenantForm, room_id: rid });
        toast.success("Đã thêm khách thuê");
      }
      setTenantOpen(false); setTenantForm(emptyTenant); setTenantEditId(null); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const moveOut = async (t) => {
    if (!window.confirm(`Khách ${t.full_name} rời phòng?`)) return;
    await api.post(`/tenants/${t.id}/move-out`); toast.success("Đã cập nhật"); load();
  };
  const moveBack = async (t) => {
    await api.put(`/tenants/${t.id}`, { ...t, status: "staying", move_out_date: "" });
    toast.success("Khách đã quay lại ở"); load();
  };

  const onMeterMonthChange = (billingMonth) => {
    const priorMeters = meters
      .filter((m) => m.billing_month < billingMonth)
      .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
    setMeterForm((f) => ({
      ...f,
      billing_month: billingMonth,
      previous_reading: priorMeters[0]?.current_reading ?? 0,
    }));
  };

  const addMeter = async () => {
    try {
      const access = getMeterWriteAccess(user, room, meterForm.billing_month);
      if (!access.allowed) return toast.error("Ngoài thời gian được phép ghi chỉ số điện");
      await api.post(`/rooms/${rid}/meter-readings`, { ...meterForm, room_id: rid });
      toast.success("Đã ghi chỉ số điện");
      setMeterOpen(false); setMeterForm(emptyMeter); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const deleteMeter = async (meter) => {
    if (!isAdmin) return;
    if (!window.confirm(`Xoá chỉ số điện tháng ${meter.billing_month}?\n\nHóa đơn đã phát hành (nếu có) sẽ không tự bị xoá.`)) return;
    try {
      await api.delete(`/meter-readings/${meter.id}`);
      toast.success("Đã xoá chỉ số điện");
      load();
    } catch (e) { toast.error(e.response?.data?.detail || "Không thể xoá chỉ số điện"); }
  };
  const addContract = async () => {
    try {
      if (!contractForm.end_date) return toast.error("Chọn ngày kết thúc");
      await api.post("/contracts", { ...contractForm, room_id: rid });
      toast.success("Đã tạo hợp đồng");
      setContractOpen(false); setContractForm({ ...emptyContract, rent_price: room.rent_price, deposit_amount: room.rent_price, invoice_issue_day: room.invoice_issue_day || 1, extra_fees: [] }); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const terminate = async (c) => {
    if (!window.confirm("Thanh lý hợp đồng? Phòng sẽ chuyển sang Trống.")) return;
    await api.post(`/contracts/${c.id}/terminate`); toast.success("Đã thanh lý"); load();
  };
  const openRenew = (c) => { setRenewOpen(c); setRenewForm({ new_end_date: "", new_rent_price: c.rent_price, new_invoice_issue_day: c.invoice_issue_day || room?.invoice_issue_day || 1, new_extra_fees: (c.extra_fees || []).map((x) => ({ ...x })) }); };
  const doRenew = async () => {
    if (!renewForm.new_end_date) return toast.error("Chọn ngày hết hạn mới");
    await api.post(`/contracts/${renewOpen.id}/renew`, renewForm);
    toast.success("Đã gia hạn"); setRenewOpen(null); load();
  };
  const toggleContractTenant = (tid) => {
    setContractForm((f) => ({ ...f, tenant_ids: f.tenant_ids.includes(tid) ? f.tenant_ids.filter((x) => x !== tid) : [...f.tenant_ids, tid] }));
  };

  const openAddPromo = () => { setPromoForm(emptyPromo); setPromoEditId(null); setPromoOpen(true); };
  const openEditPromo = (p) => { setPromoForm({ ...p }); setPromoEditId(p.id); setPromoOpen(true); };
  const submitPromo = async () => {
    try {
      if (!promoForm.name || !promoForm.end_date) return toast.error("Nhập tên & ngày kết thúc");
      if (promoEditId) {
        await api.put(`/promotions/${promoEditId}`, { ...promoForm, room_id: rid });
        toast.success("Đã cập nhật khuyến mãi");
      } else {
        await api.post(`/rooms/${rid}/promotions`, { ...promoForm, room_id: rid });
        toast.success("Đã thêm khuyến mãi");
      }
      setPromoOpen(false); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const deletePromo = async (p) => {
    if (!window.confirm(`Xoá khuyến mãi "${p.name}"?`)) return;
    await api.delete(`/promotions/${p.id}`); toast.success("Đã xoá"); load();
  };

  if (!room) return <div className="text-slate-500">Đang tải...</div>;

  const activeTenants = tenants.filter((t) => t.status === "staying");
  // Backend keeps old contracts for history. display_status is the effective
  // state derived from end_date, so an expired legacy status="active" record
  // must not disable the New Contract button.
  const activeContract = contracts.find((c) =>
    c.display_status === "active" || c.display_status === "expiring_soon"
  );
  const nowMonth = currentVietnamMonth();
  const hasReadingThisMonth = meters.some((m) => m.billing_month === meterForm.billing_month);
  const meterWriteAccess = getMeterWriteAccess(user, room, meterForm.billing_month);
  const waterPreview = activeTenants.length * room.water_price_per_person;

  return (
    <div className="space-y-6" data-testid="room-detail-page">
      <Link to={`/app/properties/${room.property_id}`} className="inline-flex items-center text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4 mr-1" />Quay lại căn hộ</Link>

      <RoomHeader room={room} activeTenants={activeTenants} activeContract={activeContract} waterPreview={waterPreview} />

      <Tabs defaultValue="tenants">
        <TabsList>
          <TabsTrigger value="tenants" data-testid="tab-tenants"><Users className="h-3.5 w-3.5 mr-1" />Khách thuê</TabsTrigger>
          <TabsTrigger value="contracts" data-testid="tab-contracts"><FileText className="h-3.5 w-3.5 mr-1" />Hợp đồng</TabsTrigger>
          <TabsTrigger value="meters" data-testid="tab-meters"><Zap className="h-3.5 w-3.5 mr-1" />Chỉ số điện</TabsTrigger>
          <TabsTrigger value="promos" data-testid="tab-promos"><Gift className="h-3.5 w-3.5 mr-1" />Khuyến mãi</TabsTrigger>
        </TabsList>

        <TabsContent value="tenants" className="space-y-4">
          <TenantsTab
            tenants={tenants} activeTenants={activeTenants}
            openAddTenant={openAddTenant} openEditTenant={openEditTenant}
            moveOut={moveOut} moveBack={moveBack}
            tenantOpen={tenantOpen} setTenantOpen={setTenantOpen}
            tenantForm={tenantForm} setTenantForm={setTenantForm}
            tenantEditId={tenantEditId} submitTenant={submitTenant}
          />
        </TabsContent>

        <TabsContent value="contracts" className="space-y-4">
          <ContractsTab
            room={room} contracts={contracts} activeTenants={activeTenants} activeContract={activeContract}
            contractOpen={contractOpen} setContractOpen={setContractOpen}
            contractForm={contractForm} setContractForm={setContractForm}
            addContract={addContract} toggleContractTenant={toggleContractTenant}
            openRenew={openRenew} terminate={terminate} openFees={setFeesContract}
          />
        </TabsContent>

        <TabsContent value="promos" className="space-y-4">
          <PromosTab
            promos={promos}
            openAddPromo={openAddPromo} openEditPromo={openEditPromo} deletePromo={deletePromo}
            promoOpen={promoOpen} setPromoOpen={setPromoOpen}
            promoForm={promoForm} setPromoForm={setPromoForm}
            promoEditId={promoEditId} submitPromo={submitPromo}
          />
        </TabsContent>

        <TabsContent value="meters" className="space-y-4">
          <MetersTab
            room={room} meters={meters} nowMonth={nowMonth} hasReadingThisMonth={hasReadingThisMonth}
            meterOpen={meterOpen} setMeterOpen={setMeterOpen}
            meterForm={meterForm} setMeterForm={setMeterForm} addMeter={addMeter}
            onMeterMonthChange={onMeterMonthChange}
            user={user} isAdmin={isAdmin} meterWriteAccess={meterWriteAccess} deleteMeter={deleteMeter}
          />
        </TabsContent>
      </Tabs>

      <RenewContractDialog renewOpen={renewOpen} setRenewOpen={setRenewOpen} renewForm={renewForm} setRenewForm={setRenewForm} doRenew={doRenew} />
      <ContractFeesDialog contract={feesContract} setContract={setFeesContract} onUpdated={load} />
    </div>
  );
}
