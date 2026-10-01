import axios from "axios";

export const API_BASE = process.env.REACT_APP_BACKEND_URL ? `${process.env.REACT_APP_BACKEND_URL}/api` : "/api";

// Auth tokens are stored in httpOnly cookies (set by the backend on /auth/login
// and /auth/register). We rely on `withCredentials: true` so the browser attaches
// the `access_token` cookie automatically; no JS-readable storage is used.
export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

export const fmtVND = (v) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(v || 0);

export const fmtNumber = (v) => new Intl.NumberFormat("vi-VN").format(v || 0);

export function formatApiError(detail) {
  if (!detail) return "Có lỗi xảy ra. Vui lòng thử lại.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((e) => e?.msg || JSON.stringify(e)).join(", ");
  if (detail.msg) return detail.msg;
  return String(detail);
}
