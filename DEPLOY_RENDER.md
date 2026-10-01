# Deploy LUMI MANAGER — Render + MongoDB Atlas

Project này đã được chuẩn bị để chạy **React + FastAPI trên cùng một Render Web Service**, với MongoDB Atlas làm database.

## 1. Tạo MongoDB Atlas

1. Tạo một MongoDB Atlas M0 cluster.
2. Tạo Database User với mật khẩu mạnh.
3. Network Access: cho phép kết nối từ Render. Cách đơn giản nhất khi mới triển khai là `0.0.0.0/0`, sau đó siết lại nếu dùng plan/network hỗ trợ IP cố định.
4. Copy connection string, ví dụ:
   `mongodb+srv://USERNAME:PASSWORD@cluster.example.mongodb.net/?retryWrites=true&w=majority`

## 2. Đưa source lên GitHub

Tạo **private repository**, rồi upload toàn bộ project này.

Không upload file `.env`. Bản deploy-ready đã xóa `.env` thật và chỉ giữ `.env.example`.

## 3. Tạo Render Blueprint

1. Render Dashboard → New → Blueprint.
2. Connect GitHub repository chứa project.
3. Render sẽ đọc `render.yaml`.
4. Khi được hỏi biến môi trường, nhập:
   - `MONGO_URL`: connection string MongoDB Atlas.
   - `ADMIN_EMAIL`: email chủ hệ thống.
   - `ADMIN_PASSWORD`: mật khẩu mạnh cho chủ hệ thống.
   - `MANAGER_EMAIL`: email quản lý (có thể để một tài khoản quản lý ban đầu).
   - `MANAGER_PASSWORD`: mật khẩu mạnh tương ứng.
5. `JWT_SECRET` được Render tự sinh.
6. Deploy.

Health check dùng `/api/health`.

## 4. Sau khi deploy

Render cấp URL dạng:
`https://lumi-manager.onrender.com`

API ở cùng domain:
`https://lumi-manager.onrender.com/api/...`

Frontend không cần `REACT_APP_BACKEND_URL` trong production.

## 5. Bảo mật đã áp dụng

- Cookie xác thực: httpOnly + Secure + SameSite=Lax.
- Không mở CORS cho `*`.
- Đăng ký công khai mặc định bị tắt.
- Không còn mật khẩu demo hiển thị ở màn hình login.
- `.env` thật không nằm trong gói deploy.
- Migration không tự xóa collection khi schema version thay đổi.
- Dữ liệu demo mặc định không được seed trong production.

## 6. Lưu ý khi đổi mật khẩu tài khoản seed

`ADMIN_PASSWORD` và `MANAGER_PASSWORD` trong Render được xem là nguồn mật khẩu bootstrap. Khi thay đổi các biến này rồi redeploy, backend sẽ cập nhật mật khẩu của tài khoản tương ứng.

## 7. Chạy local

Backend:
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

Frontend:
```bash
cd frontend
cp .env.example .env
yarn install
yarn start
```

## 8. Build bằng Docker local

```bash
docker build -t lumi-manager .
docker run --rm -p 8000:8000 \
  -e APP_ENV=production \
  -e MONGO_URL='...' \
  -e DB_NAME=lumi_manager \
  -e JWT_SECRET='...' \
  -e ADMIN_EMAIL='...' \
  -e ADMIN_PASSWORD='...' \
  lumi-manager
```

Mở `http://localhost:8000`.
