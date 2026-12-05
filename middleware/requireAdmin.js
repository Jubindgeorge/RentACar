const Admin = require('../Models/adminModel');

module.exports = async function requireAdmin(req, res, next) {
  if (!req.session || req.session.role !== 'admin' || req.session.adminAuthenticated !== true || !req.session.adminId) {
    return res.status(401).json({ error: 'Administrator sign-in required.' });
  }
  try {
    const admin = await Admin.findOne({ _id: req.session.adminId, active: true }).select('_id').lean();
    if (!admin) return res.status(403).json({ error: 'Administrator account is inactive or no longer available.' });
    return next();
  } catch (error) {
    return next(error);
  }
};
