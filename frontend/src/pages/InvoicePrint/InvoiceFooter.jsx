export function InvoiceFooter({ pay, qrSrc, tenantName, room }) {
  return (
    <>
      <div className="notes">{pay.payment_notes || ""}</div>

      <div className="footer-grid">
        <div className="pay-left">
          <div><span className="lbl">NGÂN HÀNG: </span>{pay.payment_bank_name || "—"}</div>
          <div><span className="lbl">Số TK: </span>{pay.payment_account_number || "—"}</div>
          <div><span className="lbl">Chủ TK: </span>{pay.payment_account_holder || "—"}</div>
          {pay.payment_transfer_note && <div style={{ marginTop: 4 }}>(Nội dung: {pay.payment_transfer_note})</div>}
          {tenantName && <div style={{ fontStyle: "italic" }}>VD: {tenantName.split(",")[0]} {room?.room_name}</div>}
        </div>
        <div className="pay-right">
          {qrSrc && <img src={qrSrc} alt="QR chuyển khoản" className="qr-img" crossOrigin="anonymous" />}
        </div>
      </div>

      <div className="fine-print">
        SAU KHI CHUYỂN KHOẢN VUI LÒNG CHỤP LẠI HĐ GỬI ZALO CHO QUẢN LÝ – XIN CẢM ƠN
      </div>
    </>
  );
}
