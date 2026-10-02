import { fmtVND } from "../../lib/api";

export function RoomHeader({ room, activeTenants, activeContract, waterPreview }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Phòng {room.room_name}</h1>
          <div className="mt-3 flex gap-4 text-sm text-slate-600 flex-wrap">
            <span>Thuê: <b className="font-mono-tabular text-slate-900">{fmtVND(room.rent_price)}</b></span>
            <span>Điện: <b className="font-mono-tabular text-slate-900">{fmtVND(room.electricity_price_per_kwh)}/kWh</b></span>
            <span>Nước: <b className="font-mono-tabular text-slate-900">{fmtVND(room.water_price_per_person)}/người</b></span>
            <span>DV: <b className="font-mono-tabular text-slate-900">{fmtVND(room.service_fee_per_room)}</b></span>
            <span>Xuất HĐ: <b className="font-mono-tabular text-sky-700">ngày {activeContract?.invoice_issue_day || room.invoice_issue_day || 1}</b></span>
            <span>Hạn thu: <b className="font-mono-tabular text-slate-900">+5 ngày</b></span>
          </div>
        </div>
        <div className="flex gap-3 flex-wrap">
          <div className="bg-blue-50 rounded-xl px-4 py-2 text-center min-w-[110px]">
            <div className="text-[10px] text-blue-700 uppercase tracking-wider">Khách đang ở</div>
            <div className="font-display text-xl font-extrabold text-blue-700 font-mono-tabular" data-testid="active-tenants-count">{activeTenants.length}</div>
          </div>
          <div className="bg-cyan-50 rounded-xl px-4 py-2 text-center min-w-[140px]">
            <div className="text-[10px] text-cyan-700 uppercase tracking-wider">Nước / tháng (dự kiến)</div>
            <div className="font-display text-base font-extrabold text-cyan-700 font-mono-tabular">{fmtVND(waterPreview)}</div>
            <div className="text-[10px] text-cyan-700 font-mono-tabular">{activeTenants.length} × {fmtVND(room.water_price_per_person)}</div>
          </div>
          <div className="bg-emerald-50 rounded-xl px-4 py-2 text-center min-w-[90px]">
            <div className="text-[10px] text-emerald-700 uppercase tracking-wider">Hợp đồng</div>
            <div className="font-display text-xl font-extrabold text-emerald-700">{activeContract ? 1 : 0}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
