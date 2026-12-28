import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { getInitials, ROLE_LABELS } from '../../lib/format';
import type {
  ListResponse,
  ManagedFaculty,
  ManagedMajor,
  ManagedUser,
  PaginatedResponse,
  PermissionModule,
  RolePermissionRow,
  UserRole,
} from '../../types/api';

interface UsersRbacViewProps {
  onOpenLogin: (reason?: string) => void;
}

type SubTab = 'accounts' | 'matrix';
type PermissionAction = 'canView' | 'canCreate' | 'canUpdate' | 'canDelete';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STUDENT_CODE_REGEX = /^[A-Za-z0-9_-]{4,20}$/;

const ROLES_ORDER: UserRole[] = ['ADMIN', 'LECTURER', 'STUDENT'];

const MODULE_META: Array<{
  module: PermissionModule;
  label: string;
  description: string;
}> = [
  {
    module: 'ACCOUNTS',
    label: 'Quản lý Tài khoản',
    description: 'Tạo, chỉnh sửa, khóa/mở khóa và xóa tài khoản người dùng hệ thống',
  },
  {
    module: 'ROLES_MATRIX',
    label: 'Nhóm quyền & Ma trận RBAC',
    description: 'Cấu hình quyền Xem / Thêm / Sửa / Xóa cho từng vai trò',
  },
  {
    module: 'FACULTIES_MAJORS',
    label: 'Danh mục Khoa & Ngành',
    description: 'Quản trị cơ cấu tổ chức Khoa và danh mục Ngành đào tạo',
  },
  {
    module: 'COURSES_ENROLLMENTS',
    label: 'Môn học & Xếp lớp học phần',
    description: 'Quản lý học phần, phân công giảng viên và xếp lớp SQL-RBAC',
  },
  {
    module: 'DOCUMENTS_RAG',
    label: 'Kho tri thức & Tài liệu RAG',
    description:
      'Tải lên đề án tuyển sinh, quy chế, quy định, biểu mẫu và slide bài giảng PDF/DOCX/MD, phân quyền scope và lập chỉ mục BullMQ',
  },
  {
    module: 'ADMISSIONS',
    label: 'Tuyển sinh & Điểm chuẩn',
    description: 'Quản lý điểm chuẩn các năm, tổ hợp môn và phương thức xét tuyển',
  },
  {
    module: 'ANALYTICS_DLQ',
    label: 'Thống kê, Benchmark & DLQ',
    description: 'Theo dõi Telemetry RAG, chạy Benchmark và xử lý Dead-Letter Queue',
  },
];

const ROLE_BADGE_CLASS: Record<UserRole, string> = {
  ADMIN: 'border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300',
  LECTURER: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  STUDENT: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
};

function isLockedAdminModule(role: UserRole, module: PermissionModule): boolean {
  return role === 'ADMIN' && (module === 'ACCOUNTS' || module === 'ROLES_MATRIX');
}

function normalizePermissions(rows: RolePermissionRow[]): RolePermissionRow[] {
  const byKey = new Map<string, RolePermissionRow>();
  for (const row of rows) {
    byKey.set(`${row.role}:${row.module}`, row);
  }

  const normalized: RolePermissionRow[] = [];
  for (const role of ROLES_ORDER) {
    for (const mod of MODULE_META) {
      const existing = byKey.get(`${role}:${mod.module}`);
      const locked = isLockedAdminModule(role, mod.module);
      normalized.push({
        id: existing?.id,
        role,
        module: mod.module,
        canView: locked ? true : (existing?.canView ?? false),
        canCreate: locked ? true : (existing?.canCreate ?? false),
        canUpdate: locked ? true : (existing?.canUpdate ?? false),
        canDelete: locked ? true : (existing?.canDelete ?? false),
      });
    }
  }
  return normalized;
}

export function UsersRbacView({ onOpenLogin }: UsersRbacViewProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [subTab, setSubTab] = useState<SubTab>('accounts');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Reference data for account modal dropdowns
  const [faculties, setFaculties] = useState<ManagedFaculty[]>([]);
  const [majors, setMajors] = useState<ManagedMajor[]>([]);

  // Sub-tab 1: Accounts state
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'true' | 'false'>('ALL');
  const [usersLoading, setUsersLoading] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  // Account Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState({
    email: '',
    fullName: '',
    password: '',
    role: 'STUDENT' as UserRole,
    studentCode: '',
    facultyId: '',
    majorId: '',
    cohortYear: '2025',
    isActive: true,
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [savingAccount, setSavingAccount] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Sub-tab 2: RBAC Matrix state
  const [permissions, setPermissions] = useState<RolePermissionRow[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<RolePermissionRow[]>([]);
  const [selectedMatrixRole, setSelectedMatrixRole] = useState<UserRole>('ADMIN');
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixSaving, setMatrixSaving] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPagination((prev) => ({ ...prev, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchOrgReference = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [facRes, majRes] = await Promise.all([
        apiRequest<ListResponse<ManagedFaculty>>('/api/v1/admin/manage/faculties'),
        apiRequest<ListResponse<ManagedMajor>>('/api/v1/admin/manage/majors'),
      ]);
      setFaculties(facRes.data);
      setMajors(majRes.data);
    } catch {
      // Non-blocking reference error
    }
  }, [isAdmin]);

  const fetchUsers = useCallback(async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(pagination.page));
      params.set('limit', String(pagination.limit));
      if (roleFilter !== 'ALL') params.set('role', roleFilter);
      if (activeFilter !== 'ALL') params.set('isActive', activeFilter);
      if (search) params.set('search', search);

      const res = await apiRequest<PaginatedResponse<ManagedUser>>(
        `/api/v1/admin/manage/users?${params.toString()}`,
      );
      setUsers(res.data);
      setPagination(res.pagination);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể tải danh sách tài khoản.');
    } finally {
      setUsersLoading(false);
    }
  }, [isAdmin, pagination.page, pagination.limit, roleFilter, activeFilter, search, showToast]);

  const fetchPermissions = useCallback(async () => {
    if (!isAdmin) return;
    setMatrixLoading(true);
    try {
      const res = await apiRequest<{ data: RolePermissionRow[] }>(
        '/api/v1/admin/manage/permissions',
      );
      const norm = normalizePermissions(res.data);
      setPermissions(norm);
      setSavedSnapshot(norm);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể tải ma trận phân quyền.');
    } finally {
      setMatrixLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    void fetchOrgReference();
  }, [fetchOrgReference]);

  useEffect(() => {
    if (subTab === 'accounts') {
      void fetchUsers();
    }
  }, [subTab, fetchUsers]);

  useEffect(() => {
    if (subTab === 'matrix') {
      void fetchPermissions();
    }
  }, [subTab, fetchPermissions]);

  // Real-time inline validation for Account modal
  const formErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    const email = form.email.trim();
    const fullName = form.fullName.trim();
    const studentCode = form.studentCode.trim();

    if (!editingUser) {
      if (!email) errs.email = 'Vui lòng nhập email đăng nhập.';
      else if (!EMAIL_REGEX.test(email)) errs.email = 'Email không đúng định dạng.';
    }

    if (fullName.length < 2) {
      errs.fullName = 'Họ tên phải có ít nhất 2 ký tự.';
    }

    if (!editingUser) {
      if (form.password.length < 6) errs.password = 'Mật khẩu tối thiểu 6 ký tự.';
    } else if (form.password.length > 0 && form.password.length < 6) {
      errs.password = 'Mật khẩu đặt lại phải tối thiểu 6 ký tự.';
    }

    if (form.role === 'STUDENT') {
      if (!studentCode) errs.studentCode = 'Vui lòng nhập MSSV cho tài khoản Sinh viên.';
      else if (!STUDENT_CODE_REGEX.test(studentCode)) {
        errs.studentCode = 'MSSV gồm 4-20 ký tự chữ, số hoặc gạch ngang/dưới.';
      }
      if (form.cohortYear.trim()) {
        const yr = Number(form.cohortYear);
        if (!Number.isInteger(yr) || yr < 2000 || yr > 2035) {
          errs.cohortYear = 'Khóa học phải từ 2000 đến 2035.';
        }
      }
    }

    return errs;
  }, [form, editingUser]);

  const filteredMajors = useMemo(() => {
    if (!form.facultyId) return majors;
    return majors.filter((m) => m.facultyId === form.facultyId);
  }, [majors, form.facultyId]);

  const hasUnsavedMatrixChanges = useMemo(() => {
    if (permissions.length !== savedSnapshot.length) return false;
    return permissions.some((row, idx) => {
      const snap = savedSnapshot[idx];
      if (!snap) return true;
      return (
        row.canView !== snap.canView ||
        row.canCreate !== snap.canCreate ||
        row.canUpdate !== snap.canUpdate ||
        row.canDelete !== snap.canDelete
      );
    });
  }, [permissions, savedSnapshot]);

  const roleRows = useMemo(
    () => permissions.filter((row) => row.role === selectedMatrixRole),
    [permissions, selectedMatrixRole],
  );

  // Access Guard: ADMIN ONLY
  if (!user || !isAdmin) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="surface-card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/15 text-purple-600 dark:text-purple-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Khu vực giới hạn cho Quản trị viên (ADMIN)
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Chỉ tài khoản có vai trò <code className="font-mono font-semibold">ADMIN</code> mới có
            quyền quản lý tài khoản người dùng và cấu hình Ma trận Phân quyền RBAC.
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenLogin('Đăng nhập tài khoản ADMIN để quản lý tài khoản & ma trận RBAC.')
            }
            className="btn-primary mt-5"
          >
            <LogIn className="h-4 w-4" />
            Đăng nhập Quản trị viên
          </button>
        </div>
      </div>
    );
  }

  // ---- Account CRUD handlers ----
  const openCreateModal = () => {
    setEditingUser(null);
    setForm({
      email: '',
      fullName: '',
      password: '',
      role: 'STUDENT',
      studentCode: '',
      facultyId: faculties[0]?.id ?? '',
      majorId: '',
      cohortYear: '2025',
      isActive: true,
    });
    setTouched({});
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (target: ManagedUser) => {
    setEditingUser(target);
    setForm({
      email: target.email,
      fullName: target.fullName,
      password: '',
      role: target.role,
      studentCode: target.studentCode ?? '',
      facultyId: target.facultyId ?? '',
      majorId: target.majorId ?? '',
      cohortYear: target.cohortYear != null ? String(target.cohortYear) : '',
      isActive: target.isActive,
    });
    setTouched({});
    setModalError(null);
    setModalOpen(true);
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({
      email: true,
      fullName: true,
      password: true,
      studentCode: true,
      cohortYear: true,
    });
    if (Object.keys(formErrors).length > 0) return;

    setSavingAccount(true);
    setModalError(null);
    try {
      const isStudent = form.role === 'STUDENT';
      if (editingUser) {
        const updatePayload: Record<string, unknown> = {
          fullName: form.fullName.trim(),
          role: form.role,
          studentCode: isStudent ? form.studentCode.trim().toUpperCase() || null : null,
          facultyId: form.role === 'ADMIN' ? null : form.facultyId || null,
          majorId: isStudent ? form.majorId || null : null,
          cohortYear: isStudent && form.cohortYear.trim() ? Number(form.cohortYear) : null,
          isActive: form.isActive,
        };
        if (form.password.length >= 6) {
          updatePayload.password = form.password;
        }
        await apiRequest<{ user: ManagedUser }>(
          `/api/v1/admin/manage/users/${encodeURIComponent(editingUser.id)}`,
          { method: 'PUT', body: updatePayload },
        );
        showToast('success', `Đã cập nhật tài khoản ${form.fullName.trim()}.`);
      } else {
        const createPayload: Record<string, unknown> = {
          email: form.email.trim().toLowerCase(),
          password: form.password,
          fullName: form.fullName.trim(),
          role: form.role,
          isActive: form.isActive,
        };
        if (isStudent && form.studentCode.trim()) {
          createPayload.studentCode = form.studentCode.trim().toUpperCase();
        }
        if (form.role !== 'ADMIN' && form.facultyId) {
          createPayload.facultyId = form.facultyId;
        }
        if (isStudent && form.majorId) {
          createPayload.majorId = form.majorId;
        }
        if (isStudent && form.cohortYear.trim()) {
          createPayload.cohortYear = Number(form.cohortYear);
        }
        await apiRequest<{ user: ManagedUser }>('/api/v1/admin/manage/users', {
          method: 'POST',
          body: createPayload,
        });
        showToast('success', `Đã tạo tài khoản ${form.email.trim().toLowerCase()}.`);
      }
      setModalOpen(false);
      await fetchUsers();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể lưu tài khoản.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleToggleStatus = async (target: ManagedUser) => {
    setRowBusyId(target.id);
    try {
      const res = await apiRequest<{ user: ManagedUser }>(
        `/api/v1/admin/manage/users/${encodeURIComponent(target.id)}`,
        { method: 'PUT', body: { isActive: !target.isActive } },
      );
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      showToast(
        'success',
        res.user.isActive
          ? `Đã mở khóa tài khoản ${target.fullName}.`
          : `Đã khóa tài khoản ${target.fullName}.`,
      );
    } catch (err) {
      // Gracefully surfaces backend protection for last active ADMIN
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Không thể thay đổi trạng thái (bảo vệ tài khoản ADMIN cuối cùng).',
      );
    } finally {
      setRowBusyId(null);
    }
  };

  const handleDeleteUser = async (target: ManagedUser) => {
    if (
      !window.confirm(
        `Bạn chắc chắn muốn xóa vĩnh viễn tài khoản "${target.fullName}" (${target.email})?`,
      )
    ) {
      return;
    }
    setRowBusyId(target.id);
    try {
      await apiRequest<{ message: string }>(
        `/api/v1/admin/manage/users/${encodeURIComponent(target.id)}`,
        { method: 'DELETE' },
      );
      showToast('success', `Đã xóa tài khoản ${target.email}.`);
      await fetchUsers();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Không thể xóa tài khoản (có thể là ADMIN hoạt động cuối cùng hoặc có dữ liệu liên kết).',
      );
    } finally {
      setRowBusyId(null);
    }
  };

  // ---- RBAC Matrix handlers ----
  const togglePermission = (
    role: UserRole,
    module: PermissionModule,
    action: PermissionAction,
  ) => {
    if (isLockedAdminModule(role, module)) return;
    setPermissions((prev) =>
      prev.map((row) => {
        if (row.role !== role || row.module !== module) return row;
        const nextVal = !row[action];
        // If turning on Create/Update/Delete, ensure View is also enabled; if turning off View, turn off all
        if (action === 'canView' && !nextVal) {
          return {
            ...row,
            canView: false,
            canCreate: false,
            canUpdate: false,
            canDelete: false,
          };
        }
        if (action !== 'canView' && nextVal) {
          return {
            ...row,
            canView: true,
            [action]: true,
          };
        }
        return { ...row, [action]: nextVal };
      }),
    );
  };

  const toggleAllForRow = (role: UserRole, module: PermissionModule) => {
    if (isLockedAdminModule(role, module)) return;
    setPermissions((prev) =>
      prev.map((row) => {
        if (row.role !== role || row.module !== module) return row;
        const allEnabled = row.canView && row.canCreate && row.canUpdate && row.canDelete;
        const nextVal = !allEnabled;
        return {
          ...row,
          canView: nextVal,
          canCreate: nextVal,
          canUpdate: nextVal,
          canDelete: nextVal,
        };
      }),
    );
  };

  const handleSaveMatrix = async () => {
    setMatrixSaving(true);
    try {
      const payload = {
        permissions: permissions.map((row) => ({
          role: row.role,
          module: row.module,
          canView: row.canView,
          canCreate: row.canCreate,
          canUpdate: row.canUpdate,
          canDelete: row.canDelete,
        })),
      };
      const res = await apiRequest<{ data: RolePermissionRow[]; message?: string }>(
        '/api/v1/admin/manage/permissions',
        { method: 'PUT', body: payload },
      );
      const norm = normalizePermissions(res.data);
      setPermissions(norm);
      setSavedSnapshot(norm);
      showToast('success', res.message ?? 'Đã lưu ma trận phân quyền RBAC thành công.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Lưu ma trận phân quyền thất bại.');
    } finally {
      setMatrixSaving(false);
    }
  };

  const countEnabledForRole = (role: UserRole): number => {
    return permissions
      .filter((r) => r.role === role)
      .reduce(
        (acc, r) =>
          acc +
          (r.canView ? 1 : 0) +
          (r.canCreate ? 1 : 0) +
          (r.canUpdate ? 1 : 0) +
          (r.canDelete ? 1 : 0),
        0,
      );
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Page Header + Sub-tabs */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Tài khoản & Phân quyền RBAC
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Quản trị viên (ADMIN)
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Quản lý tài khoản hệ thống và cấu hình Ma trận phân quyền chi tiết theo 8 phân hệ chức
              năng
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-[#1E293B] dark:bg-[#0F172A]">
            <button
              type="button"
              onClick={() => setSubTab('accounts')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                subTab === 'accounts'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Quản lý Tài khoản
            </button>
            <button
              type="button"
              onClick={() => setSubTab('matrix')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                subTab === 'matrix'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Ma trận Phân quyền RBAC
              {hasUnsavedMatrixChanges && (
                <span className="h-2 w-2 rounded-full bg-amber-400" title="Có thay đổi chưa lưu" />
              )}
            </button>
          </div>
        </div>

        {/* Toast Banner */}
        {toast && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
              toast.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded p-0.5 opacity-70 hover:opacity-100"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* SUB-TAB 1: QUẢN LÝ TÀI KHOẢN                                      */}
        {/* ================================================================= */}
        {subTab === 'accounts' && (
          <section className="surface-card overflow-hidden">
            {/* Filter bar */}
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E293B]">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Tìm tên, email hoặc MSSV..."
                    className="input-field py-2 pl-9 text-xs"
                  />
                </div>

                <select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value as 'ALL' | UserRole);
                    setPagination((prev) => ({ ...prev, page: 1 }));
                  }}
                  className="input-field w-auto min-w-[140px] py-2 text-xs"
                >
                  <option value="ALL">Tất cả vai trò</option>
                  <option value="ADMIN">ADMIN — Quản trị viên</option>
                  <option value="LECTURER">LECTURER — Giảng viên</option>
                  <option value="STUDENT">STUDENT — Sinh viên</option>
                </select>

                <select
                  value={activeFilter}
                  onChange={(e) => {
                    setActiveFilter(e.target.value as 'ALL' | 'true' | 'false');
                    setPagination((prev) => ({ ...prev, page: 1 }));
                  }}
                  className="input-field w-auto min-w-[140px] py-2 text-xs"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="true">Hoạt động</option>
                  <option value="false">Đã khóa</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchUsers()}
                  disabled={usersLoading}
                  className="btn-secondary py-2 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="btn-primary py-2 text-xs"
                >
                  <Plus className="h-4 w-4" />
                  Tạo tài khoản
                </button>
              </div>
            </div>

            {/* Accounts Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                    <th className="px-4 py-3">Tài khoản</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Đơn vị / MSSV</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                  {usersLoading && users.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-500" />
                        Đang tải danh sách tài khoản...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        Không có tài khoản nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    users.map((acc) => {
                      const isSelf = acc.id === user.id;
                      const busy = rowBusyId === acc.id;
                      return (
                        <tr
                          key={acc.id}
                          className="hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-bold text-white">
                                {getInitials(acc.fullName)}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate font-semibold text-slate-900 dark:text-white">
                                    {acc.fullName}
                                  </p>
                                  {isSelf && (
                                    <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                      Bạn
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {acc.email}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${ROLE_BADGE_CLASS[acc.role]}`}
                            >
                              {acc.role} • {ROLE_LABELS[acc.role]}
                            </span>
                          </td>

                          <td className="px-4 py-3">
                            <div className="space-y-0.5">
                              {acc.studentCode && (
                                <span className="inline-block rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-200">
                                  {acc.studentCode}
                                </span>
                              )}
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                {[
                                  acc.faculty ? `${acc.faculty.code}` : null,
                                  acc.major ? acc.major.name : null,
                                  acc.cohortYear ? `K${acc.cohortYear}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' • ') || 'Toàn hệ thống'}
                              </p>
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleStatus(acc)}
                              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                                acc.isActive
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300'
                              }`}
                              title="Nhấn để chuyển đổi trạng thái hoạt động / khóa"
                            >
                              {busy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    acc.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                                  }`}
                                />
                              )}
                              {acc.isActive ? 'Hoạt động' : 'Đã khóa'}
                            </button>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEditModal(acc)}
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-600 disabled:opacity-40 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-blue-400"
                                title="Sửa tài khoản"
                                aria-label="Sửa tài khoản"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteUser(acc)}
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-rose-400 hover:text-rose-600 disabled:opacity-40 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400"
                                title="Xóa tài khoản"
                                aria-label="Xóa tài khoản"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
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

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-[#1E293B] dark:text-slate-400">
              <span>
                Hiển thị <strong className="text-slate-800 dark:text-slate-200">{users.length}</strong> /{' '}
                <strong className="text-slate-800 dark:text-slate-200">{pagination.total}</strong>{' '}
                tài khoản • Trang {pagination.page}/{Math.max(1, pagination.totalPages)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pagination.page <= 1 || usersLoading}
                  onClick={() =>
                    setPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Trước
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages || usersLoading}
                  onClick={() =>
                    setPagination((prev) => ({
                      ...prev,
                      page: Math.min(prev.totalPages, prev.page + 1),
                    }))
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  Sau
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* SUB-TAB 2: MA TRẬN PHÂN QUYỀN RBAC                                */}
        {/* ================================================================= */}
        {subTab === 'matrix' && (
          <section className="surface-card overflow-hidden">
            {/* Role selector bar + Save action */}
            <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E293B]">
              <div className="flex flex-wrap items-center gap-2">
                {ROLES_ORDER.map((role) => {
                  const active = selectedMatrixRole === role;
                  const count = countEnabledForRole(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setSelectedMatrixRole(role)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? 'border-blue-500 bg-[#2563EB] text-white shadow-sm'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>
                        {role} ({ROLE_LABELS[role]})
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200/80 text-slate-600 dark:bg-[#1E293B] dark:text-slate-300'
                        }`}
                      >
                        {count}/32
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                {hasUnsavedMatrixChanges && (
                  <button
                    type="button"
                    disabled={matrixSaving}
                    onClick={() => setPermissions(savedSnapshot)}
                    className="btn-secondary py-2 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Hoàn tác
                  </button>
                )}
                <button
                  type="button"
                  disabled={matrixSaving || matrixLoading || !hasUnsavedMatrixChanges}
                  onClick={() => void handleSaveMatrix()}
                  className="btn-primary py-2 text-xs"
                >
                  {matrixSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Đang lưu...
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      Lưu ma trận phân quyền
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Guardrail Banner */}
            {selectedMatrixRole === 'ADMIN' && (
              <div className="mx-5 mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Hai phân hệ cốt lõi <strong>Quản lý Tài khoản</strong> và{' '}
                  <strong>Nhóm quyền & Ma trận RBAC</strong> của vai trò <strong>ADMIN</strong> được
                  khóa cố định để đảm bảo Quản trị viên không thể vô tình tự khóa quyền quản trị của
                  chính mình.
                </span>
              </div>
            )}

            {/* Permissions Matrix Table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-y border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                    <th className="px-5 py-3">Phân hệ chức năng (8 Modules)</th>
                    <th className="px-4 py-3 text-center">Xem (View)</th>
                    <th className="px-4 py-3 text-center">Thêm (Create)</th>
                    <th className="px-4 py-3 text-center">Sửa (Update)</th>
                    <th className="px-4 py-3 text-center">Xóa (Delete)</th>
                    <th className="px-4 py-3 text-center">Tất cả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                  {matrixLoading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-500" />
                        Đang tải ma trận phân quyền RBAC...
                      </td>
                    </tr>
                  ) : (
                    MODULE_META.map((mod) => {
                      const row = roleRows.find((r) => r.module === mod.module);
                      if (!row) return null;
                      const locked = isLockedAdminModule(selectedMatrixRole, mod.module);
                      const allChecked =
                        row.canView && row.canCreate && row.canUpdate && row.canDelete;

                      return (
                        <tr
                          key={mod.module}
                          className="hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-start gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {mod.label}
                                  </span>
                                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-[#0B1120] dark:text-slate-400">
                                    {mod.module}
                                  </code>
                                  {locked && (
                                    <span
                                      className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300"
                                      title="Quyền cốt lõi của ADMIN được khóa để tránh tự khóa tài khoản"
                                    >
                                      <Lock className="h-2.5 w-2.5" />
                                      Đã khóa
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {mod.description}
                                </p>
                              </div>
                            </div>
                          </td>

                          {(
                            ['canView', 'canCreate', 'canUpdate', 'canDelete'] as const
                          ).map((action) => (
                            <td key={action} className="px-4 py-3.5 text-center">
                              <label
                                className={`inline-flex items-center justify-center ${
                                  locked ? 'cursor-not-allowed' : 'cursor-pointer'
                                }`}
                                title={
                                  locked
                                    ? 'Không thể thay đổi quyền cốt lõi của ADMIN'
                                    : `${mod.label} — ${action}`
                                }
                              >
                                <input
                                  type="checkbox"
                                  checked={row[action]}
                                  disabled={locked}
                                  onChange={() =>
                                    togglePermission(selectedMatrixRole, mod.module, action)
                                  }
                                  className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:bg-[#0B1120]"
                                />
                              </label>
                            </td>
                          ))}

                          <td className="px-4 py-3.5 text-center">
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => toggleAllForRow(selectedMatrixRole, mod.module)}
                              className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                allChecked
                                  ? 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-blue-400 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300'
                              }`}
                              title={locked ? 'Đã khóa bảo vệ ADMIN' : 'Bật / tắt tất cả quyền hàng này'}
                            >
                              {allChecked ? 'Bỏ chọn' : 'Chọn hết'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/60 px-5 py-3 text-[11px] text-slate-500 dark:border-[#1E293B] dark:bg-[#0B1120]/50 dark:text-slate-400">
              <span>
                Bật quyền Thêm/Sửa/Xóa sẽ tự động bật quyền Xem; tắt quyền Xem sẽ tự động tắt các
                quyền ghi.
              </span>
              <span className="font-medium">
                {hasUnsavedMatrixChanges ? (
                  <span className="text-amber-600 dark:text-amber-400">
                    ● Có thay đổi chưa lưu — nhấn &ldquo;Lưu ma trận phân quyền&rdquo; để áp dụng
                  </span>
                ) : (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    ✓ Đã đồng bộ với máy chủ
                  </span>
                )}
              </span>
            </div>
          </section>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODAL: TẠO / CẬP NHẬT TÀI KHOẢN                                   */}
      {/* ================================================================= */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="surface-card w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingUser ? `Cập nhật tài khoản: ${editingUser.email}` : 'Tạo tài khoản mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveAccount(e)} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Email *
                  </label>
                  <input
                    type="email"
                    disabled={Boolean(editingUser)}
                    value={form.email}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, email: e.target.value }));
                      setTouched((prev) => ({ ...prev, email: true }));
                    }}
                    placeholder="user@unimind.edu.vn"
                    className="input-field py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  {touched.email && formErrors.email && (
                    <p className="mt-1 text-[11px] text-rose-500">{formErrors.email}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Họ và tên *
                  </label>
                  <input
                    type="text"
                    value={form.fullName}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, fullName: e.target.value }));
                      setTouched((prev) => ({ ...prev, fullName: true }));
                    }}
                    placeholder="Nguyễn Văn A"
                    className="input-field py-2 text-xs"
                  />
                  {touched.fullName && formErrors.fullName && (
                    <p className="mt-1 text-[11px] text-rose-500">{formErrors.fullName}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {editingUser ? 'Đặt lại mật khẩu (tùy chọn)' : 'Mật khẩu *'}
                  </label>
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, password: e.target.value }));
                      setTouched((prev) => ({ ...prev, password: true }));
                    }}
                    placeholder={editingUser ? 'Để trống nếu giữ nguyên' : 'Tối thiểu 6 ký tự'}
                    className="input-field py-2 text-xs"
                  />
                  {touched.password && formErrors.password && (
                    <p className="mt-1 text-[11px] text-rose-500">{formErrors.password}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Vai trò hệ thống *
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, role: e.target.value as UserRole }))
                    }
                    className="input-field py-2 text-xs"
                  >
                    <option value="STUDENT">STUDENT — Sinh viên</option>
                    <option value="LECTURER">LECTURER — Giảng viên</option>
                    <option value="ADMIN">ADMIN — Quản trị viên</option>
                  </select>
                </div>
              </div>

              {form.role === 'STUDENT' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Mã sinh viên (MSSV) *
                    </label>
                    <input
                      type="text"
                      value={form.studentCode}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, studentCode: e.target.value }));
                        setTouched((prev) => ({ ...prev, studentCode: true }));
                      }}
                      placeholder="VD: SV2025001"
                      className="input-field py-2 text-xs uppercase"
                    />
                    {touched.studentCode && formErrors.studentCode && (
                      <p className="mt-1 text-[11px] text-rose-500">{formErrors.studentCode}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Khóa học
                    </label>
                    <input
                      type="number"
                      value={form.cohortYear}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, cohortYear: e.target.value }));
                        setTouched((prev) => ({ ...prev, cohortYear: true }));
                      }}
                      placeholder="2025"
                      className="input-field py-2 text-xs"
                    />
                    {touched.cohortYear && formErrors.cohortYear && (
                      <p className="mt-1 text-[11px] text-rose-500">{formErrors.cohortYear}</p>
                    )}
                  </div>
                </div>
              )}

              {form.role !== 'ADMIN' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Khoa
                    </label>
                    <select
                      value={form.facultyId}
                      onChange={(e) => {
                        const nextFac = e.target.value;
                        const firstMajor = majors.find((m) => m.facultyId === nextFac)?.id ?? '';
                        setForm((prev) => ({
                          ...prev,
                          facultyId: nextFac,
                          majorId: form.role === 'STUDENT' ? firstMajor : '',
                        }));
                      }}
                      className="input-field py-2 text-xs"
                    >
                      <option value="">-- Chọn Khoa --</option>
                      {faculties.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.code} — {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {form.role === 'STUDENT' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Ngành đào tạo
                      </label>
                      <select
                        value={form.majorId}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, majorId: e.target.value }))
                        }
                        className="input-field py-2 text-xs"
                      >
                        <option value="">-- Chọn Ngành --</option>
                        {filteredMajors.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-blue-500"
                />
                Trạng thái hoạt động (bỏ chọn để khóa đăng nhập)
              </label>

              {modalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary py-2 text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingAccount || Object.keys(formErrors).length > 0}
                  className="btn-primary py-2 text-xs"
                >
                  {savingAccount && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingUser ? 'Lưu cập nhật' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
