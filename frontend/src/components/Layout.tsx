import { useState, type ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  Database,
  GraduationCap,
  History,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { formatRelativeTime, getInitials, ROLE_LABELS } from '../lib/format';
import type { ChatSession, NavTab } from '../types/api';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  id: NavTab;
  label: string;
  shortLabel: string;
  breadcrumb: string;
  icon: typeof Sparkles;
  staffOnly?: boolean;
  adminOnly?: boolean;
  studentOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'chat',
    label: 'Trợ lý Acadex AI',
    shortLabel: 'Trợ lý AI',
    breadcrumb: 'Trợ lý AI & Trích dẫn',
    icon: Sparkles,
  },
  {
    id: 'admissions',
    label: 'Tra cứu tuyển sinh',
    shortLabel: 'Tuyển sinh',
    breadcrumb: 'Phân tích Tuyển sinh',
    icon: TrendingUp,
  },
  {
    id: 'slides',
    label: 'Slide bài giảng',
    shortLabel: 'Slide môn học',
    breadcrumb: 'Học liệu & Slide',
    icon: BookOpen,
    studentOnly: true,
  },
  {
    id: 'documents',
    label: 'Kho tri thức (RAG)',
    shortLabel: 'Kho tri thức',
    breadcrumb: 'Quản trị Tài liệu & BullMQ',
    icon: Database,
    staffOnly: true,
  },
  {
    id: 'academics-admin',
    label: 'Đào tạo & Học phần',
    shortLabel: 'Đào tạo',
    breadcrumb: 'Quản lý Khoa, Ngành, Môn học & Sinh viên',
    icon: GraduationCap,
    staffOnly: true,
  },
  {
    id: 'users-rbac',
    label: 'Tài khoản & Phân quyền',
    shortLabel: 'Phân quyền',
    breadcrumb: 'Tài khoản & Ma trận RBAC',
    icon: Shield,
    staffOnly: true,
    adminOnly: true,
  },
  {
    id: 'analytics',
    label: 'Hiệu năng & Đánh giá',
    shortLabel: 'Thống kê',
    breadcrumb: 'Telemetry & Benchmark',
    icon: Activity,
    staffOnly: true,
  },
];

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenLogin: (reason?: string) => void;
  children: ReactNode;
}

export function Layout({
  activeTab,
  onSelectTab,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onOpenLogin,
  children,
}: LayoutProps) {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);

  const isStaff = user?.role === 'ADMIN' || user?.role === 'LECTURER';
  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  const handleNavClick = (id: NavTab) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  const renderSessionList = (onPickClose?: () => void) => (
    <div className="flex-1 space-y-1 overflow-y-auto pb-3 pr-1">
      {!user ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-center dark:border-[#1E293B] dark:bg-[#0B1120]/60">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Đăng nhập để lưu & đồng bộ lịch sử trò chuyện.
          </p>
        </div>
      ) : sessions.length === 0 ? (
        <div className="px-2.5 py-3 text-xs text-slate-400 dark:text-slate-500">
          Chưa có hội thoại nào.
        </div>
      ) : (
        sessions.map((session) => {
          const selected = activeSessionId === session.id && activeTab === 'chat';
          return (
            <div
              key={session.id}
              className={`group flex items-center gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                selected
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1E293B]/60 dark:hover:text-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectSession(session.id);
                  onPickClose?.();
                }}
                className="flex min-w-0 flex-1 items-start gap-2 text-left"
              >
                <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{session.title}</p>
                  <p className="text-[10px] opacity-65">
                    {formatRelativeTime(session.updatedAt)}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSession(session.id);
                }}
                className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                title="Xóa hội thoại"
                aria-label="Xóa hội thoại"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })
      )}
    </div>
  );

  // =========================================================================
  // END-USER LAYOUT (GUEST & STUDENT): Clean Top Nav, NO left sidebar!
  // =========================================================================
  if (!isStaff) {
    const endUserNavItems = NAV_ITEMS.filter((item) => {
      if (item.staffOnly) return false;
      if (item.studentOnly && user?.role !== 'STUDENT') return false;
      return true;
    });

    return (
      <div className="flex h-screen flex-col overflow-hidden bg-[#F1F5F9] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
        <header className="flex h-15 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md lg:px-6 dark:border-[#1E293B] dark:bg-[#0F172A]/95">
          {/* Left: Brand */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 md:hidden dark:text-slate-400 dark:hover:bg-[#1E293B] dark:hover:text-white"
              aria-label="Mở menu điều hướng"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('chat')}
              className="flex items-center gap-2.5 text-left focus:outline-none"
            >
              <BrandLogo compact />
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  Acadex
                </span>
                <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-blue-600 dark:text-blue-400">
                  AI
                </span>
              </div>
            </button>
          </div>

          {/* Center: Horizontal Navigation Pills */}
          <nav className="hidden items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 md:flex dark:border-[#1E293B] dark:bg-[#0B1120]/80">
            {endUserNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-glow-blue'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B]/70 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Actions, History Drawer, Theme & Profile */}
          <div className="flex items-center gap-2">
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onNewChat();
                    setHistoryDrawerOpen(false);
                  }}
                  className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-blue-400 hover:text-blue-600 sm:inline-flex dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:text-blue-300"
                  title="Cuộc trò chuyện mới"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Mới</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition hover:border-blue-400 hover:text-blue-600 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:text-blue-300"
                  title="Lịch sử hội thoại"
                >
                  <History className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">Lịch sử</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#334155] dark:hover:text-white"
              title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-2.5 sm:flex dark:border-[#1E293B] dark:bg-[#131C31]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-[10px] font-bold text-white">
                    {getInitials(user.fullName)}
                  </span>
                  <span className="max-w-[120px] truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {user.fullName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-[#1E293B] dark:bg-[#131C31] dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                  title="Đăng xuất"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Thoát</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenLogin()}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-semibold text-white shadow-glow-blue transition hover:bg-blue-500"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Đăng nhập</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Nav Dropdown */}
        {mobileOpen && (
          <nav className="border-b border-slate-200 bg-white px-4 py-2 md:hidden dark:border-[#1E293B] dark:bg-[#0F172A]">
            <div className="flex flex-col gap-1">
              {endUserNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {/* Slide-over History Drawer (for logged-in STUDENT) */}
        {historyDrawerOpen && (
          <div className="fixed inset-0 z-40 flex justify-end">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setHistoryDrawerOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-l border-slate-200 bg-white p-4 shadow-2xl dark:border-[#1E293B] dark:bg-[#0F172A]">
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#1E293B]">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-blue-500" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Lịch sử hội thoại
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B]"
                  aria-label="Đóng lịch sử"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onNewChat();
                  setHistoryDrawerOpen(false);
                }}
                className="btn-primary mb-3 w-full justify-center py-2 text-xs"
              >
                <Plus className="h-4 w-4" />
                Cuộc trò chuyện mới
              </button>
              {renderSessionList(() => setHistoryDrawerOpen(false))}
            </aside>
          </div>
        )}

        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>
    );
  }

  // =========================================================================
  // STAFF LAYOUT (LECTURER & ADMIN): Full Management Sidebar
  // =========================================================================
  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#0F172A]">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1E293B]">
        <button
          type="button"
          onClick={() => handleNavClick('chat')}
          className="text-left focus:outline-none"
        >
          <BrandLogo />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden dark:hover:bg-[#1E293B] dark:hover:text-slate-200"
          aria-label="Đóng menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="space-y-1 px-3 py-4">
        <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Quản trị & Điều hướng
        </p>
        {NAV_ITEMS.filter(
          (item) =>
            (!item.studentOnly || item.id === 'slides') &&
            (!item.adminOnly || user.role === 'ADMIN'),
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                active
                  ? 'bg-[#2563EB] text-white shadow-glow-blue'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B]/70 dark:hover:text-white'
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active
                      ? 'text-white'
                      : 'text-slate-400 group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {active ? (
                <span className="h-2 w-2 shrink-0 rounded-full bg-cyan-300 shadow-glow-cyan" />
              ) : item.adminOnly ? (
                <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[9.5px] font-bold tracking-wider text-purple-600 dark:text-purple-300">
                  AD
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="flex min-h-0 flex-1 flex-col border-t border-slate-200 px-3 pt-4 dark:border-[#1E293B]">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
            Lịch sử hội thoại
          </span>
          <button
            type="button"
            onClick={() => {
              onNewChat();
              setMobileOpen(false);
            }}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10"
            title="Tạo hội thoại mới"
          >
            <Plus className="h-3.5 w-3.5" />
            Mới
          </button>
        </div>

        {renderSessionList(() => setMobileOpen(false))}
      </div>

      <div className="border-t border-slate-200 p-3 dark:border-[#1E293B]">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1E293B] dark:bg-[#0B1120]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-bold text-white">
              {user ? getInitials(user.fullName) : <User className="h-4 w-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {user?.fullName}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user ? [ROLE_LABELS[user.role], user.faculty?.code].filter(Boolean).join(' • ') : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-[#1E293B] dark:bg-[#131C31] dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#F1F5F9] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-[#1E293B]">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw] border-r border-slate-200 shadow-2xl dark:border-[#1E293B]">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md lg:px-6 dark:border-[#1E293B] dark:bg-[#0F172A]/90">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-slate-400 dark:hover:bg-[#1E293B] dark:hover:text-white"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden font-semibold text-slate-400 sm:inline dark:text-slate-500">
                Acadex AI
              </span>
              <span className="hidden text-slate-300 sm:inline dark:text-slate-600">/</span>
              <h1 className="truncate font-semibold text-slate-900 dark:text-white">
                {currentNav.breadcrumb}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 md:inline-flex dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Sẵn sàng
            </span>
            <span className="hidden items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-xs font-medium text-blue-700 sm:inline-flex dark:text-blue-400">
              <Sparkles className="h-3 w-3" />
              Gemini • Hybrid RAG
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#334155] dark:hover:text-white"
              title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-[#334155] dark:bg-[#131C31] dark:text-slate-200">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
              {user.role}
            </span>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
