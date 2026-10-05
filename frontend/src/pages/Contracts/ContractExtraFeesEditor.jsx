import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";

export function ContractExtraFeesEditor({ fees = [], setFees, contractStart, contractEnd, compact = false }) {
  const addFee = () => setFees([
    ...fees,
    { id: "", name: "", amount: 0, start_date: contractStart || "", end_date: contractEnd || "", note: "" },
  ]);
  const patch = (idx, values) => setFees(fees.map((f, i) => i === idx ? { ...f, ...values } : f));
  const remove = (idx) => setFees(fees.filter((_, i) => i !== idx));

  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label>Phí ngoài định kỳ theo hợp đồng</Label>
          <p className="text-[11px] text-slate-500 mt-0.5">Tên phí nhập tự do (A, B, C…). Mỗi phí được cộng 1 lần/tháng trong thời hạn đã chọn, không tự chia theo ngày.</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={addFee}><Plus className="h-3.5 w-3.5 mr-1" />Thêm phí</Button>
      </div>
      {fees.length === 0 && <div className="text-xs text-slate-400 py-2">Chưa có phí ngoài.</div>}
      <div className="space-y-2">
        {fees.map((fee, idx) => (
          <div key={fee.id || idx} className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className={`grid ${compact ? "grid-cols-1" : "sm:grid-cols-2"} gap-2`}>
              <div><Label className="text-xs">Tên phí</Label><Input placeholder="VD: Phí A / Phí xe / Phí nội thất" value={fee.name || ""} onChange={(e) => patch(idx, { name: e.target.value })} /></div>
              <div><Label className="text-xs">Số tiền / tháng (₫)</Label><Input type="number" min={0} value={fee.amount || 0} onChange={(e) => patch(idx, { amount: +e.target.value })} /></div>
              <div><Label className="text-xs">Từ ngày</Label><Input type="date" min={contractStart || undefined} max={contractEnd || undefined} value={fee.start_date || ""} onChange={(e) => patch(idx, { start_date: e.target.value })} /></div>
              <div><Label className="text-xs">Đến ngày</Label><Input type="date" min={fee.start_date || contractStart || undefined} max={contractEnd || undefined} value={fee.end_date || ""} onChange={(e) => patch(idx, { end_date: e.target.value })} /></div>
              <div className={compact ? "" : "sm:col-span-2"}><Label className="text-xs">Ghi chú</Label><div className="flex gap-2"><Input placeholder="Tuỳ chọn" value={fee.note || ""} onChange={(e) => patch(idx, { note: e.target.value })} /><Button type="button" size="icon" variant="ghost" onClick={() => remove(idx)} title="Xoá phí"><Trash2 className="h-4 w-4 text-rose-500" /></Button></div></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
