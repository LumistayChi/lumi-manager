import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { Users, Phone, IdCard } from "lucide-react";
import { Input } from "../components/ui/input";

export default function Tenants() {
  const [list, setList] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");

  const load = useCallback(() => {
    Promise.all([api.get("/tenants"), api.get("/rooms")]).then(([t, r]) => {
      setList(t.data); setRooms(r.data);
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  const roomMap = useMemo(
    () => Object.fromEntries(rooms.map((r) => [r.id, r.room_name])),
    [rooms]
  );
  const filtered = useMemo(
    () =>
      list.filter((t) =>
        (filter === "all" || t.status === filter) &&
        (q === "" || t.full_name.toLowerCase().includes(q.toLowerCase()) || t.phone.includes(q) || t.identity_number?.includes(q))
      ),
    [list, filter, q]
  );
  const stayingCnt = list.filter((t) => t.status === "staying").length;
  const leftCnt = list.filter((t) => t.status === "left").length;

  const exportCsv = () => {
    const rows = [["Họ tên", "SĐT", "CCCD", "Ngày sinh", "Địa chỉ TT", "Phòng", "Ngày vào", "Ngày ra", "Trạng thái"]];
    filtered.forEach((t) => rows.push([t.full_name, t.phone, t.identity_number, t.birth_date, t.permanent_address, roomMap[t.room_id] || "—", t.move_in_date, t.move_out_date, t.status === "staying" ? "Đang ở" : "Đã rời"]));
    const csv = rows.map((r) => r.map((c) => `"${(c || "").toString().replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "khach-thue.csv"; a.click();
  };

  return (
    <div className="space-y-6" data-testid="tenants-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Khách thuê</h1>
          <p className="text-sm text-slate-500 mt-1">Danh sách tất cả khách đang ở và đã rời. Thêm khách vào phòng từ trang Chi tiết phòng.</p>
        </div>
        <button onClick={exportCsv} className="h-10 px-4 rounded-md border border-slate-200 bg-white text-sm hover:bg-slate-50" data-testid="export-tenants-btn">Xuất CSV</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5"><div className="flex items-center justify-between"><div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tổng số khách</div><Users className="h-4 w-4 text-blue-600" /></div><div className="font-display text-2xl font-extrabold mt-2 font-mono-tabular">{list.length}</div></div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5"><div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Đang ở</div><div className="font-display text-2xl font-extrabold text-emerald-600 mt-2 font-mono-tabular">{stayingCnt}</div></div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5"><div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Đã rời</div><div className="font-display text-2xl font-extrabold text-slate-500 mt-2 font-mono-tabular">{leftCnt}</div></div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3 flex gap-3 flex-wrap items-center">
        <Input placeholder="Tìm theo tên, SĐT, CCCD..." value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" data-testid="search-tenant" />
        <select data-testid="filter-tenant-status" className="h-9 rounded-md border border-slate-200 px-3 bg-white text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">Tất cả</option><option value="staying">Đang ở</option><option value="left">Đã rời</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500"><tr>
              <th className="text-left px-4 py-3">Khách thuê</th><th className="text-left px-4 py-3">Liên hệ</th>
              <th className="text-left px-4 py-3">CCCD</th><th className="text-left px-4 py-3">Phòng</th>
              <th className="text-left px-4 py-3">Thời gian ở</th><th className="text-left px-4 py-3">Trạng thái</th>
            </tr></thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} className="border-t border-slate-100 hover:bg-slate-50" data-testid={`tenant-row-${t.id}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-gradient-to-br from-blue-500 to-teal-500 text-white grid place-items-center font-bold">{t.full_name.charAt(0)}</div>
                      <div>
                        <div className="font-semibold">{t.full_name}</div>
                        <div className="text-[11px] text-slate-500">{t.birth_date || "—"}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600"><Phone className="h-3.5 w-3.5 inline mr-1" />{t.phone}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs">{t.identity_number}</td>
                  <td className="px-4 py-3 font-semibold">{roomMap[t.room_id] || "—"}</td>
                  <td className="px-4 py-3 text-xs font-mono-tabular">{t.move_in_date} → {t.move_out_date || "nay"}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${t.status === "staying" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                      {t.status === "staying" ? "Đang ở" : "Đã rời"}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={6} className="text-center py-12 text-slate-400">Không có khách nào</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
