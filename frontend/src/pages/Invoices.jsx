import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "../lib/api";
import { Button } from "../components/ui/button";
import { InvoiceGenerateDialog } from "./Invoices/InvoiceGenerateDialog";
import { InvoiceFilters } from "./Invoices/InvoiceFilters";
import { InvoiceTable } from "./Invoices/InvoiceTable";
import { InvoiceDetailDialog } from "./Invoices/InvoiceDetailDialog";
import { InvoicePaymentDialog } from "./Invoices/InvoicePaymentDialog";
import { InvoiceProfileManager } from "./Invoices/InvoiceProfileManager";
import { useAuth } from "../context/AuthContext";

const STATUS = {
  draft: { label: "Nháp", cls: "bg-slate-100 text-slate-600" },
  issued: { label: "Đã phát hành", cls: "bg-blue-50 text-blue-700" },
  paid: { label: "Đã thanh toán", cls: "bg-emerald-50 text-emerald-700" },
  overdue: { label: "Quá hạn", cls: "bg-rose-50 text-rose-700" },
  cancelled: { label: "Đã huỷ", cls: "bg-slate-200 text-slate-500 line-through" },
};

export default function Invoices() {
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const [invoiceProfiles, setInvoiceProfiles] = useState([]);
  const reloadProfiles = useCallback(async () => {
    try { const { data } = await api.get("/invoice-profiles"); setInvoiceProfiles(data || []); }
    catch (e) { toast.error("Không tải được thư viện thông tin hóa đơn"); }
  }, []);
  useEffect(() => { reloadProfiles(); }, [reloadProfiles]);
  const [list, setList] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [props, setProps] = useState([]);
  const [months, setMonths] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    room_id: "", billing_month: new Date().toISOString().slice(0, 7),
    extra_amount: 0, discount_amount: 0,
    manual_extra_items: [{ name: "", amount: 0 }],
    manual_discount_items: [{ name: "", amount: 0 }],
    due_date: "", note: "",
    invoice_profile_id: null, payment_info: null, remember_payment_for_month: false,
  });
  const [preview, setPreview] = useState(null);
  const [filterMonth, setFilterMonth] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterProperty, setFilterProperty] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [viewInv, setViewInv] = useState(null);
  const [payInv, setPayInv] = useState(null);

  const loadMeta = useCallback(async () => {
    try {
      const { data } = await api.get("/invoices/meta");
      setRooms(data.rooms || []);
      setProps(data.properties || []);
      setMonths(data.months || []);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không tải được dữ liệu phòng / căn hộ");
    }
  }, []);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/invoices", {
        params: {
          billing_month: filterMonth,
          status: filterStatus,
          property_id: filterProperty,
          page,
          page_size: pageSize,
        },
      });
      setList(data.items || []);
      setTotal(Number(data.total) || 0);
      setTotalPages(Number(data.total_pages) || 1);
      // If a filter change leaves us beyond the last page, jump back safely.
      if ((Number(data.total_pages) || 1) < page) setPage(Math.max(1, Number(data.total_pages) || 1));
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không tải được danh sách hoá đơn");
    } finally {
      setLoading(false);
    }
  }, [filterMonth, filterStatus, filterProperty, page, pageSize]);

  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => { loadInvoices(); }, [loadInvoices]);

  const roomMap = useMemo(() => Object.fromEntries(rooms.map((r) => [r.id, r])), [rooms]);
  const propMap = useMemo(() => Object.fromEntries(props.map((p) => [p.id, p])), [props]);

  useEffect(() => {
    if (!form.room_id || !form.billing_month) { setPreview(null); return; }
    const t = setTimeout(() => {
      api.get("/invoices-preview", { params: {
        room_id: form.room_id, billing_month: form.billing_month,
        extra_amount: form.extra_amount || 0, discount_amount: form.discount_amount || 0,
      }}).then(({ data }) => {
        setPreview(data);
        // Fill the room/contract default once. The user can then override it
        // before the draft is created and the chosen value is preserved.
        setForm((prev) => prev.due_date ? prev : { ...prev, due_date: data.default_due_date || "" });
      }).catch(() => setPreview(null));
    }, 150);
    return () => clearTimeout(t);
  }, [form.room_id, form.billing_month, form.extra_amount, form.discount_amount]);

  const refresh = useCallback(async ({ refreshMeta = false } = {}) => {
    if (refreshMeta) await Promise.all([loadMeta(), loadInvoices()]);
    else await loadInvoices();
  }, [loadMeta, loadInvoices]);

  const generate = async () => {
    try {
      if (!form.room_id) return toast.error("Chọn phòng");
      if ((form.manual_discount_items || []).some((item) => Number(item.amount) > 0 && !item.name?.trim())) {
        return toast.error("Vui lòng ghi rõ tên/lý do cho từng khoản giảm trừ nhập tay");
      }
      if ((form.manual_extra_items || []).some((item) => Number(item.amount) > 0 && !item.name?.trim())) {
        return toast.error("Vui lòng ghi rõ tên/lý do cho từng khoản thu thêm");
      }
      const { data: generated } = await api.post("/invoices/generate", form);
      toast.success("Đã tạo hoá đơn tháng");
      if (generated?.payment_month_save_warning) toast.warning(generated.payment_month_save_warning);
      setOpen(false);
      await loadMeta();
      if (page !== 1) setPage(1);
      else await loadInvoices();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const setStatus = async (inv, status) => {
    try {
      await api.put(`/invoices/${inv.id}/status`, { status });
      toast.success(status === "issued" ? "Đã phát hành hoá đơn" : "Đã cập nhật trạng thái");
      await refresh();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const cancel = async (inv) => {
    if (!window.confirm("Huỷ hoá đơn này?")) return;
    try {
      await api.delete(`/invoices/${inv.id}`);
      toast.success("Đã huỷ");
      await refresh();
    } catch (e) { toast.error(e.response?.data?.detail || "Lỗi"); }
  };

  const openDetail = async (inv) => {
    try {
      const { data } = await api.get(`/invoices/${inv.id}`);
      setViewInv(data);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không tải được chi tiết hoá đơn");
    }
  };

  const openPayment = async (inv) => {
    try {
      const { data } = await api.get(`/invoices/${inv.id}`);
      setPayInv(data);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không tải được thông tin thu tiền");
    }
  };

  const setPropertyFilter = (value) => { setFilterProperty(value); setPage(1); };
  const setMonthFilter = (value) => { setFilterMonth(value); setPage(1); };
  const setStatusFilter = (value) => { setFilterStatus(value); setPage(1); };
  const firstItem = total ? (page - 1) * pageSize + 1 : 0;
  const lastItem = total ? Math.min(total, page * pageSize) : 0;

  return (
    <div className="space-y-6" data-testid="invoices-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Hoá đơn hàng tháng</h1>
          <p className="text-sm text-slate-500 mt-1">Theo dõi phát hành, hạn thu, các lần thu thực tế và công nợ. Danh sách được lọc và phân trang trực tiếp từ hệ thống để tải nhanh hơn.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isOwner && <InvoiceProfileManager profiles={invoiceProfiles} reloadProfiles={reloadProfiles} />}
          <Button variant="outline" size="sm" onClick={() => refresh({ refreshMeta: true })} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />Làm mới
          </Button>
          <InvoiceGenerateDialog
            open={open} setOpen={setOpen}
            rooms={rooms} propMap={propMap}
            form={form} setForm={setForm}
            preview={preview} generate={generate}
            profiles={invoiceProfiles} isOwner={isOwner}
          />
        </div>
      </div>

      <InvoiceFilters
        STATUS={STATUS} props={props} months={months}
        filterProperty={filterProperty} setFilterProperty={setPropertyFilter}
        filterMonth={filterMonth} setFilterMonth={setMonthFilter}
        filterStatus={filterStatus} setFilterStatus={setStatusFilter}
      />

      <InvoiceTable
        filtered={list} roomMap={roomMap} propMap={propMap} STATUS={STATUS}
        setViewInv={openDetail} setPayInv={openPayment} setStatus={setStatus} cancel={cancel}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <div className="text-slate-500">
          {loading ? "Đang tải hoá đơn..." : `Hiển thị ${firstItem}–${lastItem} / ${total} hoá đơn`}
        </div>
        <div className="flex items-center gap-2">
          <select
            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
            value={pageSize}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            aria-label="Số hoá đơn mỗi trang"
          >
            <option value={25}>25 / trang</option>
            <option value={50}>50 / trang</option>
            <option value={100}>100 / trang</option>
          </select>
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[90px] text-center text-xs font-semibold text-slate-600">Trang {page} / {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages || loading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <InvoiceDetailDialog
        viewInv={viewInv}
        setViewInv={setViewInv}
        roomMap={roomMap}
        onUpdated={refresh}
      />

      <InvoicePaymentDialog
        payInv={payInv}
        setPayInv={setPayInv}
        roomMap={roomMap}
        onUpdated={refresh}
      />
    </div>
  );
}
