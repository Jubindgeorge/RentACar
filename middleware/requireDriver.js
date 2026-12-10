const Driver = require('../Models/driverModel');

module.exports = async function requireDriver(req, res, next) {
  if (!req.session || req.session.role !== 'driver' || !req.session.driverId) {
    return res.status(401).json({ error: 'Driver sign-in required.' });
  }
  try {
    const driver = await Driver.findOne({ _id: req.session.driverId, active: true }).select('_id').lean();
    if (!driver) return res.status(403).json({ error: 'Driver account is inactive or no longer available.' });
    return next();
  } catch (error) {
    return next(error);
  }
};
