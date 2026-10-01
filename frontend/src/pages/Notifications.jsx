import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "../lib/api";
import { Bell, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { Button } from "../components/ui/button";

const ICON = { info: Info, success: CheckCircle2, warning: AlertTriangle };
const COLOR = { info: "bg-blue-50 text-blue-700 border-blue-200", success: "bg-emerald-50 text-emerald-700 border-emerald-200", warning: "bg-amber-50 text-amber-700 border-amber-200" };

export default function Notifications() {
  const [list, setList] = useState([]);
  const load = useCallback(() => api.get("/notifications").then(({ data }) => setList(data)), []);
  useEffect(() => { load(); }, [load]);
  const markRead = async (id) => { await api.post(`/notifications/${id}/read`); load(); };

  return (
    <div className="space-y-6" data-testid="notifications-page">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Thông báo</h1>
        <p className="text-sm text-slate-500 mt-1">Cập nhật tình hình toà nhà, nhắc nhở hoá đơn và tạm trú.</p>
      </div>
      <div className="space-y-3">
        {list.map((n) => {
          const Icon = ICON[n.kind] || Info;
          return (
            <div key={n.id} className={`rounded-2xl border ${COLOR[n.kind]} p-4 flex items-start gap-4 ${n.read ? "opacity-60" : ""}`} data-testid={`noti-${n.id}`}>
              <Icon className="h-5 w-5 mt-0.5 shrink-0" />
              <div className="flex-1">
                <div className="font-semibold">{n.title}</div>
                <div className="text-sm mt-1">{n.message}</div>
                <div className="text-[11px] mt-2 opacity-70">{new Date(n.created_at).toLocaleString("vi-VN")}</div>
              </div>
              {!n.read && <Button size="sm" variant="outline" onClick={() => markRead(n.id)}>Đã đọc</Button>}
            </div>
          );
        })}
        {list.length === 0 && <div className="text-center py-16 text-slate-400"><Bell className="h-10 w-10 mx-auto opacity-30" /><p className="mt-2">Chưa có thông báo</p></div>}
      </div>
    </div>
  );
}
