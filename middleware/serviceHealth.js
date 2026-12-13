module.exports = function createServiceHealthHandler(connection) {
  return function serviceHealth(req, res) {
    const state = connection.readyState;
    const connected = state === 1;
    res.set('Cache-Control', 'no-store');
    res.status(connected ? 200 : 503).json({
      ok: connected,
      database: ['disconnected', 'connected', 'connecting', 'disconnecting'][state] || 'unknown',
      service: 'DriveGo API'
    });
  };
};
