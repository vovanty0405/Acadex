import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  FileUp,
  HardDrive,
  Layers,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import {
  ACCESS_SCOPE_LABELS,
  ACCESS_SCOPE_SHORT,
  DOC_TYPE_LABELS,
  formatBytes,
  formatRelativeTime,
  STAGE_LABELS,
  STATUS_META,
} from '../../lib/format';
import { subscribeDocumentProgress } from '../../lib/sse';
import type {
  AccessScope,
  AdminMetadataResponse,
  AnalyticsOverviewResponse,
  DocumentProgressEvent,
  DocumentSummary,
  DocumentType,
  ListResponse,
  NavTab,
} from '../../types/api';

interface DocumentsViewProps {
  onOpenLogin: (reason?: string) => void;
  onNavigateTab?: (tab: NavTab) => void;
}

const SCOPE_OPTIONS: AccessScope[] = ['PUBLIC_ADMISSION', 'SCHOOL_WIDE', 'FACULTY', 'COURSE'];
const DOC_TYPE_OPTIONS: DocumentType[] = [
  'ADMISSION_DOC',
  'REGULATION',
  'ANNOUNCEMENT',
  'LECTURE_SLIDE',
];

export function DocumentsView({ onOpenLogin, onNavigateTab }: DocumentsViewProps) {
  const { user } = useAuth();
  const isStaff = user?.role === 'ADMIN' || user?.role === 'LECTURER';

  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [meta, setMeta] = useState<AdminMetadataResponse>({ faculties: [], courses: [] });
  const [stageByDoc, setStageByDoc] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Upload form state (supports multi-file bulk upload up to 20 files, 50MB/file)
  const MAX_FILES = 20;
  const MAX_FILE_BYTES = 50 * 1024 * 1024;
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<DocumentType>('REGULATION');
  const [accessScope, setAccessScope] = useState<AccessScope>('SCHOOL_WIDE');
  const [facultyId, setFacultyId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const [actionDocId, setActionDocId] = useState<string | null>(null);
  const [isDeletingFailed, setIsDeletingFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeStreamsRef = useRef<Map<string, AbortController>>(new Map());

  const fetchAll = useCallback(async () => {
    if (!isStaff) return;
    setIsLoading(true);
    setError(null);

    try {
      const [docsRes, metaRes, overviewRes] = await Promise.all([
        apiRequest<ListResponse<DocumentSummary>>('/api/v1/admin/documents'),
        apiRequest<AdminMetadataResponse>('/api/v1/admin/metadata'),
        apiRequest<AnalyticsOverviewResponse>('/api/v1/admin/analytics/overview'),
      ]);
      setDocs(docsRes.data);
      setMeta(metaRes);
      setOverview(overviewRes);

      if (metaRes.faculties.length > 0) {
        setFacultyId((prev) => prev || metaRes.faculties[0].id);
      }
      if (metaRes.courses.length > 0) {
        setCourseId((prev) => prev || metaRes.courses[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu kho tri thức.');
    } finally {
      setIsLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // Subscribe to SSE progress for any PENDING / PROCESSING document
  useEffect(() => {
    if (!isStaff) return;

    const streams = activeStreamsRef.current;

    const activeDocs = docs.filter((d) => d.status === 'PENDING' || d.status === 'PROCESSING');
    const activeIds = new Set(activeDocs.map((d) => d.id));

    // Abort streams for docs no longer processing
    for (const [docId, controller] of streams.entries()) {
      if (!activeIds.has(docId)) {
        controller.abort();
        streams.delete(docId);
      }
    }

    for (const doc of activeDocs) {
      if (streams.has(doc.id)) continue;
      const controller = new AbortController();
      streams.set(doc.id, controller);

      void subscribeDocumentProgress(
        doc.id,
        (event: DocumentProgressEvent) => {
          setStageByDoc((prev) => ({ ...prev, [event.documentId]: event.stage }));
          setDocs((prev) =>
            prev.map((item) =>
              item.id === event.documentId
                ? {
                    ...item,
                    status: event.status,
                    progressPercent: event.progressPercent,
                    chunkCount: event.chunkCount,
                    errorMessage: event.errorMessage,
                    updatedAt: event.updatedAt,
                  }
                : item,
            ),
          );

          if (event.status === 'READY' || event.status === 'FAILED') {
            streams.delete(event.documentId);
            void apiRequest<AnalyticsOverviewResponse>('/api/v1/admin/analytics/overview')
              .then((ov) => setOverview(ov))
              .catch(() => undefined);
          }
        },
        controller.signal,
      ).catch(() => {
        streams.delete(doc.id);
      });
    }
  }, [docs, isStaff]);

  // Cleanup SSE streams on unmount
  useEffect(() => {
    const streams = activeStreamsRef.current;
    return () => {
      for (const controller of streams.values()) {
        controller.abort();
      }
      streams.clear();
    };
  }, []);

  if (!user || !isStaff) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="surface-card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/15 text-purple-600 dark:text-purple-400">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Khu vực quản trị Kho tri thức (RAG)
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Chỉ tài khoản <code className="font-mono font-semibold">ADMIN</code> và{' '}
            <code className="font-mono font-semibold">LECTURER</code> mới có quyền tải lên,
            lập chỉ mục BullMQ và quản lý phân quyền tài liệu.
          </p>
          <button
            type="button"
            onClick={() => onOpenLogin('Đăng nhập tài khoản ADMIN hoặc LECTURER để quản lý tài liệu.')}
            className="btn-primary mt-5"
          >
            <LogIn className="h-4 w-4" />
            Đăng nhập Giảng viên / Admin
          </button>
        </div>
      </div>
    );
  }

  const SCOPE_HINTS: Record<AccessScope, string> = {
    PUBLIC_ADMISSION: 'Công khai: Cả Khách chưa đăng nhập lẫn Sinh viên/GV/Admin đều tra cứu được.',
    SCHOOL_WIDE: 'Toàn trường: Chỉ Sinh viên, Giảng viên và Admin đã đăng nhập mới tra cứu được.',
    FACULTY: 'Theo Khoa: Chỉ người dùng thuộc đúng Khoa đã chọn mới tra cứu được.',
    COURSE: 'Theo Môn học: Chỉ sinh viên đã đăng ký học phần hoặc giảng viên phụ trách mới thấy.',
  };

  const addFiles = (incoming: FileList | File[] | null) => {
    setUploadError(null);
    setUploadSuccess(null);
    if (!incoming) return;
    const arr = Array.from(incoming);
    if (arr.length === 0) return;

    const merged = [...files];
    for (const f of arr) {
      const exists = merged.some(
        (existing) => existing.name === f.name && existing.size === f.size,
      );
      if (!exists && merged.length < MAX_FILES) {
        merged.push(f);
      }
    }

    if (arr.length + files.length > MAX_FILES) {
      setUploadError(`Mỗi lượt chỉ tải tối đa ${MAX_FILES} tệp (đã giữ ${MAX_FILES} tệp đầu).`);
    }
    setFiles(merged);
  };

  const removeFileAt = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (files.length === 0) {
      setUploadError('Vui lòng chọn ít nhất 1 tệp tài liệu (PDF, DOCX, MD, TXT).');
      return;
    }

    const oversized = files.find((f) => f.size > MAX_FILE_BYTES);
    if (oversized) {
      setUploadError(
        `Tệp "${oversized.name}" (${formatBytes(oversized.size)}) vượt quá giới hạn 50 MB.`,
      );
      return;
    }

    if (accessScope === 'FACULTY' && !facultyId) {
      setUploadError('Vui lòng chọn Khoa áp dụng cho phạm vi "Theo Khoa".');
      return;
    }
    if (accessScope === 'COURSE' && !courseId) {
      setUploadError('Vui lòng chọn Môn học áp dụng cho phạm vi "Theo Môn học".');
      return;
    }

    setIsUploading(true);
    try {
      if (files.length === 1 && files[0]) {
        const formData = new FormData();
        formData.append('file', files[0]);
        if (title.trim().length >= 2) {
          formData.append('title', title.trim());
        }
        formData.append('docType', docType);
        formData.append('accessScope', accessScope);
        if (accessScope === 'FACULTY' && facultyId) formData.append('facultyId', facultyId);
        if (accessScope === 'COURSE' && courseId) formData.append('courseId', courseId);

        const res = await apiRequest<{ message: string; jobId: string; document: DocumentSummary }>(
          '/api/v1/admin/documents',
          { method: 'POST', formData },
        );
        setDocs((prev) => [res.document, ...prev]);
        setStageByDoc((prev) => ({ ...prev, [res.document.id]: 'QUEUED' }));
        setUploadSuccess(
          `Đã đưa "${res.document.title}" vào hàng đợi BullMQ (Job #${res.jobId}).`,
        );
      } else {
        const formData = new FormData();
        for (const f of files) {
          formData.append('files', f);
        }
        formData.append('docType', docType);
        formData.append('accessScope', accessScope);
        if (accessScope === 'FACULTY' && facultyId) formData.append('facultyId', facultyId);
        if (accessScope === 'COURSE' && courseId) formData.append('courseId', courseId);

        const res = await apiRequest<{
          message: string;
          count: number;
          jobIds: string[];
          documents: DocumentSummary[];
        }>('/api/v1/admin/documents/batch', { method: 'POST', formData });

        setDocs((prev) => [...res.documents, ...prev]);
        setStageByDoc((prev) => {
          const next = { ...prev };
          for (const doc of res.documents) next[doc.id] = 'QUEUED';
          return next;
        });
        setUploadSuccess(
          `Đã tải lên thành công ${res.count} tài liệu và đẩy vào hàng đợi BullMQ xử lý song song.`,
        );
      }

      setFiles([]);
      setTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Tải tài liệu lên thất bại.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleReindex = async (docId: string) => {
    setActionDocId(docId);
    setError(null);
    try {
      const res = await apiRequest<{ document: DocumentSummary }>(
        `/api/v1/admin/documents/${encodeURIComponent(docId)}/reindex`,
        { method: 'POST' },
      );
      setDocs((prev) => prev.map((d) => (d.id === docId ? res.document : d)));
      setStageByDoc((prev) => ({ ...prev, [docId]: 'QUEUED' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lập chỉ mục lại tài liệu.');
    } finally {
      setActionDocId(null);
    }
  };

  const handleDelete = async (doc: DocumentSummary) => {
    if (!window.confirm(`Bạn chắc chắn muốn xóa tài liệu "${doc.title}" cùng toàn bộ chunks?`)) {
      return;
    }
    setActionDocId(doc.id);
    setError(null);
    try {
      await apiRequest<{ message: string }>(`/api/v1/admin/documents/${encodeURIComponent(doc.id)}`, {
        method: 'DELETE',
      });
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      void apiRequest<AnalyticsOverviewResponse>('/api/v1/admin/analytics/overview')
        .then((ov) => setOverview(ov))
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tài liệu.');
    } finally {
      setActionDocId(null);
    }
  };

  const handleDeleteAllFailed = async () => {
    const targets = docs.filter((d) => d.status === 'FAILED');
    if (targets.length === 0) return;
    if (!window.confirm(`Bạn chắc chắn muốn xóa toàn bộ ${targets.length} tài liệu bị lỗi không?`)) {
      return;
    }

    setIsDeletingFailed(true);
    setError(null);
    try {
      const results = await Promise.allSettled(
        targets.map((doc) =>
          apiRequest<{ message: string }>(`/api/v1/admin/documents/${encodeURIComponent(doc.id)}`, {
            method: 'DELETE',
          }),
        ),
      );

      const deletedIds = new Set<string>();
      const failedMessages: string[] = [];

      results.forEach((result, idx) => {
        const target = targets[idx];
        if (!target) return;
        if (result.status === 'fulfilled') {
          deletedIds.add(target.id);
        } else {
          const reason =
            result.reason instanceof Error ? result.reason.message : 'Xóa thất bại';
          failedMessages.push(`${target.title}: ${reason}`);
        }
      });

      if (deletedIds.size > 0) {
        setDocs((prev) => prev.filter((d) => !deletedIds.has(d.id)));
        void apiRequest<AnalyticsOverviewResponse>('/api/v1/admin/analytics/overview')
          .then((ov) => setOverview(ov))
          .catch(() => undefined);
      }

      if (failedMessages.length > 0) {
        setError(
          `Không thể xóa ${failedMessages.length}/${targets.length} tài liệu lỗi: ${failedMessages[0]}`,
        );
      }
    } finally {
      setIsDeletingFailed(false);
    }
  };

  const failedDocs = docs.filter((d) => d.status === 'FAILED');
  const docStats = overview?.documents;
  const facultyById = new Map(meta.faculties.map((f) => [f.id, f]));
  const courseById = new Map(meta.courses.map((c) => [c.id, c]));

  return (
    <div className="h-full overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="surface-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tổng tài liệu
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <Database className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {docStats?.total ?? docs.length}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {docStats?.failed ?? 0} lỗi • {docStats?.processing ?? 0} đang xử lý
            </p>
          </div>

          <div className="surface-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sẵn sàng truy xuất
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {docStats?.ready ?? docs.filter((d) => d.status === 'READY').length}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">Đã lập chỉ mục HNSW & FTS</p>
          </div>

          <div className="surface-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tổng Vector Chunks
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {(docStats?.totalChunks ?? 0).toLocaleString('vi-VN')}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">pgvector(768) + f_unaccent GIN</p>
          </div>

          <div className="surface-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Dung lượng lưu trữ
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <HardDrive className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {formatBytes(docStats?.totalSizeBytes ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">Tài liệu gốc đã tải lên</p>
          </div>
        </div>

        {/* Upload Dropzone & RBAC Scope */}
        <section className="surface-card p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
              <FileUp className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Tải lên tài liệu & Phân quyền RBAC
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hệ thống tự động tách trang/slide, phân đoạn, nhúng vector và đồng bộ quyền truy cập
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleUpload(e)} className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            {/* Multi-file Dropzone */}
            <div className="space-y-3 lg:col-span-2">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? 'border-blue-500 bg-blue-500/10'
                    : files.length > 0
                      ? 'border-emerald-500/50 bg-emerald-500/5'
                      : 'border-slate-300 bg-slate-50 hover:border-blue-400 dark:border-[#334155] dark:bg-[#0B1120]/70 dark:hover:border-blue-500/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.md,.markdown,.txt"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <UploadCloud
                  className={`h-9 w-9 ${files.length > 0 ? 'text-emerald-500' : 'text-blue-500'}`}
                />
                <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {files.length > 0
                    ? `Đã chọn ${files.length} tệp — nhấn để thêm tiếp`
                    : 'Kéo thả nhiều tệp vào đây hoặc nhấn chọn'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Hỗ trợ PDF, DOCX, Markdown (.md) • Tối đa {MAX_FILES} tệp / 50 MB mỗi tệp
                </p>
              </div>

              {files.length > 0 && (
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <div className="flex items-center justify-between px-1 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>Hàng chờ tải lên ({files.length}/{MAX_FILES})</span>
                    <button
                      type="button"
                      onClick={() => setFiles([])}
                      className="text-rose-500 hover:underline"
                    >
                      Xóa tất cả
                    </button>
                  </div>
                  {files.map((f, idx) => {
                    const tooBig = f.size > MAX_FILE_BYTES;
                    return (
                      <div
                        key={`${f.name}-${f.size}-${idx}`}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                          tooBig
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                            : 'border-slate-200 bg-white text-slate-700 dark:border-[#1E293B] dark:bg-[#131C31] dark:text-slate-200'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                          <span className="truncate font-medium">{f.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[10.5px] tabular-nums opacity-75">
                            {formatBytes(f.size)}
                            {tooBig ? ' (Quá 50MB)' : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeFileAt(idx)}
                            className="rounded p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                            aria-label={`Xóa ${f.name}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Metadata + Scope pills */}
            <div className="space-y-4 lg:col-span-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {files.length > 1
                      ? 'Tiêu đề tài liệu (tự động lấy theo tên từng tệp)'
                      : 'Tiêu đề tài liệu (tùy chọn)'}
                  </label>
                  <input
                    type="text"
                    value={title}
                    disabled={files.length > 1}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      files.length > 1
                        ? 'Tự động đặt tên theo từng tệp'
                        : 'Để trống để tự dùng tên tệp'
                    }
                    className="input-field py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Loại tài liệu
                  </label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as DocumentType)}
                    className="input-field py-2 text-xs"
                  >
                    {DOC_TYPE_OPTIONS.map((dt) => (
                      <option key={dt} value={dt}>
                        {DOC_TYPE_LABELS[dt]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-500" />
                  Phạm vi truy cập RBAC
                </label>
                <div className="flex flex-wrap gap-2">
                  {SCOPE_OPTIONS.map((scope) => {
                    const active = accessScope === scope;
                    return (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => setAccessScope(scope)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-blue-500 bg-[#2563EB] text-white shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300'
                        }`}
                      >
                        {ACCESS_SCOPE_LABELS[scope]}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 rounded-lg border border-blue-500/20 bg-blue-500/5 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  {SCOPE_HINTS[accessScope]}
                </p>
              </div>

              {accessScope === 'FACULTY' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Chọn Khoa
                  </label>
                  <select
                    value={facultyId}
                    onChange={(e) => setFacultyId(e.target.value)}
                    className="input-field py-2 text-xs"
                  >
                    {meta.faculties.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.code} - {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {accessScope === 'COURSE' && (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Chọn Học phần
                    </label>
                    {onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('academics-admin')}
                        className="text-[11px] font-semibold text-blue-600 transition hover:text-blue-500 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
                      >
                        + Thêm / Quản lý môn học
                      </button>
                    )}
                  </div>
                  <select
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="input-field py-2 text-xs"
                  >
                    {meta.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {uploadError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadSuccess && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{uploadSuccess}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button type="submit" disabled={isUploading} className="btn-primary text-xs">
                  {isUploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Đang đẩy vào BullMQ...
                    </>
                  ) : (
                    <>
                      <UploadCloud className="h-4 w-4" />
                      {files.length > 1
                        ? `Tải lên ${files.length} tệp & Lập chỉ mục`
                        : 'Tải lên & Lập chỉ mục'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* BullMQ Pipeline Table */}
        <section className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1E293B]">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Tiến trình lập chỉ mục (BullMQ Pipeline)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cập nhật trực tiếp theo thời gian thực qua Redis Pub/Sub SSE
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {failedDocs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleDeleteAllFailed()}
                  disabled={isDeletingFailed || isLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:border-rose-400 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
                >
                  {isDeletingFailed ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Xóa tệp lỗi ({failedDocs.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchAll()}
                disabled={isLoading || isDeletingFailed}
                className="btn-secondary py-2 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            </div>
          </div>

          {error && (
            <div className="m-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                  <th className="max-w-[260px] px-3 py-3">Tài liệu</th>
                  <th className="px-3 py-3">Phân loại / RBAC</th>
                  <th className="px-3 py-3">Trạng thái</th>
                  <th className="min-w-[140px] px-3 py-3">Tiến độ Pipeline</th>
                  <th className="px-3 py-3 text-right">Chunks</th>
                  <th className="sticky right-0 bg-slate-50/95 px-3 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.18)] dark:bg-[#0F172A]/95 dark:shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.45)]">
                    Hành động
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                {docs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-slate-400">
                      {isLoading
                        ? 'Đang tải danh sách tài liệu...'
                        : 'Chưa có tài liệu nào trong kho tri thức.'}
                    </td>
                  </tr>
                ) : (
                  docs.map((doc) => {
                    const st = STATUS_META[doc.status];
                    const stage = stageByDoc[doc.id];
                    const stageLabel = stage ? (STAGE_LABELS[stage] ?? stage) : '';
                    const isBusy = doc.status === 'PENDING' || doc.status === 'PROCESSING';
                    const isActioning = actionDocId === doc.id;
                    const fac = doc.facultyId ? facultyById.get(doc.facultyId) : undefined;
                    const crs = doc.courseId ? courseById.get(doc.courseId) : undefined;

                    return (
                      <tr
                        key={doc.id}
                        className="group hover:bg-slate-50 dark:hover:bg-[#111B30]"
                      >
                        <td className="max-w-[260px] px-3 py-3">
                          <div className="flex items-start gap-2.5">
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                            <div className="min-w-0">
                              <p
                                className="truncate font-semibold text-slate-900 dark:text-white"
                                title={doc.title}
                              >
                                {doc.title}
                              </p>
                              <p
                                className="truncate font-mono text-[10.5px] text-slate-400"
                                title={doc.originalFilename}
                              >
                                {doc.originalFilename} • v{doc.version} •{' '}
                                {formatRelativeTime(doc.updatedAt)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                              {DOC_TYPE_LABELS[doc.docType]}
                            </span>
                            <span className="rounded-md border border-blue-500/25 bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                              {ACCESS_SCOPE_SHORT[doc.accessScope]}
                              {fac ? `: ${fac.code}` : ''}
                              {crs ? `: ${crs.code}` : ''}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`} />
                            {st.label}
                          </span>
                          {doc.status === 'READY' && doc.errorMessage && (
                            <div>
                              <span
                                className="mt-1 inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                                title={doc.errorMessage}
                              >
                                Chỉ mục FTS • Chờ Vector
                              </span>
                            </div>
                          )}
                          {doc.status === 'FAILED' && doc.errorMessage && (
                            <p
                              className="mt-1 max-w-[180px] truncate text-[10px] text-rose-500"
                              title={doc.errorMessage}
                            >
                              {doc.errorMessage}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10.5px]">
                              <span className="text-slate-500 dark:text-slate-400">
                                {stageLabel || (doc.status === 'READY' ? 'Hoàn tất' : st.label)}
                              </span>
                              <span className="tabular-nums font-bold text-slate-700 dark:text-slate-200">
                                {doc.progressPercent}%
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0B1120]">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  doc.status === 'FAILED'
                                    ? 'bg-rose-500'
                                    : doc.status === 'READY'
                                      ? 'bg-emerald-500'
                                      : 'bg-blue-500 progress-stripes animate-shimmer'
                                }`}
                                style={{ width: `${Math.max(isBusy ? 6 : 0, doc.progressPercent)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                          {doc.chunkCount}
                        </td>
                        <td className="sticky right-0 bg-white px-3 py-3 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.18)] group-hover:bg-slate-50 dark:bg-[#131C31] dark:shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.45)] dark:group-hover:bg-[#111B30]">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isActioning || isBusy || isDeletingFailed}
                              onClick={() => void handleReindex(doc.id)}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-600 disabled:opacity-40 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-blue-400"
                              title="Lập chỉ mục lại (Reindex)"
                              aria-label="Lập chỉ mục lại"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${isActioning ? 'animate-spin' : ''}`}
                              />
                            </button>
                            <button
                              type="button"
                              disabled={isActioning || isDeletingFailed}
                              onClick={() => void handleDelete(doc)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1.5 text-[11px] font-semibold text-rose-600 transition hover:border-rose-400 hover:bg-rose-100 disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
                              title="Xóa tài liệu"
                              aria-label="Xóa tài liệu"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
