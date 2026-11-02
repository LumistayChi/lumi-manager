import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { LayoutDashboard, Building2, Users, FileText, Zap, Receipt, Bell, Settings, LogOut, Menu, WalletCards, BookOpen } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/button";
import { LumiLogo } from "../components/LumiLogo";

const NAV = [
  { to: "/app", label: "Tổng quan", icon: LayoutDashboard, end: true },
  { to: "/app/properties", label: "Căn hộ / Nhà trọ", icon: Building2 },
  { to: "/app/tenants", label: "Khách thuê", icon: Users },
  { to: "/app/contracts", label: "Hợp đồng", icon: FileText },
  { to: "/app/meter-readings", label: "Ghi chỉ số điện", icon: Zap },
  { to: "/app/invoices", label: "Hoá đơn", icon: Receipt },
  { to: "/app/finance", label: "Chi phí & Lợi nhuận", icon: WalletCards },
  { to: "/app/notifications", label: "Thông báo", icon: Bell },
  { to: "/app/knowledge", label: "Kiến thức AI", icon: BookOpen, ownerOnly: true },
  { to: "/app/settings", label: "Cài đặt", icon: Settings },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  const doLogout = async () => { await logout(); toast.success("Đã đăng xuất"); nav("/"); };

  const Sidebar = (
    <aside className="w-[260px] shrink-0 bg-white border-r border-slate-200 h-screen flex flex-col sticky top-0">
      <div className="px-5 py-5 border-b border-slate-100 flex items-center gap-3">
        <LumiLogo size={42} />
        <div>
          <div className="font-display font-extrabold tracking-tight">LUMI STAY</div>
          <div className="text-[10px] text-slate-500 -mt-0.5 uppercase tracking-wider">Quản lý nhà trọ</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV.filter((item) => !item.ownerOnly || user?.role === "owner").map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setOpen(false)}
            data-testid={`nav-${item.to.split("/").pop() || "dashboard"}`}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`
            }>
            <item.icon className="h-4 w-4" />{item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-100 p-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-blue-500 to-teal-500 grid place-items-center text-white font-bold text-sm">
            {(user?.name || user?.email || "U").charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate" data-testid="user-name">{user?.name || user?.email}</div>
            <div className="text-[11px] text-slate-500 uppercase tracking-wider">{user?.role === "owner" ? "Chủ nhà" : "Quản lý"}</div>
          </div>
          <Button data-testid="logout-btn" variant="ghost" size="icon" onClick={doLogout}><LogOut className="h-4 w-4" /></Button>
        </div>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      <div className="hidden lg:block">{Sidebar}</div>
      {open && (<>
        <div className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden" onClick={() => setOpen(false)} />
        <div className="fixed left-0 top-0 z-50 lg:hidden">{Sidebar}</div>
      </>)}
      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 glass border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button className="lg:hidden" onClick={() => setOpen(true)} data-testid="menu-toggle"><Menu className="h-5 w-5" /></button>
            <div className="font-display font-semibold text-slate-900">Bảng điều khiển LUMI</div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-2 rounded-full px-3 py-1 bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-100">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Hoạt động
          </span>
        </header>
        <div className="p-4 sm:p-6 lg:p-8"><Outlet /></div>
      </main>
    </div>
  );
}
