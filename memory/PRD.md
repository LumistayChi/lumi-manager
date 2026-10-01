# LUMI MANAGER – Product Requirements Document

## Problem Statement
SaaS Vietnamese (VND) để quản lý nhà trọ / căn hộ cho thuê. Workflow bắt buộc do user cung cấp:
Căn hộ → Phòng (giá điện/kWh, giá nước/người, phí dịch vụ/phòng) → Khách thuê (nhiều/phòng) → Hợp đồng (nhiều khách, cảnh báo ≤30 ngày) → Ghi chỉ số điện tháng → Tạo hoá đơn tháng (Nháp / Đã phát hành / Đã thanh toán / Quá hạn / Huỷ) → In PDF.

Soft delete: căn hộ/phòng/khách/hợp đồng/hoá đơn có dữ liệu con → archive thay vì xoá cứng.

## User Personas
- Chủ nhà (Owner): toàn quyền
- Quản lý vận hành (Manager): CRUD vận hành, không được xoá nền tảng

## Architecture
- FastAPI + MongoDB (`/app/backend/server.py`), JWT cookie + Bearer, bcrypt
- React 19 + Tailwind + shadcn + Recharts; routes: Landing, Login/Register, Dashboard, Properties/[pid], Rooms/[rid], Tenants, Contracts, MeterReadings, Invoices, Notifications, Settings

## Implemented (v2 – Feb 2026)
- Full workflow rebuild per user mermaid: căn hộ → phòng → khách → hợp đồng → điện → hoá đơn
- Tiền nước = số khách đang ở × giá/người; dedup 1 meter / phòng / tháng; 1 hoá đơn / phòng / tháng
- Hợp đồng: display_status + days_remaining computed; chặn trùng hợp đồng active cùng phòng; renew / terminate; `/contracts/check-expiring` sinh thông báo khi ≤30 ngày
- Hoá đơn: generate dựa trên meter + tenant count + rent; status transitions có kiểm tra; cancel thay vì xoá đã thanh toán; In PDF + Tải PNG (html2canvas)
- Payment overrides per property/month với "Copy từ tháng trước"
- Promotions theo phòng (discount/extra, % hoặc cố định) tự áp dụng vào hoá đơn
- Soft archive: properties, rooms, tenants (giữ history)
- Seed v2: 2 căn hộ (Lumi House Tân Bình, Lumi Tower Bình Thạnh), 10 phòng, 8 khách (2/phòng), 4 hợp đồng (1 sắp hết hạn trong 15 ngày), 12 hoá đơn 3 tháng, 2 thông báo
- Testing: **23/23 backend tests pass**

## Refactor (Feb 2026 – Group 3 code review)
- RoomDetail.jsx: 451 → 210 dòng; tách 6 sub-components (RoomHeader, TenantsTab, ContractsTab, MetersTab, PromosTab, RenewContractDialog)
- Invoices.jsx: 236 → 110 dòng; tách InvoiceGenerateDialog, InvoiceFilters, InvoiceTable, InvoiceDetailDialog
- InvoicePrint.jsx: tách InvoicePrintHeader, InvoiceLineTable, InvoiceFooter
- PropertyDetail.jsx: tách PropertyHeaderCard, RoomGrid, RoomFormDialog, PaymentOverridesSection
- Contracts.jsx: tách ContractFormDialog, ContractCard
- server.py `seed_data()`: tách thành 10 hàm nhỏ (seed_users, migrate_schema_if_needed, backfill_property_payment_fields, seed_properties, seed_rooms, seed_tenants, seed_contracts, seed_meters, seed_invoices, seed_notifications)
- All data-testid preserved; 23/23 backend tests PASS; frontend 100% flows PASS (iteration_3.json)

## Security & Hooks Hardening (Feb 2026 – iteration_4)
- **XSS hardening**: Loại bỏ hoàn toàn `localStorage.setItem("lumi_token")` khỏi `api.js` + `AuthContext.jsx`. Auth giờ chỉ dựa vào `access_token` httpOnly cookie (secure=true, samesite=none, max_age=7d) do backend set. `axios` dùng `withCredentials:true` nên cookie được gửi tự động. Logout vẫn clear cookie backend.
- `document.write` đã được loại bỏ khi tách InvoicePrint (dùng html2canvas thuần).
- **React Hook deps**: Bọc `load()` trong `useCallback` ở 13 file (Dashboard, Properties, PropertyDetail, RoomDetail, Contracts, Invoices, MeterReadings, Notifications, Tenants, Settings) và `refresh()` trong AuthContext. Thêm `useMemo` cho `roomMap`/`propMap`/`filtered` ở Tenants + MeterReadings. Fix dep array `[state]` → `[]` trong `use-toast.js`.
- Verified by testing agent iteration_4: 23/23 backend, 100% frontend flows pass, không còn `lumi_token` trong localStorage, cookie-based session hoạt động xuyên tab và sau hard-refresh.

## Backlog
- P1: Hợp đồng validate end_date>start_date, dedupe cảnh báo trong 24h, email reminder (Resend)
- P1: Thêm UI "Chi tiết hoá đơn" + In hàng loạt
- P2: Password reset, cron tự động daily `check-expiring`
- P2: Khoá hoá đơn đã thanh toán ở UI, tạo hoá đơn điều chỉnh
- P2: Nhập Excel .xlsx thực tế cho phòng/khách
