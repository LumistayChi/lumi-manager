import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Button } from "../../components/ui/button";
import { toast } from "sonner";

export const emptyInvoicePaymentInfo = {
  invoice_title: "", invoice_logo_text: "LUMI STAY", payment_bank_name: "",
  payment_account_number: "", payment_account_holder: "", payment_transfer_note: "",
  payment_qr_image: "", payment_notes: "",
};

export const paymentFieldsFrom = (data = {}) => Object.fromEntries(
  Object.entries(emptyInvoicePaymentInfo).map(([k, v]) => [k, data?.[k] ?? v])
);

export function InvoicePaymentFields({ value, onChange }) {
  const item = paymentFieldsFrom(value);
  const change = (key, val) => onChange({ ...item, [key]: val });
  const loadQr = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error("Chỉ hỗ trợ ảnh QR PNG, JPG hoặc WebP"); return;
    }
    if (file.size > 1500000) { toast.error("Ảnh QR phải nhỏ hơn 1,5 MB"); return; }
    const reader = new FileReader();
    reader.onload = () => change('payment_qr_image', String(reader.result || ''));
    reader.readAsDataURL(file);
  };
  return (
    <div className="space-y-3" data-testid="invoice-payment-fields">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><Label>Tiêu đề hóa đơn</Label><Input maxLength={240} placeholder="HÓA ĐƠN TIỀN NHÀ ..." value={item.invoice_title} onChange={(e) => change('invoice_title', e.target.value)} /></div>
        <div className="sm:col-span-2"><Label>Chữ nhận diện/logo</Label><Input maxLength={90} value={item.invoice_logo_text} onChange={(e) => change('invoice_logo_text', e.target.value)} /></div>
        <div><Label>Ngân hàng</Label><Input maxLength={120} placeholder="VPBANK" value={item.payment_bank_name} onChange={(e) => change('payment_bank_name', e.target.value)} /></div>
        <div><Label>Số tài khoản</Label><Input maxLength={90} value={item.payment_account_number} onChange={(e) => change('payment_account_number', e.target.value)} /></div>
        <div className="sm:col-span-2"><Label>Chủ tài khoản</Label><Input maxLength={200} value={item.payment_account_holder} onChange={(e) => change('payment_account_holder', e.target.value)} /></div>
        <div className="sm:col-span-2"><Label>Nội dung chuyển khoản mẫu</Label><Input maxLength={300} value={item.payment_transfer_note} onChange={(e) => change('payment_transfer_note', e.target.value)} /></div>
        <div className="sm:col-span-2"><Label>Ghi chú trên hóa đơn</Label><textarea rows={3} maxLength={3500} className="w-full rounded-md border border-slate-200 p-2 text-sm" value={item.payment_notes} onChange={(e) => change('payment_notes', e.target.value)} /></div>
      </div>
      <div>
        <Label>Ảnh QR riêng (tùy chọn)</Label>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={loadQr} className="mt-1 block w-full text-xs text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-blue-700" />
        <p className="mt-1 text-[11px] text-slate-500">Nếu không chọn ảnh, hóa đơn tự tạo VietQR khi có tên ngân hàng và số tài khoản.</p>
        {item.payment_qr_image && <div className="mt-2 flex items-center gap-2"><img src={item.payment_qr_image} alt="QR chuyển khoản" className="h-20 w-20 object-contain border rounded" /><Button type="button" variant="outline" size="sm" onClick={() => change('payment_qr_image', '')}>Xóa QR riêng</Button></div>}
      </div>
    </div>
  );
}
