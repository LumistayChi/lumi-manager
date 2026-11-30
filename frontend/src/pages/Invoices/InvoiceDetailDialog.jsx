import { useEffect, useState } from "react";
import { AlertTriangle, Printer, Save } from "lucide-react";
import { toast } from "sonner";
import { api, fmtVND } from "../../lib/api";
import { getInvoiceDiscountBreakdown, getInvoiceDiscountLabel } from "../../lib/invoiceDiscounts";
import { getInvoiceExtraBreakdown, getInvoiceExtraLabel } from "../../lib/invoiceExtras";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";

export function InvoiceDetailDialog({ viewInv, setViewInv, roomMap, onUpdated }) {
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { setDueDate(viewInv?.due_date || ""); }, [viewInv]);

  const saveDueDate = async () => {
    if (!viewInv || !dueDate) return toast.error("Chọn ngày tới hạn thu tiền");
    try {
      setSaving(true);
      const { data } = await api.put(`/invoices/${viewInv.id}/due-date`, { due_date: dueDate });
      setViewInv(data);
      toast.success("Đã cập nhật hạn thu tiền");
      onUpdated?.();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không cập nhật được hạn thu");
    } finally {
      setSaving(false);
    }
  };

  const paid = viewInv ? Number(viewInv.amount_paid || (viewInv.status === "paid" ? viewInv.total_amount : 0)) : 0;
  const outstanding = viewInv ? Number(viewInv.outstanding_amount != null ? viewInv.outstanding_amount : Math.max(0, (viewInv.total_amount || 0) - paid)) : 0;
  const partialDebt = paid > 0.01 && outstanding > 0.01;
  const discounts = viewInv ? getInvoiceDiscountBreakdown(viewInv) : { lines: [], total: 0 };
  const extras = viewInv ? getInvoiceExtraBreakdown(viewInv) : { lines: [], total: 0 };

  return (
    <Dialog open={!!viewInv} onOpenChange={(o) => !o && setViewInv(null)}>
      <DialogContent className="bg-white max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Chi tiết hoá đơn</DialogTitle></DialogHeader>
        {viewInv && (
          <div className="space-y-3 text-sm">
            {partialDebt && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 flex gap-2 text-rose-800">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <div><b>Hoá đơn còn công nợ.</b> Khách đã thanh toán một phần và còn nợ {fmtVND(outstanding)}.</div>
              </div>
            )}
            {viewInv.debt_carried_to_invoice_id && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800">Khoản nợ còn lại của hoá đơn này đã được chuyển sang hoá đơn kỳ sau. Thu tiền tiếp tại hoá đơn kỳ sau để tránh ghi nhận trùng.</div>
            )}
            <div className="flex justify-between"><span className="text-slate-500">Phòng</span><b>{roomMap[viewInv.room_id]?.room_name}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Tháng</span><b className="font-mono-tabular">{viewInv.billing_month}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Lịch xuất của phòng</span><b className="font-mono-tabular">{viewInv.scheduled_issue_date || "—"}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Ngày phát hành thực tế</span><b className="font-mono-tabular">{viewInv.issued_at?.slice(0, 10) || "Chưa phát hành"}</b></div>
            {(viewInv.status === "draft" || viewInv.status === "issued" || viewInv.status === "overdue" || viewInv.status === "paid") && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <Label>Ngày tới hạn thu tiền</Label>
                <div className="flex gap-2 mt-1">
                  <Input
                    type="date"
                    value={dueDate}
                    min={viewInv.issued_at?.slice(0, 10) || viewInv.scheduled_issue_date || undefined}
                    onChange={(e) => setDueDate(e.target.value)}
                    disabled={viewInv.status === "paid" || viewInv.status === "cancelled"}
                  />
                  {viewInv.status !== "paid" && viewInv.status !== "cancelled" && (
                    <Button size="sm" onClick={saveDueDate} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
                      <Save className="h-3.5 w-3.5 mr-1" />Lưu
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Có thể điều chỉnh ngay khi hoá đơn còn ở trạng thái Nháp; khi phát hành, hệ thống giữ nguyên hạn thanh toán bạn đã chọn.</p>
              </div>
            )}
            <div className="border-t border-slate-100 pt-2 space-y-1">
              <div className="flex justify-between"><span>Tiền thuê</span><span className="font-mono-tabular">{fmtVND(viewInv.room_rent)}</span></div>
              <div className="flex justify-between"><span>Tiền điện ({viewInv.electricity_consumed_kwh} kWh)</span><span className="font-mono-tabular">{fmtVND(viewInv.electricity_amount)}</span></div>
              <div className="flex justify-between"><span>Tiền nước ({viewInv.tenants_count} người)</span><span className="font-mono-tabular">{fmtVND(viewInv.water_amount)}</span></div>
              <div className="flex justify-between"><span>Phí dịch vụ</span><span className="font-mono-tabular">{fmtVND(viewInv.service_amount)}</span></div>
              {viewInv.contract_extra_fees?.map((f) => <div key={f.id || f.name} className="flex justify-between text-amber-800"><span>{f.name} <span className="text-xs text-slate-400">(phí HĐ)</span></span><span className="font-mono-tabular">{fmtVND(f.amount)}</span></div>)}
              {extras.lines.map((line, index) => (
                <div key={`extra-${index}`} className="flex justify-between gap-3 text-amber-800">
                  <span>{getInvoiceExtraLabel(line)}</span>
                  <span className="shrink-0 font-mono-tabular">+{fmtVND(line.amount)}</span>
                </div>
              ))}
              {extras.total > 0 && <div className="flex justify-between font-semibold"><span>Tổng thu thêm</span><span className="font-mono-tabular">{fmtVND(extras.total)}</span></div>}
              {discounts.lines.map((line, index) => (
                <div key={`discount-${index}`} className="flex justify-between gap-3 text-emerald-700">
                  <span>{getInvoiceDiscountLabel(line)}</span>
                  <span className="shrink-0 font-mono-tabular">-{fmtVND(line.amount)}</span>
                </div>
              ))}
              {discounts.total > 0 && <div className="flex justify-between font-semibold"><span>Tổng giảm trừ</span><span className="font-mono-tabular text-rose-600">-{fmtVND(discounts.total)}</span></div>}
              {viewInv.previous_debt_amount > 0 && <div className="flex justify-between font-semibold text-rose-700"><span>Nợ kỳ trước</span><span className="font-mono-tabular">+{fmtVND(viewInv.previous_debt_amount)}</span></div>}
            </div>
            <div className="border-t border-slate-100 pt-2 space-y-2">
              <div className="flex justify-between items-center"><span className="font-semibold">TỔNG PHẢI THU</span><span className="font-display text-xl font-extrabold text-blue-700 font-mono-tabular">{fmtVND(viewInv.total_amount)}</span></div>
              <div className="flex justify-between"><span className="text-emerald-700 font-semibold">Đã thu</span><b className="text-emerald-700 font-mono-tabular">{fmtVND(paid)}</b></div>
              <div className="flex justify-between"><span className="text-rose-700 font-semibold">Còn thiếu</span><b className="text-rose-700 font-mono-tabular">{fmtVND(outstanding)}</b></div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <div className="font-semibold mb-2">Lịch sử thu tiền</div>
              {viewInv.payment_history?.length > 0 ? (
                <div className="space-y-2">
                  {[...viewInv.payment_history].reverse().map((p) => (
                    <div key={p.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex justify-between gap-3">
                      <div><div className="text-xs font-semibold">{p.payment_date || p.created_at?.slice(0, 10)}</div><div className="text-[11px] text-slate-500">{p.note || "Thu tiền"}</div></div>
                      <b className="font-mono-tabular text-emerald-700">+{fmtVND(p.amount)}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400">Chưa có lần thu tiền nào được ghi nhận chi tiết.</div>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={() => window.open(`/invoices/${viewInv?.id}/print`, "_blank")} className="bg-blue-600 hover:bg-blue-700"><Printer className="h-4 w-4 mr-2" />Xuất hoá đơn mẫu</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
