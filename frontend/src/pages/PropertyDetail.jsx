import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../lib/api";
import { PropertyHeaderCard } from "./PropertyDetail/PropertyHeaderCard";
import { RoomGrid } from "./PropertyDetail/RoomGrid";
import { RoomFormDialog } from "./PropertyDetail/RoomFormDialog";
import { PaymentOverridesSection } from "./PropertyDetail/PaymentOverridesSection";

const STATUS = {
  available: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200", label: "Trống" },
  occupied: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", label: "Đang thuê" },
  maintenance: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", label: "Bảo trì" },
  inactive: { bg: "bg-slate-100", text: "text-slate-600", border: "border-slate-200", label: "Ngưng" },
};

const emptyRoom = {
  room_name: "", rent_price: 3500000,
  electricity_price_per_kwh: 3500, water_price_per_person: 100000,
  service_fee_per_room: 100000, invoice_issue_day: 1, status: "available", note: "",
};

const emptyOverride = {
  billing_month: new Date().toISOString().slice(0, 7),
  invoice_title: "", payment_bank_name: "", payment_account_number: "",
  payment_account_holder: "", payment_transfer_note: "",
  payment_qr_image: "", payment_notes: "",
};

export default function PropertyDetail() {
  const { pid } = useParams();
  const [prop, setProp] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [overrides, setOverrides] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyRoom);
  const [editId, setEditId] = useState(null);
  const [ovOpen, setOvOpen] = useState(false);
  const [ovForm, setOvForm] = useState(emptyOverride);
  const [ovEditing, setOvEditing] = useState(false);

  const load = useCallback(async () => {
    const [p, r] = await Promise.all([
      api.get(`/properties/${pid}`),
      api.get(`/properties/${pid}/rooms`),
    ]);
    setProp(p.data);
    setRooms(r.data);
  }, [pid]);
  const loadOverrides = useCallback(async () => {
    const { data } = await api.get(`/properties/${pid}/payment-overrides`);
    setOverrides(data);
  }, [pid]);
  useEffect(() => { load(); loadOverrides(); }, [load, loadOverrides]);

  const submit = async () => {
    try {
      if (editId) {
        await api.put(`/rooms/${editId}`, { ...form, property_id: pid });
        toast.success("Đã cập nhật phòng");
      } else {
        await api.post(`/properties/${pid}/rooms`, { ...form, property_id: pid });
        toast.success("Đã thêm phòng");
      }
      setOpen(false); setForm(emptyRoom); setEditId(null); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const openEdit = (r) => { setForm(r); setEditId(r.id); setOpen(true); };
  const archive = async (r) => {
    if (!window.confirm(`Xoá/ngưng phòng ${r.room_name}?`)) return;
    await api.delete(`/rooms/${r.id}`); toast.success("Đã cập nhật"); load();
  };
  const changeStatus = async (r, status) => {
    await api.put(`/rooms/${r.id}`, { ...r, status });
    toast.success("Đã đổi trạng thái"); load();
  };

  const openAddOverride = () => { setOvForm({ ...emptyOverride }); setOvEditing(false); setOvOpen(true); };
  const openEditOverride = async (ov) => {
    try {
      const { data } = await api.get(`/properties/${pid}/payment-overrides/${ov.billing_month}`);
      setOvForm({ ...data }); setOvEditing(true); setOvOpen(true);
    } catch (e) { toast.error(e.response?.data?.detail || "Không tải được cấu hình tháng"); }
  };
  const copyFromLatest = () => {
    if (overrides.length === 0) {
      toast.error("Chưa có cấu hình tháng trước để sao chép");
      return;
    }
    const latest = overrides[0];
    api.get(`/properties/${pid}/payment-overrides/${latest.billing_month}`).then(({ data }) => {
      setOvForm({ ...data, billing_month: ovForm.billing_month });
      toast.success(`Đã sao chép từ tháng ${latest.billing_month}`);
    }).catch((e) => toast.error(e.response?.data?.detail || "Không tải được cấu hình tháng trước"));
  };
  const submitOverride = async () => {
    try {
      await api.post(`/properties/${pid}/payment-overrides`, ovForm);
      toast.success("Đã lưu thông tin thanh toán cho tháng " + ovForm.billing_month);
      setOvOpen(false); loadOverrides();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };
  const removeOverride = async (ov) => {
    if (!window.confirm(`Xoá cấu hình tháng ${ov.billing_month}?`)) return;
    await api.delete(`/properties/${pid}/payment-overrides/${ov.billing_month}`);
    toast.success("Đã xoá"); loadOverrides();
  };
  const uploadQr = (e, target) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 1500000) { toast.error("Ảnh < 1.5MB"); return; }
    const reader = new FileReader();
    reader.onload = () => target(reader.result);
    reader.readAsDataURL(f);
  };

  if (!prop) return <div className="text-slate-500">Đang tải...</div>;

  return (
    <div className="space-y-6" data-testid="property-detail-page">
      <PropertyHeaderCard prop={prop} />

      <div className="flex justify-between items-center">
        <h2 className="font-display text-xl font-bold">Danh sách phòng</h2>
        <RoomFormDialog
          open={open} setOpen={setOpen} STATUS={STATUS}
          form={form} setForm={setForm}
          editId={editId} setEditId={setEditId}
          submit={submit} emptyRoom={emptyRoom}
        />
      </div>

      <RoomGrid rooms={rooms} STATUS={STATUS} openEdit={openEdit} archive={archive} changeStatus={changeStatus} />

      <PaymentOverridesSection
        overrides={overrides}
        openAddOverride={openAddOverride} openEditOverride={openEditOverride} removeOverride={removeOverride}
        ovOpen={ovOpen} setOvOpen={setOvOpen}
        ovForm={ovForm} setOvForm={setOvForm}
        ovEditing={ovEditing} submitOverride={submitOverride}
        copyFromLatest={copyFromLatest} uploadQr={uploadQr}
      />
    </div>
  );
}
