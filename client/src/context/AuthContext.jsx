import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { authService } from '../services/authService.js';
import { extractApiError, registerUnauthorizedHandler } from '../services/apiClient.js';

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const clearSession = useCallback(() => {
    setUser(null);
    setPermissions([]);
  }, []);

  const loadPermissionsSafely = useCallback(async () => {
    try {
      const data = await authService.fetchPermissions();
      setPermissions(Array.isArray(data?.permissions) ? data.permissions : []);
    } catch {
      setPermissions([]);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    setIsLoading(true);
    try {
      const currentUser = await authService.fetchCurrentUser();
      if (currentUser) {
        setUser(currentUser);
        setAuthError(null);
        await loadPermissionsSafely();
      } else {
        clearSession();
      }
      return currentUser;
    } catch (err) {
      const parsed = extractApiError(err);
      clearSession();
      // 401 on initial session restore is expected when signed out
      if (parsed.status !== 401) {
        setAuthError(parsed);
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [clearSession, loadPermissionsSafely]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    return registerUnauthorizedHandler((err) => {
      clearSession();
      setAuthError(err);
    });
  }, [clearSession]);

  const login = useCallback(
    async (credentials) => {
      setAuthError(null);
      try {
        const loggedInUser = await authService.login(credentials);
        setUser(loggedInUser);
        await loadPermissionsSafely();
        return loggedInUser;
      } catch (err) {
        const parsed = extractApiError(err);
        setAuthError(parsed);
        throw parsed;
      }
    },
    [loadPermissionsSafely]
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Clear client auth state even if server logout call fails
    } finally {
      clearSession();
      setAuthError(null);
    }
  }, [clearSession]);

  const changePassword = useCallback(async (payload) => {
    try {
      const updatedUser = await authService.changePassword(payload);
      if (updatedUser) {
        setUser(updatedUser);
      }
      return updatedUser;
    } catch (err) {
      throw extractApiError(err);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const hasPermission = useCallback(
    (permission) => permissions.includes(permission),
    [permissions]
  );

  const hasRole = useCallback(
    (...roles) => Boolean(user && roles.flat().includes(user.role)),
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      permissions,
      isAuthenticated: Boolean(user),
      isLoading,
      authError,
      login,
      logout,
      refreshUser,
      changePassword,
      clearAuthError,
      hasPermission,
      hasRole,
    }),
    [
      user,
      permissions,
      isLoading,
      authError,
      login,
      logout,
      refreshUser,
      changePassword,
      clearAuthError,
      hasPermission,
      hasRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
