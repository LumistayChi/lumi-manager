const DAY_MS = 24 * 60 * 60 * 1000;

export const isMeterAdmin = (user) => user?.role === "owner" || user?.role === "admin";

function vietnamTodayParts() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
}

function monthOffset(baseMonth, delta) {
  const [year, month] = baseMonth.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthFromToday() {
  const { year, month } = vietnamTodayParts();
  return `${year}-${String(month).padStart(2, "0")}`;
}

function issueTimestamp(billingMonth, issueDay = 1) {
  const [year, month] = billingMonth.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(Math.max(Number(issueDay) || 1, 1), lastDay);
  return Date.UTC(year, month - 1, day);
}

function businessTodayTimestamp() {
  const { year, month, day } = vietnamTodayParts();
  return Date.UTC(year, month - 1, day);
}

function ymdFromTimestamp(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

export function getMeterWriteAccess(user, room, billingMonth) {
  if (isMeterAdmin(user)) {
    return { allowed: true, isAdmin: true, billingMonth };
  }
  if (!room || !billingMonth || user?.role !== "manager") {
    return { allowed: false, isAdmin: false, billingMonth };
  }

  const issueTs = issueTimestamp(billingMonth, room.invoice_issue_day || 1);
  const startTs = issueTs - 3 * DAY_MS;
  const endTs = issueTs + 3 * DAY_MS;
  const todayTs = businessTodayTimestamp();
  return {
    allowed: todayTs >= startTs && todayTs <= endTs,
    isAdmin: false,
    billingMonth,
    issueDate: ymdFromTimestamp(issueTs),
    windowStart: ymdFromTimestamp(startTs),
    windowEnd: ymdFromTimestamp(endTs),
  };
}

export function getPreferredManagerBillingMonth(room) {
  if (!room) return monthFromToday();
  const current = monthFromToday();
  // Checking previous/current/next lets a +/-3 day window naturally cross a
  // month boundary, e.g. an Oct 1 billing day can be entered on Sep 28-30.
  const candidates = [monthOffset(current, -1), current, monthOffset(current, 1)];
  const fakeManager = { role: "manager" };
  return candidates.find((m) => getMeterWriteAccess(fakeManager, room, m).allowed) || current;
}

export function currentVietnamMonth() {
  return monthFromToday();
}
