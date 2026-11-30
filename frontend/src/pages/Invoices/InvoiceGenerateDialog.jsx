import { ChevronDown, Plus, CreditCard } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { InvoicePaymentFields, paymentFieldsFrom } from "./InvoicePaymentFields";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "../../components/ui/dialog";

export function InvoiceGenerateDialog({ open, setOpen, rooms, propMap, form, setForm, preview, generate, profiles = [], isOwner = false }) {
  const [resolved, setResolved] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [editingPayment, setEditingPayment] = useState(false);
  const [loadingPayment, setLoadingPayment] = useState(false);
  const room = rooms.find((r) => r.id === form.room_id);
  const propertyId = room?.property_id;
  useEffect(() => {
    if (!open || !propertyId || !form.billing_month) { setResolved(null); setChosen(null); return; }
    let active = true;
    setLoadingPayment(true);
    setResolved(null);
    setChosen(null);
    setEditingPayment(false);
    setForm((old) => ({ ...old, invoice_profile_id: null, payment_info: null, remember_payment_for_month: false }));
    api.get('/invoice-profiles/resolved', { params: { property_id: propertyId, billing_month: form.billing_month } })
      .then(({ data }) => { if (active) setResolved(data); })
      .catch((e) => { if (active) { setResolved(null); toast.error(e.response?.data?.detail || 'Không tải được thông tin chuyển khoản'); } })
      .finally(() => { if (active) setLoadingPayment(false); });
    return () => { active = false; };
    // Reset only when house/month changes, not when editing another field in the form.
  }, [open, propertyId, form.billing_month, setForm]);
  const payInfo = form.payment_info || (form.invoice_profile_id ? chosen : resolved?.info);
  const selectedProfileName = form.invoice_profile_id ? (profiles.find((p) => p.id === form.invoice_profile_id)?.name || 'Mẫu đã chọn') :
    (resolved?.source === 'monthly' ? 'Cấu hình đã lưu riêng cho nhà trong tháng này' :
      resolved?.source === 'house_profile' ? 'Mẫu mặc định của nhà' : 'Thông tin lưu tại nhà');
  const selectInvoiceProfile = async (value) => {
    setEditingPayment(false);
    if (!value) { setChosen(null); setForm((old) => ({ ...old, invoice_profile_id: null, payment_info: null })); return; }
    try {
      setLoadingPayment(true);
      const { data } = await api.get(`/invoice-profiles/${value}`);
      setChosen(paymentFieldsFrom(data));
      setForm((old) => ({ ...old, invoice_profile_id: value, payment_info: null }));
    } catch (e) { toast.error(e.response?.data?.detail || 'Không tải được mẫu'); }
    finally { setLoadingPayment(false); }
  };

  const manualExtras = form.manual_extra_items || [{ name: "", amount: form.extra_amount || 0 }];
  const setManualExtras = (items) => {
    const next = items.length ? items : [{ name: "", amount: 0 }];
    setForm({ ...form, manual_extra_items: next,
      extra_amount: next.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0) });
  };
  const manualDiscounts = form.manual_discount_items || [{ name: "", amount: form.discount_amount || 0 }];
  const setManualDiscounts = (items) => {
    const next = items.length ? items : [{ name: "", amount: 0 }];
    setForm({ ...form, manual_discount_items: next,
      discount_amount: next.reduce((sum, item) => sum + (Math.max(0, Number(item.amount) || 0)), 0) });
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button data-testid="add-invoice-btn" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-2" />Tạo hoá đơn tháng</Button></DialogTrigger>
      <DialogContent className="!flex w-[calc(100vw-1rem)] max-w-lg max-h-[calc(100vh-1.5rem)] flex-col gap-0 overflow-hidden bg-white p-0">
        <DialogHeader className="shrink-0 border-b border-slate-100 px-5 py-4 pr-12"><DialogTitle>Tạo hoá đơn tự động</DialogTitle></DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4" tabIndex={0} aria-label="Nội dung tạo hoá đơn, cuộn để xem thêm">
          <div><Label>Phòng</Label>
            <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value, due_date: "" })} data-testid="invoice-room">
              <option value="">— Chọn —</option>
              {rooms.filter((r) => r.status === "occupied").map((r) => <option key={r.id} value={r.id}>{propMap[r.property_id]?.name} · {r.room_name}</option>)}
            </select>
          </div>
          <div><Label>Tháng</Label><Input type="month" value={form.billing_month} onChange={(e) => setForm({ ...form, billing_month: e.target.value, due_date: "" })} /></div>
          <div>
            <Label>Hạn thanh toán</Label>
            <Input
              type="date"
              value={form.due_date || ""}
              min={preview?.scheduled_issue_date || undefined}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              data-testid="invoice-due-date"
            />
            <p className="text-[11px] text-slate-500 mt-1">Mặc định = ngày xuất hoá đơn của phòng + 5 ngày. Bạn có thể đổi riêng cho phòng/kỳ này trước khi tạo và phát hành hoá đơn.</p>
          </div>
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/30 p-3" data-testid="manual-extra-inputs">
            <div className="flex items-center justify-between gap-3">
              <Label>Thu thêm / Phụ phí bổ sung</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setManualExtras([...manualExtras, { name: "", amount: 0 }])}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Thêm khoản
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">Nhập từng khoản thu thêm với tên cụ thể; các phí theo hợp đồng và khoản thu tự động được liệt kê riêng.</p>
            {manualExtras.map((item, idx) => (
              <div className="flex items-end gap-2" key={idx}>
                <div className="min-w-0 flex-[2]">
                  <Label className="text-xs">Tên khoản thu thêm</Label>
                  <Input aria-label={`Tên khoản thu thêm ${idx + 1}`} placeholder="VD: Phí vệ sinh cuối kỳ" maxLength={160}
                    value={item.name} onChange={(e) => setManualExtras(manualExtras.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} />
                </div>
                <div className="min-w-0 flex-1">
                  <Label className="text-xs">Số tiền (₫)</Label>
                  <Input aria-label={`Số tiền thu thêm ${idx + 1}`} type="number" min="0" value={item.amount}
                    onChange={(e) => setManualExtras(manualExtras.map((x, i) => i === idx ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x))} />
                </div>
                {manualExtras.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" aria-label={`Xóa thu thêm ${idx + 1}`}
                    onClick={() => setManualExtras(manualExtras.filter((_, i) => i !== idx))}>Xóa</Button>
                )}
              </div>
            ))}
            <div className="flex justify-between text-xs font-semibold text-amber-800">
              <span>Tổng thu thêm nhập tay</span><span>{fmtVND(form.extra_amount || 0)}</span>
            </div>
          </div>
          <div className="space-y-2 rounded-lg border border-rose-100 bg-rose-50/30 p-3" data-testid="manual-discount-inputs">
            <div className="flex items-center justify-between gap-3">
              <Label>Giảm trừ nhập tay</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setManualDiscounts([...manualDiscounts, { name: "", amount: 0 }])}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Thêm khoản
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">Nhập tên/lý do cho từng khoản; các khuyến mãi tự động sẽ được hiển thị riêng trên hóa đơn.</p>
            {manualDiscounts.map((item, idx) => (
              <div className="flex items-end gap-2" key={idx}>
                <div className="min-w-0 flex-[2]">
                  <Label className="text-xs">Tên khoản giảm trừ</Label>
                  <Input aria-label={`Tên khoản giảm trừ ${idx + 1}`} placeholder="VD: Hỗ trợ gửi xe" maxLength={160}
                    value={item.name} onChange={(e) => setManualDiscounts(manualDiscounts.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} />
                </div>
                <div className="min-w-0 flex-1">
                  <Label className="text-xs">Số tiền (₫)</Label>
                  <Input aria-label={`Số tiền giảm trừ ${idx + 1}`} type="number" min="0" value={item.amount}
                    onChange={(e) => setManualDiscounts(manualDiscounts.map((x, i) => i === idx ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x))} />
                </div>
                {manualDiscounts.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" aria-label={`Xóa giảm trừ ${idx + 1}`}
                    onClick={() => setManualDiscounts(manualDiscounts.filter((_, i) => i !== idx))}>Xóa</Button>
                )}
              </div>
            ))}
            <div className="flex justify-between text-xs font-semibold text-rose-800">
              <span>Tổng giảm trừ nhập tay</span><span>{fmtVND(form.discount_amount || 0)}</span>
            </div>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-3 space-y-3" data-testid="invoice-payment-profile-picker">
            <div className="flex gap-2 items-center font-bold text-sm text-sky-900"><CreditCard className="h-4 w-4"/>Thông tin hóa đơn & chuyển khoản</div>
            <p className="text-xs text-slate-600">Chọn mẫu đã lưu dùng chung. Có thể sửa riêng cho hóa đơn này hoặc lưu làm mặc định cho cả nhà trong tháng.</p>
            <div>
              <Label>Mẫu sử dụng cho {propMap[propertyId]?.name || 'nhà đã chọn'}</Label>
              <select aria-label="Chọn mẫu hóa đơn chuyển khoản" className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                value={form.invoice_profile_id || ''} disabled={!propertyId || loadingPayment} onChange={(e) => selectInvoiceProfile(e.target.value)}>
                <option value="">{resolved?.source === 'monthly' ? 'Dùng cấu hình đã lưu của tháng này' : 'Dùng mặc định của nhà'}</option>
                {profiles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            {propertyId && payInfo && (
              <div className="rounded-md border border-sky-100 bg-white p-2 text-xs text-slate-600 space-y-1">
                <div><b>Đang chọn:</b> {selectedProfileName}{form.payment_info ? ' · đã chỉnh riêng' : ''}</div>
                <div><b>Tiêu đề:</b> {payInfo.invoice_title || 'HÓA ĐƠN TIỀN NHÀ'}</div>
                <div><b>Chuyển khoản:</b> {payInfo.payment_bank_name || '—'} · {payInfo.payment_account_number || '—'} · {payInfo.payment_account_holder || '—'}</div>
              </div>
            )}
            {propertyId && (
              <div>
                <Button type="button" size="sm" variant="outline" disabled={!payInfo || loadingPayment}
                  onClick={() => {
                    if (editingPayment) {
                      setEditingPayment(false);
                      setForm((old) => ({ ...old, payment_info: null }));
                    } else { setEditingPayment(true); setForm((old) => ({ ...old, payment_info: paymentFieldsFrom(payInfo) })); }
                  }}>
                  {editingPayment ? 'Bỏ chỉnh riêng' : 'Chỉnh thông tin riêng cho hóa đơn'}
                </Button>
                {editingPayment && <div className="mt-3 rounded-lg border bg-white p-3"><InvoicePaymentFields
                  value={form.payment_info || payInfo} onChange={(value) => setForm((old) => ({ ...old, payment_info: value }))} /></div>}
              </div>
            )}
            {isOwner && !!propertyId && (
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" className="mt-0.5" checked={!!form.remember_payment_for_month}
                  onChange={(e) => setForm((old) => ({ ...old, remember_payment_for_month: e.target.checked }))} />
                <span>Lưu thông tin đã chọn làm mặc định cho <b>toàn nhà {propMap[propertyId]?.name}, tháng {form.billing_month}</b>. Các hóa đơn đã tạo trước đó không thay đổi.</span>
              </label>
            )}
          </div>
          <div><Label>Ghi chú</Label><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>

          {preview && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2 text-sm" data-testid="invoice-preview">
              <div className="font-semibold text-blue-900 text-xs uppercase tracking-wider mb-1">Dự kiến tính tự động</div>
              <div className="rounded-lg bg-white/80 border border-blue-100 px-2 py-1.5 mb-2 text-xs text-slate-600">
                Lịch phòng: xuất <b>{preview.scheduled_issue_date}</b> · hạn thanh toán <b className="text-blue-700">{form.due_date || preview.default_due_date}</b>
              </div>
              <details className="group rounded-lg border border-blue-100 bg-white/80">
                <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-2 rounded-lg px-3 py-2 font-medium text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-webkit-details-marker]:hidden">
                  <span>Xem chi tiết các khoản phí và khuyến mãi</span>
                  <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-1.5 border-t border-blue-100 px-3 py-2">
                  <div className="flex justify-between gap-2"><span>Tiền thuê</span><b className="font-mono-tabular">{fmtVND(preview.room_rent)}</b></div>
                  <div className="flex justify-between"><span>Tiền điện ({preview.electricity_consumed_kwh} kWh × {fmtVND(preview.electricity_unit_price)})</span><b className="font-mono-tabular">{fmtVND(preview.electricity_amount)}</b></div>
                  <div className="flex justify-between"><span>Tiền nước (<b data-testid="preview-tenants">{preview.tenants_count} người</b> × {fmtVND(preview.water_price_per_person)})</span><b className="font-mono-tabular text-cyan-700">{fmtVND(preview.water_amount)}</b></div>
                  <div className="flex justify-between"><span>Phí dịch vụ</span><b className="font-mono-tabular">{fmtVND(preview.service_amount)}</b></div>
                  {preview.contract_extra_fees?.length > 0 && (<div className="pt-1 mt-1 border-t border-amber-200 space-y-1"><div className="text-[11px] uppercase tracking-wider text-amber-800 font-semibold">Phí ngoài theo hợp đồng</div>{preview.contract_extra_fees.map((f) => <div key={f.id || f.name} className="flex justify-between text-xs"><span>+ {f.name} <span className="text-slate-400">({f.start_date} → {f.end_date})</span></span><b className="font-mono-tabular text-amber-700">+{fmtVND(f.amount)}</b></div>)}</div>)}
                  {preview.applied_promotions?.length > 0 && (
                    <div className="pt-1 mt-1 border-t border-blue-200 space-y-1">
                      <div className="text-[11px] uppercase tracking-wider text-blue-900 font-semibold">Khuyến mãi tự động</div>
                      {preview.applied_promotions.map((p) => (
                        <div key={p.id || p.name} className="flex justify-between text-xs" data-testid={`preview-promo-${p.id || p.name}`}>
                          <span>{p.kind === "discount" ? "−" : "+"} {p.name}</span>
                          <b className={`font-mono-tabular ${p.kind === "discount" ? "text-emerald-700" : "text-amber-700"}`}>{p.kind === "discount" ? "-" : "+"}{fmtVND(p.amount)}</b>
                        </div>
                      ))}
                    </div>
                  )}
                  {manualExtras.filter((item) => Number(item.amount) > 0).map((item, idx) => (
                    <div key={`manual-extra-${idx}`} className="flex justify-between gap-2 text-xs">
                      <span>Thu thêm: {item.name?.trim() || "(chưa nhập tên)"}</span>
                      <b className="shrink-0 font-mono-tabular text-amber-700">+{fmtVND(item.amount)}</b>
                    </div>
                  ))}
                  {manualDiscounts.filter((item) => Number(item.amount) > 0).map((item, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-xs">
                      <span>Giảm trừ: {item.name?.trim() || "(chưa nhập tên)"}</span>
                      <b className="shrink-0 font-mono-tabular text-rose-600">-{fmtVND(item.amount)}</b>
                    </div>
                  ))}
                  {preview.previous_debt_amount > 0 && (
                    <div className="flex justify-between rounded-lg bg-rose-50 border border-rose-200 px-2 py-1.5 text-rose-800">
                      <span>Nợ kỳ trước{preview.previous_debt_billing_month ? ` (${preview.previous_debt_billing_month})` : ""}</span>
                      <b className="font-mono-tabular">+{fmtVND(preview.previous_debt_amount)}</b>
                    </div>
                  )}
                </div>
              </details>
              <div className="pt-2 mt-1 border-t border-blue-200 flex justify-between items-center gap-2">
                <span className="font-bold">TỔNG CỘNG</span>
                <b className="font-display text-xl text-blue-700 font-mono-tabular" data-testid="preview-total">{fmtVND(preview.total_amount)}</b>
              </div>
              {!preview.has_meter_reading && <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">Chưa có chỉ số điện tháng này — tiền điện = 0. Vào Chi tiết phòng để ghi trước.</div>}
              {preview.has_existing_invoice && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded p-2">Phòng này đã có hoá đơn trong tháng — không thể tạo thêm.</div>}
            </div>
          )}
        </div>
        <DialogFooter className="shrink-0 gap-2 border-t border-slate-200 bg-white px-5 py-3 sm:justify-end">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Huỷ</Button>
          <Button type="button" data-testid="invoice-submit" onClick={generate} disabled={preview?.has_existing_invoice} className="bg-blue-600 hover:bg-blue-700">Tạo hoá đơn</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
