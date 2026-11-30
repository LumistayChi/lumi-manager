/** Display per-invoice, named extra charges without changing invoice arithmetic. */
const positive = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
};

export function getInvoiceExtraBreakdown(inv = {}) {
  const total = positive(inv.extra_amount);
  if (!total) return { lines: [], total: 0 };

  const lines = [];
  const promos = Array.isArray(inv.applied_promotions) ? inv.applied_promotions : [];
  promos.filter((item) => item?.kind === "extra").forEach((item) => {
    const amount = positive(item.amount);
    if (amount) lines.push({ kind: "automatic", name: String(item.name || "Phụ phí tự động").trim(), amount });
  });

  const manualItems = Array.isArray(inv.manual_extra_items) ? inv.manual_extra_items : [];
  if (manualItems.length) {
    manualItems.forEach((item) => {
      const amount = positive(item.amount);
      if (amount) lines.push({ kind: "manual", name: String(item.name || "Thu thêm").trim(), amount });
    });
  } else {
    // Historical snapshots may have only the total and not individual reasons.
    const manual = inv.manual_extra != null
      ? positive(inv.manual_extra)
      : Math.max(0, total - lines.reduce((sum, line) => sum + line.amount, 0));
    if (manual) lines.push({
      kind: "legacy", name: String(inv.manual_extra_name || "Thu thêm (chưa có chi tiết)").trim(), amount: manual,
    });
  }

  const summed = lines.reduce((sum, line) => sum + line.amount, 0);
  if (total - summed > 0.5) {
    lines.push({ kind: "legacy", name: "Thu thêm khác (chưa có chi tiết)", amount: total - summed });
  }
  // Always use the stored total, not the summed rows, to preserve historical invoices.
  return { lines, total };
}

export function getInvoiceExtraLabel(line = {}) {
  const name = String(line.name || "").trim();
  if (!name) return "Thu thêm";
  if (/^thu thêm(?:\s|:|$)/i.test(name)) return name;
  return `Thu thêm: ${name}`;
}
