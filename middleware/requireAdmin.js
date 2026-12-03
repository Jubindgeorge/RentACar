module.exports = function requireAdmin(req, res, next) {
  if (req.session && req.session.role === 'admin' && req.session.adminAuthenticated === true) return next();
  return res.status(401).json({ error: 'Administrator sign-in required.' });
};
