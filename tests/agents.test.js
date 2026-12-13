const test = require('node:test');
const assert = require('node:assert/strict');
const Agent = require('../Models/agentModel');
const Booking = require('../Models/bookingModel');
const Commission = require('../Models/commissionModel');
const agents = require('../routes/agents');
const api = require('../routes/api');

test('agent records have unique IDs and bounded commission configuration', () => {
  assert.equal(Agent.schema.path('agentId').options.unique, true);
  assert.deepEqual(Agent.schema.path('commissionType').enumValues, ['percentage','fixed']);
  assert.equal(Agent.schema.path('commissionValue').options.min, 0);
});

test('bookings can be attributed to an agent and a customer account', () => {
  assert.ok(Booking.schema.path('agent'));
  assert.ok(Booking.schema.path('customerUser'));
  assert.equal(Booking.schema.path('customerClaimTokenHash').options.select, false);
  assert.ok(Booking.schema.path('customerClaimedAt'));
  assert.deepEqual(Booking.schema.path('rentalPlan').enumValues, ['daily','weekly','monthly']);
});

test('commission ledger is unique per booking and has controlled payout states', () => {
  assert.equal(Commission.schema.path('booking').options.unique, true);
  assert.deepEqual(Commission.schema.path('status').enumValues, ['pending','approved','paid','reversed']);
});

test('agent API exposes login, agent dashboard, and admin commission controls', () => {
  const paths = agents.stack.filter(x=>x.route).map(x=>x.route.path);
  assert.ok(paths.includes('/login'));
  assert.ok(paths.includes('/me'));
  assert.ok(paths.includes('/admin/commissions'));
  assert.ok(paths.includes('/admin/commissions/:id/status'));
});

test('admin booking status endpoint remains present for completion-triggered commission creation', () => {
  const route=api.stack.find(x=>x.route&&x.route.path==='/admin/bookings/:id/status');
  assert.ok(route);
});
test('rental booking status changes follow a forward-only lifecycle and completion is transactional', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  assert.match(source, /pending: \['confirmed', 'cancelled'\]/);
  assert.match(source, /confirmed: \['active', 'cancelled'\]/);
  assert.match(source, /active: \['completed', 'cancelled'\]/);
  assert.match(source, /completed: \[\]/);
  assert.match(source, /cancelled: \[\]/);
  assert.match(source, /withTransaction\(async \(\) =>/);
  assert.match(source, /Commission\.create\(\[\{/);
  assert.match(source, /INVALID_BOOKING_TRANSITION/);
});

test('reservation helper uses a transaction and serializes writes on the vehicle record', () => {
  const helper = require('../services/createBookingWithoutOverlap').toString();
  assert.match(helper, /withTransaction/);
  assert.match(helper, /\$inc: \{ bookingVersion: 1 \}/);
  assert.match(helper, /BOOKING_CONFLICT/);
});

test('session store is backed by MongoDB with expiry cleanup', () => {
  const MongoSessionStore = require('../middleware/mongoSessionStore');
  const store = new MongoSessionStore();
  assert.equal(typeof store.get, 'function');
  assert.equal(typeof store.set, 'function');
  assert.equal(typeof store.destroy, 'function');
  assert.equal(typeof store.touch, 'function');
  assert.match(MongoSessionStore.toString(), /createIndex/);
});

test('payment ledger captures method, amount, currency and controlled status', () => {
  const Payment = require('../Models/paymentModel');
  assert.equal(Payment.schema.path('amount').options.min, 0.01);
  assert.deepEqual(Payment.schema.path('method').enumValues, ['cash','card','bank_transfer','online']);
  assert.deepEqual(Payment.schema.path('status').enumValues, ['completed','partially_refunded','refunded']);
  assert.equal(Payment.schema.path('amountRefunded').options.min, 0);
  const refundRoute = api.stack.find(x=>x.route&&x.route.path==='/admin/payments/:id/refund');
  assert.ok(refundRoute);
});

test('administrator, taxi and rental plan schemas enforce controlled values', () => {
  const Admin = require('../Models/adminModel');
  const TaxiRide = require('../Models/taxiRideModel');
  const RentalPlan = require('../Models/rentalPlanModel');
  assert.equal(Admin.schema.path('singletonKey'), undefined);
  assert.equal(Admin.schema.path('superAdmin').options.default, false);
  assert.equal(Admin.schema.path('roleId').options.ref, 'StaffRole');
  assert.deepEqual(TaxiRide.schema.path('status').enumValues, ['requested','confirmed','driver_assigned','on_trip','completed','cancelled']);
  assert.deepEqual(RentalPlan.schema.path('code').enumValues, ['daily','weekly','monthly']);
});

test('commission changes have an immutable audit-event model', () => {
  const Event = require('../Models/commissionEventModel');
  assert.ok(Event.schema.path('commission'));
  assert.ok(Event.schema.path('fromStatus'));
  assert.ok(Event.schema.path('toStatus'));
});

test('API includes admin authentication, payments, taxi and rental plans', () => {
  const paths = api.stack.filter(x=>x.route).map(x=>x.route.path);
  for (const path of ['/admin/auth/bootstrap','/admin/auth/login','/admin/auth/me','/admin/auth/logout','/admin/payments','/admin/payments/:id/refund','/taxi-rides','/my/taxi-rides','/admin/taxi-rides','/rental-plans','/admin/rental-plans/:code']) assert.ok(paths.includes(path), path);
});

test('driver accounts have unique generated IDs and bounded trip ownership', () => {
  const Driver = require('../Models/driverModel');
  const TaxiRide = require('../Models/taxiRideModel');
  assert.equal(Driver.schema.path('driverId').options.unique, true);
  assert.ok(TaxiRide.schema.path('driver'));
});
test('driver API exposes login, assigned trips and admin account management', () => {
  const drivers = require('../routes/drivers');
  const paths = drivers.stack.filter(x=>x.route).map(x=>x.route.path);
  for (const path of ['/login','/me','/rides/:id/status','/admin']) assert.ok(paths.includes(path), path);
});

test('customer booking cancellation route is present and ownership-scoped in handler source', () => {
  const apiSource = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  assert.match(apiSource, /router\.post\('\/my\/bookings\/:id\/cancel'/);
  assert.match(apiSource, /customerUser: req\.session\.userId/);
});

test('security middleware is installed for origin checks and login rate limiting', () => {
  assert.equal(typeof require('../middleware/csrfOriginGuard'), 'function');
  assert.equal(typeof require('../middleware/loginRateLimit'), 'function');
});

test('agent-created booking handoff uses a one-time hashed customer claim token', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/agents'), 'utf8');
  const apiSource = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  assert.match(source, /randomBytes\(32\)/);
  assert.match(source, /customerClaimTokenHash/);
  assert.match(source, /customerClaimToken\}/);
  assert.match(apiSource, /router\.post\('\/my\/bookings\/claim'/);
  assert.match(apiSource, /customerEmail: customer\.email\.toLowerCase\(\)/);
  assert.match(apiSource, /customerClaimTokenHash: tokenHash, customerUser: null/);
  assert.match(apiSource, /customerClaimTokenHash: 1/);
});

test('legacy customer guard recognizes the current userId session and login route', () => {
  const source = require('fs').readFileSync(require.resolve('../middleware/checkUser'), 'utf8');
  assert.match(source, /req\.session\.userId/);
  assert.match(source, /\/users\/login/);
});


test('admin payment refunds support bounded partial refunds and preserve net booking balances', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  assert.match(source, /refundableBalance = Math\.round\(\(payment\.amount - alreadyRefunded\) \* 100\) \/ 100/);
  assert.match(source, /requestedRefund > refundableBalance \+ 0\.001/);
  assert.match(source, /requestedRefund > Number\(booking\.amountPaid \|\| 0\) \+ 0\.001/);
  assert.match(source, /booking\.amountPaid - requestedRefund/);
  assert.match(source, /partially_refunded/);
});

test('admin booking controls only offer valid forward lifecycle transitions', () => {
  const source = require('fs').readFileSync(require.resolve('../views/admin/dashboard.hbs'), 'utf8');
  assert.match(source, /pending:\['confirmed','cancelled'\]/);
  assert.match(source, /confirmed:\['active','cancelled'\]/);
  assert.match(source, /active:\['completed','cancelled'\]/);
  assert.match(source, /const choices=\[b\.status,\.\.\.\(next\[b\.status\]\|\|\[\]\)\]/);
});


test('admin commission status and its audit event are committed in one transaction', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/agents'), 'utf8');
  const start = source.indexOf("router.patch('/admin/commissions/:id/status'");
  const end = source.indexOf('module.exports', start);
  const handler = source.slice(start, end);
  assert.match(handler, /startSession\(\)/);
  assert.match(handler, /withTransaction\(async\(\)=>/);
  assert.match(handler, /commission\.save\(\{session\}\)/);
  assert.match(handler, /create\(\[\{/);
  assert.match(handler, /\{session\}\);/);
});


test('admin taxi dispatch enforces forward trip transitions and active driver assignment', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  const start = source.indexOf("router.patch('/admin/taxi-rides/:id'");
  const end = source.indexOf('// Location sharing', start);
  const handler = source.slice(start, end);
  assert.match(handler, /requested: \['confirmed', 'driver_assigned', 'cancelled'\]/);
  assert.match(handler, /confirmed: \['driver_assigned', 'cancelled'\]/);
  assert.match(handler, /driver_assigned: \['on_trip', 'cancelled'\]/);
  assert.match(handler, /on_trip: \['completed'\]/);
  assert.match(handler, /active: true/);
  assert.match(handler, /Assign an active driver before setting this ride to driver assigned/);
});


test('deactivated drivers lose API access and driver trip updates are ownership- and state-scoped', () => {
  const middleware = require('fs').readFileSync(require.resolve('../middleware/requireDriver'), 'utf8');
  const route = require('fs').readFileSync(require.resolve('../routes/drivers'), 'utf8');
  assert.match(middleware, /active: true/);
  assert.match(middleware, /Driver account is inactive/);
  assert.match(route, /driver:req\.session\.driverId,status:req\.body\.status==='on_trip'\?'driver_assigned':'on_trip'/);
  assert.match(route, /const allowed=\['on_trip','completed'\]/);
  assert.match(route, /findOneAndUpdate/);
});

test('taxi admin updates reject stale concurrent status changes', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  const start = source.indexOf("router.patch('/admin/taxi-rides/:id'");
  const end = source.indexOf('// Location sharing', start);
  assert.match(source.slice(start, end), /status: ride\.status/);
  assert.match(source.slice(start, end), /Taxi request changed while you were editing it/);
});


test('customer and administrator booking cancellations reverse eligible commissions transactionally', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  const start = source.indexOf("router.post('/my/bookings/:id/cancel'");
  const end = source.indexOf("router.get('/my/bookings'", start);
  const customerCancel = source.slice(start, end);
  assert.match(customerCancel, /withTransaction/);
  assert.match(customerCancel, /booking\.save\(\{ session \}\)/);
  assert.match(customerCancel, /commission\.save\(\{ session \}\)/);
  assert.match(customerCancel, /create\(\[\{/);
  const adminStart = source.indexOf("router.patch('/admin/bookings/:id/status'");
  const adminEnd = source.indexOf("router.get('/my/payments'", adminStart);
  const adminStatus = source.slice(adminStart, adminEnd);
  assert.match(adminStatus, /nextStatus === 'cancelled'/);
  assert.match(adminStatus, /Automatically reversed because the administrator cancelled the booking/);
  assert.match(adminStatus, /create\(\[\{/);
});


test('claimed agent bookings expose earlier booking payments in customer history', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  const start = source.indexOf("router.get('/my/payments'");
  const end = source.indexOf('// Record a real payment', start);
  const handler = source.slice(start, end);
  assert.match(handler, /Booking\.find\(\{ customerUser: req\.session\.userId \}\)\.distinct\('_id'\)/);
  assert.match(handler, /customerUser: req\.session\.userId/);
  assert.match(handler, /booking: \{ \$in: bookingIds \}/);
});


test('customer payment history displays net paid and refunded amounts', () => {
  const source = require('fs').readFileSync(require.resolve('../views/user/account.hbs'), 'utf8');
  assert.match(source, /amountRefunded/);
  assert.match(source, /net paid/);
  assert.match(source, /Refunded:/);
});


test('taxi dispatch rejects a conflicting cancel-and-assign update', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  const start = source.indexOf("router.patch('/admin/taxi-rides/:id'");
  const end = source.indexOf('// Location sharing', start);
  assert.match(source.slice(start, end), /req\.body\.status === 'cancelled'.*cancelled ride cannot be assigned a driver/s);
});


test('deactivated agents lose access to protected APIs despite an existing session', () => {
  const source = require('fs').readFileSync(require.resolve('../middleware/requireAgent'), 'utf8');
  assert.match(source, /active: true/);
  assert.match(source, /Agent account is inactive/);
});


test('inactive administrator accounts cannot use an existing authenticated session', () => {
  const source = require('fs').readFileSync(require.resolve('../middleware/requireAdmin'), 'utf8');
  assert.match(source, /active: true/);
  assert.match(source, /Administrator account is inactive/);
});


test('administrator logout remains available when an account is deactivated', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  assert.match(source, /router\.post\('\/admin\/auth\/logout', \(req, res, next\) =>/);
});


test('customer taxi request history escapes user-controlled ride fields before rendering', () => {
  const source = require('fs').readFileSync(require.resolve('../views/user/taxi.hbs'), 'utf8');
  assert.match(source, /const esc=s=>String\(s\?\?''\)/);
  assert.match(source, /esc\(x\.pickupAddress\)/);
  assert.match(source, /esc\(x\.dropoffAddress\)/);
  assert.match(source, /esc\(String\(x\.status\)/);
});


test('agent booking workspace displays the one-time customer claim code after creation', () => {
  const source = require('fs').readFileSync(require.resolve('../views/agent/dashboard.hbs'), 'utf8');
  assert.match(source, /Customer claim code/);
  assert.match(source, /d\.customerClaimToken/);
  assert.match(source, /shown only once/);
  assert.match(source, /Promise\.all\(\[load\(\),loadCars\(\)\]\)/);
  assert.match(source, /booking-message/);
  assert.match(source, /Your session has expired/);
});


test('customer account provides a claim-code form for agent-created bookings', () => {
  const source = require('fs').readFileSync(require.resolve('../views/user/account.hbs'), 'utf8');
  assert.match(source, /id="claim-form"/);
  assert.match(source, /name="claimToken"/);
  assert.match(source, /api\('\/my\/bookings\/claim'/);
  assert.match(source, /fetch\('\/api'\+path/);
  assert.match(source, /signed-in email must match/i);
});


test('login rate limiter returns a controlled unavailable response before MongoDB connects', () => {
  const mongoose = require('mongoose');
  const rateLimit = require('../middleware/loginRateLimit');
  const previous = mongoose.connection.readyState;
  mongoose.connection.readyState = 0;
  let statusCode = 0;
  let payload;
  const response = {
    status(code) { statusCode = code; return this; },
    json(body) { payload = body; return this; }
  };
  let continued = false;
  rateLimit({ body: {}, ip: '127.0.0.1' }, response, () => { continued = true; });
  assert.equal(statusCode, 503);
  assert.match(payload.error, /temporarily unavailable/);
  assert.equal(continued, false);
  mongoose.connection.readyState = previous;
});

test('agent account updates require real booleans and validate commission against the effective type', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/agents'), 'utf8');
  assert.match(source, /typeof req\.body\.active!=='boolean'/);
  assert.match(source, /agent\.commissionType==='percentage'&&value>100/);
  assert.match(source, /await agent\.save\(\)/);
  assert.equal(Agent.schema.path('commissionValue').options.max, 1000000);
});

test('driver activation updates reject truthy strings instead of coercing false to true', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/drivers'), 'utf8');
  assert.match(source, /typeof req\.body\.active!=='boolean'/);
  assert.match(source, /driver\.active=req\.body\.active/);
});


test('application error handling maps duplicate-key conflicts and invalid casts to safe client responses', () => {
  const source = require('fs').readFileSync(require.resolve('../app'), 'utf8');
  assert.match(source, /err\.code === 11000 \? 409/);
  assert.match(source, /A record with these details already exists/);
  assert.match(source, /err\.name === 'CastError' \? 400/);
});


test('agent commissions cannot be approved or paid before the completed booking is fully paid', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/agents'), 'utf8');
  assert.match(source, /booking\.status!=='completed'/);
  assert.match(source, /booking\.paymentStatus!=='paid'/);
  assert.match(source, /booking\.amountPaid\+0\.001<booking\.totalPrice/);
  assert.match(source, /COMMISSION_NOT_EARNED/);
});

test('fixed agent commission is capped at the completed booking value', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/api'), 'utf8');
  assert.match(source, /Math\.min\(agent\.commissionValue, commissionBasis\)/);
});


test('DriveGo uses the maintained Handlebars compiler instead of the vulnerable hbs view engine', () => {
  const appSource = require('fs').readFileSync(require.resolve('../app'), 'utf8');
  const packageJson = require('../package.json');
  assert.match(appSource, /require\('handlebars'\)/);
  assert.doesNotMatch(appSource, /require\(['"]hbs['"]\)/);
  assert.equal(packageJson.dependencies.handlebars, '^4.7.8');
  assert.equal(Object.prototype.hasOwnProperty.call(packageJson.dependencies, 'hbs'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(packageJson.dependencies, 'express-handlebars'), false);
});


test('application adds baseline browser security headers and production HTTPS HSTS', () => {
  const source = require('fs').readFileSync(require.resolve('../app'), 'utf8');
  assert.match(source, /X-Content-Type-Options', 'nosniff'/);
  assert.match(source, /X-Frame-Options', 'DENY'/);
  assert.match(source, /Referrer-Policy', 'strict-origin-when-cross-origin'/);
  assert.match(source, /Strict-Transport-Security/);
});


test('commission eligibility failures return a conflict response instead of a server error', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/agents'), 'utf8');
  assert.match(source, /\['INVALID_COMMISSION_TRANSITION','COMMISSION_NOT_EARNED'\]\.includes\(error\.code\)/);
});


test('Mongoose update routes use the current returnDocument option', () => {
  for (const path of ['../routes/api','../routes/drivers','../services/createBookingWithoutOverlap']) {
    const source = require('fs').readFileSync(require.resolve(path), 'utf8');
    assert.doesNotMatch(source, /\bnew\s*:\s*true/);
  }
});


test('authentication throttling uses combined, per-email and per-IP buckets', () => {
  const source = require('fs').readFileSync(require.resolve('../middleware/loginRateLimit'), 'utf8');
  assert.match(source, /MAX_PAIR_ATTEMPTS = 10/);
  assert.match(source, /MAX_EMAIL_ATTEMPTS = 30/);
  assert.match(source, /MAX_IP_ATTEMPTS = 50/);
  assert.match(source, /hashBucket\('email\|'/);
  assert.match(source, /hashBucket\('ip\|'/);
  assert.match(source, /ensureExpiryIndex/);
});


test('production server startup waits for MongoDB readiness before listening', () => {
  const appSource = require('fs').readFileSync(require.resolve('../app'), 'utf8');
  const entrySource = require('fs').readFileSync(require.resolve('../bin/www'), 'utf8');
  assert.match(appSource, /app\.locals\.databaseReady = con\(\)/);
  assert.match(entrySource, /app\.locals\.databaseReady\.then\(\(\) => \{/);
  assert.match(entrySource, /server\.listen\(port\)/);
});


test('agent-created bookings validate and normalize customer claim contact details server-side', () => {
  const source = require('fs').readFileSync(require.resolve('../routes/agents'), 'utf8');
  assert.match(source, /const normalizedEmail=customerEmail\.trim\(\)\.toLowerCase\(\)/);
  assert.match(source, /normalizedEmail\.length>254/);
  assert.match(source, /customerName\.trim\(\)\.length>120/);
  assert.match(source, /customerPhone\.trim\(\)\.length>40/);
  assert.match(source, /customerEmail:normalizedEmail/);
});
