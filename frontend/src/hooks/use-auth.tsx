import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  apiRequest,
  refreshSession,
  setAccessToken,
  setAuthFailureHandler,
} from "@/lib/api-client";
import { authApi } from "@/services/auth";
import type {
  AcceptInvitationPayload,
  ChangePasswordPayload,
  CurrentUser,
  LoginPayload,
  SetupPayload,
  TokenResponse,
} from "@/types/api";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: CurrentUser | null;
  status: AuthStatus;
  login: (payload: LoginPayload) => Promise<void>;
  setup: (payload: SetupPayload) => Promise<void>;
  acceptInvitation: (payload: AcceptInvitationPayload) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (payload: ChangePasswordPayload) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus("unauthenticated");
    queryClient.clear();
  }, [queryClient]);

  const applySession = useCallback((data: TokenResponse) => {
    setAccessToken(data.access_token);
    setUser(data.user);
    setStatus("authenticated");
  }, []);

  useEffect(() => {
    setAuthFailureHandler(clearAuth);
    let cancelled = false;

    const restoreSession = async () => {
      try {
        const token = await refreshSession();
        if (!token) {
          if (!cancelled) setStatus("unauthenticated");
          return;
        }
        const me = await apiRequest<CurrentUser>("/auth/me");
        if (!cancelled) {
          setUser(me);
          setStatus("authenticated");
        }
      } catch {
        if (!cancelled) clearAuth();
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
      setAuthFailureHandler(null);
    };
  }, [clearAuth]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const data = await authApi.login(payload);
      applySession(data);
    },
    [applySession],
  );

  const setup = useCallback(
    async (payload: SetupPayload) => {
      const data = await authApi.setup(payload);
      applySession(data);
    },
    [applySession],
  );

  const acceptInvitation = useCallback(
    async (payload: AcceptInvitationPayload) => {
      const data = await authApi.acceptInvitation(payload);
      applySession(data);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // The local session is cleared even if revocation fails.
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const changePassword = useCallback(async (payload: ChangePasswordPayload) => {
    await authApi.changePassword(payload);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await authApi.me();
    setUser(me);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      setup,
      acceptInvitation,
      logout,
      changePassword,
      refreshUser,
    }),
    [
      user,
      status,
      login,
      setup,
      acceptInvitation,
      logout,
      changePassword,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
