import { useEffect, useState } from "react";
import { Printer, Save } from "lucide-react";
import { toast } from "sonner";
import { api, fmtVND } from "../../lib/api";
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

  return (
    <Dialog open={!!viewInv} onOpenChange={(o) => !o && setViewInv(null)}>
      <DialogContent className="bg-white max-w-lg">
        <DialogHeader><DialogTitle>Chi tiết hoá đơn</DialogTitle></DialogHeader>
        {viewInv && (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Phòng</span><b>{roomMap[viewInv.room_id]?.room_name}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Tháng</span><b className="font-mono-tabular">{viewInv.billing_month}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Ngày phát hành</span><b className="font-mono-tabular">{viewInv.issued_at?.slice(0, 10) || "Chưa phát hành"}</b></div>
            {(viewInv.status === "issued" || viewInv.status === "overdue" || viewInv.status === "paid") && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <Label>Ngày tới hạn thu tiền</Label>
                <div className="flex gap-2 mt-1">
                  <Input
                    type="date"
                    value={dueDate}
                    min={viewInv.issued_at?.slice(0, 10) || undefined}
                    onChange={(e) => setDueDate(e.target.value)}
                    disabled={viewInv.status === "paid" || viewInv.status === "cancelled"}
                  />
                  {viewInv.status !== "paid" && viewInv.status !== "cancelled" && (
                    <Button size="sm" onClick={saveDueDate} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
                      <Save className="h-3.5 w-3.5 mr-1" />Lưu
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Mặc định hệ thống đặt hạn thu sau 5 ngày kể từ ngày phát hành; bạn có thể điều chỉnh.</p>
              </div>
            )}
            <div className="border-t border-slate-100 pt-2 space-y-1">
              <div className="flex justify-between"><span>Tiền thuê</span><span className="font-mono-tabular">{fmtVND(viewInv.room_rent)}</span></div>
              <div className="flex justify-between"><span>Tiền điện ({viewInv.electricity_consumed_kwh} kWh)</span><span className="font-mono-tabular">{fmtVND(viewInv.electricity_amount)}</span></div>
              <div className="flex justify-between"><span>Tiền nước ({viewInv.tenants_count} người)</span><span className="font-mono-tabular">{fmtVND(viewInv.water_amount)}</span></div>
              <div className="flex justify-between"><span>Phí dịch vụ</span><span className="font-mono-tabular">{fmtVND(viewInv.service_amount)}</span></div>
              {viewInv.extra_amount > 0 && <div className="flex justify-between"><span>Phụ phí</span><span className="font-mono-tabular">{fmtVND(viewInv.extra_amount)}</span></div>}
              {viewInv.discount_amount > 0 && <div className="flex justify-between"><span>Giảm trừ</span><span className="font-mono-tabular text-rose-600">-{fmtVND(viewInv.discount_amount)}</span></div>}
            </div>
            <div className="border-t border-slate-100 pt-2 flex justify-between items-center">
              <span className="font-semibold">TỔNG CỘNG</span>
              <span className="font-display text-2xl font-extrabold text-blue-700 font-mono-tabular">{fmtVND(viewInv.total_amount)}</span>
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
