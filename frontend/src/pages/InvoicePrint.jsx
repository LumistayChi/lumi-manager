import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const [fitToScreen, setFitToScreen] = useState(true);
  const [previewScale, setPreviewScale] = useState(1);
  const [sheetSize, setSheetSize] = useState({ width: 760, height: 980 });
  const sheetRef = useRef(null);
  const toolbarRef = useRef(null);

  useEffect(() => {
    (async () => {
      const inv = (await api.get(`/invoices/${iid}`)).data;
      const [roomRes, tenantsRes, meters, paymentInfo] = await Promise.all([
        api.get(`/rooms/${inv.room_id}`),
        api.get(`/rooms/${inv.room_id}/tenants`),
        api.get(`/rooms/${inv.room_id}/meter-readings`),
        api.get(`/invoices/${iid}/payment-info`),
      ]);
      const room = roomRes.data;
      const stayingTenants = tenantsRes.data.filter((t) => t.status === "staying");
      const meter = meters.data.find((m) => m.billing_month === inv.billing_month);
      setData({ inv, room, pay: paymentInfo.data, stayingTenants, meter });
    })();
  }, [iid]);

  useLayoutEffect(() => {
    if (!data || !sheetRef.current) return undefined;

    const recalc = () => {
      if (!sheetRef.current) return;
      const naturalWidth = sheetRef.current.offsetWidth || 760;
      const naturalHeight = sheetRef.current.offsetHeight || 980;
      setSheetSize({ width: naturalWidth, height: naturalHeight });

      if (!fitToScreen) {
        setPreviewScale(1);
        return;
      }

      const toolbarHeight = toolbarRef.current?.offsetHeight || 48;
      const availableWidth = Math.max(320, window.innerWidth - 28);
      const availableHeight = Math.max(420, window.innerHeight - toolbarHeight - 28);
      const nextScale = Math.min(1, availableWidth / naturalWidth, availableHeight / naturalHeight);
      setPreviewScale(Math.max(0.42, nextScale));
    };

    recalc();
    window.addEventListener("resize", recalc);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(recalc) : null;
    if (observer && sheetRef.current) observer.observe(sheetRef.current);

    return () => {
      window.removeEventListener("resize", recalc);
      observer?.disconnect();
    };
  }, [data, fitToScreen]);

  if (!data) return <div style={{ padding: 40, fontFamily: "sans-serif" }}>Đang tải...</div>;

  const { inv, room, pay, stayingTenants, meter } = data;
  const tenantName = stayingTenants.map((t) => t.full_name).join(", ");
  const tenantPhone = stayingTenants[0]?.phone || "";
  const monthFmt = inv.billing_month ? inv.billing_month.split("-").reverse().join("/") : "";
  const paid = Number(inv.amount_paid || (inv.status === "paid" ? inv.total_amount : 0));
  const remaining = Number(inv.outstanding_amount != null ? inv.outstanding_amount : Math.max(0, inv.total_amount - paid));
  const qrSrc = pay.payment_qr_image || (pay.payment_bank_name && pay.payment_account_number
    ? `https://img.vietqr.io/image/${encodeURIComponent(pay.payment_bank_name)}-${encodeURIComponent(pay.payment_account_number)}-compact2.png?amount=${remaining > 0 ? remaining : inv.total_amount}&addInfo=${encodeURIComponent(`${tenantName} ${room?.room_name || ""}`)}&accountName=${encodeURIComponent(pay.payment_account_holder || "")}`
    : "");

  const downloadPng = async () => {
    if (!sheetRef.current) return;
    setDownloading(true);
    try {
      // Capture the natural invoice sheet, not the visually scaled preview.
      // 1.35 keeps the output sharp while avoiding unnecessarily huge PNG files.
      const canvas = await html2canvas(sheetRef.current, {
        scale: 1.35,
        backgroundColor: "#ffffff",
        useCORS: true,
        allowTaint: true,
        logging: false,
      });
      const link = document.createElement("a");
      link.download = `hoa-don-${room?.room_name || "phong"}-${inv?.billing_month || ""}.png`;
      link.href = canvas.toDataURL("image/png", 0.95);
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
        @page { size: A4 portrait; margin: 8mm; }
        * { box-sizing: border-box; }
        html, body, #root { min-height: 100%; }
        body { margin: 0; font-family: "Times New Roman", Times, serif; color: #111; background: #eef2f6; overflow-x: hidden; }

        .invoice-toolbar {
          width: min(900px, calc(100vw - 24px));
          min-height: 48px;
          margin: 8px auto 6px;
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          justify-content: flex-end;
          align-items: center;
          font-family: Arial, sans-serif;
        }
        .invoice-toolbar .ov-badge {
          padding: 4px 9px;
          border-radius: 999px;
          background: #fef3c7;
          color: #92400e;
          font-size: 11px;
          font-weight: 700;
          margin-right: auto;
        }
        .invoice-toolbar .scale-label {
          padding: 4px 8px;
          border-radius: 999px;
          background: #e2e8f0;
          color: #475569;
          font-size: 11px;
          font-weight: 700;
        }
        .invoice-toolbar button {
          padding: 7px 11px;
          border: 1px solid #cbd5e1;
          background: #fff;
          border-radius: 6px;
          cursor: pointer;
          font-size: 12px;
          white-space: nowrap;
        }
        .invoice-toolbar button.active { background: #0f766e; color: #fff; border-color: #0f766e; }
        .invoice-toolbar button.primary { background: #2563eb; color: #fff; border-color: #2563eb; }

        .invoice-preview-stage {
          position: relative;
          width: 100%;
          display: flex;
          justify-content: center;
          align-items: flex-start;
          overflow: visible;
          padding: 4px 0 12px;
        }
        .invoice-scale-wrap {
          transform-origin: top center;
          will-change: transform;
        }
        .print-wrap {
          width: 760px;
          max-width: none;
          margin: 0;
          background: #fff;
          padding: 12px;
          border: 1px solid #cbd5e1;
          box-shadow: 0 8px 28px rgba(15, 23, 42, 0.10);
        }

        table.sheet { width: 100%; border-collapse: collapse; }
        table.sheet td, table.sheet th { border: 1px solid #111; padding: 3px 6px; font-size: 13px; vertical-align: middle; line-height: 1.18; }
        .header-grid { display: grid; grid-template-columns: 0.9fr 1.35fr; }
        .header-left { border: 1px solid #111; display: flex; align-items: center; justify-content: center; padding: 10px; min-height: 145px; }
        .logo-img { width: 160px; max-width: 92%; max-height: 105px; object-fit: contain; }
        .header-right { display: grid; grid-template-rows: auto repeat(5, 1fr); }
        .header-title { background: #fff; border: 1px solid #111; border-left: 0; text-align: center; font-weight: 800; padding: 6px; font-size: 16px; color: #a61b1b; line-height: 1.15; }
        .header-row { display: grid; grid-template-columns: 128px 1fr; }
        .header-row > div { border: 1px solid #111; border-left: 0; border-top: 0; padding: 3px 7px; font-size: 13px; line-height: 1.15; }
        .header-row > div:first-child { font-weight: 700; }

        .tbl th { background: #fff; font-weight: 700; text-align: center; }
        .tbl td { text-align: center; }
        .tbl td.svc { text-align: left; font-weight: 600; }
        .right { text-align: right; }
        .red { color: #a61b1b; font-weight: 700; }

        .notes { padding: 6px 2px 2px; font-size: 12px; line-height: 1.3; white-space: pre-line; }
        .footer-grid { display: grid; grid-template-columns: 1.2fr 0.8fr; margin-top: 6px; align-items: center; }
        .pay-left { text-align: center; padding: 8px 10px; font-size: 12px; line-height: 1.35; }
        .pay-left .lbl { font-weight: 800; }
        .pay-right { display: flex; align-items: center; justify-content: center; padding: 3px; }
        .qr-img { width: 150px; height: 150px; object-fit: contain; max-width: 100%; }
        .fine-print { margin-top: 6px; text-align: center; font-weight: 800; color: #a61b1b; font-size: 11px; line-height: 1.25; }

        @media (max-width: 640px) {
          .invoice-toolbar { justify-content: center; }
          .invoice-toolbar .ov-badge { width: 100%; text-align: center; margin-right: 0; }
        }

        @media print {
          html, body, #root { width: 100%; min-height: 0; }
          body { background: #fff; overflow: visible; }
          .invoice-toolbar { display: none !important; }
          .invoice-preview-stage { display: block; width: 100%; height: auto !important; padding: 0; overflow: visible; }
          .invoice-scale-wrap { transform: none !important; width: 100% !important; }
          .print-wrap {
            width: 100%;
            max-width: none;
            border: 0;
            box-shadow: none;
            margin: 0;
            padding: 0;
          }
          table.sheet td, table.sheet th { font-size: 12px; padding: 3px 5px; }
          .header-left { min-height: 132px; }
          .logo-img { width: 150px; max-height: 95px; }
          .header-title { font-size: 15px; }
          .header-row > div { font-size: 12px; }
          .qr-img { width: 138px; height: 138px; }
        }
      `}</style>

      <div className="invoice-toolbar" ref={toolbarRef}>
        {pay.has_override && <span className="ov-badge" data-testid="override-badge">Thông tin chuyển khoản lưu theo hóa đơn</span>}
        <span className="scale-label">Hiển thị {Math.round(previewScale * 100)}%</span>
        <button onClick={() => setFitToScreen(true)} className={fitToScreen ? "active" : ""}>Vừa màn hình</button>
        <button onClick={() => setFitToScreen(false)} className={!fitToScreen ? "active" : ""}>100%</button>
        <button onClick={() => window.history.back()}>← Quay lại</button>
        <button onClick={downloadPng} disabled={downloading} data-testid="download-png-btn">{downloading ? "Đang tạo..." : "Tải PNG"}</button>
        <button onClick={() => window.print()} className="primary" data-testid="print-btn">In / Lưu PDF</button>
      </div>

      <div
        className="invoice-preview-stage"
        style={{ height: fitToScreen ? `${Math.ceil(sheetSize.height * previewScale) + 16}px` : `${sheetSize.height + 16}px` }}
      >
        <div
          className="invoice-scale-wrap"
          style={{
            width: `${sheetSize.width}px`,
            transform: fitToScreen ? `scale(${previewScale})` : "none",
          }}
        >
          <div className="print-wrap" id="invoice-sheet" ref={sheetRef} data-testid="invoice-print">
            <InvoicePrintHeader pay={pay} inv={inv} monthFmt={monthFmt} tenantName={tenantName} tenantPhone={tenantPhone} room={room} />
            <InvoiceLineTable inv={inv} room={room} meter={meter} paid={paid} remaining={remaining} />
            <InvoiceFooter pay={pay} qrSrc={qrSrc} tenantName={tenantName} room={room} />
          </div>
        </div>
      </div>
    </>
  );
}
