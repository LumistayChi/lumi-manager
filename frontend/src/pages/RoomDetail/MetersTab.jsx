import { Plus, Trash2, ShieldCheck } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../../components/ui/dialog";

export function MetersTab({
  room, meters, nowMonth, hasReadingThisMonth,
  meterOpen, setMeterOpen, meterForm, setMeterForm, addMeter, onMeterMonthChange,
  user, isAdmin, meterWriteAccess, deleteMeter,
}) {
  return (
    <>
      <div className={`rounded-xl border p-4 text-sm ${isAdmin ? "bg-blue-50 border-blue-100 text-blue-800" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
        <div className="font-semibold flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{isAdmin ? "Quyền Admin / Chủ nhà" : "Quyền Quản lý"}</div>
        <div className="mt-1">
          {isAdmin
            ? "Có thể ghi chỉ số mọi tháng và xoá bản ghi chỉ số điện của phòng này."
            : `Chỉ được ghi/sửa trong ±3 ngày quanh ngày xuất HĐ của phòng (ngày ${room.invoice_issue_day || 1}).`}
        </div>
      </div>

      <div className="flex justify-end items-center gap-3 flex-wrap">
        {hasReadingThisMonth && (
          <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-md" data-testid="meter-locked-msg">
            Đã ghi chỉ số kỳ {meterForm.billing_month} — không thể ghi lại
          </span>
        )}
        {!isAdmin && room && meterWriteAccess && !meterWriteAccess.allowed && (
          <span className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-md">
            Ngoài cửa sổ ghi chỉ số ±3 ngày
          </span>
        )}
        <Dialog open={meterOpen} onOpenChange={setMeterOpen}>
          <DialogTrigger asChild>
            <Button data-testid="add-meter-btn" className="bg-blue-600 hover:bg-blue-700" disabled={!isAdmin && !meterWriteAccess?.allowed}>
              <Plus className="h-4 w-4 mr-2" />Ghi chỉ số điện
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-white max-w-md">
            <DialogHeader><DialogTitle>Ghi chỉ số điện · 1 lần/tháng</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Tháng</Label>
                <Input type="month" value={meterForm.billing_month} onChange={(e) => onMeterMonthChange(e.target.value)} disabled={!isAdmin} />
                {!isAdmin && meterWriteAccess && (
                  <p className={`text-[11px] mt-1 ${meterWriteAccess.allowed ? "text-emerald-700" : "text-rose-600"}`}>
                    {meterWriteAccess.allowed
                      ? `Được ghi từ ${meterWriteAccess.windowStart} đến ${meterWriteAccess.windowEnd}; ngày xuất HĐ ${meterWriteAccess.issueDate}.`
                      : "Hiện không nằm trong thời gian được phép ghi chỉ số cho kỳ này."}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Chỉ số đầu kỳ</Label>
                  <Input type="number" value={meterForm.previous_reading} onChange={(e) => setMeterForm({ ...meterForm, previous_reading: +e.target.value })} />
                  <p className="text-[11px] text-slate-500 mt-1">Tự lấy từ chỉ số cuối gần nhất trước tháng này. Có thể sửa nếu số liệu thực tế khác.</p>
                </div>
                <div><Label>Chỉ số cuối kỳ</Label><Input type="number" value={meterForm.current_reading} onChange={(e) => setMeterForm({ ...meterForm, current_reading: +e.target.value })} /></div>
              </div>
              <div className="rounded-lg bg-blue-50 p-3 text-sm">
                Tiêu thụ: <b className="font-mono-tabular">{Math.max(0, meterForm.current_reading - meterForm.previous_reading)} kWh</b><br/>
                Tiền điện: <b className="font-mono-tabular text-blue-700">{fmtVND(Math.max(0, meterForm.current_reading - meterForm.previous_reading) * room.electricity_price_per_kwh)}</b>
              </div>
            </div>
            <DialogFooter><Button onClick={addMeter} disabled={hasReadingThisMonth || (!isAdmin && !meterWriteAccess?.allowed)} className="bg-blue-600 hover:bg-blue-700">Lưu</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500"><tr>
              <th className="text-left px-4 py-3">Tháng</th><th className="text-right px-4 py-3">Chỉ số đầu</th>
              <th className="text-right px-4 py-3">Chỉ số cuối</th><th className="text-right px-4 py-3">Tiêu thụ</th>
              <th className="text-right px-4 py-3">Đơn giá</th><th className="text-right px-4 py-3">Thành tiền</th>
              {isAdmin && <th className="text-right px-4 py-3">Thao tác</th>}
            </tr></thead>
            <tbody>
              {meters.map((m) => (
                <tr key={m.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-mono-tabular">{m.billing_month}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">{m.previous_reading}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">{m.current_reading}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-bold">{m.consumed_kwh} kWh</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-xs">{fmtVND(m.unit_price)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-bold">{fmtVND(m.amount)}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <Button variant="outline" size="sm" className="text-rose-600 hover:text-rose-700 hover:bg-rose-50" onClick={() => deleteMeter(m)}>
                        <Trash2 className="h-3.5 w-3.5 mr-1" />Xoá
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
              {meters.length === 0 && <tr><td colSpan={isAdmin ? 7 : 6} className="text-center py-10 text-slate-400">Chưa có bản ghi điện</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
