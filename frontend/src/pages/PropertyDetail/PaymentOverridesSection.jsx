import { Plus, CreditCard, Edit, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";

export function PaymentOverridesSection({
  overrides, openAddOverride, openEditOverride, removeOverride,
  ovOpen, setOvOpen, ovForm, setOvForm, ovEditing, submitOverride, copyFromLatest, uploadQr,
}) {
  return (
    <>
      <div className="pt-4">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div>
            <h2 className="font-display text-xl font-bold flex items-center gap-2"><CreditCard className="h-5 w-5 text-blue-600" />Thông tin thanh toán theo tháng</h2>
            <p className="text-xs text-slate-500 mt-1">Cấu hình riêng số TK, QR, tiêu đề hoá đơn cho từng tháng. Nếu tháng không được cấu hình, hệ thống dùng thông tin mặc định của căn hộ.</p>
          </div>
          <Button onClick={openAddOverride} className="bg-blue-600 hover:bg-blue-700" data-testid="add-override-btn"><Plus className="h-4 w-4 mr-2" />Thêm cấu hình tháng</Button>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {overrides.map((ov) => (
            <div key={ov.billing_month} className="bg-white rounded-2xl border border-slate-200 p-5" data-testid={`override-${ov.billing_month}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Tháng</div>
                  <div className="font-display text-xl font-extrabold font-mono-tabular">{ov.billing_month}</div>
                </div>
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" onClick={() => openEditOverride(ov)}><Edit className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => removeOverride(ov)}><Trash2 className="h-4 w-4 text-rose-500" /></Button>
                </div>
              </div>
              <div className="mt-3 space-y-1 text-xs text-slate-600">
                <div><b>NH:</b> {ov.payment_bank_name || "—"}</div>
                <div><b>STK:</b> <span className="font-mono-tabular">{ov.payment_account_number || "—"}</span></div>
                <div><b>Chủ TK:</b> {ov.payment_account_holder || "—"}</div>
              </div>
              {ov.payment_qr_image && <img src={ov.payment_qr_image} alt="QR" className="mt-3 h-20 w-20 object-contain border rounded" />}
            </div>
          ))}
          {overrides.length === 0 && <div className="col-span-full text-center py-10 text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200">Chưa có cấu hình tháng riêng — dùng thông tin mặc định của căn hộ.</div>}
        </div>
      </div>

      <Dialog open={ovOpen} onOpenChange={setOvOpen}>
        <DialogContent className="bg-white max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Thông tin thanh toán cho tháng</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div className="flex-1">
                <Label>Tháng áp dụng</Label>
                <Input type="month" value={ovForm.billing_month} onChange={(e) => setOvForm({ ...ovForm, billing_month: e.target.value })} disabled={ovEditing} data-testid="override-month" />
                <p className="text-[11px] text-slate-500 mt-1">Mọi hoá đơn thuộc căn hộ này có tháng = {ovForm.billing_month} sẽ dùng thông tin bên dưới.</p>
              </div>
              {!ovEditing && overrides.length > 0 && (
                <Button type="button" variant="outline" onClick={copyFromLatest} data-testid="copy-from-prev-btn" className="shrink-0">
                  Copy từ tháng {overrides[0].billing_month}
                </Button>
              )}
            </div>
            <div><Label>Tiêu đề hoá đơn (tuỳ chọn)</Label><Input placeholder="Dùng mặc định nếu để trống" value={ovForm.invoice_title} onChange={(e) => setOvForm({ ...ovForm, invoice_title: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Ngân hàng</Label><Input value={ovForm.payment_bank_name} onChange={(e) => setOvForm({ ...ovForm, payment_bank_name: e.target.value })} data-testid="override-bank" /></div>
              <div><Label>Số TK</Label><Input value={ovForm.payment_account_number} onChange={(e) => setOvForm({ ...ovForm, payment_account_number: e.target.value })} /></div>
              <div className="col-span-2"><Label>Chủ TK</Label><Input value={ovForm.payment_account_holder} onChange={(e) => setOvForm({ ...ovForm, payment_account_holder: e.target.value })} /></div>
              <div className="col-span-2"><Label>Nội dung chuyển khoản (mẫu)</Label><Input value={ovForm.payment_transfer_note} onChange={(e) => setOvForm({ ...ovForm, payment_transfer_note: e.target.value })} /></div>
            </div>
            <div>
              <Label>Ảnh QR chuyển khoản</Label>
              <input type="file" accept="image/*" data-testid="override-qr-upload" onChange={(e) => uploadQr(e, (v) => setOvForm((p) => ({ ...p, payment_qr_image: v })))} className="block w-full text-sm text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
              <p className="text-[11px] text-slate-500 mt-1">Để trống → tự sinh VietQR từ NH + STK.</p>
              {ovForm.payment_qr_image && (
                <div className="mt-2 flex items-start gap-3">
                  <img src={ovForm.payment_qr_image} alt="QR" className="h-24 w-24 object-contain border rounded" />
                  <Button type="button" variant="outline" size="sm" onClick={() => setOvForm({ ...ovForm, payment_qr_image: "" })}>Xoá ảnh</Button>
                </div>
              )}
            </div>
            <div>
              <Label>Ghi chú trên hoá đơn</Label>
              <textarea rows={4} className="w-full rounded-md border border-slate-200 p-3 text-sm font-mono" value={ovForm.payment_notes} onChange={(e) => setOvForm({ ...ovForm, payment_notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOvOpen(false)}>Huỷ</Button>
            <Button onClick={submitOverride} className="bg-blue-600 hover:bg-blue-700" data-testid="override-submit">Lưu</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
