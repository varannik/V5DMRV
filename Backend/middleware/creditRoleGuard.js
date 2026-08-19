const CREDIT_WRITE_ROLES = ['SuperAdmin', 'TenantAdmin', 'ProjectManager'];

function collectRoles(req) {
  const fromToken = Array.isArray(req.roles) ? req.roles : req.roles ? [req.roles] : [];
  const merged = [...fromToken];
  if (req.dbRole) merged.push(req.dbRole);
  return merged.filter(Boolean);
}

export default function creditRoleGuard(req, res, next) {
  const roles = collectRoles(req);
  if (!roles.some((role) => CREDIT_WRITE_ROLES.includes(role))) {
    return res.status(403).json({
      success: false,
      message: 'Insufficient permissions for credit transactions',
      code: 'CREDIT_FORBIDDEN',
    });
  }
  next();
}
