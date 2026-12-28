import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccount } from '../lib/format';
import { BrandLogo } from './BrandLogo';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason?: string | null;
}

export function LoginModal({ isOpen, onClose, reason }: LoginModalProps) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeDemoId, setActiveDemoId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
      setEmail('');
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
      setActiveDemoId(null);
    }
  };

  const handleDemoClick = (account: DemoAccount, autoSubmit = false) => {
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
    setActiveDemoId(account.id);

    if (autoSubmit) {
      setIsSubmitting(true);
      void login(account.email, account.password)
        .then(() => {
          onClose();
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : 'Không thể đăng nhập tài khoản demo.');
        })
        .finally(() => {
          setIsSubmitting(false);
          setActiveDemoId(null);
        });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Đăng nhập Acadex AI"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-card relative w-full max-w-lg animate-fade-in overflow-hidden border border-slate-200 dark:border-[#1E293B]">
        {/* Header gradient bar */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-6 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
          <BrandLogo />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-[#1E293B] dark:hover:text-slate-200"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {reason && (
            <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-xs font-medium text-blue-700 dark:text-blue-300">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{reason}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Email trường
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ten@unimind.edu.vn"
                  className="input-field pl-10"
                  autoComplete="email"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu..."
                  className="input-field pl-10 pr-10"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label="Hiện hoặc ẩn mật khẩu"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" disabled={isSubmitting} className="btn-primary w-full py-2.5">
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang xác thực...
                </>
              ) : (
                <>
                  <UserCheck className="h-4 w-4" />
                  Đăng nhập vào hệ thống
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Accounts */}
          <div className="border-t border-slate-200 pt-4 dark:border-[#1E293B]">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Tài khoản Demo 1 chạm
              </p>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#0B1120] dark:text-slate-400">
                MK: {DEMO_PASSWORD}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((account) => {
                const isSelected = activeDemoId === account.id;
                return (
                  <button
                    key={account.id}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleDemoClick(account, true)}
                    className={`group flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-slate-200 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/60 dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-blue-500/60 dark:hover:bg-[#1E293B]/60'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {account.label}
                      </span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${account.badgeColor}`}
                      >
                        {account.role}
                      </span>
                    </div>
                    <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {account.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-center pt-1">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium text-slate-500 underline-offset-4 transition hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100"
            >
              Tiếp tục chế độ Khách (tra cứu tuyển sinh công khai)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
