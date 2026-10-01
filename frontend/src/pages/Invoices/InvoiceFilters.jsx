import { Filter } from "lucide-react";

export function InvoiceFilters({
  STATUS, props, months,
  filterProperty, setFilterProperty,
  filterMonth, setFilterMonth,
  filterStatus, setFilterStatus,
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3 flex gap-3 flex-wrap items-center">
      <Filter className="h-4 w-4 text-slate-400" />
      <select data-testid="filter-property" className="h-9 rounded-md border border-slate-200 px-3 bg-white text-sm" value={filterProperty} onChange={(e) => setFilterProperty(e.target.value)}>
        <option value="all">Tất cả căn hộ</option>{props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select data-testid="filter-month" className="h-9 rounded-md border border-slate-200 px-3 bg-white text-sm" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}>
        <option value="all">Tất cả tháng</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <select data-testid="filter-status" className="h-9 rounded-md border border-slate-200 px-3 bg-white text-sm" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
        <option value="all">Mọi trạng thái</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
    </div>
  );
}
