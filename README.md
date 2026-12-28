# Acadex AI (UniMind) — Agentic Hybrid RAG & Academic Knowledge Platform

> Nền tảng trợ lý tri thức đại học thông minh phục vụ **Thí sinh dự tuyển (Guest)**, **Sinh viên đang theo học**, và **Giảng viên / Quản trị viên**. Xây dựng theo kiến trúc **Modular Clean Architecture** với **Express 5 + Prisma 6 + PostgreSQL 18 (`pgvector` + `unaccent`) + Redis + BullMQ + React + TypeScript**, tích hợp **100% Free Tier AI Stack (Google Gemini + Jina/Cohere Reranker với Graceful Fallback)**.

---

## Kiến trúc Hệ thống (System Architecture)

### 1. Async Document Ingestion Pipeline (Chịu lỗi & Rate-Limit Resilience)

```mermaid
flowchart TD
    Admin["Admin / Lecturer Dashboard"] -->|"POST /api/v1/admin/documents (Multipart + RBAC Scope)"| API["Express 5 API Server"]
    API -->|"1. Validate RBAC & MIME/Size"| Store["Local Storage Volume"]
    API -->|"2. Insert Document (PROCESSING)"| PG[("PostgreSQL 18 + pgvector")]
    API -->|"3. Enqueue Job"| Q[("Redis + BullMQ Queue")]
    API -->|"4. Return 202 Accepted"| Admin

    Q -->|"BullMQ Rate Limiter (Free Tier Guard)"| Worker["Independent Ingestion Worker"]
    Worker --> Parser{"Document Type"}
    Parser -->|"ADMISSION_DOC / REGULATION / ANNOUNCEMENT"| DocChunk["PDF/DOCX/MD + Recursive Chunker (Điều/Khoản + Overlap)"]
    Parser -->|"LECTURE_SLIDE"| SlideChunk["Slide-Aware Chunker (Strip Header/Footer + slide_number)"]

    DocChunk --> Batcher["EmbeddingBatcher (16 chunks/req + L2 Norm)"]
    SlideChunk --> Batcher
    Batcher -->|"429 RESOURCE_EXHAUSTED"| Retry["Exponential Backoff + Jitter"]
    Retry -->|"Max Retries Exhausted"| DLQ[("BullMQ Dead-Letter Queue")]
    Batcher -->|"768-dim MRL Vectors"| Tx["Atomic Prisma $transaction"]
    Tx -->|"DELETE old chunks -> INSERT new chunks -> status = READY"| PG
    Tx -->|"Invalidate Scope Namespace + Pub/Sub SSE"| Redis[("Redis Cache & Pub/Sub")]
```

### 2. Agentic Hybrid RAG Query Flow (Phân quyền 2 lớp + Semantic Cache)

```mermaid
flowchart TD
    Client["React UI (Dark & Light Mode)"] -->|"POST /api/v1/chat/stream (SSE)"| Guard["JWT Auth + Zod + Prompt Injection Guard"]
    Guard -->|"Blocked"| Refusal["Safe Refusal SSE + Telemetry"]
    Guard --> Cache{"Scope-Aware Redis Semantic Cache"}
    Cache -->|"Hit (Non-Private & Same Scope)"| SSEHit["Stream Cached Answer (< 20ms)"]
    Cache -->|"Miss"| Agent["Agentic Orchestrator (Gemini Function Calling)"]

    Agent --> RoleSplit{"Tool-Level Authorization"}
    RoleSplit -->|"GUEST"| PublicTools["Admission Tools + searchKnowledgeBase (PUBLIC_ADMISSION)"]
    RoleSplit -->|"STUDENT"| StudentTools["Public + Private Student Tools (Inject studentId from JWT) + RAG"]

    PublicTools --> SQLStruct[("PostgreSQL Structured Tables")]
    StudentTools --> SQLStruct
    PublicTools --> Hybrid["Hybrid Search: pgvector HNSW + f_unaccent GIN + RRF"]
    StudentTools --> Hybrid
    Hybrid --> Rerank["RerankerProvider (Jina / Cohere + Graceful Fallback to RRF)"]

    SQLStruct --> Synth["Gemini Streaming Synthesis + Inline Citations"]
    Rerank --> Synth
    Synth -->|"SSE Tokens + Tool Cards + Citations"| Client
```

---

## 6 Trụ cột Kỹ thuật (Engineering Highlights)

1. **Phân quyền 2 lớp (Document-level RBAC & Tool-level Auth):**
   - Áp bộ lọc quyền **ngay trong mệnh đề `WHERE` của câu SQL** (`PUBLIC_ADMISSION`, `SCHOOL_WIDE`, `FACULTY`, `COURSE` thông qua `EXISTS (SELECT 1 FROM enrollments ...)`).
   - Chống **IDOR** trên `GET /api/v1/citations/:chunkId` — đoán `chunkId` slide môn khác luôn trả `404`.
   - `GUEST` **không bao giờ** nhận khai báo các tool cá nhân (`getStudentTranscript`, `getEnrolledCourses`, `simulateGpaImprovement`) trong context của LLM.
2. **Async Ingestion Pipeline chịu lỗi cho Free Tier:**
   - Upload trả ngay `202 Accepted`; BullMQ Worker chạy độc lập với **Rate Limiter**, **Batch Embedding**, **Exponential Backoff 429**, **Atomic Transactional Re-indexing** và **Dead-Letter Queue (DLQ)**.
   - 2 chiến lược tách đoạn chuyên biệt: `regulation.chunker.ts` (theo `Chương/Mục/Điều`) và `slide.chunker.ts` (lọc header/footer lặp `>= 40%` slide + giữ metadata `slide_number`).
3. **Hybrid Search tiếng Việt không dấu + RRF + Reranking:**
   - Hàm wrapper `IMMUTABLE public.f_unaccent(text)` hỗ trợ `GENERATED ALWAYS ... STORED` `tsvector` + `GIN` index cho tiếng Việt không dấu & mã chính xác (`7480201`, `IT3080`, `Điều 15`).
   - Vector `768` chiều (Matryoshka Representation Learning từ `gemini-embedding-001` + chuẩn hóa L2) dùng index `HNSW` kết hợp `hnsw.iterative_scan`.
   - Thuật toán **Reciprocal Rank Fusion (RRF)** thuần TypeScript (`k = 60`), bọc `RerankerProvider` theo **Strategy Pattern** (Jina / Cohere) kèm **Graceful Fallback** tự hạ cấp về RRF khi API timeout/429.
4. **Agentic Router & Chống Prompt Injection:**
   - **Tách biệt hoàn toàn Structured vs Unstructured Data**: Bảng điểm sinh viên và điểm chuẩn **không** nhúng vào Vector DB; truy xuất qua PostgreSQL + Zod-validated Tools.
   - Schema của Private Student Tools **không bao giờ nhận `studentId`** từ LLM — Backend ép cứng `ctx.userId` từ JWT đã xác thực.
   - Chặn các mẫu Prompt Injection tiếng Việt/Anh và truy vấn dò mã sinh viên khác trước khi gọi LLM.
5. **SSE Streaming, Inline Citations & Scope-Aware Redis Semantic Cache:**
   - Stream real-time qua `POST /api/v1/chat/stream` (xử lý đúng `res.on('close')` trên Node 18+ để hủy request Gemini khi client ngắt kết nối).
   - Trích dẫn nội tuyến dạng `[ten-file.pdf - Trang X]` / `[slide.pdf - Slide Y]` click mở ngay **Citation Drawer**.
   - Semantic Cache phân tách namespace theo quyền/khoa và **tuyệt đối không cache** câu hỏi gọi Private Tools hoặc tài liệu `COURSE`.
6. **Automated Evaluation & Benchmarking (`Golden Dataset` 40 câu tiếng Việt):**
   - Script `npm run eval:run` chạy trực tiếp trên PostgreSQL 18 (`pgvector`) + Redis, xuất báo cáo JSON & Markdown cho trang **Thống kê & Báo cáo**.

---

## Số liệu Benchmark Thực tế (`Golden Dataset` — 40 câu tiếng Việt)

> Đo bằng `cd backend && npm run eval:run` trực tiếp trên **PostgreSQL 18.7 (`pgvector 0.8.1`, `unaccent 1.1`) + Redis** local. *(Ghi chú: corpus đánh giá dùng vector mô phỏng xác định 768 chiều để đo lường nhất quán độ chênh lệch Recall giữa Dense Vector và Hybrid Search không cần tốn quota API; chi tiết tại [latest-benchmark.md](backend/src/eval/reports/latest-benchmark.md)).*

| Hạng mục | Chỉ số | Kết quả |
|---|---|---|
| **Retrieval `Recall@5`** | Dense Vector Only (`pgvector` HNSW) | **67.9%** |
| **Retrieval `Recall@5`** | Hybrid Search (Vector + `f_unaccent` FTS) + RRF | **100.0%** |
| **Retrieval `Recall@5`** | Hybrid + RRF + Reranker | **100.0%** |
| **Độ trễ trung bình** | Cache Miss (Live PG Hybrid Retrieval) | **16.9 ms** |
| **Độ trễ trung bình** | Redis Cache Hit (Exact/Semantic) | **1.8 ms** (~9.4× nhanh hơn) |
| **Bảo mật** | Prompt Injection Block Rate | **100.0%** (4/4) |
| **Bảo mật** | SQL-Level RBAC Isolation Rate | **100.0%** (2/2) |
| **Agentic Routing** | Tool Routing Accuracy | **97.1%** |

**Kiểm thử tự động (Vitest + Supertest + Live PostgreSQL):** **14/14 test files — 41/41 tests passed**.

---

## Cấu trúc Thư mục

```text
Acadex/
├── docker-compose.yml              # PostgreSQL 16 (pgvector) + Redis 7
├── .env.example
├── README.md
├── backend/                        # Express 5 + Prisma 6 + BullMQ + TypeScript (strict)
│   ├── prisma/                     # schema.prisma, migration.sql (pgvector + f_unaccent), seed.ts
│   └── src/
│       ├── config/                 # env (Zod), prisma, redis, queues (BullMQ), logger (Pino)
│       ├── modules/
│       │   ├── auth/               # JWT Access/Refresh rotation & revocation (Redis)
│       │   ├── admissions/         # Majors, scores, 3-year trends, eligible major calculator
│       │   ├── academics/          # Courses, transcript, GPA & What-If simulator
│       │   ├── documents/          # Upload (202), SSE progress, reindex, delete, DLQ
│       │   ├── search/             # SQL RBAC builder, Vector + Unaccent FTS, RRF, Rerankers
│       │   ├── agent/              # Prompt Guard, Tool Registry, Gemini LLM, Orchestrator
│       │   ├── chat/               # SSE streaming, history persistence, Semantic Cache
│       │   └── analytics/          # System overview, benchmark report, metadata, admin upsert
│       ├── workers/                # BullMQ Worker, parsers (PDF/DOCX/MD), dual chunkers, batcher
│       ├── eval/                   # golden-dataset.json (40 cases), run-eval.ts, reports/
│       └── tests/                  # 14 unit & integration test suites (incl. live PG RBAC)
└── frontend/                       # Vite + React + TypeScript + Tailwind CSS (Dark & Light Mode)
```

---

## Hướng dẫn Chạy Local (Quick Start)

### 1. Khởi động Hạ tầng (chọn 1 trong 2 cách)

**Cách A — Docker Compose (1 lệnh):**
```bash
docker compose up -d
```

**Cách B — WSL2 Ubuntu (không cần Docker):**
```bash
sudo service redis-server start && sudo service postgresql start
```

### 2. Cấu hình & Chạy Backend

Điền `GEMINI_API_KEY` (và tùy chọn `JINA_API_KEY` / `COHERE_API_KEY`) vào `backend/.env` (sao chép từ `backend/.env.example`):

```bash
cd backend
npm install
npx prisma migrate deploy
npm run db:seed

# Terminal 1: API Server (http://localhost:4000)
npm run dev

# Terminal 2: BullMQ Ingestion Worker
npm run worker:dev
```

### 3. Chạy Frontend (React Dark/Light Mode)

```bash
cd frontend
npm install
npm run dev
# Mở trình duyệt tại http://localhost:5173
```

### 4. Chạy Kiểm thử & Benchmark

```bash
cd backend
npm run typecheck
npm run build
npm test
npm run eval:run
```

---

## Tài khoản Demo (Mật khẩu chung: `Password123!`)

| Vai trò | Email | Ghi chú phân quyền |
|---|---|---|
| **ADMIN** | `admin@unimind.edu.vn` | Toàn quyền tài liệu, DLQ, điểm chuẩn, analytics |
| **LECTURER (CNTT)** | `gv.nguyen@unimind.edu.vn` | Quản lý tài liệu Khoa CNTT & slide `IT3080` / `IT3090` / `IT4409` |
| **LECTURER (KT)** | `gv.tran@unimind.edu.vn` | Quản lý tài liệu Khoa KT & slide `EC2010` |
| **STUDENT (CNTT)** | `sv.an@unimind.edu.vn` | MSSV `SV2022001`, học `IT3080` (C+), `IT3090` (A), `IT3011` (B+), `IT4409` |
| **STUDENT (KT)** | `sv.binh@unimind.edu.vn` | MSSV `SV2023002`, không học CNTT (test cách ly RBAC) |
| **GUEST** | *(Không cần đăng nhập)* | Chỉ tra cứu tuyển sinh công khai & `PUBLIC_ADMISSION` |
