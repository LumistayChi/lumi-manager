import { getInvoiceDiscountBreakdown, getInvoiceDiscountLabel } from "../../lib/invoiceDiscounts";
import { getInvoiceExtraBreakdown, getInvoiceExtraLabel } from "../../lib/invoiceExtras";

const fmt = (v) => (v == null || v === 0 ? "" : new Intl.NumberFormat("vi-VN").format(v));

export function InvoiceLineTable({ inv, room, meter, paid, remaining }) {
  const contractExtraTotal = Number(inv.contract_extra_amount) || (inv.contract_extra_fees || []).reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  const servicesTotal = (Number(inv.room_rent) || 0) + (Number(inv.electricity_amount) || 0) + (Number(inv.water_amount) || 0) + (Number(inv.service_amount) || 0) + contractExtraTotal;
  const discount = getInvoiceDiscountBreakdown(inv);
  const extra = getInvoiceExtraBreakdown(inv);
  return (
    <table className="sheet tbl" style={{ marginTop: -1 }}>
      <thead>
        <tr>
          <th style={{ width: "15%", textAlign: "left", paddingLeft: 10 }}>Dịch Vụ</th>
          <th style={{ width: "11%" }}>Số Cũ</th>
          <th style={{ width: "11%" }}>Số Mới</th>
          <th style={{ width: "11%" }}>Số Lượng</th>
          <th style={{ width: "11%" }}>Đơn Vị</th>
          <th style={{ width: "15%" }}>Đơn Giá</th>
          <th style={{ width: "16%" }}>Thành Tiền</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="svc">Điện</td>
          <td>{meter?.previous_reading ?? ""}</td>
          <td>{meter?.current_reading ?? ""}</td>
          <td>{meter?.consumed_kwh ?? ""}</td>
          <td>Kwh</td>
          <td>{fmt(meter?.unit_price || room?.electricity_price_per_kwh)}</td>
          <td className="right">{fmt(inv.electricity_amount)}</td>
        </tr>
        <tr><td className="svc">Dịch vụ chung</td><td></td><td></td><td>1</td><td>Phòng</td><td>{fmt(room?.service_fee_per_room)}</td><td className="right">{fmt(inv.service_amount)}</td></tr>
        <tr><td className="svc">Nước</td><td></td><td></td><td>{inv.tenants_count}</td><td>Người</td><td>{fmt(room?.water_price_per_person)}</td><td className="right">{fmt(inv.water_amount)}</td></tr>
        <tr><td className="svc">Xe</td><td></td><td></td><td></td><td>Chiếc</td><td></td><td></td></tr>
        <tr><td className="svc">Tiền phòng</td><td></td><td></td><td>1</td><td>Phòng</td><td>{fmt(inv.room_rent)}</td><td className="right">{fmt(inv.room_rent)}</td></tr>
        {(inv.contract_extra_fees || []).map((f) => <tr key={f.id || f.name}><td className="svc">{f.name}</td><td></td><td></td><td>1</td><td>Tháng</td><td>{fmt(f.amount)}</td><td className="right">{fmt(f.amount)}</td></tr>)}
        <tr><td className="svc">Tổng dịch vụ</td><td colSpan={5}></td><td className="right">{fmt(servicesTotal)}</td></tr>
        {extra.lines.map((line, index) => (
          <tr key={`extra-${index}`}>
            <td colSpan={6} style={{ textAlign: "left", paddingLeft: 12, overflowWrap: "anywhere" }}>
              {getInvoiceExtraLabel(line)}
            </td>
            <td className="right">{fmt(line.amount)}</td>
          </tr>
        ))}
        {extra.total > 0 && <tr><td className="svc">Tổng thu thêm</td><td colSpan={5}></td><td className="right" style={{ fontWeight: 700 }}>{fmt(extra.total)}</td></tr>}
        {discount.lines.map((line, index) => (
          <tr key={`discount-${index}`}>
            <td colSpan={6} style={{ textAlign: "left", paddingLeft: 12, overflowWrap: "anywhere" }}>
              {getInvoiceDiscountLabel(line)}
            </td>
            <td className="right" style={{ color: "#047857" }}>-{fmt(line.amount)}</td>
          </tr>
        ))}
        <tr><td className="svc">Tổng giảm trừ</td><td colSpan={5}></td><td className="right" style={{ fontWeight: 700 }}>{discount.total ? `-${fmt(discount.total)}` : ""}</td></tr>
        {inv.previous_debt_amount > 0 && <tr><td className="svc red">Nợ kỳ trước</td><td colSpan={5}></td><td className="right red">{fmt(inv.previous_debt_amount)}</td></tr>}
        <tr><td className="svc red">TỔNG PHẢI THU</td><td colSpan={5}></td><td className="right red">{fmt(inv.total_amount)}</td></tr>
        <tr><td className="svc">Đã thu</td><td colSpan={5}></td><td className="right">{fmt(paid)}</td></tr>
        <tr><td className="svc red">Còn thiếu</td><td colSpan={5}></td><td className="right red">{fmt(remaining)}</td></tr>
      </tbody>
    </table>
  );
}
