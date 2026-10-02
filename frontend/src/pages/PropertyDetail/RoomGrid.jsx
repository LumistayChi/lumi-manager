import { Link } from "react-router-dom";
import { DoorOpen, Edit, Archive, Users, CalendarClock } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";

export function RoomGrid({ rooms, STATUS, openEdit, archive, changeStatus }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {rooms.map((r) => {
        const s = STATUS[r.status];
        return (
          <div key={r.id} className={`rounded-xl border ${s.border} ${s.bg} p-4 relative group transition-transform hover:-translate-y-0.5`} data-testid={`room-${r.room_name}`}>
            <div className="flex items-start justify-between">
              <DoorOpen className={`h-5 w-5 ${s.text}`} />
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => openEdit(r)} className="p-1 rounded hover:bg-white"><Edit className="h-3.5 w-3.5" /></button>
                <button onClick={() => archive(r)} className="p-1 rounded hover:bg-white"><Archive className="h-3.5 w-3.5 text-slate-500" /></button>
              </div>
            </div>
            <div className="font-display text-xl font-extrabold mt-2">{r.room_name}</div>
            <div className={`inline-flex mt-2 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.text} bg-white/70 border ${s.border}`}>{s.label}</div>
            <div className="mt-3 space-y-0.5 text-xs text-slate-600">
              <div className="font-mono-tabular font-bold text-sm">{fmtVND(r.rent_price)}</div>
              <div className="flex items-center gap-1"><Users className="h-3 w-3" />{r.active_tenants_count || 0} khách</div>
              <div className="flex items-center gap-1 text-sky-700"><CalendarClock className="h-3 w-3" />Xuất HĐ ngày {r.invoice_issue_day || 1} · hạn +5 ngày</div>
            </div>
            <div className="mt-3 flex gap-1">
              <Link to={`/app/rooms/${r.id}`} data-testid={`view-room-${r.id}`} className="flex-1">
                <Button variant="outline" size="sm" className="w-full h-7 text-xs">Chi tiết</Button>
              </Link>
              <select value={r.status} onChange={(e) => changeStatus(r, e.target.value)} className="h-7 text-xs rounded-md border border-slate-200 bg-white px-1">
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
          </div>
        );
      })}
      {rooms.length === 0 && <div className="col-span-full text-center py-12 text-slate-400">Chưa có phòng trong căn hộ này</div>}
    </div>
  );
}
