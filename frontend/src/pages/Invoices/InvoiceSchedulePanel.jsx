import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Save } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";

const currentMonth = new Date().toISOString().slice(0, 7);

export function InvoiceSchedulePanel({ properties }) {
  const [month, setMonth] = useState(currentMonth);
  const [schedules, setSchedules] = useState([]);
  const [draftDates, setDraftDates] = useState({});
  const [saving, setSaving] = useState(null);

  const activeProperties = useMemo(
    () => properties.filter((p) => p.status !== "inactive"),
    [properties]
  );

  const load = useCallback(async () => {
    if (!month) return;
    try {
      const { data } = await api.get("/invoice-schedules", { params: { billing_month: month } });
      setSchedules(data);
      setDraftDates(Object.fromEntries(data.map((s) => [s.property_id, s.issue_date])));
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không tải được lịch xuất hoá đơn");
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const minDate = `${month}-01`;
  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const maxDate = `${month}-${String(lastDay).padStart(2, "0")}`;

  const save = async (propertyId) => {
    const issueDate = draftDates[propertyId];
    if (!issueDate) return toast.error("Chọn ngày xuất hoá đơn");
    try {
      setSaving(propertyId);
      await api.put(`/properties/${propertyId}/invoice-schedules/${month}`, {
        billing_month: month,
        issue_date: issueDate,
      });
      toast.success("Đã lưu ngày xuất hoá đơn");
      await load();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không lưu được lịch xuất hoá đơn");
    } finally {
      setSaving(null);
    }
  };

  const remove = async (propertyId) => {
    if (!window.confirm("Xoá lịch xuất hoá đơn tháng này của căn nhà?")) return;
    try {
      await api.delete(`/properties/${propertyId}/invoice-schedules/${month}`);
      toast.success("Đã xoá lịch");
      await load();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Không xoá được lịch");
    }
  };

  const scheduleMap = Object.fromEntries(schedules.map((s) => [s.property_id, s]));

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4" data-testid="invoice-schedule-panel">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-blue-600" />
            <h2 className="font-display font-bold text-lg">Lịch xuất hoá đơn theo tháng</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">Đến ngày đã đặt, Dashboard sẽ cảnh báo các phòng có hợp đồng trong tháng nhưng chưa phát hành hoá đơn.</p>
        </div>
        <div className="w-44">
          <Label>Tháng áp dụng</Label>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        {activeProperties.map((property) => {
          const saved = scheduleMap[property.id];
          return (
            <div key={property.id} className="rounded-xl border border-slate-200 p-4 bg-slate-50/50">
              <div className="font-semibold text-sm">{property.name}</div>
              <div className="text-[11px] text-slate-500 truncate mb-3">{property.address}</div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-44">
                  <Label>Ngày xuất hoá đơn</Label>
                  <Input
                    type="date"
                    min={minDate}
                    max={maxDate}
                    value={draftDates[property.id] || ""}
                    onChange={(e) => setDraftDates((v) => ({ ...v, [property.id]: e.target.value }))}
                  />
                </div>
                <Button size="sm" onClick={() => save(property.id)} disabled={saving === property.id} className="bg-blue-600 hover:bg-blue-700">
                  <Save className="h-3.5 w-3.5 mr-1" />{saved ? "Cập nhật" : "Lưu"}
                </Button>
                {saved && <Button size="sm" variant="ghost" onClick={() => remove(property.id)} className="text-rose-600">Xoá</Button>}
              </div>
            </div>
          );
        })}
        {activeProperties.length === 0 && <div className="text-sm text-slate-400">Chưa có căn nhà đang hoạt động.</div>}
      </div>
    </section>
  );
}
