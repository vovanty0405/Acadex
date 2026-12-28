import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatVnd, getInitials } from '../../lib/format';
import type {
  CourseEnrollmentItem,
  ListResponse,
  ManagedCourse,
  ManagedFaculty,
  ManagedMajor,
  ManagedUser,
  PaginatedResponse,
} from '../../types/api';

interface AcademicsAdminViewProps {
  onOpenLogin: (reason?: string) => void;
}

type SubTab = 'courses' | 'org' | 'people';
type PeopleRole = 'STUDENT' | 'LECTURER';
type EnrollmentStatus = 'ENROLLED' | 'COMPLETED' | 'DROPPED';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STUDENT_CODE_REGEX = /^[A-Za-z0-9_-]{4,20}$/;
const CODE_REGEX = /^[A-Za-z0-9_-]{2,24}$/;

const ENROLLMENT_STATUS_META: Record<EnrollmentStatus, { label: string; className: string }> = {
  ENROLLED: {
    label: 'Đang học',
    className:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  COMPLETED: {
    label: 'Hoàn thành',
    className: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  DROPPED: {
    label: 'Đã hủy',
    className: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
};

export function AcademicsAdminView({ onOpenLogin }: AcademicsAdminViewProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isStaff = user?.role === 'ADMIN' || user?.role === 'LECTURER';

  const [subTab, setSubTab] = useState<SubTab>('courses');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Reference data (faculties, majors, lecturers)
  const [faculties, setFaculties] = useState<ManagedFaculty[]>([]);
  const [majors, setMajors] = useState<ManagedMajor[]>([]);
  const [lecturers, setLecturers] = useState<ManagedUser[]>([]);
  const [orgLoading, setOrgLoading] = useState(false);

  // Sub-tab 1: Courses state
  const [courses, setCourses] = useState<ManagedCourse[]>([]);
  const [coursesPagination, setCoursesPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [courseSearch, setCourseSearch] = useState('');
  const [courseSearchInput, setCourseSearchInput] = useState('');
  const [courseFacultyFilter, setCourseFacultyFilter] = useState('');
  const [coursesLoading, setCoursesLoading] = useState(false);

  // Course add/edit modal
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<ManagedCourse | null>(null);
  const [courseForm, setCourseForm] = useState({
    code: '',
    name: '',
    credits: '3',
    facultyId: '',
    lecturerId: '',
  });
  const [courseFormTouched, setCourseFormTouched] = useState<Record<string, boolean>>({});
  const [courseSaving, setCourseSaving] = useState(false);
  const [courseModalError, setCourseModalError] = useState<string | null>(null);

  // Course enrollment modal
  const [enrollCourse, setEnrollCourse] = useState<ManagedCourse | null>(null);
  const [enrollments, setEnrollments] = useState<CourseEnrollmentItem[]>([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);
  const [allStudents, setAllStudents] = useState<ManagedUser[]>([]);
  const [enrollStudentId, setEnrollStudentId] = useState('');
  const [enrollSemester, setEnrollSemester] = useState('2025-2026-1');
  const [enrollStatus, setEnrollStatus] = useState<EnrollmentStatus>('ENROLLED');
  const [enrollSaving, setEnrollSaving] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [removingEnrollmentId, setRemovingEnrollmentId] = useState<string | null>(null);

  // Sub-tab 2: Faculty & Major modals
  const [majorFacultyFilter, setMajorFacultyFilter] = useState('');
  const [facultyModalOpen, setFacultyModalOpen] = useState(false);
  const [editingFaculty, setEditingFaculty] = useState<ManagedFaculty | null>(null);
  const [facultyForm, setFacultyForm] = useState({ code: '', name: '' });
  const [facultyTouched, setFacultyTouched] = useState<Record<string, boolean>>({});
  const [facultySaving, setFacultySaving] = useState(false);
  const [facultyModalError, setFacultyModalError] = useState<string | null>(null);

  const [majorModalOpen, setMajorModalOpen] = useState(false);
  const [editingMajor, setEditingMajor] = useState<ManagedMajor | null>(null);
  const [majorForm, setMajorForm] = useState({
    code: '',
    name: '',
    facultyId: '',
    requiredCredits: '130',
    tuitionPerYearVnd: '',
    annualQuota: '',
    description: '',
  });
  const [majorTouched, setMajorTouched] = useState<Record<string, boolean>>({});
  const [majorSaving, setMajorSaving] = useState(false);
  const [majorModalError, setMajorModalError] = useState<string | null>(null);

  // Sub-tab 3: People (Students & Lecturers)
  const [peopleRole, setPeopleRole] = useState<PeopleRole>('STUDENT');
  const [people, setPeople] = useState<ManagedUser[]>([]);
  const [peoplePagination, setPeoplePagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [peopleSearch, setPeopleSearch] = useState('');
  const [peopleSearchInput, setPeopleSearchInput] = useState('');
  const [peopleFacultyFilter, setPeopleFacultyFilter] = useState('');
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  // People add/edit modal
  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<ManagedUser | null>(null);
  const [personForm, setPersonForm] = useState({
    email: '',
    password: '',
    fullName: '',
    role: 'STUDENT' as PeopleRole,
    studentCode: '',
    facultyId: '',
    majorId: '',
    cohortYear: '2025',
    isActive: true,
  });
  const [personTouched, setPersonTouched] = useState<Record<string, boolean>>({});
  const [personSaving, setPersonSaving] = useState(false);
  const [personModalError, setPersonModalError] = useState<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Debounce course search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCourseSearch(courseSearchInput.trim());
      setCoursesPagination((prev) => ({ ...prev, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [courseSearchInput]);

  // Debounce people search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPeopleSearch(peopleSearchInput.trim());
      setPeoplePagination((prev) => ({ ...prev, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [peopleSearchInput]);

  // Fetch faculties, majors, lecturers
  const fetchReferenceData = useCallback(async () => {
    if (!isStaff) return;
    setOrgLoading(true);
    try {
      const [facRes, majRes, lecRes] = await Promise.all([
        apiRequest<ListResponse<ManagedFaculty>>('/api/v1/admin/manage/faculties'),
        apiRequest<ListResponse<ManagedMajor>>('/api/v1/admin/manage/majors'),
        apiRequest<PaginatedResponse<ManagedUser>>(
          '/api/v1/admin/manage/users?role=LECTURER&page=1&limit=100',
        ),
      ]);
      setFaculties(facRes.data);
      setMajors(majRes.data);
      setLecturers(lecRes.data);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Không thể tải danh mục Khoa/Ngành/Giảng viên.',
      );
    } finally {
      setOrgLoading(false);
    }
  }, [isStaff, showToast]);

  // Fetch paginated courses
  const fetchCourses = useCallback(async () => {
    if (!isStaff) return;
    setCoursesLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(coursesPagination.page));
      params.set('limit', String(coursesPagination.limit));
      if (courseFacultyFilter) params.set('facultyId', courseFacultyFilter);
      if (courseSearch) params.set('search', courseSearch);

      const res = await apiRequest<PaginatedResponse<ManagedCourse>>(
        `/api/v1/admin/manage/courses?${params.toString()}`,
      );
      setCourses(res.data);
      setCoursesPagination(res.pagination);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Không thể tải danh sách học phần.',
      );
    } finally {
      setCoursesLoading(false);
    }
  }, [
    isStaff,
    coursesPagination.page,
    coursesPagination.limit,
    courseFacultyFilter,
    courseSearch,
    showToast,
  ]);

  // Fetch paginated students/lecturers
  const fetchPeople = useCallback(async () => {
    if (!isStaff) return;
    setPeopleLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('role', peopleRole);
      params.set('page', String(peoplePagination.page));
      params.set('limit', String(peoplePagination.limit));
      if (peopleFacultyFilter) params.set('facultyId', peopleFacultyFilter);
      if (peopleSearch) params.set('search', peopleSearch);

      const res = await apiRequest<PaginatedResponse<ManagedUser>>(
        `/api/v1/admin/manage/users?${params.toString()}`,
      );
      setPeople(res.data);
      setPeoplePagination(res.pagination);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Không thể tải danh sách người dùng.',
      );
    } finally {
      setPeopleLoading(false);
    }
  }, [
    isStaff,
    peopleRole,
    peoplePagination.page,
    peoplePagination.limit,
    peopleFacultyFilter,
    peopleSearch,
    showToast,
  ]);

  useEffect(() => {
    void fetchReferenceData();
  }, [fetchReferenceData]);

  useEffect(() => {
    if (subTab === 'courses') {
      void fetchCourses();
    }
  }, [subTab, fetchCourses]);

  useEffect(() => {
    if (subTab === 'people') {
      void fetchPeople();
    }
  }, [subTab, fetchPeople]);

  // Validation helpers
  const courseErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    const code = courseForm.code.trim();
    const name = courseForm.name.trim();
    const creditsNum = Number(courseForm.credits);
    if (!code) errs.code = 'Vui lòng nhập mã học phần (VD: IT3080).';
    else if (!CODE_REGEX.test(code))
      errs.code = 'Mã môn gồm 2-24 ký tự chữ, số, dấu gạch ngang hoặc gạch dưới.';
    if (name.length < 2) errs.name = 'Tên học phần phải có ít nhất 2 ký tự.';
    if (!Number.isInteger(creditsNum) || creditsNum < 1 || creditsNum > 15) {
      errs.credits = 'Số tín chỉ phải là số nguyên từ 1 đến 15.';
    }
    if (!courseForm.facultyId) errs.facultyId = 'Vui lòng chọn Khoa quản lý.';
    return errs;
  }, [courseForm]);

  const facultyErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    const code = facultyForm.code.trim();
    const name = facultyForm.name.trim();
    if (!code) errs.code = 'Vui lòng nhập mã Khoa (VD: CNTT).';
    else if (!CODE_REGEX.test(code)) errs.code = 'Mã Khoa gồm 2-24 ký tự không dấu, không khoảng trắng.';
    if (name.length < 2) errs.name = 'Tên Khoa phải có ít nhất 2 ký tự.';
    return errs;
  }, [facultyForm]);

  const majorErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    const code = majorForm.code.trim();
    const name = majorForm.name.trim();
    const credits = Number(majorForm.requiredCredits);
    if (!code) errs.code = 'Vui lòng nhập mã Ngành (VD: 7480201).';
    else if (!CODE_REGEX.test(code)) errs.code = 'Mã Ngành chỉ gồm chữ, số, gạch ngang/dưới (2-24 ký tự).';
    if (name.length < 2) errs.name = 'Tên Ngành phải có ít nhất 2 ký tự.';
    if (!majorForm.facultyId) errs.facultyId = 'Vui lòng chọn Khoa trực thuộc.';
    if (
      majorForm.requiredCredits.trim() &&
      (!Number.isInteger(credits) || credits < 60 || credits > 250)
    ) {
      errs.requiredCredits = 'Số tín chỉ đào tạo phải từ 60 đến 250.';
    }
    if (majorForm.tuitionPerYearVnd.trim()) {
      const tuition = Number(majorForm.tuitionPerYearVnd);
      if (!Number.isFinite(tuition) || tuition < 0) {
        errs.tuitionPerYearVnd = 'Học phí phải là số không âm (VNĐ).';
      }
    }
    if (majorForm.annualQuota.trim()) {
      const quota = Number(majorForm.annualQuota);
      if (!Number.isInteger(quota) || quota < 1) {
        errs.annualQuota = 'Chỉ tiêu phải là số nguyên dương.';
      }
    }
    return errs;
  }, [majorForm]);

  const personErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    const email = personForm.email.trim();
    const fullName = personForm.fullName.trim();
    const studentCode = personForm.studentCode.trim();
    const password = personForm.password;

    if (!editingPerson) {
      if (!email) errs.email = 'Vui lòng nhập email.';
      else if (!EMAIL_REGEX.test(email)) errs.email = 'Định dạng email không hợp lệ.';
    }
    if (fullName.length < 2) errs.fullName = 'Họ tên phải có ít nhất 2 ký tự.';

    if (!editingPerson) {
      if (password.length < 6) errs.password = 'Mật khẩu tối thiểu 6 ký tự.';
    } else if (password.length > 0 && password.length < 6) {
      errs.password = 'Mật khẩu mới phải có tối thiểu 6 ký tự.';
    }

    if (personForm.role === 'STUDENT') {
      if (!studentCode) errs.studentCode = 'Vui lòng nhập mã sinh viên (VD: SV2025001).';
      else if (!STUDENT_CODE_REGEX.test(studentCode)) {
        errs.studentCode = 'MSSV gồm 4-20 ký tự chữ/số (VD: SV2025001).';
      }
      if (personForm.cohortYear.trim()) {
        const yr = Number(personForm.cohortYear);
        if (!Number.isInteger(yr) || yr < 2000 || yr > 2035) {
          errs.cohortYear = 'Khóa học phải nằm trong khoảng 2000 - 2035.';
        }
      }
    }
    return errs;
  }, [personForm, editingPerson]);

  const filteredMajorsForOrg = useMemo(() => {
    if (!majorFacultyFilter) return majors;
    return majors.filter((m) => m.facultyId === majorFacultyFilter);
  }, [majors, majorFacultyFilter]);

  const filteredMajorsForPerson = useMemo(() => {
    if (!personForm.facultyId) return majors;
    return majors.filter((m) => m.facultyId === personForm.facultyId);
  }, [majors, personForm.facultyId]);

  const availableStudentsForEnrollment = useMemo(() => {
    const enrolledIds = new Set(enrollments.map((e) => e.student.id));
    return allStudents.filter((s) => !enrolledIds.has(s.id));
  }, [allStudents, enrollments]);

  // Unauthorized lock view
  if (!user || !isStaff) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="surface-card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Khu vực Quản trị Đào tạo & Học phần
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Chỉ tài khoản <code className="font-mono font-semibold">ADMIN</code> và{' '}
            <code className="font-mono font-semibold">LECTURER</code> mới có quyền truy cập danh mục
            Khoa, Ngành, Học phần và Xếp lớp sinh viên.
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenLogin('Đăng nhập tài khoản ADMIN hoặc LECTURER để xem quản trị đào tạo.')
            }
            className="btn-primary mt-5"
          >
            <LogIn className="h-4 w-4" />
            Đăng nhập Giảng viên / Admin
          </button>
        </div>
      </div>
    );
  }

  // ---- Course CRUD handlers ----
  const openCreateCourse = () => {
    setEditingCourse(null);
    setCourseForm({
      code: '',
      name: '',
      credits: '3',
      facultyId: faculties[0]?.id ?? '',
      lecturerId: '',
    });
    setCourseFormTouched({});
    setCourseModalError(null);
    setCourseModalOpen(true);
  };

  const openEditCourse = (course: ManagedCourse) => {
    setEditingCourse(course);
    setCourseForm({
      code: course.code,
      name: course.name,
      credits: String(course.credits),
      facultyId: course.facultyId,
      lecturerId: course.lecturerId ?? '',
    });
    setCourseFormTouched({});
    setCourseModalError(null);
    setCourseModalOpen(true);
  };

  const handleSaveCourse = async (e: FormEvent) => {
    e.preventDefault();
    setCourseFormTouched({ code: true, name: true, credits: true, facultyId: true });
    if (Object.keys(courseErrors).length > 0) return;

    setCourseSaving(true);
    setCourseModalError(null);
    try {
      const payload = {
        code: courseForm.code.trim().toUpperCase(),
        name: courseForm.name.trim(),
        credits: Number(courseForm.credits),
        facultyId: courseForm.facultyId,
        lecturerId: courseForm.lecturerId || null,
      };
      if (editingCourse) {
        await apiRequest<{ course: ManagedCourse }>(
          `/api/v1/admin/manage/courses/${encodeURIComponent(editingCourse.id)}`,
          { method: 'PUT', body: payload },
        );
        showToast('success', `Đã cập nhật học phần ${payload.code} — ${payload.name}.`);
      } else {
        const createPayload = {
          code: payload.code,
          name: payload.name,
          credits: payload.credits,
          facultyId: payload.facultyId,
          ...(payload.lecturerId ? { lecturerId: payload.lecturerId } : {}),
        };
        await apiRequest<{ course: ManagedCourse }>('/api/v1/admin/manage/courses', {
          method: 'POST',
          body: createPayload,
        });
        showToast('success', `Đã thêm học phần mới ${payload.code} — ${payload.name}.`);
      }
      setCourseModalOpen(false);
      await Promise.all([fetchCourses(), fetchReferenceData()]);
    } catch (err) {
      setCourseModalError(err instanceof Error ? err.message : 'Lưu học phần thất bại.');
    } finally {
      setCourseSaving(false);
    }
  };

  const handleDeleteCourse = async (course: ManagedCourse) => {
    if (
      !window.confirm(
        `Bạn chắc chắn muốn xóa học phần "${course.code} - ${course.name}"? Hành động này không thể hoàn tác.`,
      )
    ) {
      return;
    }
    try {
      await apiRequest<{ message: string }>(
        `/api/v1/admin/manage/courses/${encodeURIComponent(course.id)}`,
        { method: 'DELETE' },
      );
      showToast('success', `Đã xóa học phần ${course.code}.`);
      await Promise.all([fetchCourses(), fetchReferenceData()]);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể xóa học phần.');
    }
  };

  // ---- Course Enrollments modal handlers ----
  const openEnrollmentsModal = async (course: ManagedCourse) => {
    setEnrollCourse(course);
    setEnrollError(null);
    setEnrollStudentId('');
    setEnrollSemester('2025-2026-1');
    setEnrollStatus('ENROLLED');
    setEnrollments([]);
    setEnrollmentsLoading(true);
    try {
      const [enrRes, stuRes] = await Promise.all([
        apiRequest<ListResponse<CourseEnrollmentItem>>(
          `/api/v1/admin/manage/courses/${encodeURIComponent(course.id)}/enrollments`,
        ),
        apiRequest<PaginatedResponse<ManagedUser>>(
          '/api/v1/admin/manage/users?role=STUDENT&page=1&limit=100',
        ),
      ]);
      setEnrollments(enrRes.data);
      setAllStudents(stuRes.data);
    } catch (err) {
      setEnrollError(
        err instanceof Error ? err.message : 'Không thể tải danh sách sinh viên của học phần.',
      );
    } finally {
      setEnrollmentsLoading(false);
    }
  };

  const handleAddEnrollment = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollCourse) return;
    setEnrollError(null);
    if (!enrollStudentId) {
      setEnrollError('Vui lòng chọn sinh viên cần xếp vào lớp.');
      return;
    }
    if (!enrollSemester.trim()) {
      setEnrollError('Vui lòng nhập học kỳ (VD: 2025-2026-1).');
      return;
    }
    setEnrollSaving(true);
    try {
      await apiRequest<{ enrollment: CourseEnrollmentItem }>(
        `/api/v1/admin/manage/courses/${encodeURIComponent(enrollCourse.id)}/enrollments`,
        {
          method: 'POST',
          body: {
            studentId: enrollStudentId,
            semester: enrollSemester.trim(),
            status: enrollStatus,
          },
        },
      );
      const enrRes = await apiRequest<ListResponse<CourseEnrollmentItem>>(
        `/api/v1/admin/manage/courses/${encodeURIComponent(enrollCourse.id)}/enrollments`,
      );
      setEnrollments(enrRes.data);
      setEnrollStudentId('');
      showToast('success', `Đã xếp sinh viên vào học phần ${enrollCourse.code}.`);
      void fetchCourses();
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Không thể xếp sinh viên vào lớp.');
    } finally {
      setEnrollSaving(false);
    }
  };

  const handleRemoveEnrollment = async (item: CourseEnrollmentItem) => {
    if (!enrollCourse) return;
    if (
      !window.confirm(
        `Gỡ sinh viên "${item.student.fullName}" khỏi học phần ${enrollCourse.code}? Sinh viên sẽ không còn quyền SQL-RBAC xem Slide môn này.`,
      )
    ) {
      return;
    }
    setRemovingEnrollmentId(item.id);
    setEnrollError(null);
    try {
      await apiRequest<{ message: string }>(
        `/api/v1/admin/manage/enrollments/${encodeURIComponent(item.id)}`,
        { method: 'DELETE' },
      );
      setEnrollments((prev) => prev.filter((e) => e.id !== item.id));
      showToast('success', `Đã gỡ ${item.student.fullName} khỏi lớp ${enrollCourse.code}.`);
      void fetchCourses();
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Không thể gỡ sinh viên khỏi lớp.');
    } finally {
      setRemovingEnrollmentId(null);
    }
  };

  // ---- Faculty CRUD handlers ----
  const openCreateFaculty = () => {
    setEditingFaculty(null);
    setFacultyForm({ code: '', name: '' });
    setFacultyTouched({});
    setFacultyModalError(null);
    setFacultyModalOpen(true);
  };

  const openEditFaculty = (fac: ManagedFaculty) => {
    setEditingFaculty(fac);
    setFacultyForm({ code: fac.code, name: fac.name });
    setFacultyTouched({});
    setFacultyModalError(null);
    setFacultyModalOpen(true);
  };

  const handleSaveFaculty = async (e: FormEvent) => {
    e.preventDefault();
    setFacultyTouched({ code: true, name: true });
    if (Object.keys(facultyErrors).length > 0) return;

    setFacultySaving(true);
    setFacultyModalError(null);
    try {
      const payload = {
        code: facultyForm.code.trim().toUpperCase(),
        name: facultyForm.name.trim(),
      };
      if (editingFaculty) {
        await apiRequest<{ faculty: ManagedFaculty }>(
          `/api/v1/admin/manage/faculties/${encodeURIComponent(editingFaculty.id)}`,
          { method: 'PUT', body: payload },
        );
        showToast('success', `Đã cập nhật Khoa ${payload.code}.`);
      } else {
        await apiRequest<{ faculty: ManagedFaculty }>('/api/v1/admin/manage/faculties', {
          method: 'POST',
          body: payload,
        });
        showToast('success', `Đã thêm Khoa ${payload.code} — ${payload.name}.`);
      }
      setFacultyModalOpen(false);
      await fetchReferenceData();
    } catch (err) {
      setFacultyModalError(err instanceof Error ? err.message : 'Lưu Khoa thất bại.');
    } finally {
      setFacultySaving(false);
    }
  };

  const handleDeleteFaculty = async (fac: ManagedFaculty) => {
    if (!window.confirm(`Xóa Khoa "${fac.code} - ${fac.name}"?`)) return;
    try {
      await apiRequest<{ message: string }>(
        `/api/v1/admin/manage/faculties/${encodeURIComponent(fac.id)}`,
        { method: 'DELETE' },
      );
      showToast('success', `Đã xóa Khoa ${fac.code}.`);
      await fetchReferenceData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể xóa Khoa.');
    }
  };

  // ---- Major CRUD handlers ----
  const openCreateMajor = () => {
    setEditingMajor(null);
    setMajorForm({
      code: '',
      name: '',
      facultyId: faculties[0]?.id ?? '',
      requiredCredits: '130',
      tuitionPerYearVnd: '',
      annualQuota: '',
      description: '',
    });
    setMajorTouched({});
    setMajorModalError(null);
    setMajorModalOpen(true);
  };

  const openEditMajor = (maj: ManagedMajor) => {
    setEditingMajor(maj);
    setMajorForm({
      code: maj.code,
      name: maj.name,
      facultyId: maj.facultyId,
      requiredCredits: String(maj.requiredCredits),
      tuitionPerYearVnd: maj.tuitionPerYearVnd != null ? String(maj.tuitionPerYearVnd) : '',
      annualQuota: maj.annualQuota != null ? String(maj.annualQuota) : '',
      description: maj.description ?? '',
    });
    setMajorTouched({});
    setMajorModalError(null);
    setMajorModalOpen(true);
  };

  const handleSaveMajor = async (e: FormEvent) => {
    e.preventDefault();
    setMajorTouched({
      code: true,
      name: true,
      facultyId: true,
      requiredCredits: true,
      tuitionPerYearVnd: true,
      annualQuota: true,
    });
    if (Object.keys(majorErrors).length > 0) return;

    setMajorSaving(true);
    setMajorModalError(null);
    try {
      const payload = {
        code: majorForm.code.trim().toUpperCase(),
        name: majorForm.name.trim(),
        facultyId: majorForm.facultyId,
        requiredCredits: majorForm.requiredCredits.trim()
          ? Number(majorForm.requiredCredits)
          : 130,
        tuitionPerYearVnd: majorForm.tuitionPerYearVnd.trim()
          ? Number(majorForm.tuitionPerYearVnd)
          : null,
        annualQuota: majorForm.annualQuota.trim() ? Number(majorForm.annualQuota) : null,
        description: majorForm.description.trim() || null,
      };
      if (editingMajor) {
        await apiRequest<{ major: ManagedMajor }>(
          `/api/v1/admin/manage/majors/${encodeURIComponent(editingMajor.id)}`,
          { method: 'PUT', body: payload },
        );
        showToast('success', `Đã cập nhật ngành ${payload.code}.`);
      } else {
        await apiRequest<{ major: ManagedMajor }>('/api/v1/admin/manage/majors', {
          method: 'POST',
          body: payload,
        });
        showToast('success', `Đã thêm ngành ${payload.code} — ${payload.name}.`);
      }
      setMajorModalOpen(false);
      await fetchReferenceData();
    } catch (err) {
      setMajorModalError(err instanceof Error ? err.message : 'Lưu ngành đào tạo thất bại.');
    } finally {
      setMajorSaving(false);
    }
  };

  const handleDeleteMajor = async (maj: ManagedMajor) => {
    if (!window.confirm(`Xóa Ngành "${maj.code} - ${maj.name}"?`)) return;
    try {
      await apiRequest<{ message: string }>(
        `/api/v1/admin/manage/majors/${encodeURIComponent(maj.id)}`,
        { method: 'DELETE' },
      );
      showToast('success', `Đã xóa ngành ${maj.code}.`);
      await fetchReferenceData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể xóa ngành.');
    }
  };

  // ---- People CRUD handlers ----
  const openCreatePerson = () => {
    setEditingPerson(null);
    const defaultFacultyId = faculties[0]?.id ?? '';
    const defaultMajorId =
      peopleRole === 'STUDENT'
        ? (majors.find((m) => m.facultyId === defaultFacultyId)?.id ?? '')
        : '';
    setPersonForm({
      email: '',
      password: '',
      fullName: '',
      role: peopleRole,
      studentCode: '',
      facultyId: defaultFacultyId,
      majorId: defaultMajorId,
      cohortYear: peopleRole === 'STUDENT' ? '2025' : '',
      isActive: true,
    });
    setPersonTouched({});
    setPersonModalError(null);
    setPersonModalOpen(true);
  };

  const openEditPerson = (person: ManagedUser) => {
    setEditingPerson(person);
    const role: PeopleRole = person.role === 'LECTURER' ? 'LECTURER' : 'STUDENT';
    setPersonForm({
      email: person.email,
      password: '',
      fullName: person.fullName,
      role,
      studentCode: person.studentCode ?? '',
      facultyId: person.facultyId ?? '',
      majorId: person.majorId ?? '',
      cohortYear: person.cohortYear != null ? String(person.cohortYear) : '',
      isActive: person.isActive,
    });
    setPersonTouched({});
    setPersonModalError(null);
    setPersonModalOpen(true);
  };

  const handleSavePerson = async (e: FormEvent) => {
    e.preventDefault();
    setPersonTouched({
      email: true,
      password: true,
      fullName: true,
      studentCode: true,
      cohortYear: true,
    });
    if (Object.keys(personErrors).length > 0) return;

    setPersonSaving(true);
    setPersonModalError(null);
    try {
      const isStudent = personForm.role === 'STUDENT';
      if (editingPerson) {
        const updatePayload: Record<string, unknown> = {
          fullName: personForm.fullName.trim(),
          role: personForm.role,
          studentCode: isStudent ? personForm.studentCode.trim().toUpperCase() || null : null,
          facultyId: personForm.facultyId || null,
          majorId: isStudent ? personForm.majorId || null : null,
          cohortYear:
            isStudent && personForm.cohortYear.trim() ? Number(personForm.cohortYear) : null,
          isActive: personForm.isActive,
        };
        if (personForm.password.length >= 6) {
          updatePayload.password = personForm.password;
        }
        await apiRequest<{ user: ManagedUser }>(
          `/api/v1/admin/manage/users/${encodeURIComponent(editingPerson.id)}`,
          { method: 'PUT', body: updatePayload },
        );
        showToast('success', `Đã cập nhật hồ sơ ${personForm.fullName.trim()}.`);
      } else {
        const createPayload: Record<string, unknown> = {
          email: personForm.email.trim().toLowerCase(),
          password: personForm.password,
          fullName: personForm.fullName.trim(),
          role: personForm.role,
          isActive: personForm.isActive,
        };
        if (isStudent && personForm.studentCode.trim()) {
          createPayload.studentCode = personForm.studentCode.trim().toUpperCase();
        }
        if (personForm.facultyId) createPayload.facultyId = personForm.facultyId;
        if (isStudent && personForm.majorId) createPayload.majorId = personForm.majorId;
        if (isStudent && personForm.cohortYear.trim()) {
          createPayload.cohortYear = Number(personForm.cohortYear);
        }
        await apiRequest<{ user: ManagedUser }>('/api/v1/admin/manage/users', {
          method: 'POST',
          body: createPayload,
        });
        showToast(
          'success',
          `Đã thêm ${isStudent ? 'sinh viên' : 'giảng viên'} ${personForm.fullName.trim()}.`,
        );
      }
      setPersonModalOpen(false);
      await Promise.all([fetchPeople(), fetchReferenceData()]);
    } catch (err) {
      setPersonModalError(err instanceof Error ? err.message : 'Lưu thông tin thất bại.');
    } finally {
      setPersonSaving(false);
    }
  };

  const handleTogglePersonActive = async (person: ManagedUser) => {
    setTogglingUserId(person.id);
    try {
      const res = await apiRequest<{ user: ManagedUser }>(
        `/api/v1/admin/manage/users/${encodeURIComponent(person.id)}`,
        { method: 'PUT', body: { isActive: !person.isActive } },
      );
      setPeople((prev) => prev.map((u) => (u.id === person.id ? res.user : u)));
      showToast(
        'success',
        res.user.isActive
          ? `Đã mở khóa tài khoản ${person.fullName}.`
          : `Đã khóa tài khoản ${person.fullName}.`,
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể đổi trạng thái tài khoản.');
    } finally {
      setTogglingUserId(null);
    }
  };

  const totalStudentsAndStaff = faculties.reduce((acc, f) => acc + f._count.users, 0);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Page Header + Role Badge */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Quản trị Đào tạo & Học phần
              </h1>
              {isAdmin ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Toàn quyền CRUD (ADMIN)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Eye className="h-3.5 w-3.5" />
                  Chế độ chỉ xem (Giảng viên)
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Quản lý danh mục Khoa, Ngành đào tạo, Học phần, Xếp lớp SQL-RBAC và hồ sơ Sinh viên /
              Giảng viên
            </p>
          </div>

          {/* Sub-tab Switcher */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-[#1E293B] dark:bg-[#0F172A]">
            {(
              [
                { id: 'courses', label: 'Môn học & Xếp lớp', icon: BookOpen },
                { id: 'org', label: 'Khoa & Ngành', icon: Building2 },
                { id: 'people', label: 'Sinh viên & Giảng viên', icon: Users },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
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

        {/* Quick Summary Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="surface-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tổng số Khoa
              </span>
              <Building2 className="h-4 w-4 text-blue-500" />
            </div>
            <p className="mt-1.5 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {faculties.length}
            </p>
          </div>
          <div className="surface-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Ngành đào tạo
              </span>
              <GraduationCap className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-1.5 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {majors.length}
            </p>
          </div>
          <div className="surface-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tổng học phần
              </span>
              <Layers className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-1.5 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {faculties.reduce((acc, f) => acc + f._count.courses, 0) || coursesPagination.total}
            </p>
          </div>
          <div className="surface-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Nhân sự theo Khoa
              </span>
              <Users className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-1.5 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {totalStudentsAndStaff}
            </p>
          </div>
        </div>

        {/* ================================================================= */}
        {/* SUB-TAB 1: MÔN HỌC & XẾP LỚP                                       */}
        {/* ================================================================= */}
        {subTab === 'courses' && (
          <section className="surface-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E293B]">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={courseSearchInput}
                    onChange={(e) => setCourseSearchInput(e.target.value)}
                    placeholder="Tìm mã môn hoặc tên học phần..."
                    className="input-field py-2 pl-9 text-xs"
                  />
                </div>
                <select
                  value={courseFacultyFilter}
                  onChange={(e) => {
                    setCourseFacultyFilter(e.target.value);
                    setCoursesPagination((prev) => ({ ...prev, page: 1 }));
                  }}
                  className="input-field w-auto min-w-[180px] py-2 text-xs"
                >
                  <option value="">Tất cả các Khoa</option>
                  {faculties.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchCourses()}
                  disabled={coursesLoading}
                  className="btn-secondary py-2 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${coursesLoading ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={openCreateCourse}
                    className="btn-primary py-2 text-xs"
                  >
                    <Plus className="h-4 w-4" />
                    Thêm học phần
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                    <th className="px-4 py-3">Mã môn</th>
                    <th className="px-4 py-3">Tên học phần</th>
                    <th className="px-4 py-3 text-center">Số TC</th>
                    <th className="px-4 py-3">Khoa</th>
                    <th className="px-4 py-3">Giảng viên phụ trách</th>
                    <th className="px-4 py-3 text-right">Sĩ số SV</th>
                    <th className="px-4 py-3 text-right">Slide / Tài liệu</th>
                    <th className="px-4 py-3 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                  {coursesLoading && courses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-500" />
                        Đang tải danh sách học phần...
                      </td>
                    </tr>
                  ) : courses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        Không tìm thấy học phần nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    courses.map((course) => (
                      <tr
                        key={course.id}
                        className="hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                      >
                        <td className="px-4 py-3">
                          <span className="rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300">
                            {course.code}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                          {course.name}
                        </td>
                        <td className="px-4 py-3 text-center tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                          {course.credits}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                            {course.faculty.code}
                          </span>
                          <span className="ml-1.5 text-slate-500 dark:text-slate-400">
                            {course.faculty.name}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {course.lecturer ? (
                            <div>
                              <p className="font-medium text-slate-800 dark:text-slate-100">
                                {course.lecturer.fullName}
                              </p>
                              <p className="text-[10.5px] text-slate-400">
                                {course.lecturer.email}
                              </p>
                            </div>
                          ) : (
                            <span className="italic text-slate-400">Chưa phân công</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                              course._count.enrollments === 0
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            <Users className="h-3 w-3" />
                            {course._count.enrollments}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                          {course._count.documents}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openEnrollmentsModal(course)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                                isAdmin && course._count.enrollments === 0
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                                  : 'border-blue-500/30 bg-blue-500/10 text-blue-700 hover:bg-blue-500/20 dark:text-blue-300'
                              }`}
                              title={isAdmin ? 'Xếp sinh viên vào lớp' : 'Xem danh sách sinh viên'}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              {isAdmin ? 'Xếp sinh viên' : 'DS sinh viên'}
                            </button>
                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditCourse(course)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-blue-400"
                                  title="Sửa học phần"
                                  aria-label="Sửa học phần"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCourse(course)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-rose-400 hover:text-rose-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400"
                                  title="Xóa học phần"
                                  aria-label="Xóa học phần"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Courses Pagination */}
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-[#1E293B] dark:text-slate-400">
              <span>
                Hiển thị <strong className="text-slate-800 dark:text-slate-200">{courses.length}</strong> /{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {coursesPagination.total}
                </strong>{' '}
                học phần • Trang {coursesPagination.page}/{Math.max(1, coursesPagination.totalPages)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={coursesPagination.page <= 1 || coursesLoading}
                  onClick={() =>
                    setCoursesPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Trước
                </button>
                <button
                  type="button"
                  disabled={
                    coursesPagination.page >= coursesPagination.totalPages || coursesLoading
                  }
                  onClick={() =>
                    setCoursesPagination((prev) => ({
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
        {/* SUB-TAB 2: KHOA & NGÀNH                                           */}
        {/* ================================================================= */}
        {subTab === 'org' && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Faculties Card */}
            <section className="surface-card overflow-hidden xl:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1E293B]">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Danh mục Khoa ({faculties.length})
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Đơn vị chuyên môn & phân quyền phạm vi Theo Khoa
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={openCreateFaculty}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm Khoa
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                {orgLoading && faculties.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-500" />
                    Đang tải danh mục Khoa...
                  </div>
                ) : faculties.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Chưa có Khoa nào trong hệ thống.
                  </div>
                ) : (
                  faculties.map((fac) => (
                    <div
                      key={fac.id}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300">
                            {fac.code}
                          </span>
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {fac.name}
                          </p>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {fac._count.majors} ngành • {fac._count.courses} học phần •{' '}
                          {fac._count.users} tài khoản
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditFaculty(fac)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-blue-400"
                            title="Sửa Khoa"
                            aria-label="Sửa Khoa"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFaculty(fac)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-rose-400 hover:text-rose-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400"
                            title="Xóa Khoa"
                            aria-label="Xóa Khoa"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Majors Card */}
            <section className="surface-card overflow-hidden xl:col-span-7">
              <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E293B]">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Danh mục Ngành đào tạo ({filteredMajorsForOrg.length})
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tín chỉ tốt nghiệp, học phí & chỉ tiêu tuyển sinh hằng năm
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={majorFacultyFilter}
                    onChange={(e) => setMajorFacultyFilter(e.target.value)}
                    className="input-field w-auto py-1.5 text-xs"
                  >
                    <option value="">Tất cả Khoa</option>
                    {faculties.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.code}
                      </option>
                    ))}
                  </select>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={openCreateMajor}
                      className="btn-primary shrink-0 px-3 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm Ngành
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                      <th className="px-4 py-3">Mã / Tên ngành</th>
                      <th className="px-4 py-3">Khoa</th>
                      <th className="px-4 py-3 text-right">TC</th>
                      <th className="px-4 py-3 text-right">Học phí</th>
                      <th className="px-4 py-3 text-right">Chỉ tiêu</th>
                      {isAdmin && <th className="px-4 py-3 text-right">Hành động</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                    {filteredMajorsForOrg.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isAdmin ? 6 : 5}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          Chưa có ngành đào tạo nào.
                        </td>
                      </tr>
                    ) : (
                      filteredMajorsForOrg.map((maj) => (
                        <tr
                          key={maj.id}
                          className="hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {maj.name}
                            </p>
                            <p className="font-mono text-[10.5px] text-slate-400">{maj.code}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                              {maj.faculty.code}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                            {maj.requiredCredits}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {formatVnd(maj.tuitionPerYearVnd)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {maj.annualQuota ?? '—'}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditMajor(maj)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-blue-400"
                                  title="Sửa Ngành"
                                  aria-label="Sửa Ngành"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMajor(maj)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-rose-400 hover:text-rose-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400"
                                  title="Xóa Ngành"
                                  aria-label="Xóa Ngành"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ================================================================= */}
        {/* SUB-TAB 3: SINH VIÊN & GIẢNG VIÊN                                 */}
        {/* ================================================================= */}
        {subTab === 'people' && (
          <section className="surface-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E293B]">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                {/* Role toggle pill */}
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  {(
                    [
                      { role: 'STUDENT', label: 'Sinh viên' },
                      { role: 'LECTURER', label: 'Giảng viên' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.role}
                      type="button"
                      onClick={() => {
                        setPeopleRole(opt.role);
                        setPeoplePagination((prev) => ({ ...prev, page: 1 }));
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        peopleRole === opt.role
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={peopleSearchInput}
                    onChange={(e) => setPeopleSearchInput(e.target.value)}
                    placeholder={
                      peopleRole === 'STUDENT'
                        ? 'Tìm họ tên, email, MSSV...'
                        : 'Tìm họ tên, email giảng viên...'
                    }
                    className="input-field py-2 pl-9 text-xs"
                  />
                </div>

                <select
                  value={peopleFacultyFilter}
                  onChange={(e) => {
                    setPeopleFacultyFilter(e.target.value);
                    setPeoplePagination((prev) => ({ ...prev, page: 1 }));
                  }}
                  className="input-field w-auto min-w-[160px] py-2 text-xs"
                >
                  <option value="">Tất cả Khoa</option>
                  {faculties.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchPeople()}
                  disabled={peopleLoading}
                  className="btn-secondary py-2 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${peopleLoading ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={openCreatePerson}
                    className="btn-primary py-2 text-xs"
                  >
                    <Plus className="h-4 w-4" />
                    {peopleRole === 'STUDENT' ? 'Thêm Sinh viên' : 'Thêm Giảng viên'}
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                    <th className="px-4 py-3">Họ tên</th>
                    <th className="px-4 py-3">
                      {peopleRole === 'STUDENT' ? 'MSSV / Email' : 'Email'}
                    </th>
                    <th className="px-4 py-3">Khoa</th>
                    {peopleRole === 'STUDENT' && <th className="px-4 py-3">Ngành & Khóa</th>}
                    <th className="px-4 py-3">Trạng thái</th>
                    {isAdmin && <th className="px-4 py-3 text-right">Hành động</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                  {peopleLoading && people.length === 0 ? (
                    <tr>
                      <td
                        colSpan={peopleRole === 'STUDENT' ? (isAdmin ? 6 : 5) : isAdmin ? 5 : 4}
                        className="px-4 py-10 text-center text-slate-400"
                      >
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-500" />
                        Đang tải danh sách...
                      </td>
                    </tr>
                  ) : people.length === 0 ? (
                    <tr>
                      <td
                        colSpan={peopleRole === 'STUDENT' ? (isAdmin ? 6 : 5) : isAdmin ? 5 : 4}
                        className="px-4 py-10 text-center text-slate-400"
                      >
                        Không tìm thấy {peopleRole === 'STUDENT' ? 'sinh viên' : 'giảng viên'} nào.
                      </td>
                    </tr>
                  ) : (
                    people.map((person) => (
                      <tr
                        key={person.id}
                        className="hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-[11px] font-bold text-white">
                              {getInitials(person.fullName)}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {person.fullName}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {person.studentCode && (
                            <span className="mb-0.5 inline-block rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                              {person.studentCode}
                            </span>
                          )}
                          <p className="text-slate-600 dark:text-slate-300">{person.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          {person.faculty ? (
                            <span className="text-slate-700 dark:text-slate-200">
                              <strong className="font-mono">{person.faculty.code}</strong> —{' '}
                              {person.faculty.name}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {peopleRole === 'STUDENT' && (
                          <td className="px-4 py-3">
                            {person.major ? (
                              <div>
                                <p className="font-medium text-slate-800 dark:text-slate-100">
                                  {person.major.name}
                                </p>
                                {person.cohortYear && (
                                  <p className="text-[10.5px] text-slate-400">
                                    Khóa {person.cohortYear}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">
                                {person.cohortYear ? `Khóa ${person.cohortYear}` : '—'}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              person.isActive
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                person.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                            />
                            {person.isActive ? 'Hoạt động' : 'Đã khóa'}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditPerson(person)}
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-blue-400"
                                title="Chỉnh sửa hồ sơ"
                                aria-label="Chỉnh sửa hồ sơ"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={togglingUserId === person.id}
                                onClick={() => void handleTogglePersonActive(person)}
                                className={`rounded-lg border p-1.5 transition disabled:opacity-40 ${
                                  person.isActive
                                    ? 'border-slate-200 bg-white text-slate-600 hover:border-rose-400 hover:text-rose-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400'
                                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400'
                                }`}
                                title={person.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                                aria-label={person.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                              >
                                {togglingUserId === person.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : person.isActive ? (
                                  <Lock className="h-3.5 w-3.5" />
                                ) : (
                                  <Unlock className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* People Pagination */}
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-[#1E293B] dark:text-slate-400">
              <span>
                Hiển thị <strong className="text-slate-800 dark:text-slate-200">{people.length}</strong> /{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {peoplePagination.total}
                </strong>{' '}
                {peopleRole === 'STUDENT' ? 'sinh viên' : 'giảng viên'} • Trang{' '}
                {peoplePagination.page}/{Math.max(1, peoplePagination.totalPages)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={peoplePagination.page <= 1 || peopleLoading}
                  onClick={() =>
                    setPeoplePagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Trước
                </button>
                <button
                  type="button"
                  disabled={peoplePagination.page >= peoplePagination.totalPages || peopleLoading}
                  onClick={() =>
                    setPeoplePagination((prev) => ({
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
      </div>

      {/* ================================================================= */}
      {/* MODAL: THÊM / SỬA HỌC PHẦN                                        */}
      {/* ================================================================= */}
      {courseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCourseModalOpen(false);
          }}
        >
          <div className="surface-card w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingCourse ? `Sửa học phần ${editingCourse.code}` : 'Thêm học phần mới'}
              </h3>
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveCourse(e)} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Mã học phần *
                  </label>
                  <input
                    type="text"
                    value={courseForm.code}
                    onChange={(e) => {
                      setCourseForm((prev) => ({ ...prev, code: e.target.value }));
                      setCourseFormTouched((prev) => ({ ...prev, code: true }));
                    }}
                    placeholder="VD: IT3080"
                    className="input-field py-2 text-xs uppercase"
                  />
                  {courseFormTouched.code && courseErrors.code && (
                    <p className="mt-1 text-[11px] text-rose-500">{courseErrors.code}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tên học phần *
                  </label>
                  <input
                    type="text"
                    value={courseForm.name}
                    onChange={(e) => {
                      setCourseForm((prev) => ({ ...prev, name: e.target.value }));
                      setCourseFormTouched((prev) => ({ ...prev, name: true }));
                    }}
                    placeholder="VD: Mạng máy tính"
                    className="input-field py-2 text-xs"
                  />
                  {courseFormTouched.name && courseErrors.name && (
                    <p className="mt-1 text-[11px] text-rose-500">{courseErrors.name}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Số tín chỉ *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={courseForm.credits}
                    onChange={(e) => {
                      setCourseForm((prev) => ({ ...prev, credits: e.target.value }));
                      setCourseFormTouched((prev) => ({ ...prev, credits: true }));
                    }}
                    className="input-field py-2 text-xs"
                  />
                  {courseFormTouched.credits && courseErrors.credits && (
                    <p className="mt-1 text-[11px] text-rose-500">{courseErrors.credits}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Khoa phụ trách *
                  </label>
                  <select
                    value={courseForm.facultyId}
                    onChange={(e) => {
                      setCourseForm((prev) => ({ ...prev, facultyId: e.target.value }));
                      setCourseFormTouched((prev) => ({ ...prev, facultyId: true }));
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
                  {courseFormTouched.facultyId && courseErrors.facultyId && (
                    <p className="mt-1 text-[11px] text-rose-500">{courseErrors.facultyId}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Giảng viên phụ trách (tùy chọn)
                </label>
                <select
                  value={courseForm.lecturerId}
                  onChange={(e) =>
                    setCourseForm((prev) => ({ ...prev, lecturerId: e.target.value }))
                  }
                  className="input-field py-2 text-xs"
                >
                  <option value="">-- Chưa phân công --</option>
                  {lecturers.map((lec) => (
                    <option key={lec.id} value={lec.id}>
                      {lec.fullName} ({lec.email})
                    </option>
                  ))}
                </select>
              </div>

              {courseModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{courseModalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCourseModalOpen(false)}
                  className="btn-secondary py-2 text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={courseSaving || Object.keys(courseErrors).length > 0}
                  className="btn-primary py-2 text-xs"
                >
                  {courseSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingCourse ? 'Lưu thay đổi' : 'Tạo học phần'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: XẾP SINH VIÊN VÀO HỌC PHẦN (SQL-RBAC)                      */}
      {/* ================================================================= */}
      {enrollCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEnrollCourse(null);
          }}
        >
          <div className="surface-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Xếp sinh viên vào Học phần: {enrollCourse.code} — {enrollCourse.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Khoa {enrollCourse.faculty.name} • {enrollments.length} sinh viên đã đăng ký
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollCourse(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* SQL-RBAC Notice */}
              <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Đồng bộ SQL-RBAC tức thì:</strong> Sinh viên được xếp vào học phần này sẽ
                  lập tức có quyền truy xuất Slide bài giảng & hỏi đáp AI trên tài liệu phạm vi{' '}
                  <code className="rounded bg-blue-500/15 px-1 font-mono font-semibold">COURSE</code>{' '}
                  của môn <strong>{enrollCourse.code}</strong>.
                </span>
              </div>

              {/* Add student form (ADMIN only) */}
              {isAdmin && (
                <form
                  onSubmit={(e) => void handleAddEnrollment(e)}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-12 dark:border-[#1E293B] dark:bg-[#0B1120]"
                >
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Chọn Sinh viên
                    </label>
                    <select
                      value={enrollStudentId}
                      onChange={(e) => setEnrollStudentId(e.target.value)}
                      className="input-field py-2 text-xs"
                    >
                      <option value="">
                        {availableStudentsForEnrollment.length === 0
                          ? '-- Tất cả SV đã có trong lớp --'
                          : '-- Chọn sinh viên --'}
                      </option>
                      {availableStudentsForEnrollment.map((stu) => (
                        <option key={stu.id} value={stu.id}>
                          {stu.studentCode ? `[${stu.studentCode}] ` : ''}
                          {stu.fullName} ({stu.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Học kỳ
                    </label>
                    <input
                      type="text"
                      value={enrollSemester}
                      onChange={(e) => setEnrollSemester(e.target.value)}
                      placeholder="2025-2026-1"
                      className="input-field py-2 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Trạng thái
                    </label>
                    <select
                      value={enrollStatus}
                      onChange={(e) => setEnrollStatus(e.target.value as EnrollmentStatus)}
                      className="input-field py-2 text-xs"
                    >
                      <option value="ENROLLED">Đang học</option>
                      <option value="COMPLETED">Hoàn thành</option>
                      <option value="DROPPED">Đã hủy</option>
                    </select>
                  </div>

                  <div className="flex items-end sm:col-span-2">
                    <button
                      type="submit"
                      disabled={enrollSaving || !enrollStudentId}
                      className="btn-primary w-full py-2 text-xs"
                    >
                      {enrollSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5" />
                          Thêm
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {enrollError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{enrollError}</span>
                </div>
              )}

              {/* Enrolled list */}
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#1E293B]">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                      <th className="px-3.5 py-2.5">Sinh viên</th>
                      <th className="px-3.5 py-2.5">Học kỳ</th>
                      <th className="px-3.5 py-2.5">Trạng thái</th>
                      {isAdmin && <th className="px-3.5 py-2.5 text-right">Gỡ</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                    {enrollmentsLoading ? (
                      <tr>
                        <td
                          colSpan={isAdmin ? 4 : 3}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          <Loader2 className="mx-auto mb-1.5 h-5 w-5 animate-spin text-blue-500" />
                          Đang tải danh sách lớp...
                        </td>
                      </tr>
                    ) : enrollments.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isAdmin ? 4 : 3}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          Chưa có sinh viên nào được xếp vào học phần này.
                        </td>
                      </tr>
                    ) : (
                      enrollments.map((item) => {
                        const stMeta = ENROLLMENT_STATUS_META[item.status];
                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-slate-50 dark:hover:bg-[#0B1120]/50"
                          >
                            <td className="px-3.5 py-2.5">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {item.student.fullName}
                                {item.student.studentCode && (
                                  <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#0B1120] dark:text-slate-300">
                                    {item.student.studentCode}
                                  </span>
                                )}
                              </p>
                              <p className="text-[10.5px] text-slate-400">
                                {item.student.email}
                                {item.student.faculty ? ` • ${item.student.faculty.code}` : ''}
                              </p>
                            </td>
                            <td className="px-3.5 py-2.5 font-mono text-slate-700 dark:text-slate-200">
                              {item.semester}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${stMeta.className}`}
                              >
                                {stMeta.label}
                              </span>
                            </td>
                            {isAdmin && (
                              <td className="px-3.5 py-2.5 text-right">
                                <button
                                  type="button"
                                  disabled={removingEnrollmentId === item.id}
                                  onClick={() => void handleRemoveEnrollment(item)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-rose-400 hover:text-rose-600 disabled:opacity-40 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400"
                                  title="Gỡ sinh viên khỏi lớp"
                                  aria-label="Gỡ sinh viên khỏi lớp"
                                >
                                  {removingEnrollmentId === item.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: THÊM / SỬA KHOA                                            */}
      {/* ================================================================= */}
      {facultyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFacultyModalOpen(false);
          }}
        >
          <div className="surface-card w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingFaculty ? `Sửa Khoa ${editingFaculty.code}` : 'Thêm Khoa mới'}
              </h3>
              <button
                type="button"
                onClick={() => setFacultyModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveFaculty(e)} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Mã Khoa *
                </label>
                <input
                  type="text"
                  value={facultyForm.code}
                  onChange={(e) => {
                    setFacultyForm((prev) => ({ ...prev, code: e.target.value }));
                    setFacultyTouched((prev) => ({ ...prev, code: true }));
                  }}
                  placeholder="VD: CNTT"
                  className="input-field py-2 text-xs uppercase"
                />
                {facultyTouched.code && facultyErrors.code && (
                  <p className="mt-1 text-[11px] text-rose-500">{facultyErrors.code}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tên Khoa *
                </label>
                <input
                  type="text"
                  value={facultyForm.name}
                  onChange={(e) => {
                    setFacultyForm((prev) => ({ ...prev, name: e.target.value }));
                    setFacultyTouched((prev) => ({ ...prev, name: true }));
                  }}
                  placeholder="VD: Công nghệ Thông tin"
                  className="input-field py-2 text-xs"
                />
                {facultyTouched.name && facultyErrors.name && (
                  <p className="mt-1 text-[11px] text-rose-500">{facultyErrors.name}</p>
                )}
              </div>
              {facultyModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{facultyModalError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFacultyModalOpen(false)}
                  className="btn-secondary py-2 text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={facultySaving || Object.keys(facultyErrors).length > 0}
                  className="btn-primary py-2 text-xs"
                >
                  {facultySaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingFaculty ? 'Lưu thay đổi' : 'Thêm Khoa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: THÊM / SỬA NGÀNH ĐÀO TẠO                                   */}
      {/* ================================================================= */}
      {majorModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMajorModalOpen(false);
          }}
        >
          <div className="surface-card w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingMajor ? `Sửa Ngành ${editingMajor.code}` : 'Thêm Ngành đào tạo'}
              </h3>
              <button
                type="button"
                onClick={() => setMajorModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveMajor(e)} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Mã ngành *
                  </label>
                  <input
                    type="text"
                    value={majorForm.code}
                    onChange={(e) => {
                      setMajorForm((prev) => ({ ...prev, code: e.target.value }));
                      setMajorTouched((prev) => ({ ...prev, code: true }));
                    }}
                    placeholder="7480201"
                    className="input-field py-2 text-xs uppercase"
                  />
                  {majorTouched.code && majorErrors.code && (
                    <p className="mt-1 text-[11px] text-rose-500">{majorErrors.code}</p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tên ngành *
                  </label>
                  <input
                    type="text"
                    value={majorForm.name}
                    onChange={(e) => {
                      setMajorForm((prev) => ({ ...prev, name: e.target.value }));
                      setMajorTouched((prev) => ({ ...prev, name: true }));
                    }}
                    placeholder="VD: Khoa học Máy tính"
                    className="input-field py-2 text-xs"
                  />
                  {majorTouched.name && majorErrors.name && (
                    <p className="mt-1 text-[11px] text-rose-500">{majorErrors.name}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Khoa trực thuộc *
                </label>
                <select
                  value={majorForm.facultyId}
                  onChange={(e) => {
                    setMajorForm((prev) => ({ ...prev, facultyId: e.target.value }));
                    setMajorTouched((prev) => ({ ...prev, facultyId: true }));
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
                {majorTouched.facultyId && majorErrors.facultyId && (
                  <p className="mt-1 text-[11px] text-rose-500">{majorErrors.facultyId}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tín chỉ yêu cầu
                  </label>
                  <input
                    type="number"
                    value={majorForm.requiredCredits}
                    onChange={(e) => {
                      setMajorForm((prev) => ({ ...prev, requiredCredits: e.target.value }));
                      setMajorTouched((prev) => ({ ...prev, requiredCredits: true }));
                    }}
                    className="input-field py-2 text-xs"
                  />
                  {majorTouched.requiredCredits && majorErrors.requiredCredits && (
                    <p className="mt-1 text-[11px] text-rose-500">{majorErrors.requiredCredits}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Học phí/năm (VNĐ)
                  </label>
                  <input
                    type="number"
                    value={majorForm.tuitionPerYearVnd}
                    onChange={(e) => {
                      setMajorForm((prev) => ({ ...prev, tuitionPerYearVnd: e.target.value }));
                      setMajorTouched((prev) => ({ ...prev, tuitionPerYearVnd: true }));
                    }}
                    placeholder="28000000"
                    className="input-field py-2 text-xs"
                  />
                  {majorTouched.tuitionPerYearVnd && majorErrors.tuitionPerYearVnd && (
                    <p className="mt-1 text-[11px] text-rose-500">
                      {majorErrors.tuitionPerYearVnd}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Chỉ tiêu/năm
                  </label>
                  <input
                    type="number"
                    value={majorForm.annualQuota}
                    onChange={(e) => {
                      setMajorForm((prev) => ({ ...prev, annualQuota: e.target.value }));
                      setMajorTouched((prev) => ({ ...prev, annualQuota: true }));
                    }}
                    placeholder="350"
                    className="input-field py-2 text-xs"
                  />
                  {majorTouched.annualQuota && majorErrors.annualQuota && (
                    <p className="mt-1 text-[11px] text-rose-500">{majorErrors.annualQuota}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Mô tả chương trình
                </label>
                <textarea
                  rows={2}
                  value={majorForm.description}
                  onChange={(e) =>
                    setMajorForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Mô tả ngắn gọn định hướng đào tạo..."
                  className="input-field py-2 text-xs"
                />
              </div>

              {majorModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{majorModalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMajorModalOpen(false)}
                  className="btn-secondary py-2 text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={majorSaving || Object.keys(majorErrors).length > 0}
                  className="btn-primary py-2 text-xs"
                >
                  {majorSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingMajor ? 'Lưu thay đổi' : 'Thêm Ngành'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: THÊM / SỬA SINH VIÊN / GIẢNG VIÊN                          */}
      {/* ================================================================= */}
      {personModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPersonModalOpen(false);
          }}
        >
          <div className="surface-card w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingPerson
                  ? `Cập nhật hồ sơ ${personForm.role === 'STUDENT' ? 'Sinh viên' : 'Giảng viên'}`
                  : `Thêm ${personForm.role === 'STUDENT' ? 'Sinh viên' : 'Giảng viên'} mới`}
              </h3>
              <button
                type="button"
                onClick={() => setPersonModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSavePerson(e)} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Họ và tên *
                  </label>
                  <input
                    type="text"
                    value={personForm.fullName}
                    onChange={(e) => {
                      setPersonForm((prev) => ({ ...prev, fullName: e.target.value }));
                      setPersonTouched((prev) => ({ ...prev, fullName: true }));
                    }}
                    placeholder="Nguyễn Văn A"
                    className="input-field py-2 text-xs"
                  />
                  {personTouched.fullName && personErrors.fullName && (
                    <p className="mt-1 text-[11px] text-rose-500">{personErrors.fullName}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Email *
                  </label>
                  <input
                    type="email"
                    disabled={Boolean(editingPerson)}
                    value={personForm.email}
                    onChange={(e) => {
                      setPersonForm((prev) => ({ ...prev, email: e.target.value }));
                      setPersonTouched((prev) => ({ ...prev, email: true }));
                    }}
                    placeholder="sv.name@unimind.edu.vn"
                    className="input-field py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  {personTouched.email && personErrors.email && (
                    <p className="mt-1 text-[11px] text-rose-500">{personErrors.email}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {editingPerson ? 'Đặt lại mật khẩu (tùy chọn)' : 'Mật khẩu *'}
                  </label>
                  <input
                    type="password"
                    value={personForm.password}
                    onChange={(e) => {
                      setPersonForm((prev) => ({ ...prev, password: e.target.value }));
                      setPersonTouched((prev) => ({ ...prev, password: true }));
                    }}
                    placeholder={editingPerson ? 'Để trống nếu giữ nguyên' : 'Tối thiểu 6 ký tự'}
                    className="input-field py-2 text-xs"
                  />
                  {personTouched.password && personErrors.password && (
                    <p className="mt-1 text-[11px] text-rose-500">{personErrors.password}</p>
                  )}
                </div>

                {personForm.role === 'STUDENT' ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Mã số sinh viên (MSSV) *
                    </label>
                    <input
                      type="text"
                      value={personForm.studentCode}
                      onChange={(e) => {
                        setPersonForm((prev) => ({ ...prev, studentCode: e.target.value }));
                        setPersonTouched((prev) => ({ ...prev, studentCode: true }));
                      }}
                      placeholder="VD: SV2025001"
                      className="input-field py-2 text-xs uppercase"
                    />
                    {personTouched.studentCode && personErrors.studentCode && (
                      <p className="mt-1 text-[11px] text-rose-500">{personErrors.studentCode}</p>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Khoa công tác
                    </label>
                    <select
                      value={personForm.facultyId}
                      onChange={(e) =>
                        setPersonForm((prev) => ({ ...prev, facultyId: e.target.value }))
                      }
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
                )}
              </div>

              {personForm.role === 'STUDENT' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Khoa
                    </label>
                    <select
                      value={personForm.facultyId}
                      onChange={(e) => {
                        const nextFac = e.target.value;
                        const firstMajor = majors.find((m) => m.facultyId === nextFac)?.id ?? '';
                        setPersonForm((prev) => ({
                          ...prev,
                          facultyId: nextFac,
                          majorId: firstMajor,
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
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Ngành học
                    </label>
                    <select
                      value={personForm.majorId}
                      onChange={(e) =>
                        setPersonForm((prev) => ({ ...prev, majorId: e.target.value }))
                      }
                      className="input-field py-2 text-xs"
                    >
                      <option value="">-- Chọn Ngành --</option>
                      {filteredMajorsForPerson.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Khóa học
                    </label>
                    <input
                      type="number"
                      value={personForm.cohortYear}
                      onChange={(e) => {
                        setPersonForm((prev) => ({ ...prev, cohortYear: e.target.value }));
                        setPersonTouched((prev) => ({ ...prev, cohortYear: true }));
                      }}
                      placeholder="2025"
                      className="input-field py-2 text-xs"
                    />
                    {personTouched.cohortYear && personErrors.cohortYear && (
                      <p className="mt-1 text-[11px] text-rose-500">{personErrors.cohortYear}</p>
                    )}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={personForm.isActive}
                  onChange={(e) =>
                    setPersonForm((prev) => ({ ...prev, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Kích hoạt tài khoản ngay (Hoạt động)
              </label>

              {personModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{personModalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPersonModalOpen(false)}
                  className="btn-secondary py-2 text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={personSaving || Object.keys(personErrors).length > 0}
                  className="btn-primary py-2 text-xs"
                >
                  {personSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingPerson ? 'Lưu cập nhật' : 'Tạo hồ sơ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
