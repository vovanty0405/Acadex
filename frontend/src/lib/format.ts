import type {
  AccessScope,
  AdmissionMethod,
  DocumentStatus,
  DocumentType,
  Likelihood,
  UserRole,
} from '../types/api';

export interface DemoAccount {
  id: string;
  label: string;
  sublabel: string;
  email: string;
  password: string;
  role: UserRole;
  badgeColor: string;
}

export const DEMO_PASSWORD = 'Password123!';

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: 'admin',
    label: 'ADMIN Hệ thống',
    sublabel: 'Toàn quyền quản trị, DLQ, Analytics',
    email: 'admin@unimind.edu.vn',
    password: DEMO_PASSWORD,
    role: 'ADMIN',
    badgeColor: 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30',
  },
  {
    id: 'lecturer',
    label: 'LECTURER CNTT',
    sublabel: 'TS. Nguyễn Văn Minh • Khoa CNTT',
    email: 'gv.nguyen@unimind.edu.vn',
    password: DEMO_PASSWORD,
    role: 'LECTURER',
    badgeColor: 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30',
  },
  {
    id: 'student-an',
    label: 'STUDENT An',
    sublabel: 'Lê Hoàng An • SV2022001 (CNTT)',
    email: 'sv.an@unimind.edu.vn',
    password: DEMO_PASSWORD,
    role: 'STUDENT',
    badgeColor: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'student-binh',
    label: 'STUDENT Bình',
    sublabel: 'Phạm Đức Bình • SV2023002 (Kinh tế)',
    email: 'sv.binh@unimind.edu.vn',
    password: DEMO_PASSWORD,
    role: 'STUDENT',
    badgeColor: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  },
];

export const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  ADMISSION_DOC: 'Đề án tuyển sinh',
  REGULATION: 'Quy chế & Quy định',
  ANNOUNCEMENT: 'Thông báo & Biểu mẫu',
  LECTURE_SLIDE: 'Slide bài giảng',
};

export const ACCESS_SCOPE_LABELS: Record<AccessScope, string> = {
  PUBLIC_ADMISSION: 'Tuyển sinh công khai',
  SCHOOL_WIDE: 'Toàn trường',
  FACULTY: 'Theo Khoa',
  COURSE: 'Theo Môn học',
};

export const ACCESS_SCOPE_SHORT: Record<AccessScope, string> = {
  PUBLIC_ADMISSION: 'Công khai',
  SCHOOL_WIDE: 'Toàn trường',
  FACULTY: 'Theo Khoa',
  COURSE: 'Theo Môn',
};

export const METHOD_LABELS: Record<AdmissionMethod, string> = {
  THPT: 'Điểm thi THPT',
  HOC_BA: 'Xét học bạ',
  DGNL: 'Đánh giá năng lực',
  TUYEN_THANG: 'Tuyển thẳng',
};

export const LIKELIHOOD_META: Record<
  Likelihood,
  { label: string; badgeClass: string; dotClass: string }
> = {
  AN_TOAN: {
    label: 'An toàn',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  KHA_NANG_CAO: {
    label: 'Khả năng cao',
    badgeClass: 'bg-blue-500/15 text-blue-700 border-blue-500/30 dark:text-blue-300',
    dotClass: 'bg-blue-500',
  },
  CANH_TRANH: {
    label: 'Cạnh tranh',
    badgeClass: 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
};

export const STATUS_META: Record<
  DocumentStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PENDING: {
    label: 'Chờ xử lý',
    badgeClass: 'bg-slate-500/15 text-slate-600 border-slate-500/30 dark:text-slate-300',
    dotClass: 'bg-slate-400',
  },
  PROCESSING: {
    label: 'Đang xử lý',
    badgeClass: 'bg-blue-500/15 text-blue-700 border-blue-500/30 dark:text-blue-300',
    dotClass: 'bg-blue-500 animate-pulse',
  },
  READY: {
    label: 'Sẵn sàng',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  FAILED: {
    label: 'Thất bại',
    badgeClass: 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300',
    dotClass: 'bg-rose-500',
  },
};

export const STAGE_LABELS: Record<string, string> = {
  QUEUED: 'Đang xếp hàng',
  PARSING: 'Đang tách văn bản',
  CHUNKING: 'Đang phân đoạn (Chunking)',
  EMBEDDING: 'Đang tạo vector (Embedding)',
  INDEXING: 'Đang lập chỉ mục HNSW',
  READY: 'Hoàn tất lập chỉ mục',
  FAILED: 'Xử lý thất bại',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Quản trị viên',
  LECTURER: 'Giảng viên',
  STUDENT: 'Sinh viên',
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatVnd(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return 'Đang cập nhật';
  const millions = amount / 1_000_000;
  return `${millions.toFixed(1).replace(/\.0$/, '')} triệu/năm`;
}

export function formatPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '0%';
  const normalized = value > 1 ? value : value * 100;
  return `${normalized.toFixed(digits)}%`;
}

export function formatMs(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`;
  return `${Math.round(value)}ms`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return date.toLocaleDateString('vi-VN');
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AI';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
