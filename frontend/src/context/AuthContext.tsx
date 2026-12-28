import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  apiRequest,
  clearStoredAuth,
  getStoredAccessToken,
  getStoredRefreshToken,
  saveTokens,
  setAuthSyncListener,
  USER_STORAGE_KEY,
} from '../lib/api';
import type { AuthTokenResponse, AuthUser } from '../types/api';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  isInitializing: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getCachedUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => getCachedUser());
  const [isInitializing, setIsInitializing] = useState<boolean>(() =>
    Boolean(getStoredAccessToken() || getStoredRefreshToken()),
  );

  useEffect(() => {
    setAuthSyncListener((data) => {
      if (data) {
        setUser(data.user);
      } else {
        setUser(null);
      }
    });
    return () => {
      setAuthSyncListener(null);
    };
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredAccessToken();
    const refreshToken = getStoredRefreshToken();
    if (!token && !refreshToken) {
      setUser(null);
      return;
    }

    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/v1/auth/me');
      setUser(res.user);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(res.user));
    } catch {
      clearStoredAuth();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!getStoredAccessToken() && !getStoredRefreshToken()) {
        if (active) setIsInitializing(false);
        return;
      }
      await refreshUser();
      if (active) setIsInitializing(false);
    };
    void init();
    return () => {
      active = false;
    };
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const res = await apiRequest<AuthTokenResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthHeader: true,
      skipAuthRetry: true,
    });
    saveTokens(res.accessToken, res.refreshToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getStoredRefreshToken();
    try {
      if (refreshToken) {
        await apiRequest<{ message: string }>('/api/v1/auth/logout', {
          method: 'POST',
          body: { refreshToken },
          skipAuthRetry: true,
        });
      }
    } catch {
      // Ignore logout network errors so local session clears cleanly
    } finally {
      clearStoredAuth();
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isGuest: !user,
      isInitializing,
      login,
      logout,
      refreshUser,
    }),
    [user, isInitializing, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
