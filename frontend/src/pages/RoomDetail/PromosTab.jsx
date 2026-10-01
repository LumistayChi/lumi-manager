import { Edit, Gift, Trash2 } from "lucide-react";
import { fmtVND } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";

export function PromosTab({
  promos, openAddPromo, openEditPromo, deletePromo,
  promoOpen, setPromoOpen, promoForm, setPromoForm, promoEditId, submitPromo,
}) {
  return (
    <>
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div className="text-sm text-slate-600">
          Khuyến mãi tự động áp dụng vào hoá đơn các tháng trong khoảng ngày.
          <span className="text-xs text-slate-500 ml-2">(giảm trừ hoặc thu thêm, cố định hoặc %)</span>
        </div>
        <Button onClick={openAddPromo} className="bg-blue-600 hover:bg-blue-700" data-testid="add-promo-btn"><Gift className="h-4 w-4 mr-2" />Thêm khuyến mãi</Button>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {promos.map((p) => {
          const today = new Date().toISOString().slice(0, 10);
          const active = p.start_date <= today && today <= p.end_date;
          const expired = today > p.end_date;
          const future = today < p.start_date;
          return (
            <div key={p.id} className={`bg-white rounded-2xl border p-5 ${expired ? "opacity-60 border-slate-200" : p.kind === "discount" ? "border-emerald-200" : "border-amber-200"}`} data-testid={`promo-${p.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-display font-bold truncate">{p.name}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {p.start_date} → {p.end_date}
                    {active && <span className="ml-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700">Đang áp dụng</span>}
                    {expired && <span className="ml-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-500">Đã hết hạn</span>}
                    {future && <span className="ml-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700">Sắp áp dụng</span>}
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button size="icon" variant="ghost" onClick={() => openEditPromo(p)}><Edit className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => deletePromo(p)}><Trash2 className="h-4 w-4 text-rose-500" /></Button>
                </div>
              </div>
              <div className="mt-3 flex items-end justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{p.kind === "discount" ? "Giảm trừ" : "Thu thêm"}</div>
                  <div className={`font-display text-2xl font-extrabold font-mono-tabular mt-1 ${p.kind === "discount" ? "text-emerald-600" : "text-amber-600"}`}>
                    {p.kind === "discount" ? "−" : "+"}{p.value_type === "percent" ? `${p.amount}%` : fmtVND(p.amount)}
                  </div>
                </div>
                {p.note && <div className="text-xs text-slate-500 italic text-right max-w-[50%]">{p.note}</div>}
              </div>
            </div>
          );
        })}
        {promos.length === 0 && <div className="col-span-full text-center py-10 text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200">Chưa có khuyến mãi nào cho phòng này</div>}
      </div>

      <Dialog open={promoOpen} onOpenChange={setPromoOpen}>
        <DialogContent className="bg-white max-w-lg">
          <DialogHeader><DialogTitle>{promoEditId ? "Sửa" : "Thêm"} khuyến mãi</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Tên khuyến mãi</Label><Input data-testid="promo-name" placeholder="VD: Giảm 10% tháng đầu, Thu thêm phí xe" value={promoForm.name} onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Loại</Label>
                <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={promoForm.kind} onChange={(e) => setPromoForm({ ...promoForm, kind: e.target.value })} data-testid="promo-kind">
                  <option value="discount">Giảm trừ (−)</option>
                  <option value="extra">Thu thêm (+)</option>
                </select>
              </div>
              <div><Label>Cách tính</Label>
                <select className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm" value={promoForm.value_type} onChange={(e) => setPromoForm({ ...promoForm, value_type: e.target.value })}>
                  <option value="fixed">Số tiền cố định (₫)</option>
                  <option value="percent">Phần trăm (%)</option>
                </select>
              </div>
              <div className="col-span-2"><Label>Giá trị ({promoForm.value_type === "percent" ? "%" : "₫"})</Label><Input type="number" value={promoForm.amount} onChange={(e) => setPromoForm({ ...promoForm, amount: +e.target.value })} data-testid="promo-amount" /></div>
              <div><Label>Từ ngày</Label><Input type="date" value={promoForm.start_date} onChange={(e) => setPromoForm({ ...promoForm, start_date: e.target.value })} /></div>
              <div><Label>Đến ngày</Label><Input type="date" value={promoForm.end_date} onChange={(e) => setPromoForm({ ...promoForm, end_date: e.target.value })} data-testid="promo-end" /></div>
            </div>
            <div><Label>Ghi chú</Label><Input value={promoForm.note} onChange={(e) => setPromoForm({ ...promoForm, note: e.target.value })} /></div>
            <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800">
              Khuyến mãi sẽ tự động cộng/trừ vào hoá đơn các tháng nằm trong khoảng Từ ngày – Đến ngày.
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPromoOpen(false)}>Huỷ</Button>
            <Button onClick={submitPromo} className="bg-blue-600 hover:bg-blue-700" data-testid="promo-submit">Lưu</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
