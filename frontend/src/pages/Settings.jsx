import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { ShieldCheck, UserCog, Mail } from "lucide-react";
import { Button } from "../components/ui/button";

export default function Settings() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const isOwner = user?.role === "owner";

  const loadUsers = useCallback(() => {
    if (isOwner) api.get("/users").then(({ data }) => setUsers(data)).catch(() => {});
  }, [isOwner]);
  useEffect(() => { loadUsers(); }, [loadUsers]);

  const changeRole = async (uid, role) => {
    await api.put(`/users/${uid}/role`, { role });
    toast.success("Đã cập nhật vai trò");
    loadUsers();
  };

  return (
    <div className="space-y-6" data-testid="settings-page">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">Cài đặt & Phân quyền</h1>
        <p className="text-sm text-slate-500 mt-1">Quản lý tài khoản và vai trò truy cập hệ thống.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl">
        <h3 className="font-display font-semibold mb-4">Tài khoản của tôi</h3>
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3"><Mail className="h-4 w-4 text-slate-400" /><span className="text-slate-600 min-w-[90px]">Email</span><b>{user?.email}</b></div>
          <div className="flex items-center gap-3"><UserCog className="h-4 w-4 text-slate-400" /><span className="text-slate-600 min-w-[90px]">Họ tên</span><b>{user?.name}</b></div>
          <div className="flex items-center gap-3"><ShieldCheck className="h-4 w-4 text-slate-400" /><span className="text-slate-600 min-w-[90px]">Vai trò</span>
            <span className={`inline-flex rounded-full px-3 py-0.5 text-xs font-semibold ${user?.role === "owner" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-700"}`}>
              {user?.role === "owner" ? "Chủ nhà – toàn quyền" : "Quản lý vận hành"}
            </span>
          </div>
        </div>
      </div>

      {isOwner && (
        <div className="bg-white rounded-2xl border border-slate-200">
          <div className="p-6 border-b border-slate-100">
            <h3 className="font-display font-semibold">Danh sách người dùng</h3>
            <p className="text-sm text-slate-500 mt-1">Chủ nhà có thể cấp quyền quản lý vận hành cho nhân viên.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500"><tr>
                <th className="text-left px-6 py-3">Email</th><th className="text-left px-6 py-3">Họ tên</th>
                <th className="text-left px-6 py-3">Vai trò</th><th className="text-right px-6 py-3">Thao tác</th>
              </tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-slate-100">
                    <td className="px-6 py-3">{u.email}</td>
                    <td className="px-6 py-3">{u.name}</td>
                    <td className="px-6 py-3"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${u.role === "owner" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-700"}`}>{u.role === "owner" ? "Chủ nhà" : "Quản lý"}</span></td>
                    <td className="px-6 py-3 text-right">
                      {u.id !== user.id && (
                        <select value={u.role} onChange={(e) => changeRole(u.id, e.target.value)} className="h-8 rounded-md border border-slate-200 px-2 bg-white text-xs" data-testid={`role-select-${u.id}`}>
                          <option value="owner">Chủ nhà</option><option value="manager">Quản lý</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
