# LUMI MANAGER

Ứng dụng web quản lý nhà cho thuê / phòng trọ của LUMI STAY.

## Tech stack
- Frontend: React 19 + Tailwind + shadcn/ui + Recharts
- Backend: FastAPI + Motor
- Database: MongoDB
- Auth: JWT trong httpOnly cookie
- Production: React và FastAPI chạy cùng một domain qua Docker

## Deploy nhanh

Xem **`DEPLOY_RENDER.md`**. Repository đã có:
- `Dockerfile`
- `render.yaml`
- `backend/requirements-prod.txt`
- `.dockerignore`
- `.env.example`

Mục tiêu production:

```text
Browser
   │
   ▼
Render Web Service
   ├── React frontend
   └── FastAPI /api
          │
          ▼
     MongoDB Atlas
```

## Chạy local

### Backend
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

### Frontend
```bash
cd frontend
cp .env.example .env
yarn install
yarn start
```

Frontend local dùng `REACT_APP_BACKEND_URL=http://localhost:8001`. Production để trống biến này và tự gọi `/api` cùng domain.

## Tài khoản

Production không cho đăng ký tài khoản công khai. Tài khoản chủ hệ thống và quản lý ban đầu được tạo từ các Environment Variables:
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `MANAGER_EMAIL`
- `MANAGER_PASSWORD`

Không lưu mật khẩu thật trong source code.

## Dữ liệu demo

Mặc định **không seed dữ liệu demo**. Chỉ bật khi chủ động đặt:

```text
SEED_DEMO_DATA=true
```

## Health check

```text
GET /api/health
```

## Bảo mật production

- Public registration tắt mặc định.
- Cookie `httpOnly`, `Secure`, `SameSite=Lax` ở production.
- Không dùng wildcard CORS.
- Source không chứa `.env` thật.
- Không tự động xóa dữ liệu khi schema version thay đổi.
