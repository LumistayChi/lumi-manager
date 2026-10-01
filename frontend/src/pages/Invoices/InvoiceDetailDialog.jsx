import { Printer } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";

export function InvoiceDetailDialog({ viewInv, setViewInv, roomMap }) {
  return (
    <Dialog open={!!viewInv} onOpenChange={(o) => !o && setViewInv(null)}>
      <DialogContent className="bg-white max-w-lg">
        <DialogHeader><DialogTitle>Chi tiết hoá đơn</DialogTitle></DialogHeader>
        {viewInv && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Phòng</span><b>{roomMap[viewInv.room_id]?.room_name}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Tháng</span><b className="font-mono-tabular">{viewInv.billing_month}</b></div>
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
