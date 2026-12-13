var express = require('express');
var path = require('path');
var fs = require('fs');
var cookieParser = require('cookie-parser');
var session = require('express-session');
var MongoSessionStore = require('./middleware/mongoSessionStore');
var csrfOriginGuard = require('./middleware/csrfOriginGuard');
var crypto = require('crypto');
var mongoose = require('mongoose');
var createServiceHealthHandler = require('./middleware/serviceHealth');
var logger = require('morgan');
var Handlebars = require('handlebars');
var con = require('./config/config');
var indexRouter = require('./routes/index');
var usersRouter = require('./routes/users');
var apiRouter = require('./routes/api');
var agentsRouter = require('./routes/agents');
var driversRouter = require('./routes/drivers');
var lendersRouter = require('./routes/lenders');
var adminAccessRouter = require('./routes/adminAccess');

var app = express();
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// A random fallback is convenient locally, but it invalidates sessions on restart.
// Production must provide a stable secret through the hosting environment.
if (process.env.NODE_ENV === 'production' && process.env.VERCEL_ENV !== 'preview' && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be configured in production.');
}
app.disable('x-powered-by');
app.use(function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
  if (process.env.NODE_ENV === 'production' && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }
  next();
});
app.set('views', path.join(__dirname, 'views'));
var partialsDir = path.join(__dirname, 'views/partials');
if (fs.existsSync(partialsDir)) {
  fs.readdirSync(partialsDir).filter(name => name.endsWith('.hbs')).forEach(name => {
    const partialName = path.basename(name, '.hbs');
    Handlebars.registerPartial(partialName, fs.readFileSync(path.join(partialsDir, name), 'utf8'));
  });
}
app.engine('hbs', function(filePath, options, callback) {
  fs.readFile(filePath, 'utf8', function(error, source) {
    if (error) return callback(error);
    try {
      return callback(null, Handlebars.compile(source)(options));
    } catch (compileError) {
      return callback(compileError);
    }
  });
});
app.set('view engine', 'hbs');
app.use(logger('dev'));
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());

// Public assets and health probes must remain available during database outages.
app.use(express.static(path.join(__dirname, 'public'), { maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
app.get(['/health', '/api/health'], createServiceHealthHandler(mongoose.connection));

// Start connecting as the app instance is initialized. The request gate below
// also awaits/retries this connection before any Mongo-backed session operation.
app.locals.databaseReady = con();
app.locals.databaseReady.catch(error => {
  console.error('MongoDB startup failed:', error.message);
});

app.use(async function ensureDatabaseReady(req, res, next) {
  try {
    await con();
    next();
  } catch (error) {
    next(error);
  }
});

app.use(session({
  name: 'rentacar.sid',
  store: new MongoSessionStore({ collectionName: 'sessions' }),
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(csrfOriginGuard);

app.use('/api', apiRouter);
app.use('/api/agents', agentsRouter);
app.use('/api/drivers', driversRouter);
app.use('/api/lenders', lendersRouter);
app.use('/api/admin/access', adminAccessRouter);
app.use('/', indexRouter);
app.use('/users', usersRouter);

app.use(function(req, res, next) {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint not found.' });
  const error = new Error('Not Found');
  error.status = 404;
  next(error);
});

app.use(function(err, req, res, next) {
  const status = err.status || (err.name === 'ValidationError' || err.name === 'CastError' ? 400 : err.code === 11000 ? 409 : 500);
  if (req.path.startsWith('/api/')) {
    if (status >= 500) console.error('API request failed:', err.message);
    return res.status(status).json({
      error: err.code === 11000 ? 'A record with these details already exists.' : status >= 500 ? 'A server error occurred. Check the server logs.' : err.message,
      ...(err.name === 'ValidationError' ? { details: Object.values(err.errors).map(item => item.message) } : {})
    });
  }
  res.locals.message = status >= 500 ? 'Something went wrong.' : err.code === 11000 ? 'A record with these details already exists.' : err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};
  res.status(status).render('error');
});

module.exports = app;
