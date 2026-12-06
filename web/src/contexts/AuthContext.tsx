import * as React from "react";
import { api, type AdminUser } from "@/lib/api";

interface AuthContextValue {
  loading: boolean;
  initialized: boolean;
  authenticated: boolean;
  admin: AdminUser | null;
  refreshAuth: () => Promise<void>;
  setAuthenticatedAdmin: (admin: AdminUser) => void;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = React.useState(true);
  const [initialized, setInitialized] = React.useState(true);
  const [authenticated, setAuthenticated] = React.useState(false);
  const [admin, setAdmin] = React.useState<AdminUser | null>(null);

  const refreshAuth = React.useCallback(async () => {
    try {
      const status = await api.getAuthStatus();
      setInitialized(status.initialized);
      setAuthenticated(status.authenticated);
      setAdmin(status.admin);
    } catch {
      setAuthenticated(false);
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const setAuthenticatedAdmin = React.useCallback((nextAdmin: AdminUser) => {
    setInitialized(true);
    setAuthenticated(true);
    setAdmin(nextAdmin);
    setLoading(false);
  }, []);

  const logout = React.useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setAuthenticated(false);
      setAdmin(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loading,
        initialized,
        authenticated,
        admin,
        refreshAuth,
        setAuthenticatedAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
