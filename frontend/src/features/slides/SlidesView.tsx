import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  Lock,
  LogIn,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type {
  AdminCourseMeta,
  AdminFacultyMeta,
  AdminMetadataResponse,
  ListResponse,
  StudentCourse,
} from '../../types/api';

interface SlidesViewProps {
  onAskAboutCourse: (courseCode: string, courseName: string) => void;
  onOpenLogin: (reason?: string) => void;
}

export function SlidesView({ onAskAboutCourse, onOpenLogin }: SlidesViewProps) {
  const { user } = useAuth();
  const [studentCourses, setStudentCourses] = useState<StudentCourse[]>([]);
  const [adminCourses, setAdminCourses] = useState<AdminCourseMeta[]>([]);
  const [faculties, setFaculties] = useState<AdminFacultyMeta[]>([]);
  const [onlyMyCourses, setOnlyMyCourses] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    if (user.role === 'STUDENT') {
      void apiRequest<ListResponse<StudentCourse>>('/api/v1/students/me/courses')
        .then((res) => {
          if (!cancelled) setStudentCourses(res.data);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Không thể tải danh sách môn học.');
          }
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    } else {
      void apiRequest<AdminMetadataResponse>('/api/v1/admin/metadata')
        .then((res) => {
          if (!cancelled) {
            setAdminCourses(res.courses);
            setFaculties(res.faculties);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Không thể tải danh sách học phần.');
          }
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="surface-card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Slide bài giảng được bảo vệ RBAC
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Mỗi sinh viên chỉ xem và hỏi đáp trên học liệu của các học phần mình đã đăng ký.
            Đăng nhập bằng tài khoản sinh viên hoặc giảng viên để truy cập.
          </p>
          <button
            type="button"
            onClick={() => onOpenLogin('Đăng nhập để truy cập slide bài giảng theo quyền học phần.')}
            className="btn-primary mt-5"
          >
            <LogIn className="h-4 w-4" />
            Đăng nhập ngay
          </button>
        </div>
      </div>
    );
  }

  const facultyNameById = new Map(faculties.map((f) => [f.id, f]));
  const visibleAdminCourses =
    user.role === 'LECTURER' && onlyMyCourses
      ? adminCourses.filter((c) => c.lecturerId === user.id)
      : adminCourses;

  return (
    <div className="h-full overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {user.role === 'STUDENT' ? 'Học phần đã đăng ký' : 'Danh mục học phần & Slide'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Chọn một môn học để mở trợ lý Acadex AI với bộ lọc ngữ cảnh{' '}
              <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[11px] dark:bg-[#1E293B]">
                courseCode
              </code>
              .
            </p>
          </div>

          {user.role === 'LECTURER' && (
            <button
              type="button"
              onClick={() => setOnlyMyCourses((prev) => !prev)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                onlyMyCourses
                  ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-[#1E293B] dark:bg-[#131C31] dark:text-slate-300'
              }`}
            >
              {onlyMyCourses ? 'Đang lọc: Môn tôi phụ trách' : 'Hiển thị tất cả môn trong hệ thống'}
            </button>
          )}
        </div>

        {user.role === 'STUDENT' && (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/25 bg-blue-500/10 px-4 py-3 text-xs leading-relaxed text-blue-800 dark:text-blue-200">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <p>
              Chỉ hiển thị các học phần bạn đã được xếp lớp (bảo mật{' '}
              <strong className="font-semibold">SQL-RBAC</strong>). Nếu môn học mới thêm chưa xuất
              hiện ở đây hoặc AI chưa truy xuất được slide môn đó, Quản trị viên cần thêm tài khoản
              sinh viên vào lớp tại{' '}
              <strong className="font-semibold">
                Đào tạo &amp; Học phần → Môn học &amp; Xếp lớp → Xếp sinh viên
              </strong>
              .
            </p>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
            Đang tải danh sách học phần...
          </div>
        ) : user.role === 'STUDENT' ? (
          studentCourses.length === 0 ? (
            <div className="surface-card p-10 text-center text-sm text-slate-500">
              Bạn chưa đăng ký học phần nào.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {studentCourses.map((course) => {
                const isCompleted = course.status === 'COMPLETED';
                return (
                  <div
                    key={course.enrollmentId}
                    className="surface-card-hover flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-lg border border-blue-500/25 bg-blue-500/10 px-2.5 py-1 font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                          {course.courseCode}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                            isCompleted
                              ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isCompleted ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {isCompleted ? 'Đã hoàn thành' : 'Đang học'}
                        </span>
                      </div>

                      <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                        {course.courseName}
                      </h3>

                      <div className="mt-3 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <p className="flex items-center gap-2">
                          <Building2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          <span>{course.facultyName}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <User className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          <span>{course.lecturerName ?? 'Đang phân công'}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <GraduationCap className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          <span>
                            {course.credits} tín chỉ • Học kỳ {course.semester}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onAskAboutCourse(course.courseCode, course.courseName)}
                      className="btn-primary mt-5 w-full py-2 text-xs"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Hỏi AI về môn này
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleAdminCourses.map((course) => {
              const fac = facultyNameById.get(course.facultyId);
              const isMine = course.lecturerId === user.id;
              return (
                <div key={course.id} className="surface-card-hover flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg border border-blue-500/25 bg-blue-500/10 px-2.5 py-1 font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                        {course.code}
                      </span>
                      {isMine ? (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Phụ trách
                        </span>
                      ) : fac ? (
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                          {fac.code}
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                      {course.name}
                    </h3>
                    <p className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <BookOpen className="h-3.5 w-3.5 shrink-0" />
                      <span>{fac?.name ?? 'Học phần trường'}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onAskAboutCourse(course.code, course.name)}
                    className="btn-primary mt-5 w-full py-2 text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Hỏi AI về môn này
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
