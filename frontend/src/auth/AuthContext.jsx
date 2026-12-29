import { createContext, useCallback, useContext, useMemo } from 'react';
import { hasPermission } from './permissions';

const defaultAdminUser = {
  id: null,
  name: 'Super Admin',
  email: 'admin@zaykaos.local',
  role: 'ADMIN',
  roleName: 'Super Admin',
  permissions: { '*': ['*'] },
};

const AuthContext = createContext({
  user: defaultAdminUser,
  loading: false,
  authError: '',
  can: () => true,
});

export const AuthProvider = ({ children }) => {
  const can = useCallback((section, action = 'view') =>
    hasPermission(defaultAdminUser.permissions, section, action), []);

  const value = useMemo(() => ({
    user: defaultAdminUser,
    loading: false,
    authError: '',
    can,
  }), [can]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
