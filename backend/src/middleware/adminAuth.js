export const defaultAdminUser = {
  id: null,
  email: 'admin@zaykaos.local',
  name: 'Super Admin',
  role: 'ADMIN',
  roleName: 'Super Admin',
  permissions: { '*': ['*'] },
};

export const attachDefaultAdmin = (req, res, next) => {
  req.authUser = { ...defaultAdminUser };
  return next();
};
