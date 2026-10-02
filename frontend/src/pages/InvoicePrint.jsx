import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import html2canvas from "html2canvas";
import { api } from "../lib/api";
import { InvoicePrintHeader } from "./InvoicePrint/InvoicePrintHeader";
import { InvoiceLineTable } from "./InvoicePrint/InvoiceLineTable";
import { InvoiceFooter } from "./InvoicePrint/InvoiceFooter";

export default function InvoicePrint() {
  const { iid } = useParams();
  const [data, setData] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const sheetRef = useRef(null);

  useEffect(() => {
    (async () => {
      const inv = (await api.get(`/invoices/${iid}`)).data;
      const [rooms, tenants, meters, paymentInfo] = await Promise.all([
        api.get("/rooms"),
        api.get("/tenants"),
        api.get(`/rooms/${inv.room_id}/meter-readings`),
        api.get(`/invoices/${iid}/payment-info`),
      ]);
      const room = rooms.data.find((r) => r.id === inv.room_id);
      const stayingTenants = tenants.data.filter((t) => t.room_id === inv.room_id && t.status === "staying");
      const meter = meters.data.find((m) => m.billing_month === inv.billing_month);
      setData({ inv, room, pay: paymentInfo.data, stayingTenants, meter });
    })();
  }, [iid]);

  if (!data) return <div style={{ padding: 40, fontFamily: "sans-serif" }}>Đang tải...</div>;

  const { inv, room, pay, stayingTenants, meter } = data;
  const tenantName = stayingTenants.map((t) => t.full_name).join(", ");
  const tenantPhone = stayingTenants[0]?.phone || "";
  const monthFmt = inv.billing_month ? inv.billing_month.split("-").reverse().join("/") : "";
  const paid = Number(inv.amount_paid || (inv.status === "paid" ? inv.total_amount : 0));
  const remaining = Number(inv.outstanding_amount != null ? inv.outstanding_amount : Math.max(0, inv.total_amount - paid));
  const qrSrc = pay.payment_qr_image
    || `https://img.vietqr.io/image/${encodeURIComponent(pay.payment_bank_name || "VPB")}-${encodeURIComponent(pay.payment_account_number || "")}-compact2.png?amount=${remaining > 0 ? remaining : inv.total_amount}&addInfo=${encodeURIComponent(`${tenantName} ${room?.room_name || ""}`)}&accountName=${encodeURIComponent(pay.payment_account_holder || "")}`;

  const downloadPng = async () => {
    if (!sheetRef.current) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(sheetRef.current, {
        scale: 2, backgroundColor: "#ffffff", useCORS: true, allowTaint: true, logging: false,
      });
      const link = document.createElement("a");
      link.download = `hoa-don-${room?.room_name || "phong"}-${inv?.billing_month || ""}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (e) {
      alert("Không tạo được ảnh: " + e.message);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <style>{`
        @page { size: A4; margin: 10mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font-family: "Times New Roman", Times, serif; color: #111; background: #f1f5f9; }
        .print-wrap { max-width: 920px; margin: 24px auto; background: #fff; padding: 18px; border: 1px solid #ddd; }
        .toolbar { max-width: 920px; margin: 8px auto; display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
        .toolbar .ov-badge { padding: 4px 10px; border-radius: 999px; background: #fef3c7; color: #92400e; font-size: 12px; font-weight: 700; margin-right: auto; }
        .toolbar button { padding: 8px 14px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; cursor: pointer; font-size: 13px; }
        .toolbar button.primary { background: #2563eb; color: #fff; border-color: #2563eb; }
        @media print { .toolbar { display: none; } body { background: #fff; } .print-wrap { border: 0; margin: 0; max-width: none; padding: 0; } }

        table.sheet { width: 100%; border-collapse: collapse; }
        table.sheet td, table.sheet th { border: 1px solid #111; padding: 4px 8px; font-size: 15px; vertical-align: middle; }
        .header-grid { display: grid; grid-template-columns: 1fr 1.3fr; }
        .header-left { border: 1px solid #111; display: flex; align-items: center; justify-content: center; padding: 18px; }
        .logo-img { width: 230px; max-width: 100%; object-fit: contain; }
        .header-right { display: grid; grid-template-rows: auto repeat(5, 1fr); }
        .header-title { background: #fff; border: 1px solid #111; border-left: 0; text-align: center; font-weight: 800; padding: 10px 8px; font-size: 18px; color: #a61b1b; }
        .header-row { display: grid; grid-template-columns: 160px 1fr; }
        .header-row > div { border: 1px solid #111; border-left: 0; border-top: 0; padding: 6px 10px; font-size: 16px; }
        .header-row > div:first-child { font-weight: 700; }

        .tbl th { background: #fff; font-weight: 700; text-align: center; }
        .tbl td { text-align: center; }
        .tbl td.svc { text-align: left; font-weight: 600; }
        .right { text-align: right; }
        .red { color: #a61b1b; font-weight: 700; }

        .notes { padding: 10px 2px 4px; font-size: 15px; line-height: 1.5; white-space: pre-line; }

        .footer-grid { display: grid; grid-template-columns: 1fr 1fr; margin-top: 14px; }
        .pay-left { text-align: center; padding: 20px 16px; }
        .pay-left .lbl { font-weight: 800; }
        .pay-right { display: flex; align-items: center; justify-content: center; }
        .qr-img { max-width: 320px; max-height: 320px; }
        .fine-print { margin-top: 14px; text-align: center; font-weight: 800; color: #a61b1b; font-size: 15px; }
      `}</style>

      <div className="toolbar">
        {pay.has_override && <span className="ov-badge" data-testid="override-badge">Dùng thông tin thanh toán riêng cho tháng {inv.billing_month}</span>}
        <button onClick={() => window.history.back()}>← Quay lại</button>
        <button onClick={downloadPng} disabled={downloading} data-testid="download-png-btn">{downloading ? "Đang tạo..." : "Tải PNG"}</button>
        <button onClick={() => window.print()} className="primary" data-testid="print-btn">In / Lưu PDF</button>
      </div>

      <div className="print-wrap" id="invoice-sheet" ref={sheetRef} data-testid="invoice-print">
        <InvoicePrintHeader pay={pay} inv={inv} monthFmt={monthFmt} tenantName={tenantName} tenantPhone={tenantPhone} room={room} />
        <InvoiceLineTable inv={inv} room={room} meter={meter} paid={paid} remaining={remaining} />
        <InvoiceFooter pay={pay} qrSrc={qrSrc} tenantName={tenantName} room={room} />
      </div>
    </>
  );
}
