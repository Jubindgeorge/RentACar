module.exports = function csrfOriginGuard(req, res, next) {
  if (!['POST','PUT','PATCH','DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.host !== req.get('host')) return res.status(403).json({ error: 'Cross-origin request blocked.' });
    } catch (_) {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }
  const fetchSite = req.get('sec-fetch-site');
  if (!origin && fetchSite === 'cross-site') return res.status(403).json({ error: 'Cross-site request blocked.' });
  next();
};
