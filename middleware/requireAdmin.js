const Admin = require('../Models/adminModel');

function requiredPermission(req) {
  const method = req.method.toUpperCase();
  const path = req.baseUrl + req.path;
  if (path.startsWith('/api/admin/access/')) return 'access.manage';
  if (path === '/api/admin/cars') return method === 'GET' ? 'cars.view' : method === 'POST' ? 'cars.create' : 'cars.edit';
  if (path.startsWith('/api/admin/cars/')) return method === 'DELETE' ? 'cars.delete' : 'cars.edit';
  if (path === '/api/admin/bookings') return 'bookings.view';
  if (path.startsWith('/api/admin/bookings/')) return path.includes('/payments') ? 'payments.manage' : 'bookings.manage';
  if (path === '/api/admin/payments') return 'payments.view';
  if (path.startsWith('/api/admin/payments/')) return 'payments.manage';
  if (path === '/api/admin/users') return 'customers.view';
  if (path === '/api/admin/login-activity') return 'reports.view';
  if (path.startsWith('/api/admin/rental-plans/')) return 'pricing.manage';
  if (path === '/api/admin/taxi-rides') return 'taxi.view';
  if (path.startsWith('/api/admin/taxi-rides/')) return 'taxi.manage';
  if (path === '/api/admin/location-sharing') return 'locations.view';
  return 'dashboard.view';
}

module.exports = async function requireAdmin(req, res, next) {
  if (!req.session || req.session.role !== 'admin' || req.session.adminAuthenticated !== true || !req.session.adminId) {
    return res.status(401).json({ error: 'Administrator sign-in required.' });
  }
  try {
    const admin = await Admin.findOne({ _id: req.session.adminId, active: true }).select('_id superAdmin roleId').populate('roleId', 'permissions active').lean();
    if (!admin) return res.status(403).json({ error: 'Administrator account is inactive or no longer available.' });
    const isOwner = admin.superAdmin === true || !admin.roleId;
    const permission = requiredPermission(req);
    if (!isOwner && (!admin.roleId.active || !admin.roleId.permissions.includes(permission))) {
      return res.status(403).json({ error: 'Your staff role does not allow this action.', requiredPermission: permission });
    }
    req.admin = admin;
    return next();
  } catch (error) {
    return next(error);
  }
};
