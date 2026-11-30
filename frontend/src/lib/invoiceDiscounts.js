/** Present the frozen invoice's discount breakdown without changing any totals. */
const positive = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
};

export function getInvoiceDiscountBreakdown(inv = {}) {
  const total = positive(inv.discount_amount);
  if (!total) return { lines: [], total: 0 };

  const lines = [];
  const promos = Array.isArray(inv.applied_promotions) ? inv.applied_promotions : [];
  promos.filter((item) => item?.kind === "discount").forEach((item) => {
    const amount = positive(item.amount);
    if (amount) lines.push({
      kind: "promotion", name: String(item.name || "Khuyến mãi").trim(), amount,
    });
  });

  const items = Array.isArray(inv.manual_discount_items) ? inv.manual_discount_items : [];
  if (items.length) {
    items.forEach((item) => {
      const amount = positive(item.amount);
      if (amount) lines.push({ kind: "manual", name: String(item.name || "Giảm trừ nhập tay").trim(), amount });
    });
  } else {
    // Historical invoices: the manual total exists, but line-item names may not.
    const manual = inv.manual_discount != null
      ? positive(inv.manual_discount)
      : Math.max(0, total - lines.reduce((sum, line) => sum + line.amount, 0));
    if (manual) lines.push({
      kind: "manual", name: String(inv.manual_discount_name || "Giảm trừ nhập tay").trim(), amount: manual,
    });
  }

  const summed = lines.reduce((sum, line) => sum + line.amount, 0);
  if (total - summed > 0.5) {
    lines.push({ kind: "other", name: "Giảm trừ khác (không có tên trong hóa đơn cũ)", amount: total - summed });
  }
  // A discrepancy in old snapshots should never change the frozen invoice total.
  // Display the stored total separately; do not recalculate it from rows.
  return { lines, total };
}

/** Customer-facing label; never reveal the internal data-entry method on invoices. */
export function getInvoiceDiscountLabel(line = {}) {
  const name = String(line.name || "").trim();
  if (line.kind === "promotion") return name ? `Khuyến mãi: ${name}` : "Khuyến mãi";
  if (line.kind !== "manual") return name;
  const detail = name.replace(/^giảm trừ(?: nhập tay)?\s*:\s*/i, "").trim();
  if (!detail || /^giảm trừ(?: nhập tay)?$/i.test(detail)) return "Giảm trừ";
  return `Giảm trừ: ${detail}`;
}
