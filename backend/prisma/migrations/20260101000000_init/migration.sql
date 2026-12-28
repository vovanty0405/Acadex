-- =============================================================================
-- UniMind Initial Migration
-- PostgreSQL 16 + pgvector + unaccent (IMMUTABLE f_unaccent wrapper) + GIN/HNSW
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Wrapper IMMUTABLE để dùng an toàn trong GENERATED ALWAYS ... STORED + GIN index
CREATE OR REPLACE FUNCTION public.f_unaccent(text)
RETURNS text AS $$
  SELECT public.unaccent('public.unaccent', $1)
$$ LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT;

-- =============================================================================
-- ENUMS
-- =============================================================================

CREATE TYPE "UserRole" AS ENUM ('STUDENT', 'LECTURER', 'ADMIN');
CREATE TYPE "AdmissionMethod" AS ENUM ('THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG');
CREATE TYPE "EnrollmentStatus" AS ENUM ('ENROLLED', 'COMPLETED', 'DROPPED');
CREATE TYPE "DocumentType" AS ENUM ('ADMISSION_DOC', 'REGULATION', 'ANNOUNCEMENT', 'LECTURE_SLIDE');
CREATE TYPE "AccessScope" AS ENUM ('PUBLIC_ADMISSION', 'SCHOOL_WIDE', 'FACULTY', 'COURSE');
CREATE TYPE "DocumentStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');
CREATE TYPE "ChatMode" AS ENUM ('ADMISSION', 'ACADEMIC');
CREATE TYPE "ChatMessageRole" AS ENUM ('USER', 'ASSISTANT');

-- =============================================================================
-- TABLES
-- =============================================================================

CREATE TABLE "faculties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "faculties_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "majors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "faculty_id" UUID NOT NULL,
    "required_credits" SMALLINT NOT NULL DEFAULT 130,
    "tuition_per_year_vnd" INTEGER,
    "annual_quota" INTEGER,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "majors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "role" "UserRole" NOT NULL,
    "student_code" VARCHAR(30),
    "faculty_id" UUID,
    "major_id" UUID,
    "cohort_year" SMALLINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admission_scores" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "major_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "method" "AdmissionMethod" NOT NULL,
    "subject_combination" VARCHAR(20) NOT NULL,
    "cutoff_score" DECIMAL(6,2) NOT NULL,
    "scale_max" DECIMAL(6,2) NOT NULL DEFAULT 30.00,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admission_scores_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "courses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "credits" SMALLINT NOT NULL,
    "faculty_id" UUID NOT NULL,
    "lecturer_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "enrollments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "semester" VARCHAR(20) NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "student_grades" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "enrollment_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "semester" VARCHAR(20) NOT NULL,
    "midterm_score" DECIMAL(4,2),
    "final_score" DECIMAL(4,2),
    "total_score_10" DECIMAL(4,2) NOT NULL,
    "gpa_4" DECIMAL(3,2) NOT NULL,
    "letter_grade" VARCHAR(2) NOT NULL,
    "is_counted_in_gpa" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_grades_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" VARCHAR(255) NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "storage_path" TEXT NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "file_hash" VARCHAR(64) NOT NULL,
    "doc_type" "DocumentType" NOT NULL,
    "access_scope" "AccessScope" NOT NULL,
    "faculty_id" UUID,
    "course_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "DocumentStatus" NOT NULL DEFAULT 'PENDING',
    "progress_percent" SMALLINT NOT NULL DEFAULT 0,
    "chunk_count" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "documents_scope_integrity_chk" CHECK (
      ("access_scope" = 'FACULTY' AND "faculty_id" IS NOT NULL AND "course_id" IS NULL)
      OR ("access_scope" = 'COURSE' AND "course_id" IS NOT NULL)
      OR ("access_scope" IN ('PUBLIC_ADMISSION', 'SCHOOL_WIDE') AND "faculty_id" IS NULL AND "course_id" IS NULL)
    )
);

CREATE TABLE "document_chunks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "token_count" INTEGER NOT NULL,
    "page_number" INTEGER,
    "slide_number" INTEGER,
    "section_heading" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "access_scope" "AccessScope" NOT NULL,
    "faculty_id" UUID,
    "course_id" UUID,
    "embedding" vector(768),
    "search_tsv" tsvector GENERATED ALWAYS AS (
      to_tsvector('simple', public.f_unaccent(coalesce("section_heading", '') || ' ' || "content"))
    ) STORED,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_chunks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "guest_token" VARCHAR(64),
    "title" VARCHAR(200) NOT NULL,
    "mode" "ChatMode" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "role" "ChatMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "citations" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "tool_calls" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "query_telemetry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID,
    "user_role" VARCHAR(20) NOT NULL,
    "query_text" TEXT NOT NULL,
    "cache_hit" BOOLEAN NOT NULL DEFAULT false,
    "reranker_provider" VARCHAR(30),
    "reranker_fallback" BOOLEAN NOT NULL DEFAULT false,
    "tools_invoked" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "ttft_ms" INTEGER,
    "total_latency_ms" INTEGER,
    "blocked_reason" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "query_telemetry_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- UNIQUE CONSTRAINTS & INDEXES
-- =============================================================================

CREATE UNIQUE INDEX "faculties_code_key" ON "faculties"("code");
CREATE UNIQUE INDEX "majors_code_key" ON "majors"("code");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "users_student_code_key" ON "users"("student_code");
CREATE UNIQUE INDEX "admission_scores_major_id_year_method_subject_combination_key"
  ON "admission_scores"("major_id", "year", "method", "subject_combination");
CREATE UNIQUE INDEX "courses_code_key" ON "courses"("code");
CREATE UNIQUE INDEX "enrollments_student_id_course_id_semester_key"
  ON "enrollments"("student_id", "course_id", "semester");
CREATE UNIQUE INDEX "student_grades_enrollment_id_key" ON "student_grades"("enrollment_id");

CREATE INDEX "admission_scores_year_method_subject_combination_cutoff_sco_idx"
  ON "admission_scores"("year", "method", "subject_combination", "cutoff_score");
CREATE INDEX "enrollments_student_id_course_id_idx" ON "enrollments"("student_id", "course_id");
CREATE INDEX "student_grades_student_id_semester_idx" ON "student_grades"("student_id", "semester");
CREATE INDEX "documents_access_scope_faculty_id_course_id_idx"
  ON "documents"("access_scope", "faculty_id", "course_id");
CREATE INDEX "documents_status_idx" ON "documents"("status");
CREATE INDEX "document_chunks_document_id_chunk_index_idx"
  ON "document_chunks"("document_id", "chunk_index");
CREATE INDEX "document_chunks_access_scope_faculty_id_course_id_idx"
  ON "document_chunks"("access_scope", "faculty_id", "course_id");
CREATE INDEX "chat_sessions_user_id_updated_at_idx" ON "chat_sessions"("user_id", "updated_at");
CREATE INDEX "chat_messages_session_id_created_at_idx" ON "chat_messages"("session_id", "created_at");
CREATE INDEX "query_telemetry_created_at_idx" ON "query_telemetry"("created_at");

-- Hybrid Search Indexes (pgvector HNSW + unaccent tsvector GIN)
CREATE INDEX "document_chunks_embedding_hnsw_idx"
  ON "document_chunks"
  USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX "document_chunks_search_tsv_gin_idx"
  ON "document_chunks"
  USING gin ("search_tsv");

-- =============================================================================
-- FOREIGN KEYS
-- =============================================================================

ALTER TABLE "majors" ADD CONSTRAINT "majors_faculty_id_fkey"
  FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "users" ADD CONSTRAINT "users_faculty_id_fkey"
  FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "users" ADD CONSTRAINT "users_major_id_fkey"
  FOREIGN KEY ("major_id") REFERENCES "majors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "admission_scores" ADD CONSTRAINT "admission_scores_major_id_fkey"
  FOREIGN KEY ("major_id") REFERENCES "majors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "courses" ADD CONSTRAINT "courses_faculty_id_fkey"
  FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "courses" ADD CONSTRAINT "courses_lecturer_id_fkey"
  FOREIGN KEY ("lecturer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_course_id_fkey"
  FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_grades" ADD CONSTRAINT "student_grades_enrollment_id_fkey"
  FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_grades" ADD CONSTRAINT "student_grades_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_grades" ADD CONSTRAINT "student_grades_course_id_fkey"
  FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "documents" ADD CONSTRAINT "documents_faculty_id_fkey"
  FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "documents" ADD CONSTRAINT "documents_course_id_fkey"
  FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_fkey"
  FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_faculty_id_fkey"
  FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_course_id_fkey"
  FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
