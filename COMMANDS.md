# Sổ tay lệnh vận hành Acadex AI (UniMind)

Tổng hợp các lệnh thường dùng để bật/tắt dịch vụ nền (Redis, PostgreSQL trên WSL2), chạy ứng dụng, kiểm thử, quản lý database và đẩy code lên GitHub.

---

## 1. Quản lý Redis & PostgreSQL (WSL2 Ubuntu)

### Trong cửa sổ Ubuntu (WSL)

| Thao tác | Lệnh |
| --- | --- |
| **Tắt Redis** | `sudo service redis-server stop` |
| **Tắt PostgreSQL** | `sudo service postgresql stop` |
| **Tắt cả hai (1 dòng)** | `sudo service redis-server stop && sudo service postgresql stop` |
| **Bật lại Redis** | `sudo service redis-server start` |
| **Bật lại PostgreSQL** | `sudo service postgresql start` |
| **Bật cả hai (1 dòng)** | `sudo service redis-server start && sudo service postgresql start` |
| **Khởi động lại cả hai** | `sudo service redis-server restart && sudo service postgresql restart` |
| **Kiểm tra trạng thái Redis** | `sudo service redis-server status` |
| **Kiểm tra trạng thái PostgreSQL** | `sudo service postgresql status` |
| **Kiểm tra kết nối Redis** | `redis-cli ping` *(trả về `PONG` là đang chạy)* |
| **Kiểm tra phiên bản PostgreSQL** | `sudo -u postgres psql -c "SELECT version();"` |

### Chạy nhanh từ Windows PowerShell (không cần mở shell WSL riêng)

```powershell
# Tắt nhanh Redis & PostgreSQL
wsl -e bash -lc "sudo service redis-server stop && sudo service postgresql stop"

# Bật lại Redis & PostgreSQL
wsl -e bash -lc "sudo service redis-server start && sudo service postgresql start"

# Tắt hoàn toàn máy ảo WSL2 (giải phóng tối đa RAM sau khi học/làm xong)
wsl --shutdown
```

> **Lưu ý:** Nếu terminal đang hiển thị màn hình kết quả `psql` có chữ `(END)` ở góc dưới, nhấn phím **`q`** để thoát về dấu nhắc lệnh trước khi gõ lệnh khác.

---

## 2. Chạy dự án Acadex (3 Terminal riêng trên Windows PowerShell)

Mở 3 tab PowerShell khác nhau và chạy lần lượt:

### Terminal 1 — Backend API (`http://localhost:4000`)
```powershell
cd "d:\Tự học NodeJS\Acadex\backend"
npm run dev
```

### Terminal 2 — BullMQ Ingestion Worker (xử lý file PDF/DOCX/MD nền)
```powershell
cd "d:\Tự học NodeJS\Acadex\backend"
npm run worker:dev
```

### Terminal 3 — Frontend React (`http://localhost:5173`)
```powershell
cd "d:\Tự học NodeJS\Acadex\frontend"
npm run dev
```

### Tắt các server đang chạy
Nhấn **`Ctrl + C`** tại từng cửa sổ terminal (nếu PowerShell hỏi `Terminate batch job (Y/N)?` thì gõ `Y` rồi `Enter`).

---

## 3. Kiểm thử, Build & Benchmark

### Backend (`d:\Tự học NodeJS\Acadex\backend`)
```powershell
cd "d:\Tự học NodeJS\Acadex\backend"

# Kiểm tra lỗi TypeScript
npm run typecheck

# Chạy toàn bộ unit & integration tests (Vitest)
npm test

# Build bản production (TypeScript -> dist/)
npm run build

# Chạy đánh giá Golden Dataset & xuất báo cáo benchmark
npm run eval
```

### Frontend (`d:\Tự học NodeJS\Acadex\frontend`)
```powershell
cd "d:\Tự học NodeJS\Acadex\frontend"

# Kiểm tra lỗi TypeScript
npm run typecheck

# Build bản production (Vite -> dist/)
npm run build
```

---

## 4. Quản lý Database & Prisma (`backend/`)

```powershell
cd "d:\Tự học NodeJS\Acadex\backend"

# Sinh lại Prisma Client sau khi sửa schema.prisma
npx prisma generate

# Áp dụng migration mới nhất vào PostgreSQL
npx prisma migrate deploy

# Nạp dữ liệu mẫu (khoa, ngành, điểm chuẩn, môn học, tài khoản demo...)
npm run db:seed

# Mở giao diện xem/sửa dữ liệu trực quan trên trình duyệt
npx prisma studio
```

---

## 5. Đẩy code lên GitHub

```powershell
cd "d:\Tự học NodeJS\Acadex"

# Xem các file đã thay đổi
git status

# Thêm toàn bộ thay đổi
git add .

# Commit với nội dung mô tả ngắn gọn
git commit -m "mo ta thay doi"

# Đẩy lên nhánh main
git push origin main
```
