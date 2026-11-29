module.exports = function requireDriver(req, res, next) {
  if (req.session && req.session.role === 'driver' && req.session.driverId) return next();
  return res.status(401).json({ error: 'Driver sign-in required.' });
};
