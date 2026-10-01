import { Link } from "react-router-dom";
import { ArrowLeft, MapPin } from "lucide-react";

export function PropertyHeaderCard({ prop }) {
  return (
    <>
      <Link to="/app/properties" className="inline-flex items-center text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4 mr-1" />Quay lại danh sách</Link>

      <div className="bg-white rounded-2xl border border-slate-200 p-6">
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">{prop.name}</h1>
            <p className="text-sm text-slate-500 mt-1 flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{prop.address}</p>
            {prop.note && <p className="text-xs text-slate-400 mt-1">{prop.note}</p>}
          </div>
          <div className="flex gap-3">
            <div className="bg-slate-50 rounded-xl px-4 py-2 text-center"><div className="text-[10px] text-slate-500 uppercase tracking-wider">Tổng phòng</div><div className="font-display text-xl font-extrabold">{prop.rooms_total}</div></div>
            <div className="bg-emerald-50 rounded-xl px-4 py-2 text-center"><div className="text-[10px] text-emerald-700 uppercase tracking-wider">Đang thuê</div><div className="font-display text-xl font-extrabold text-emerald-700">{prop.rooms_occupied}</div></div>
            <div className="bg-blue-50 rounded-xl px-4 py-2 text-center"><div className="text-[10px] text-blue-700 uppercase tracking-wider">Trống</div><div className="font-display text-xl font-extrabold text-blue-700">{prop.rooms_available}</div></div>
          </div>
        </div>
      </div>
    </>
  );
}
