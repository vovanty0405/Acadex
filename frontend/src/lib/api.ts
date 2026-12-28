import type { AuthTokenResponse } from '../types/api';
import { isRecord } from './format';

export const TOKEN_STORAGE_KEY = 'acadex_access_token';
export const REFRESH_STORAGE_KEY = 'acadex_refresh_token';
export const USER_STORAGE_KEY = 'acadex_user';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredAccessToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveTokens(accessToken: string, refreshToken: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
    localStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredAuth(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(REFRESH_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

type AuthEventListener = (data: AuthTokenResponse | null) => void;
let authListener: AuthEventListener | null = null;

export function setAuthSyncListener(listener: AuthEventListener | null): void {
  authListener = listener;
}

export async function parseErrorResponse(res: Response): Promise<ApiError> {
  const text = await res.text().catch(() => '');
  let message = `Yêu cầu thất bại (HTTP ${res.status})`;
  let code = `HTTP_${res.status}`;
  let details: unknown;

  if (text) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (isRecord(parsed)) {
        if (typeof parsed.message === 'string' && parsed.message.trim()) {
          message = parsed.message;
        } else if (isRecord(parsed.error) && typeof parsed.error.message === 'string') {
          message = parsed.error.message;
        } else if (typeof parsed.error === 'string' && parsed.error.trim()) {
          message = parsed.error;
        }

        if (typeof parsed.code === 'string') {
          code = parsed.code;
        } else if (isRecord(parsed.error) && typeof parsed.error.code === 'string') {
          code = parsed.error.code;
        }

        details = parsed.details;
      }
    } catch {
      if (text.length < 220) {
        message = text;
      }
    }
  }

  return new ApiError(message, res.status, code, details);
}

let refreshInFlight: Promise<string | null> | null = null;

export async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  refreshInFlight = (async () => {
    try {
      const res = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) {
        clearStoredAuth();
        authListener?.(null);
        return null;
      }

      const data = (await res.json()) as AuthTokenResponse;
      saveTokens(data.accessToken, data.refreshToken);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
      authListener?.(data);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export function isTokenExpiringSoon(token: string, skewSeconds = 60): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const decoded: unknown = JSON.parse(atob(padded));
    if (!isRecord(decoded) || typeof decoded.exp !== 'number') return true;
    return decoded.exp * 1000 <= Date.now() + skewSeconds * 1000;
  } catch {
    return true;
  }
}

export async function getFreshAccessToken(): Promise<string | null> {
  const token = getStoredAccessToken();
  if (!token) return null;
  if (isTokenExpiringSoon(token) && getStoredRefreshToken()) {
    const refreshed = await tryRefreshAccessToken();
    return refreshed ?? token;
  }
  return token;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
  skipAuthRetry?: boolean;
  skipAuthHeader?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    formData,
    signal,
    skipAuthRetry = false,
    skipAuthHeader = false,
  } = options;

  const buildHeaders = (token: string | null): Headers => {
    const headers = new Headers();
    if (!formData && body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    if (!skipAuthHeader && token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  // Proactively refresh expiring access token BEFORE uploading large FormData payloads
  const token =
    !skipAuthHeader && !path.includes('/auth/login') && !path.includes('/auth/refresh')
      ? await getFreshAccessToken()
      : getStoredAccessToken();
  const payload = formData ?? (body !== undefined ? JSON.stringify(body) : undefined);

  const safeFetch = async (bearer: string | null): Promise<Response> => {
    try {
      return await fetch(path, {
        method,
        headers: buildHeaders(bearer),
        body: payload,
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      throw new ApiError(
        'Không thể kết nối máy chủ hoặc tệp vượt giới hạn dung lượng (tối đa 50MB). Vui lòng thử lại.',
        0,
        'NETWORK_ERROR',
      );
    }
  };

  let response = await safeFetch(token);

  if (
    response.status === 401 &&
    !skipAuthRetry &&
    !path.includes('/auth/login') &&
    !path.includes('/auth/refresh') &&
    getStoredRefreshToken()
  ) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      response = await safeFetch(newToken);
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}
