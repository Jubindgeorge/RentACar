module.exports = function requireAgent(req, res, next) {
  if (req.session && req.session.role === 'agent' && req.session.agentId) return next();
  return res.status(401).json({ error: 'Agent sign-in required.' });
};
