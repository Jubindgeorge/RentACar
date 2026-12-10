const Agent = require('../Models/agentModel');

module.exports = async function requireAgent(req, res, next) {
  if (!req.session || req.session.role !== 'agent' || !req.session.agentId) {
    return res.status(401).json({ error: 'Agent sign-in required.' });
  }
  try {
    const agent = await Agent.findOne({ _id: req.session.agentId, active: true }).select('_id').lean();
    if (!agent) return res.status(403).json({ error: 'Agent account is inactive or no longer available.' });
    return next();
  } catch (error) {
    return next(error);
  }
};
