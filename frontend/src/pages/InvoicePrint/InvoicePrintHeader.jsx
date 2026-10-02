export function InvoicePrintHeader({ pay, inv, monthFmt, tenantName, tenantPhone, room }) {
  return (
    <div className="header-grid">
      <div className="header-left">
        <img src="/lumi-logo.webp" alt="LUMI STAY" className="logo-img" crossOrigin="anonymous" />
      </div>
      <div className="header-right">
        <div className="header-title">{pay.invoice_title}</div>
        <div className="header-row"><div>Tháng:</div><div style={{ textAlign: "center", fontWeight: 700 }}>{monthFmt}</div></div>
        <div className="header-row"><div>Hạn thanh toán:</div><div style={{ textAlign: "center", fontWeight: 700 }}>{inv.due_date || "—"}</div></div>
        <div className="header-row"><div>Khách Hàng:</div><div style={{ textAlign: "center" }}>{tenantName}</div></div>
        <div className="header-row"><div>Điện Thoại:</div><div style={{ textAlign: "center" }}>{tenantPhone}</div></div>
        <div className="header-row"><div>Mã Phòng:</div><div style={{ textAlign: "center", fontWeight: 700 }}>{room?.room_name}</div></div>
      </div>
    </div>
  );
}
