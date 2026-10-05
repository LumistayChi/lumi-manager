import { Plus, RefreshCw, X } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../../components/ui/dialog";
import { ContractExtraFeesEditor } from "../Contracts/ContractExtraFeesEditor";

export function ContractsTab({
  room, contracts, activeTenants, activeContract,
  contractOpen, setContractOpen, contractForm, setContractForm,
  addContract, toggleContractTenant,
  openRenew, terminate, openFees,
}) {
  return (
    <>
      <div className="flex justify-end">
        <Dialog open={contractOpen} onOpenChange={setContractOpen}>
          <DialogTrigger asChild>
            <Button data-testid="add-contract-room-btn" className="bg-blue-600 hover:bg-blue-700" disabled={!!activeContract}>
              <Plus className="h-4 w-4 mr-2" />Tạo hợp đồng cho phòng này
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-white max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Tạo hợp đồng · Phòng {room.room_name}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Mã hợp đồng (tuỳ chọn)</Label><Input placeholder="Tự sinh" value={contractForm.contract_code} onChange={(e) => setContractForm({ ...contractForm, contract_code: e.target.value })} /></div>
                <div><Label>Ngày bắt đầu</Label><Input type="date" value={contractForm.start_date} onChange={(e) => setContractForm({ ...contractForm, start_date: e.target.value })} /></div>
                <div><Label>Ngày kết thúc</Label><Input type="date" value={contractForm.end_date} onChange={(e) => setContractForm({ ...contractForm, end_date: e.target.value })} data-testid="room-contract-end" /></div>
                <div><Label>Giá thuê (₫/tháng)</Label><Input type="number" value={contractForm.rent_price} onChange={(e) => setContractForm({ ...contractForm, rent_price: +e.target.value })} /></div>
                <div><Label>Tiền cọc (₫)</Label><Input type="number" value={contractForm.deposit_amount} onChange={(e) => setContractForm({ ...contractForm, deposit_amount: +e.target.value })} /></div>
                <div>
                  <Label>Ngày xuất hoá đơn / tháng</Label>
                  <Input type="number" min={1} max={31} value={contractForm.invoice_issue_day || 1} onChange={(e) => setContractForm({ ...contractForm, invoice_issue_day: Math.min(31, Math.max(1, +e.target.value || 1)) })} />
                  <div className="text-[10px] text-slate-500 mt-1">Mặc định theo phòng. Có thể đổi cho kỳ hợp đồng mới.</div>
                </div>
              </div>
              <div>
                <Label>Chọn khách của phòng</Label>
                <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 p-2 space-y-1">
                  {activeTenants.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-50 cursor-pointer text-sm">
                      <input type="checkbox" checked={contractForm.tenant_ids.includes(t.id)} onChange={() => toggleContractTenant(t.id)} />
                      <span>{t.full_name}</span><span className="text-xs text-slate-500 ml-auto">{t.phone}</span>
                    </label>
                  ))}
                  {activeTenants.length === 0 && <div className="text-xs text-slate-400 p-2">Chưa có khách — thêm ở tab "Khách thuê"</div>}
                </div>
              </div>
              <ContractExtraFeesEditor fees={contractForm.extra_fees || []} setFees={(extra_fees) => setContractForm({ ...contractForm, extra_fees })} contractStart={contractForm.start_date} contractEnd={contractForm.end_date} />
              <div><Label>Ghi chú</Label><Input value={contractForm.note} onChange={(e) => setContractForm({ ...contractForm, note: e.target.value })} /></div>
            </div>
            <DialogFooter><Button data-testid="room-contract-submit" onClick={addContract} className="bg-blue-600 hover:bg-blue-700">Tạo hợp đồng</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      {activeContract ? (
        <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
          Phòng đang có hợp đồng còn hiệu lực — thanh lý hoặc chờ hết hạn trước khi tạo hợp đồng chồng thời gian.
        </div>
      ) : contracts.some((c) => c.display_status === "expired") ? (
        <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
          Hợp đồng cũ đã hết hạn và được giữ lại làm lịch sử. Bạn có thể tạo hợp đồng mới cho phòng này.
        </div>
      ) : null}
      <div className="grid gap-4">
        {contracts.map((c) => (
          <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="font-display font-bold">{c.contract_code}</div>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                c.display_status === "expiring_soon" ? "bg-amber-50 text-amber-700" :
                c.display_status === "expired" ? "bg-rose-50 text-rose-700" :
                c.display_status === "terminated" ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"}`}>
                {c.display_status === "expiring_soon" ? `Sắp hết hạn (${c.days_remaining} ngày)` :
                 c.display_status === "expired" ? "Đã hết hạn" :
                 c.display_status === "terminated" ? "Đã thanh lý" : "Còn hiệu lực"}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><div className="text-slate-500 text-xs">Thời hạn</div><div className="font-mono-tabular">{c.start_date} → {c.end_date}</div></div>
              <div><div className="text-slate-500 text-xs">Tiền cọc</div><div className="font-mono-tabular font-bold">{fmtVND(c.deposit_amount)}</div></div>
              <div><div className="text-slate-500 text-xs">Giá thuê</div><div className="font-mono-tabular font-bold">{fmtVND(c.rent_price)}</div></div>
              <div><div className="text-slate-500 text-xs">Khách thuê</div><div>{c.tenant_ids?.length || 0} người</div></div>
              <div><div className="text-slate-500 text-xs">Chu kỳ hoá đơn</div><div className="font-mono-tabular font-semibold">Ngày {c.invoice_issue_day || room.invoice_issue_day || 1} · hạn +5 ngày</div></div>
              <div><div className="text-slate-500 text-xs">Phí ngoài</div><div className="font-mono-tabular font-semibold">{(c.extra_fees || []).length} khoản · {fmtVND((c.extra_fees || []).reduce((sum, f) => sum + (Number(f.amount) || 0), 0))}/tháng</div></div>
            </div>
            {(c.display_status === "active" || c.display_status === "expiring_soon") ? (
              <div className="mt-4 flex gap-2 flex-wrap">
                <Button size="sm" variant="outline" onClick={() => openFees(c)}>Sửa phí ngoài</Button>
                <Button size="sm" variant="outline" className="flex-1" onClick={() => openRenew(c)}><RefreshCw className="h-3.5 w-3.5 mr-1" />Gia hạn</Button>
                <Button size="sm" variant="outline" className="flex-1" onClick={() => terminate(c)}><X className="h-3.5 w-3.5 mr-1" />Thanh lý</Button>
              </div>
            ) : (
              <div className="mt-4"><Button size="sm" variant="outline" onClick={() => openFees(c)}>Xem / sửa phí ngoài</Button></div>
            )}
          </div>
        ))}
        {contracts.length === 0 && <div className="text-center py-12 text-slate-400">Chưa có hợp đồng</div>}
      </div>
    </>
  );
}
