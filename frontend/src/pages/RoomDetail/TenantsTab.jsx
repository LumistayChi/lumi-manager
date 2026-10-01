import { Edit, UserMinus, UserPlus, Save } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";

export function TenantsTab({
  tenants, activeTenants,
  openAddTenant, openEditTenant, moveOut, moveBack,
  tenantOpen, setTenantOpen, tenantForm, setTenantForm, tenantEditId, submitTenant,
}) {
  return (
    <>
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div className="text-sm text-slate-600">
          Số khách đang ở trong phòng: <b className="font-mono-tabular text-slate-900">{activeTenants.length} người</b>
          <span className="text-xs text-slate-500 ml-2">(dùng để tính tiền nước = số khách × giá/người)</span>
        </div>
        <Button data-testid="add-tenant-btn" onClick={openAddTenant} className="bg-blue-600 hover:bg-blue-700"><UserPlus className="h-4 w-4 mr-2" />Thêm khách</Button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr><th className="text-left px-4 py-3">Họ tên</th><th className="text-left px-4 py-3">SĐT</th>
                <th className="text-left px-4 py-3">CCCD</th><th className="text-left px-4 py-3">Vào ở</th>
                <th className="text-left px-4 py-3">Rời đi</th><th className="text-left px-4 py-3">Trạng thái</th>
                <th className="text-right px-4 py-3">Thao tác</th></tr>
            </thead>
            <tbody>
              {tenants.map((t) => (
                <tr key={t.id} className="border-t border-slate-100 hover:bg-slate-50" data-testid={`tenant-row-${t.id}`}>
                  <td className="px-4 py-3 font-semibold">{t.full_name}</td>
                  <td className="px-4 py-3">{t.phone}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs">{t.identity_number}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs">{t.move_in_date}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs">{t.move_out_date || "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${t.status === "staying" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                      {t.status === "staying" ? "Đang ở" : "Đã rời"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" onClick={() => openEditTenant(t)} data-testid={`edit-tenant-${t.id}`}><Edit className="h-4 w-4" /></Button>
                    {t.status === "staying"
                      ? <Button size="sm" variant="outline" onClick={() => moveOut(t)} data-testid={`moveout-tenant-${t.id}`}><UserMinus className="h-3.5 w-3.5 mr-1" />Rời phòng</Button>
                      : <Button size="sm" variant="outline" onClick={() => moveBack(t)}><UserPlus className="h-3.5 w-3.5 mr-1" />Quay lại</Button>}
                  </td>
                </tr>
              ))}
              {tenants.length === 0 && <tr><td colSpan={7} className="text-center py-10 text-slate-400">Chưa có khách thuê — bấm "Thêm khách"</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={tenantOpen} onOpenChange={setTenantOpen}>
        <DialogContent className="bg-white max-w-lg">
          <DialogHeader><DialogTitle>{tenantEditId ? "Sửa thông tin khách" : "Thêm khách vào phòng"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Họ và tên</Label><Input data-testid="tenant-name" value={tenantForm.full_name} onChange={(e) => setTenantForm({ ...tenantForm, full_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Số điện thoại</Label><Input value={tenantForm.phone} onChange={(e) => setTenantForm({ ...tenantForm, phone: e.target.value })} /></div>
              <div><Label>CCCD/CMND</Label><Input value={tenantForm.identity_number} onChange={(e) => setTenantForm({ ...tenantForm, identity_number: e.target.value })} /></div>
              <div><Label>Ngày sinh</Label><Input type="date" value={tenantForm.birth_date} onChange={(e) => setTenantForm({ ...tenantForm, birth_date: e.target.value })} /></div>
              <div><Label>Ngày vào ở</Label><Input type="date" value={tenantForm.move_in_date} onChange={(e) => setTenantForm({ ...tenantForm, move_in_date: e.target.value })} /></div>
            </div>
            <div><Label>Địa chỉ thường trú</Label><Input value={tenantForm.permanent_address} onChange={(e) => setTenantForm({ ...tenantForm, permanent_address: e.target.value })} /></div>
            {tenantEditId && (
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Trạng thái</Label>
                  <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={tenantForm.status} onChange={(e) => setTenantForm({ ...tenantForm, status: e.target.value })}>
                    <option value="staying">Đang ở</option><option value="left">Đã rời</option>
                  </select>
                </div>
                <div><Label>Ngày rời đi</Label><Input type="date" value={tenantForm.move_out_date || ""} onChange={(e) => setTenantForm({ ...tenantForm, move_out_date: e.target.value })} /></div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTenantOpen(false)}>Huỷ</Button>
            <Button data-testid="tenant-submit" onClick={submitTenant} className="bg-blue-600 hover:bg-blue-700"><Save className="h-4 w-4 mr-2" />{tenantEditId ? "Lưu" : "Thêm"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
