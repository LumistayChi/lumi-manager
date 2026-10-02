import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "../lib/api";
import { InvoiceGenerateDialog } from "./Invoices/InvoiceGenerateDialog";
import { InvoiceFilters } from "./Invoices/InvoiceFilters";
import { InvoiceTable } from "./Invoices/InvoiceTable";
import { InvoiceDetailDialog } from "./Invoices/InvoiceDetailDialog";
import { InvoiceSchedulePanel } from "./Invoices/InvoiceSchedulePanel";
import { InvoicePaymentDialog } from "./Invoices/InvoicePaymentDialog";

const STATUS = {
  draft: { label: "Nháp", cls: "bg-slate-100 text-slate-600" },
  issued: { label: "Đã phát hành", cls: "bg-blue-50 text-blue-700" },
  paid: { label: "Đã thanh toán", cls: "bg-emerald-50 text-emerald-700" },
  overdue: { label: "Quá hạn", cls: "bg-rose-50 text-rose-700" },
  cancelled: { label: "Đã huỷ", cls: "bg-slate-200 text-slate-500 line-through" },
};

export default function Invoices() {
  const [list, setList] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [props, setProps] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    room_id: "", billing_month: new Date().toISOString().slice(0, 7),
    extra_amount: 0, discount_amount: 0, note: "",
  });
  const [preview, setPreview] = useState(null);
  const [filterMonth, setFilterMonth] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterProperty, setFilterProperty] = useState("all");
  const [viewInv, setViewInv] = useState(null);
  const [payInv, setPayInv] = useState(null);

  const load = useCallback(async () => {
    const [i, r, p] = await Promise.all([api.get("/invoices"), api.get("/rooms"), api.get("/properties")]);
    setList(i.data); setRooms(r.data); setProps(p.data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const roomMap = useMemo(() => Object.fromEntries(rooms.map((r) => [r.id, r])), [rooms]);
  const propMap = useMemo(() => Object.fromEntries(props.map((p) => [p.id, p])), [props]);

  useEffect(() => {
    if (!form.room_id || !form.billing_month) { setPreview(null); return; }
    const t = setTimeout(() => {
      api.get("/invoices-preview", { params: {
        room_id: form.room_id, billing_month: form.billing_month,
        extra_amount: form.extra_amount || 0, discount_amount: form.discount_amount || 0,
      }}).then(({ data }) => setPreview(data)).catch(() => setPreview(null));
    }, 150);
    return () => clearTimeout(t);
  }, [form.room_id, form.billing_month, form.extra_amount, form.discount_amount]);

  const months = useMemo(() => Array.from(new Set(list.map((i) => i.billing_month))).sort().reverse(), [list]);
  const filtered = useMemo(() => list.filter((i) =>
    (filterMonth === "all" || i.billing_month === filterMonth) &&
    (filterStatus === "all" || i.status === filterStatus) &&
    (filterProperty === "all" || roomMap[i.room_id]?.property_id === filterProperty)
  ), [list, filterMonth, filterStatus, filterProperty, roomMap]);

  const generate = async () => {
    try {
      if (!form.room_id) return toast.error("Chọn phòng");
      await api.post("/invoices/generate", form);
      toast.success("Đã tạo hoá đơn tháng");
      setOpen(false); load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const setStatus = async (inv, status) => {
    try {
      await api.put(`/invoices/${inv.id}/status`, { status });
      toast.success(status === "issued" ? "Đã phát hành hoá đơn" : "Đã cập nhật trạng thái");
      load();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const cancel = async (inv) => {
    if (!window.confirm("Huỷ hoá đơn này?")) return;
    try { await api.delete(`/invoices/${inv.id}`); toast.success("Đã huỷ"); load(); }
    catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  return (
    <div className="space-y-6" data-testid="invoices-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Hoá đơn hàng tháng</h1>
          <p className="text-sm text-slate-500 mt-1">Theo dõi lịch phát hành, hạn thu, các lần thu thực tế và công nợ chuyển tiếp theo từng phòng.</p>
        </div>
        <InvoiceGenerateDialog
          open={open} setOpen={setOpen}
          rooms={rooms} propMap={propMap}
          form={form} setForm={setForm}
          preview={preview} generate={generate}
        />
      </div>

      <InvoiceSchedulePanel properties={props} />

      <InvoiceFilters
        STATUS={STATUS} props={props} months={months}
        filterProperty={filterProperty} setFilterProperty={setFilterProperty}
        filterMonth={filterMonth} setFilterMonth={setFilterMonth}
        filterStatus={filterStatus} setFilterStatus={setFilterStatus}
      />

      <InvoiceTable
        filtered={filtered} roomMap={roomMap} propMap={propMap} STATUS={STATUS}
        setViewInv={setViewInv} setPayInv={setPayInv} setStatus={setStatus} cancel={cancel}
      />

      <InvoiceDetailDialog
        viewInv={viewInv}
        setViewInv={setViewInv}
        roomMap={roomMap}
        onUpdated={load}
      />

      <InvoicePaymentDialog
        payInv={payInv}
        setPayInv={setPayInv}
        roomMap={roomMap}
        onUpdated={load}
      />
    </div>
  );
}
