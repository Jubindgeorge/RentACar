const Lender = require('../Models/lenderModel');

module.exports = async function requireLender(req, res, next) {
  if (!req.session || req.session.role !== 'lender' || !req.session.lenderId) {
    return res.status(401).json({ error: 'Car lender sign-in required.' });
  }
  try {
    const lender = await Lender.findOne({ _id: req.session.lenderId, active: true }).select('_id verificationStatus').lean();
    if (!lender) return res.status(403).json({ error: 'Lender account is inactive or no longer available.' });
    req.lender = lender;
    return next();
  } catch (error) {
    return next(error);
  }
};
