const fmt = (v) => (v == null || v === 0 ? "" : new Intl.NumberFormat("vi-VN").format(v));

export function InvoiceLineTable({ inv, room, meter, paid, remaining }) {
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
        <tr>
          <td className="svc">Dịch vụ chung</td>
          <td></td><td></td><td>1</td><td>Phòng</td>
          <td>{fmt(room?.service_fee_per_room)}</td>
          <td className="right">{fmt(inv.service_amount)}</td>
        </tr>
        <tr>
          <td className="svc">Nước</td>
          <td></td><td></td>
          <td>{inv.tenants_count}</td>
          <td>Người</td>
          <td>{fmt(room?.water_price_per_person)}</td>
          <td className="right">{fmt(inv.water_amount)}</td>
        </tr>
        <tr>
          <td className="svc">Xe</td>
          <td></td><td></td><td></td><td>Chiếc</td><td></td><td></td>
        </tr>
        <tr>
          <td className="svc">Tiền phòng</td>
          <td></td><td></td><td>1</td><td>Phòng</td>
          <td>{fmt(inv.room_rent)}</td>
          <td className="right">{fmt(inv.room_rent)}</td>
        </tr>
        <tr>
          <td className="svc red">Tổng tiền</td>
          <td colSpan={5}></td>
          <td className="right red">{fmt(inv.total_amount + inv.discount_amount - inv.extra_amount)}</td>
        </tr>
        <tr><td className="svc">Thu thêm</td><td colSpan={5}></td><td className="right">{fmt(inv.extra_amount)}</td></tr>
        <tr><td className="svc">Giảm Trừ</td><td colSpan={5}></td><td className="right">{fmt(inv.discount_amount)}</td></tr>
        <tr><td className="svc">Đã trả</td><td colSpan={5}></td><td className="right">{fmt(paid)}</td></tr>
        <tr><td className="svc red">Còn Lại</td><td colSpan={5}></td><td className="right red">{fmt(remaining)}</td></tr>
      </tbody>
    </table>
  );
}
