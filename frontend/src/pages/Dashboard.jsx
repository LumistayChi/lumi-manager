import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmtVND } from "../lib/api";
import {
  Building2,
  DoorOpen,
  Users,
  Receipt,
  AlertCircle,
  Clock,
  AlertTriangle,
  FileWarning,
  CalendarClock,
  CircleDollarSign,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";

const Stat = ({ icon: Icon, label, value, hint, color }) => (
  <div className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-shadow" data-testid={`stat-${label}`}>
    <div className="flex items-center justify-between">
      <div className={`h-10 w-10 rounded-xl ${color} grid place-items-center`}><Icon className="h-5 w-5" /></div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
    </div>
    <div className="mt-4 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono-tabular">{value}</div>
    {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
  </div>
);

const AlertCounter = ({ icon: Icon, label, count, tone, testId }) => {
  const tones = {
    sky: "border-sky-200 bg-sky-50 text-sky-800",
    orange: "border-orange-200 bg-orange-50 text-orange-800",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    rose: "border-rose-200 bg-rose-50 text-rose-800",
  };
  return (
    <div className={`rounded-2xl border p-4 ${tones[tone]}`} data-testid={testId}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="h-4 w-4 shrink-0" />
          <div className="text-xs font-semibold leading-tight">{label}</div>
        </div>
        <div className="font-display text-2xl font-extrabold font-mono-tabular">{count}</div>
      </div>
    </div>
  );
};

export default function Dashboard() {
  const [s, setS] = useState(null);
  const [alerts, setAlerts] = useState({
    expiring_contracts: [],
    invoice_issue_due_today: [],
    invoice_issue_overdue: [],
    payment_due_today: [],
    payment_overdue: [],
  });
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState("");
  const [alertsUpdatedAt, setAlertsUpdatedAt] = useState(null);

  const loadAlerts = useCallback(async () => {
    setAlertsLoading(true);
    setAlertsError("");
    try {
      const { data } = await api.get("/alerts");
      // Replace the snapshot instead of merging with the previous one. This avoids
      // keeping stale issue alerts after a contract expires or is liquidated.
      setAlerts({
        expiring_contracts: data.expiring_contracts || [],
        invoice_issue_due_today: data.invoice_issue_due_today || [],
        invoice_issue_overdue: data.invoice_issue_overdue || [],
        payment_due_today: data.payment_due_today || [],
        payment_overdue: data.payment_overdue || [],
        overdue_invoices: data.overdue_invoices || [],
        as_of_date: data.as_of_date,
        timezone: data.timezone,
        issue_overdue_retention_days: data.issue_overdue_retention_days,
        invoice_issue_contract_policy: data.invoice_issue_contract_policy,
      });
      setAlertsUpdatedAt(new Date());
    } catch (err) {
      setAlertsError(err?.response?.data?.detail || "Không tải được cảnh báo. Vui lòng thử lại.");
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  const load = useCallback(() => {
    api.get("/dashboard/summary").then(({ data }) => setS(data));
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    load();
    // Keep an open dashboard reasonably fresh without polling aggressively.
    const timer = window.setInterval(loadAlerts, 120000);
    return () => window.clearInterval(timer);
  }, [load, loadAlerts]);

  if (!s) return <div className="text-slate-500">Đang tải...</div>;

  const chart = (s.monthly || []).map((m) => ({ month: m.month, "Tổng": m.total, "Đã thu": m.paid }));
  const asOfDate = alerts.as_of_date || new Date().toISOString().slice(0, 10);
  const isLiveIssueAlert = (item) =>
    (!item.contract_status || item.contract_status === "active") &&
    (!item.contract_start_date || item.contract_start_date <= asOfDate) &&
    (!item.contract_end_date || item.contract_end_date >= asOfDate);
  const issueDueToday = (alerts.invoice_issue_due_today || []).filter(isLiveIssueAlert);
  const issueOverdue = (alerts.invoice_issue_overdue || []).filter(isLiveIssueAlert);
  const paymentDueToday = alerts.payment_due_today || [];
  const paymentOverdue = alerts.payment_overdue || alerts.overdue_invoices || [];
  const invoiceAlertCount = issueDueToday.length + issueOverdue.length + paymentDueToday.length + paymentOverdue.length;

  return (
    <div className="space-y-6" data-testid="dashboard-page">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Tổng quan</h1>
        <p className="text-sm text-slate-500 mt-1">Chào mừng trở lại! Dưới đây là tình hình hôm nay.</p>
      </div>

      {/* Invoice & collection alert center: always visible so users know the feature is active. */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5" data-testid="billing-alert-center">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display font-bold text-lg">Cảnh báo hóa đơn & thu tiền</h2>
            <p className="text-xs text-slate-500 mt-1">
              Theo lịch riêng của từng phòng · ngày hệ thống {alerts.as_of_date || "—"} {alerts.timezone ? `(${alerts.timezone})` : ""}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Chỉ cảnh báo xuất HĐ cho hợp đồng còn hiệu lực hôm nay · quá hạn xuất HĐ được giữ tối đa 30 ngày.
              {alertsUpdatedAt ? ` · Cập nhật lúc ${alertsUpdatedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAlerts}
              disabled={alertsLoading}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              title="Làm mới cảnh báo"
              data-testid="refresh-billing-alerts"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${alertsLoading ? "animate-spin" : ""}`} />
              {alertsLoading ? "Đang tải" : "Làm mới"}
            </button>
            {!alertsLoading && invoiceAlertCount === 0 && !alertsError && (
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Không có cảnh báo cần xử lý
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <AlertCounter icon={CalendarClock} label="Đến ngày xuất HĐ" count={alertsLoading ? "…" : issueDueToday.length} tone="sky" testId="count-invoice-issue-due" />
          <AlertCounter icon={FileWarning} label="Quá hạn xuất HĐ" count={alertsLoading ? "…" : issueOverdue.length} tone="orange" testId="count-invoice-issue-overdue" />
          <AlertCounter icon={CircleDollarSign} label="Đến hạn thu tiền" count={alertsLoading ? "…" : paymentDueToday.length} tone="amber" testId="count-payment-due" />
          <AlertCounter icon={AlertTriangle} label="Quá hạn thu tiền" count={alertsLoading ? "…" : paymentOverdue.length} tone="rose" testId="count-payment-overdue" />
        </div>

        {alertsError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {alertsError}
          </div>
        )}

        {invoiceAlertCount > 0 && (
          <div className="grid lg:grid-cols-2 gap-4 mt-5">
            {issueDueToday.length > 0 && (
              <div className="bg-sky-50 border border-sky-200 rounded-2xl p-5" data-testid="invoice-issue-due-list">
                <div className="flex items-center gap-2 mb-3">
                  <CalendarClock className="h-5 w-5 text-sky-700" />
                  <h3 className="font-display font-bold text-sky-900">Đến ngày xuất hóa đơn <span className="font-mono-tabular">({issueDueToday.length})</span></h3>
                </div>
                <div className="space-y-2 max-h-72 overflow-auto pr-1">
                  {issueDueToday.map((inv, idx) => (
                    <Link key={`${inv.room_id}-${inv.billing_month}-${idx}`} to="/app/invoices" className="flex items-center gap-3 p-3 rounded-xl bg-white hover:bg-sky-100/60 border border-sky-100 transition-colors">
                      <div className="h-9 w-9 rounded-lg bg-sky-100 grid place-items-center shrink-0"><CalendarClock className="h-4 w-4 text-sky-700" /></div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold truncate">Phòng {inv.room_name} · {inv.property_name}</div>
                        <div className="text-[11px] text-slate-500">Tháng {inv.billing_month} · phải phát hành hôm nay {inv.issue_date}{inv.has_draft ? " · đã có bản nháp" : ""}</div>
                      </div>
                      <div className="text-xs font-bold text-sky-700 shrink-0">Hôm nay</div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {issueOverdue.length > 0 && (
              <div className="bg-orange-50 border border-orange-200 rounded-2xl p-5" data-testid="invoice-issue-overdue-list">
                <div className="flex items-center gap-2 mb-3">
                  <FileWarning className="h-5 w-5 text-orange-700" />
                  <h3 className="font-display font-bold text-orange-900">Quá hạn xuất hóa đơn <span className="font-mono-tabular">({issueOverdue.length})</span></h3>
                </div>
                <div className="space-y-2 max-h-72 overflow-auto pr-1">
                  {issueOverdue.map((inv, idx) => (
                    <Link key={`${inv.room_id}-${inv.billing_month}-${idx}`} to="/app/invoices" className="flex items-center gap-3 p-3 rounded-xl bg-white hover:bg-orange-100/60 border border-orange-100 transition-colors">
                      <div className="h-9 w-9 rounded-lg bg-orange-100 grid place-items-center shrink-0"><FileWarning className="h-4 w-4 text-orange-700" /></div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold truncate">Phòng {inv.room_name} · {inv.property_name}</div>
                        <div className="text-[11px] text-slate-500">Tháng {inv.billing_month} · lịch xuất {inv.issue_date}{inv.has_draft ? " · đã có bản nháp" : ""}</div>
                      </div>
                      <div className="text-xs font-bold text-orange-700 shrink-0">Trễ {inv.days_late} ngày</div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {paymentDueToday.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5" data-testid="payment-due-list">
                <div className="flex items-center gap-2 mb-3">
                  <CircleDollarSign className="h-5 w-5 text-amber-700" />
                  <h3 className="font-display font-bold text-amber-900">Đến hạn thu tiền hôm nay <span className="font-mono-tabular">({paymentDueToday.length})</span></h3>
                </div>
                <div className="space-y-2 max-h-72 overflow-auto pr-1">
                  {paymentDueToday.map((inv) => (
                    <Link key={inv.invoice_id} to="/app/invoices" className="flex items-center gap-3 p-3 rounded-xl bg-white hover:bg-amber-100/60 border border-amber-100 transition-colors">
                      <div className="h-9 w-9 rounded-lg bg-amber-100 grid place-items-center shrink-0"><Receipt className="h-4 w-4 text-amber-700" /></div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold truncate">Phòng {inv.room_name} · {inv.property_name}</div>
                        <div className="text-[11px] text-slate-500">Tháng {inv.billing_month} · hạn thu hôm nay {inv.due_date}</div>
                      </div>
                      <div className="font-mono-tabular font-bold text-amber-700 text-sm shrink-0">{fmtVND(inv.outstanding_amount ?? inv.total_amount)}</div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {paymentOverdue.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5" data-testid="payment-overdue-list">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle className="h-5 w-5 text-rose-700" />
                  <h3 className="font-display font-bold text-rose-900">Quá hạn thu tiền <span className="font-mono-tabular">({paymentOverdue.length})</span></h3>
                </div>
                <div className="space-y-2 max-h-72 overflow-auto pr-1">
                  {paymentOverdue.map((inv) => (
                    <Link key={inv.invoice_id} to="/app/invoices" className="flex items-center gap-3 p-3 rounded-xl bg-white hover:bg-rose-100/60 border border-rose-100 transition-colors" data-testid={`alert-invoice-${inv.invoice_id}`}>
                      <div className="h-9 w-9 rounded-lg bg-rose-100 grid place-items-center shrink-0"><Receipt className="h-4 w-4 text-rose-700" /></div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold truncate">Phòng {inv.room_name} · {inv.property_name}</div>
                        <div className="text-[11px] text-slate-500">Tháng {inv.billing_month} · hạn thu {inv.due_date} · trễ {inv.days_overdue} ngày</div>
                      </div>
                      <div className="font-mono-tabular font-bold text-rose-700 text-sm shrink-0">{fmtVND(inv.outstanding_amount ?? inv.total_amount)}</div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {alerts.expiring_contracts?.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5" data-testid="contract-alerts-section">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="h-5 w-5 text-amber-700" />
            <h3 className="font-display font-bold text-amber-900">Hợp đồng sắp hết hạn <span className="font-mono-tabular">({alerts.expiring_contracts.length})</span></h3>
          </div>
          <div className="grid lg:grid-cols-2 gap-2">
            {alerts.expiring_contracts.map((c) => (
              <Link key={c.contract_id} to={`/app/rooms/${c.room_id}`} className="flex items-center gap-3 p-2.5 rounded-lg bg-white hover:bg-amber-100/50 border border-amber-100 transition-colors" data-testid={`alert-contract-${c.contract_id}`}>
                <div className="h-9 w-9 rounded-lg bg-amber-100 grid place-items-center shrink-0"><Clock className="h-4 w-4 text-amber-700" /></div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">Phòng {c.room_name} · {c.property_name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{c.tenant_names.join(", ") || "—"} · HĐ {c.contract_code}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-extrabold text-amber-700 font-mono-tabular text-lg leading-none">{c.days_remaining}d</div>
                  <div className="text-[10px] text-slate-500 font-mono-tabular">{c.end_date}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat icon={Building2} label="Căn hộ" value={s.properties} hint={`${s.rooms_total} phòng`} color="bg-blue-50 text-blue-600" />
        <Stat icon={DoorOpen} label="Lấp đầy" value={`${s.occupancy_pct}%`} hint={`${s.rooms_occupied}/${s.rooms_total} phòng`} color="bg-emerald-50 text-emerald-600" />
        <Stat icon={Users} label="Khách đang ở" value={s.tenants_staying} hint="Thực tế trong phòng" color="bg-indigo-50 text-indigo-600" />
        <Stat icon={Receipt} label="HĐ chưa thu" value={fmtVND(s.revenue_unpaid)} hint={`${s.unpaid_count} hoá đơn`} color="bg-rose-50 text-rose-600" />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="font-display font-semibold mb-4">Doanh thu theo tháng</h3>
          <div style={{ width: "100%", height: 280 }}>
            <ResponsiveContainer>
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v/1000000).toFixed(0)}tr`} />
                <Tooltip formatter={(v) => fmtVND(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Tổng" fill="#2563EB" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Đã thu" fill="#0D9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <h3 className="font-display font-semibold mb-3">Tình trạng phòng</h3>
            <div className="space-y-3">
              {[
                { l: "Đang thuê", v: s.rooms_occupied, c: "bg-emerald-500" },
                { l: "Trống", v: s.rooms_available, c: "bg-blue-500" },
                { l: "Bảo trì", v: s.rooms_maintenance, c: "bg-amber-500" },
              ].map((r) => (
                <div key={r.l}>
                  <div className="flex justify-between text-xs mb-1"><span className="text-slate-600">{r.l}</span><b>{r.v}</b></div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${r.c}`} style={{ width: `${s.rooms_total ? (r.v / s.rooms_total) * 100 : 0}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-blue-600 mt-0.5" />
            <div className="text-xs text-blue-800">Mỗi phòng chỉ ghi chỉ số điện <b>1 lần/tháng</b>, hoá đơn cũng chỉ xuất <b>1 lần/tháng</b>.</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Doanh thu đã thu</div>
          <div className="font-display text-2xl font-extrabold text-emerald-600 mt-2 font-mono-tabular">{fmtVND(s.revenue_paid)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Phòng trống</div>
          <div className="font-display text-2xl font-extrabold text-blue-600 mt-2 font-mono-tabular">{s.rooms_available}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Phòng đang thuê</div>
          <div className="font-display text-2xl font-extrabold text-slate-900 mt-2 font-mono-tabular">{s.rooms_occupied}</div>
        </div>
      </div>
    </div>
  );
}
