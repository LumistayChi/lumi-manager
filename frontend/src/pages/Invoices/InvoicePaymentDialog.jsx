import { useEffect, useMemo, useState } from "react";
import { Banknote, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api, fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";

const todayStr = () => new Date().toISOString().slice(0, 10);

export function InvoicePaymentDialog({ payInv, setPayInv, roomMap, onUpdated }) {
  const outstanding = useMemo(() => {
    if (!payInv) return 0;
    if (payInv.outstanding_amount != null) return Number(payInv.outstanding_amount) || 0;
    return Math.max(0, (Number(payInv.total_amount) || 0) - (Number(payInv.amount_paid) || 0));
  }, [payInv]);

  const [amount, setAmount] = useState(0);
  const [paymentDate, setPaymentDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!payInv) return;
    setAmount(outstanding);
    setPaymentDate(todayStr());
    setNote("");
  }, [payInv, outstanding]);

  const submit = async () => {
    const value = Number(amount);
    if (!payInv) return;
    if (!value || value <= 0) return toast.error("Nhập số tiền thực tế đã thu");
    if (value > outstanding + 0.01) return toast.error("Số tiền thu không thể vượt số còn nợ");
    try {
      setSaving(true);
      const { data } = await api.post(`/invoices/${payInv.id}/payments`, {
        amount: value,
        payment_date: paymentDate,
        note,
      });
      const remain = Number(data.outstanding_amount) || 0;
      toast.success(remain <= 0.01 ? "Đã thu đủ hoá đơn" : `Đã ghi nhận thu tiền. Còn nợ ${fmtVND(remain)}`);
      setPayInv(null);
      onUpdated?.();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không ghi nhận được khoản thu");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!payInv} onOpenChange={(o) => !o && setPayInv(null)}>
      <DialogContent className="bg-white max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Banknote className="h-5 w-5 text-emerald-600" />Xác nhận thu tiền</DialogTitle>
        </DialogHeader>
        {payInv && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm space-y-2">
              <div className="flex justify-between"><span className="text-slate-500">Phòng</span><b>{roomMap[payInv.room_id]?.room_name || "—"}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Tháng</span><b>{payInv.billing_month}</b></div>
              <div className="flex justify-between"><span>Tổng phải thu</span><b className="font-mono-tabular">{fmtVND(payInv.total_amount)}</b></div>
              <div className="flex justify-between"><span>Đã thu trước đó</span><b className="font-mono-tabular text-emerald-700">{fmtVND(payInv.amount_paid || 0)}</b></div>
              <div className="border-t border-slate-200 pt-2 flex justify-between"><span className="font-semibold">Còn nợ</span><b className="font-mono-tabular text-rose-700">{fmtVND(outstanding)}</b></div>
            </div>

            <div>
              <Label>Số tiền thực tế thu được</Label>
              <Input type="number" min="0" max={outstanding} value={amount} onChange={(e) => setAmount(e.target.value)} />
              <p className="text-[11px] text-slate-500 mt-1">Mặc định bằng toàn bộ số còn nợ. Có thể nhập ít hơn để ghi nhận thu một phần.</p>
            </div>
            <div>
              <Label>Ngày thu tiền</Label>
              <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
            <div>
              <Label>Ghi chú</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Chuyển khoản lần 1" />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={submit} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
            <CheckCircle2 className="h-4 w-4 mr-2" />{saving ? "Đang lưu..." : "Xác nhận khoản thu"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
