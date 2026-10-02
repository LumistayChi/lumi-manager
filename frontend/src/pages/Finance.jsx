import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api, fmtVND } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { Plus, Pencil, Trash2, WalletCards, TrendingUp, TrendingDown, ReceiptText, House, Zap, Droplets, Layers3 } from "lucide-react";

const CATEGORY = {
  electricity: "Điện tổng",
  water: "Nước tổng",
  wifi: "Wi‑Fi / Internet",
  repair: "Sửa chữa / Bảo trì",
  rent: "Tiền thuê chủ nhà",
  cleaning: "Vệ sinh",
  salary: "Lương / Nhân sự",
  tax: "Thuế / Phí",
  other: "Chi phí khác",
};

const CATEGORY_OPTIONS = Object.entries(CATEGORY);
const localNow = new Date();
const currentMonth = `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, "0")}`;
const today = `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, "0")}-${String(localNow.getDate()).padStart(2, "0")}`;
const emptyExpense = {
  billing_month: currentMonth,
  category: "electricity",
  amount: 0,
  description: "",
  expense_date: today,
};

function StatCard({ label, value, icon: Icon, tone = "slate", hint }) {
  const tones = {
    blue: "bg-blue-50 text-blue-700",
    emerald: "bg-emerald-50 text-emerald-700",
    rose: "bg-rose-50 text-rose-700",
    amber: "bg-amber-50 text-amber-700",
    slate: "bg-slate-100 text-slate-700",
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">{label}</div>
        <div className={`h-9 w-9 rounded-xl grid place-items-center ${tones[tone]}`}><Icon className="h-4 w-4" /></div>
      </div>
      <div className="mt-3 font-display text-xl sm:text-2xl font-extrabold font-mono-tabular">{fmtVND(value)}</div>
      {hint && <div className="text-[11px] text-slate-500 mt-1">{hint}</div>}
    </div>
  );
}

function MarginCard({ label, data = {}, icon: Icon, description }) {
  const profit = Number(data.profit || 0);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-display font-bold text-slate-900">{label}</div>
          {description && <div className="text-[11px] text-slate-500 mt-0.5">{description}</div>}
        </div>
        <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 grid place-items-center"><Icon className="h-5 w-5" /></div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div><div className="text-[10px] uppercase tracking-wider text-slate-400">Doanh thu</div><div className="font-semibold font-mono-tabular mt-1">{fmtVND(data.revenue)}</div></div>
        <div><div className="text-[10px] uppercase tracking-wider text-slate-400">Chi phí</div><div className="font-semibold font-mono-tabular text-rose-700 mt-1">{fmtVND(data.cost)}</div></div>
        <div><div className="text-[10px] uppercase tracking-wider text-slate-400">Lợi nhuận</div><div className={`font-bold font-mono-tabular mt-1 ${profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{fmtVND(profit)}</div></div>
      </div>
    </div>
  );
}

function BreakdownCell({ data = {} }) {
  const profit = Number(data.profit || 0);
  return (
    <div className="min-w-[155px] text-xs space-y-1">
      <div className="flex justify-between gap-3"><span className="text-slate-400">DT</span><b className="font-mono-tabular">{fmtVND(data.revenue)}</b></div>
      <div className="flex justify-between gap-3"><span className="text-slate-400">CP</span><span className="font-mono-tabular text-rose-700">{fmtVND(data.cost)}</span></div>
      <div className="flex justify-between gap-3 border-t border-slate-100 pt-1"><span className="font-semibold">LN</span><b className={`font-mono-tabular ${profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{fmtVND(profit)}</b></div>
    </div>
  );
}

export default function Finance() {
  const [month, setMonth] = useState(currentMonth);
  const [report, setReport] = useState({ properties: [], totals: {} });
  const [loading, setLoading] = useState(true);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [form, setForm] = useState({ ...emptyExpense });
  const [editId, setEditId] = useState(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/finance/monthly", { params: { billing_month: month } });
      setReport(data);
      return data;
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không tải được báo cáo tài chính");
      return null;
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { loadReport(); }, [loadReport]);

  const selectedPropertyId = selectedProperty?.property_id;
  useEffect(() => {
    if (!selectedPropertyId) return;
    const fresh = report.properties?.find((p) => p.property_id === selectedPropertyId);
    if (fresh) setSelectedProperty(fresh);
  }, [report, selectedPropertyId]);

  const loadExpenses = useCallback(async (propertyId, billingMonth = month) => {
    const { data } = await api.get("/property-expenses", { params: { property_id: propertyId, billing_month: billingMonth } });
    setExpenses(data);
  }, [month]);

  const openProperty = async (row) => {
    setSelectedProperty(row);
    setForm({ ...emptyExpense, billing_month: month, expense_date: today });
    setEditId(null);
    await loadExpenses(row.property_id, month);
    setExpenseOpen(true);
  };

  const startEdit = (expense) => {
    setEditId(expense.id);
    setForm({
      billing_month: expense.billing_month,
      category: expense.category,
      amount: expense.amount,
      description: expense.description || "",
      expense_date: expense.expense_date || today,
    });
  };

  const resetForm = () => {
    setEditId(null);
    setForm({ ...emptyExpense, billing_month: month, expense_date: today });
  };

  const saveExpense = async () => {
    if (!selectedProperty) return;
    if (!form.amount || Number(form.amount) <= 0) return toast.error("Nhập số tiền chi phí lớn hơn 0");
    try {
      if (editId) {
        await api.put(`/property-expenses/${editId}`, { ...form, amount: Number(form.amount) });
        toast.success("Đã cập nhật khoản chi");
      } else {
        await api.post(`/properties/${selectedProperty.property_id}/expenses`, { ...form, amount: Number(form.amount) });
        toast.success("Đã thêm khoản chi");
      }
      resetForm();
      await Promise.all([loadExpenses(selectedProperty.property_id, month), loadReport()]);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không lưu được khoản chi");
    }
  };

  const removeExpense = async (expense) => {
    if (!window.confirm(`Xoá khoản chi ${CATEGORY[expense.category] || "này"} ${fmtVND(expense.amount)}?`)) return;
    try {
      await api.delete(`/property-expenses/${expense.id}`);
      toast.success("Đã xoá khoản chi");
      await Promise.all([loadExpenses(selectedProperty.property_id, month), loadReport()]);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không xoá được khoản chi");
    }
  };

  const totals = report.totals || {};
  const totalBreakdown = totals.breakdown || {};
  const selectedBreakdown = selectedProperty?.breakdown || {};
  const selectedTotal = useMemo(() => expenses.reduce((sum, x) => sum + Number(x.amount || 0), 0), [expenses]);

  return (
    <div className="space-y-6" data-testid="finance-page">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Chi phí & Lợi nhuận</h1>
          <p className="text-sm text-slate-500 mt-1">Theo dõi lợi nhuận tổng và bóc tách riêng tiền phòng, điện, nước theo từng căn hộ / nhà trọ.</p>
        </div>
        <div className="w-[190px]">
          <Label>Tháng báo cáo</Label>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} data-testid="finance-month" />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard label="Doanh thu HĐ" value={totals.billed_revenue} icon={ReceiptText} tone="blue" hint="Phát sinh của tháng, không tính nợ kỳ trước" />
        <StatCard label="Đã thu" value={totals.paid_revenue} icon={WalletCards} tone="emerald" hint="Số tiền đã ghi nhận thu trên các HĐ tháng này" />
        <StatCard label="Tổng chi phí" value={totals.total_expense} icon={TrendingDown} tone="rose" />
        <StatCard label="LN theo HĐ" value={totals.operating_profit} icon={TrendingUp} tone={(totals.operating_profit || 0) >= 0 ? "emerald" : "rose"} hint="Doanh thu phát sinh − Chi phí" />
        <StatCard label="LN dòng tiền" value={totals.cash_profit} icon={TrendingUp} tone={(totals.cash_profit || 0) >= 0 ? "emerald" : "rose"} hint="Đã thu − Chi phí" />
      </div>

      <div>
        <div className="flex items-end justify-between gap-3 mb-3">
          <div>
            <h2 className="font-display text-lg font-bold">Cơ cấu doanh thu & lợi nhuận toàn hệ thống</h2>
            <p className="text-xs text-slate-500 mt-1">Bóc tách theo dòng tiền phát sinh trên hóa đơn tháng {month}.</p>
          </div>
        </div>
        <div className="grid lg:grid-cols-3 gap-4">
          <MarginCard label="Tiền phòng" data={totalBreakdown.rent} icon={House} description="DT tiền phòng − chi phí thuê nhà" />
          <MarginCard label="Tiền điện" data={totalBreakdown.electricity} icon={Zap} description="DT điện − hóa đơn điện tổng" />
          <MarginCard label="Tiền nước" data={totalBreakdown.water} icon={Droplets} description="DT nước − chi phí nước tổng" />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-display font-bold">Lợi nhuận từng nhà · {month}</h2>
          <p className="text-xs text-slate-500 mt-1">DT = doanh thu · CP = chi phí · LN = lợi nhuận.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1350px]">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Nhà / Căn hộ</th>
                <th className="text-left px-4 py-3">Tiền phòng</th>
                <th className="text-left px-4 py-3">Tiền điện</th>
                <th className="text-left px-4 py-3">Tiền nước</th>
                <th className="text-right px-4 py-3">Doanh thu HĐ</th>
                <th className="text-right px-4 py-3">Đã thu</th>
                <th className="text-right px-4 py-3">Tổng chi phí</th>
                <th className="text-right px-4 py-3">LN tổng</th>
                <th className="text-right px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.properties?.map((row) => (
                <tr key={row.property_id} className="hover:bg-slate-50/60 align-top">
                  <td className="px-4 py-4 min-w-[220px]">
                    <div className="font-semibold text-slate-900">{row.property_name}</div>
                    <div className="text-xs text-slate-500 truncate max-w-[320px]">{row.property_address}</div>
                    <div className="text-[11px] text-slate-400 mt-1">{row.invoice_count || 0} hóa đơn</div>
                  </td>
                  <td className="px-4 py-4"><BreakdownCell data={row.breakdown?.rent} /></td>
                  <td className="px-4 py-4"><BreakdownCell data={row.breakdown?.electricity} /></td>
                  <td className="px-4 py-4"><BreakdownCell data={row.breakdown?.water} /></td>
                  <td className="px-4 py-4 text-right font-mono-tabular font-semibold">{fmtVND(row.billed_revenue)}</td>
                  <td className="px-4 py-4 text-right font-mono-tabular text-emerald-700 font-semibold">{fmtVND(row.paid_revenue)}</td>
                  <td className="px-4 py-4 text-right font-mono-tabular text-rose-700 font-semibold">{fmtVND(row.total_expense)}</td>
                  <td className={`px-4 py-4 text-right font-mono-tabular font-bold ${row.operating_profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{fmtVND(row.operating_profit)}</td>
                  <td className="px-4 py-4 text-right"><Button variant="outline" size="sm" onClick={() => openProperty(row)}>Chi tiết / Chi phí</Button></td>
                </tr>
              ))}
              {!loading && report.properties?.length === 0 && (
                <tr><td colSpan="9" className="text-center py-10 text-slate-400">Chưa có căn hộ / nhà trọ.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs text-blue-900 leading-relaxed">
        <b>Cách tính:</b> Tiền phòng = tổng dòng <b>Tiền thuê</b> trên hóa đơn − chi phí <b>Tiền thuê chủ nhà</b>. Điện = doanh thu điện trên hóa đơn − <b>Điện tổng</b>. Nước = doanh thu nước trên hóa đơn − <b>Nước tổng</b>. Các khoản phí dịch vụ, phụ phí, giảm trừ và chi phí khác vẫn được tính vào lợi nhuận tổng, nhưng không gộp vào ba nhóm trên. Nợ kỳ trước không được tính lại thành doanh thu của tháng mới.
      </div>

      <Dialog open={expenseOpen} onOpenChange={(v) => { setExpenseOpen(v); if (!v) resetForm(); }}>
        <DialogContent className="bg-white max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chi phí & cơ cấu lợi nhuận · {selectedProperty?.property_name} · {month}</DialogTitle>
          </DialogHeader>

          {selectedProperty && (
            <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
              <MarginCard label="Tiền phòng" data={selectedBreakdown.rent} icon={House} />
              <MarginCard label="Điện" data={selectedBreakdown.electricity} icon={Zap} />
              <MarginCard label="Nước" data={selectedBreakdown.water} icon={Droplets} />
              <MarginCard label="Khác" data={selectedBreakdown.other} icon={Layers3} description="DV, phụ phí, giảm trừ và chi phí khác" />
            </div>
          )}

          <div className="grid lg:grid-cols-3 gap-5 mt-2">
            <div className="lg:col-span-1 rounded-xl border border-slate-200 p-4 space-y-3 h-fit">
              <div className="font-semibold">{editId ? "Sửa khoản chi" : "Thêm khoản chi"}</div>
              <div>
                <Label>Loại chi phí</Label>
                <select className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div>
                <Label>Số tiền</Label>
                <Input type="number" min="0" step="1000" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" />
              </div>
              <div>
                <Label>Ngày chi</Label>
                <Input type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
              </div>
              <div>
                <Label>Ghi chú</Label>
                <textarea rows={3} className="w-full rounded-md border border-slate-200 p-3 text-sm" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="VD: Hóa đơn điện EVN tháng 10" />
              </div>
              <div className="flex gap-2">
                {editId && <Button variant="outline" className="flex-1" onClick={resetForm}>Huỷ sửa</Button>}
                <Button className="flex-1 bg-blue-600 hover:bg-blue-700" onClick={saveExpense}><Plus className="h-4 w-4 mr-1" />{editId ? "Cập nhật" : "Thêm"}</Button>
              </div>
            </div>

            <div className="lg:col-span-2">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="font-semibold">Các khoản chi đã ghi nhận</div>
                  <div className="text-xs text-slate-500">Tổng: <b className="text-rose-700">{fmtVND(selectedTotal)}</b></div>
                </div>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="text-left px-3 py-2">Loại</th><th className="text-left px-3 py-2">Ngày / Ghi chú</th><th className="text-right px-3 py-2">Số tiền</th><th className="w-20"></th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {expenses.map((x) => (
                        <tr key={x.id}>
                          <td className="px-3 py-3 font-medium">{CATEGORY[x.category] || x.category}</td>
                          <td className="px-3 py-3"><div className="font-mono-tabular text-xs">{x.expense_date || "—"}</div><div className="text-xs text-slate-500 max-w-[260px] break-words">{x.description || "—"}</div></td>
                          <td className="px-3 py-3 text-right font-mono-tabular font-semibold text-rose-700">{fmtVND(x.amount)}</td>
                          <td className="px-2 py-3"><div className="flex justify-end"><Button variant="ghost" size="icon" onClick={() => startEdit(x)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" onClick={() => removeExpense(x)}><Trash2 className="h-4 w-4 text-rose-500" /></Button></div></td>
                        </tr>
                      ))}
                      {expenses.length === 0 && <tr><td colSpan="4" className="text-center py-8 text-slate-400">Chưa có chi phí trong tháng này.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setExpenseOpen(false)}>Đóng</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
