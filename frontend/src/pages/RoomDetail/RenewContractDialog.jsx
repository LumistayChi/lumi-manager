import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";
import { ContractExtraFeesEditor } from "../Contracts/ContractExtraFeesEditor";

export function RenewContractDialog({ renewOpen, setRenewOpen, renewForm, setRenewForm, doRenew }) {
  return (
    <Dialog open={!!renewOpen} onOpenChange={(o) => !o && setRenewOpen(null)}>
      <DialogContent className="bg-white max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Gia hạn hợp đồng</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Ngày hết hạn mới</Label><Input type="date" value={renewForm.new_end_date} onChange={(e) => setRenewForm({ ...renewForm, new_end_date: e.target.value })} /></div>
          <div><Label>Giá thuê mới (₫)</Label><Input type="number" value={renewForm.new_rent_price} onChange={(e) => setRenewForm({ ...renewForm, new_rent_price: +e.target.value })} /></div>
          <div>
            <Label>Ngày xuất hoá đơn hàng tháng cho kỳ gia hạn</Label>
            <Input
              type="number"
              min={1}
              max={31}
              value={renewForm.new_invoice_issue_day || 1}
              onChange={(e) => setRenewForm({ ...renewForm, new_invoice_issue_day: Math.min(31, Math.max(1, +e.target.value || 1)) })}
            />
            <p className="text-[11px] text-slate-500 mt-1">Có thể đổi so với kỳ hợp đồng hiện tại. Hạn thanh toán mặc định là 5 ngày sau ngày xuất.</p>
          </div>
          <ContractExtraFeesEditor fees={renewForm.new_extra_fees || []} setFees={(new_extra_fees) => setRenewForm({ ...renewForm, new_extra_fees })} contractStart={renewOpen?.start_date} contractEnd={renewForm.new_end_date || renewOpen?.end_date} />
        </div>
        <DialogFooter><Button onClick={doRenew} className="bg-blue-600 hover:bg-blue-700">Lưu gia hạn</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
