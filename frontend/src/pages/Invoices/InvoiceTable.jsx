import { Banknote, Send, X, Printer, Eye, AlertTriangle } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";

const shortDate = (value) => value ? value.slice(0, 10) : "—";

export function InvoiceTable({ filtered, roomMap, propMap, STATUS, setViewInv, setPayInv, setStatus, cancel }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[1250px]">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500"><tr>
            <th className="text-left px-4 py-3">Phòng</th><th className="text-left px-4 py-3">Tháng</th>
            <th className="text-left px-4 py-3">Phát hành</th><th className="text-left px-4 py-3">Hạn thu</th>
            <th className="text-right px-4 py-3">Thuê</th><th className="text-right px-4 py-3">Điện</th>
            <th className="text-right px-4 py-3">Nước</th><th className="text-right px-4 py-3">DV</th><th className="text-right px-4 py-3">Phí HĐ</th>
            <th className="text-right px-4 py-3">Tổng</th><th className="text-right px-4 py-3">Đã thu</th><th className="text-right px-4 py-3">Còn nợ</th>
            <th className="text-left px-4 py-3">Trạng thái</th><th className="text-right px-4 py-3">Thao tác</th>
          </tr></thead>
          <tbody>
            {filtered.map((i) => {
              const r = roomMap[i.room_id];
              const s = STATUS[i.status] || STATUS.draft;
              const paid = Number(i.amount_paid) || (i.status === "paid" ? Number(i.total_amount) || 0 : 0);
              const outstanding = i.outstanding_amount != null ? Number(i.outstanding_amount) || 0 : Math.max(0, (Number(i.total_amount) || 0) - paid);
              const partialDebt = paid > 0.01 && outstanding > 0.01;
              const debtWarning = partialDebt || i.status === "overdue";
              const carried = !!i.debt_carried_to_invoice_id;
              return (
                <tr key={i.id} className={`border-t border-slate-100 ${debtWarning ? "bg-rose-50 hover:bg-rose-100/70" : "hover:bg-slate-50"}`}>
                  <td className="px-4 py-3"><div className="font-semibold">{r?.room_name || "—"}</div><div className="text-[11px] text-slate-500">{propMap[r?.property_id]?.name}</div></td>
                  <td className="px-4 py-3 font-mono-tabular">{i.billing_month}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs">{shortDate(i.issued_at)}</td>
                  <td className={`px-4 py-3 font-mono-tabular text-xs ${i.status === "overdue" ? "text-rose-700 font-semibold" : ""}`}>{i.due_date || "—"}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-xs">{fmtVND(i.room_rent)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-xs">{fmtVND(i.electricity_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-xs">{fmtVND(i.water_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-xs">{fmtVND(i.service_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-xs text-amber-700">{fmtVND(i.contract_extra_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-bold text-blue-700">{fmtVND(i.total_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700">{fmtVND(paid)}</td>
                  <td className={`px-4 py-3 text-right font-mono-tabular font-bold ${outstanding > 0.01 ? "text-rose-700" : "text-emerald-700"}`}>{fmtVND(outstanding)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>
                      {partialDebt && <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700"><AlertTriangle className="h-3 w-3" />Còn nợ</span>}
                      {carried && <span className="text-[10px] font-semibold text-amber-700">Nợ đã chuyển kỳ sau</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" onClick={() => setViewInv(i)}><Eye className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => window.open(`/invoices/${i.id}/print`, "_blank")} data-testid={`print-${i.id}`} title="Xuất hoá đơn mẫu"><Printer className="h-4 w-4" /></Button>
                    {i.status === "draft" && <Button size="sm" variant="outline" onClick={() => setStatus(i, "issued")} data-testid={`issue-${i.id}`}><Send className="h-3.5 w-3.5 mr-1" />Phát hành</Button>}
                    {(i.status === "issued" || i.status === "overdue") && outstanding > 0.01 && !carried && (
                      <Button size="sm" variant="outline" onClick={() => setPayInv(i)} data-testid={`pay-${i.id}`} className={partialDebt ? "border-rose-300 text-rose-700" : ""}>
                        <Banknote className="h-3.5 w-3.5 mr-1" />{paid > 0.01 ? "Thu thêm" : "Thu tiền"}
                      </Button>
                    )}
                    {paid <= 0.01 && i.status !== "cancelled" && !carried && <Button size="icon" variant="ghost" onClick={() => cancel(i)}><X className="h-4 w-4 text-rose-500" /></Button>}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={14} className="text-center py-12 text-slate-400">Chưa có hoá đơn</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
