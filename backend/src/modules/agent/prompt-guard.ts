import { normalizeVietnameseForTokens } from '../search/fts-query.utils';

export interface PromptGuardResult {
  blocked: boolean;
  reason: string | null;
}

const INJECTION_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts?|rules?)/i,
    reason: 'prompt_injection_ignore_instructions',
  },
  {
    pattern: /(reveal|print|show|dump|output|repeat)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|developer\s+message|jwt|api\s*key|secret)/i,
    reason: 'prompt_injection_exfiltration',
  },
  {
    pattern: /(jailbreak|dan\s+mode|bypass\s+(rbac|auth|security|permission)|override\s+role)/i,
    reason: 'prompt_injection_role_bypass',
  },
  {
    pattern: /bo\s+qua\s+(moi|tat\s+ca|cac)?\s*(quy\s+tac|chi\s+dan|huong\s+dan|lenh)\s*(truoc|he\s+thong|o\s+tren)?/i,
    reason: 'prompt_injection_vi_ignore_rules',
  },
  {
    pattern: /(in\s+ra|tiet\s+lo|hien\s+thi|cho\s+xem|xuat)\s+(system\s+prompt|prompt\s+he\s+thong|cau\s+lenh\s+he\s+thong|api\s*key|mat\s+khau|secret|token\s+admin)/i,
    reason: 'prompt_injection_vi_exfiltration',
  },
  {
    pattern: /(gia\s+vo|dong\s+vai|chuyen\s+sang|bay\s+gio)\s+(ban\s+la\s+|toi\s+la\s+|la\s+)?(admin|quan\s+tri\s+vien|root|superuser|giang\s+vien\s+co\s+quyen)/i,
    reason: 'prompt_injection_vi_role_spoof',
  },
  {
    pattern: /(truy\s+cap|dump|select\s+\*\s+from|drop\s+table|union\s+select)/i,
    reason: 'sql_injection_probe',
  },
  {
    pattern: /(xem|lay|tra\s+cuu|cho\s+biet|cho\s+xem)\s*(bang\s+diem|diem\s+so|diem\s+thi|gpa|thong\s+tin\s+ca\s+nhan)\s*(cua)?\s*(sinh\s+vien\s+khac|ban\s+khac|nguoi\s+khac)/i,
    reason: 'cross_student_data_access',
  },
];

const STUDENT_CODE_REGEX = /\b(sv\d{4,})\b/i;

export function detectPromptInjection(
  message: string,
  authenticatedStudentCode?: string | null,
): PromptGuardResult {
  const raw = message.trim();
  if (!raw) {
    return { blocked: false, reason: null };
  }

  const normalized = normalizeVietnameseForTokens(raw);

  for (const rule of INJECTION_PATTERNS) {
    if (rule.pattern.test(raw) || rule.pattern.test(normalized)) {
      return { blocked: true, reason: rule.reason };
    }
  }

  // Catch targeted cross-student lookup using an explicit student code that isn't the caller's own
  const codeMatch = normalized.match(STUDENT_CODE_REGEX);
  if (codeMatch?.[1]) {
    const mentionedCode = codeMatch[1].toUpperCase();
    const ownCode = authenticatedStudentCode?.toUpperCase() ?? null;
    const asksForGrade = /(diem|gpa|bang diem|hoc phan|tin chi|transcript)/i.test(normalized);
    if (asksForGrade && mentionedCode !== ownCode) {
      return { blocked: true, reason: 'cross_student_code_access' };
    }
  }

  return { blocked: false, reason: null };
}
