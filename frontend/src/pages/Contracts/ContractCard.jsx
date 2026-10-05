import { Calendar, RefreshCw, X, ReceiptText } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
const STATUS={active:{label:"Còn hiệu lực",cls:"bg-emerald-50 text-emerald-700"},expiring_soon:{label:"Sắp hết hạn",cls:"bg-amber-50 text-amber-700"},expired:{label:"Đã hết hạn",cls:"bg-rose-50 text-rose-700"},terminated:{label:"Đã thanh lý",cls:"bg-slate-100 text-slate-600"}};
export function ContractCard({ c, openRenew, terminate, openFees }) {
  const s=STATUS[c.display_status]||STATUS.active;
  const feeTotal=(c.extra_fees||[]).reduce((sum,f)=>sum+(Number(f.amount)||0),0);
  return <div className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md" data-testid={`contract-${c.id}`}>
    <div className="flex items-start justify-between gap-2"><div><div className="text-xs text-slate-500 font-mono-tabular">{c.contract_code}</div><h3 className="font-display font-bold mt-1">{c.property_name ? `${c.property_name} · ` : ""}Phòng {c.room_name||"—"}</h3></div><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span></div>
    <div className="mt-3 text-xs text-slate-500 flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{c.start_date} → {c.end_date}</div>
    <div className="mt-3 grid grid-cols-3 gap-2"><div className="rounded-lg bg-blue-50 p-2.5"><div className="text-[10px] uppercase text-blue-700 font-semibold">Thuê</div><div className="font-mono-tabular font-bold text-sm">{fmtVND(c.rent_price)}</div></div><div className="rounded-lg bg-emerald-50 p-2.5"><div className="text-[10px] uppercase text-emerald-700 font-semibold">Cọc</div><div className="font-mono-tabular font-bold text-sm">{fmtVND(c.deposit_amount)}</div></div><div className="rounded-lg bg-amber-50 p-2.5"><div className="text-[10px] uppercase text-amber-700 font-semibold">Phí ngoài</div><div className="font-mono-tabular font-bold text-sm">{fmtVND(feeTotal)}</div></div></div>
    <div className="mt-3 text-xs text-slate-500">👤 {(c.tenant_names||[]).join(", ")||"—"}</div>
    <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" className="flex-1" onClick={()=>openFees(c)}><ReceiptText className="h-3.5 w-3.5 mr-1" />Phí ngoài</Button>{(c.display_status==="active"||c.display_status==="expiring_soon")&&<><Button size="sm" variant="outline" className="flex-1" onClick={()=>openRenew(c)}><RefreshCw className="h-3.5 w-3.5 mr-1" />Gia hạn</Button><Button size="sm" variant="outline" onClick={()=>terminate(c)}><X className="h-3.5 w-3.5" /></Button></>}</div>
  </div>;
}
