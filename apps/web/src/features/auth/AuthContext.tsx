import type { AuthSessionData, LoginRequest, RegisterRequest, UserPublic } from "@apm/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, type ReactNode } from "react";
import { ApiError, apiFetch } from "../../lib/apiClient";
import { queryKeys } from "../../lib/queryKeys";

interface AuthContextValue {
  user: UserPublic | null;
  isLoading: boolean;
  login: (input: LoginRequest) => Promise<UserPublic>;
  register: (input: RegisterRequest) => Promise<UserPublic>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchMe(): Promise<UserPublic | null> {
  try {
    const data = await apiFetch<{ user: UserPublic }>("/auth/me");
    return data.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: queryKeys.auth.me,
    queryFn: fetchMe,
    retry: false,
  });

  const login = useCallback(
    async (input: LoginRequest) => {
      const data = await apiFetch<AuthSessionData>("/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      });
      queryClient.setQueryData(queryKeys.auth.me, data.user);
      return data.user;
    },
    [queryClient],
  );

  const register = useCallback(
    async (input: RegisterRequest) => {
      const data = await apiFetch<AuthSessionData>("/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      });
      queryClient.setQueryData(queryKeys.auth.me, data.user);
      return data.user;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch<{ loggedOut: boolean }>("/auth/logout", {
        method: "POST",
      });
    } finally {
      queryClient.setQueryData(queryKeys.auth.me, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user: meQuery.data ?? null,
        isLoading: meQuery.isLoading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
