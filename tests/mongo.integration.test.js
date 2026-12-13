const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const uri = process.env.MONGODB_URI;
test('replica-set reservation transactions prevent overlapping concurrent bookings', {
  skip: !uri,
  timeout: 30000
}, async () => {
  const Car = require('../Models/carModel');
  const Booking = require('../Models/bookingModel');
  const createBookingWithoutOverlap = require('../services/createBookingWithoutOverlap');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const suffix = new mongoose.Types.ObjectId().toString();
  let car;
  try {
    car = await Car.create({
      name: 'CI Test Vehicle ' + suffix,
      brand: 'DriveGo',
      model: 'Integration',
      year: 2025,
      dailyRate: 100,
      currency: 'AED',
      available: true
    });
    const start = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const attempt = index => createBookingWithoutOverlap(
      car._id,
      start,
      end,
      {
        customerName: 'CI Customer ' + index,
        customerEmail: 'ci' + index + '-' + suffix + '@example.test',
        customerPhone: '0500000000',
        pickupLocation: 'CI pickup',
        dropoffLocation: 'CI return',
        totalPrice: 100,
        currency: 'AED'
      }
    );
    const outcomes = await Promise.allSettled([attempt(1), attempt(2)]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
    const rejected = outcomes.find(item => item.status === 'rejected');
    assert.ok(rejected, 'one competing reservation must be rejected');
    assert.equal(rejected.reason.code, 'BOOKING_CONFLICT');
    assert.equal(await Booking.countDocuments({ car: car._id }), 1);
  } finally {
    if (car) {
      await Booking.deleteMany({ car: car._id });
      await Car.deleteOne({ _id: car._id });
    }
    await mongoose.disconnect();
  }
});


test('HTTP customer, agent, admin and driver workflows complete against a real replica set', {
  skip: !uri,
  timeout: 90000
}, async () => {
  const crypto = require('crypto');
  const suffix = new mongoose.Types.ObjectId().toString();
  const parsedUri = new URL(uri);
  parsedUri.pathname = '/drivego_http_' + suffix;
  const isolatedUri = parsedUri.toString();
  const previousEnv = {
    MONGODB_URI: process.env.MONGODB_URI,
    SESSION_SECRET: process.env.SESSION_SECRET,
    ADMIN_BOOTSTRAP_TOKEN: process.env.ADMIN_BOOTSTRAP_TOKEN,
    NODE_ENV: process.env.NODE_ENV
  };
  process.env.MONGODB_URI = isolatedUri;
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.ADMIN_BOOTSTRAP_TOKEN = crypto.randomBytes(32).toString('hex');
  process.env.NODE_ENV = 'test';

  let server;
  try {
    const app = require('../app');
    await mongoose.connection.asPromise();
    server = app.listen(0);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const base = 'http://127.0.0.1:' + server.address().port;

    async function request(path, options = {}) {
      const headers = { ...(options.headers || {}) };
      if (options.cookie) headers.cookie = options.cookie;
      let body;
      if (options.json !== undefined) {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(options.json);
      } else if (options.form !== undefined) {
        headers['content-type'] = 'application/x-www-form-urlencoded';
        body = new URLSearchParams(options.form).toString();
      }
      const response = await fetch(base + path, {
        method: options.method || 'GET',
        headers,
        body,
        redirect: options.redirect || 'manual'
      });
      const raw = await response.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
      const setCookie = response.headers.get('set-cookie');
      return {
        status: response.status,
        data,
        raw,
        cookie: setCookie ? setCookie.split(';')[0] : options.cookie || null,
        securityHeaders: {
          contentTypeOptions: response.headers.get('x-content-type-options'),
          frameOptions: response.headers.get('x-frame-options'),
          referrerPolicy: response.headers.get('referrer-policy')
        }
      };
    }

    for (const page of ['/', '/fleet', '/taxi', '/users/login', '/admin/login', '/agent/login', '/driver/login', '/lender/login']) {
      const rendered = await request(page);
      assert.equal(rendered.status, 200, page + ': ' + rendered.raw.slice(0, 300));
      assert.match(rendered.raw, /<!doctype html|<!DOCTYPE html/i, page + ' should render a complete HTML document');
    }

    for (const page of ['/admin/dashboard', '/agent/dashboard', '/driver/dashboard', '/lender/dashboard']) {
      const protectedPage = await request(page);
      assert.equal(protectedPage.status, 302, page + ' must redirect without an authenticated staff session');
    }

    const admin = await request('/api/admin/auth/bootstrap', {
      method: 'POST',
      json: {
        bootstrapToken: process.env.ADMIN_BOOTSTRAP_TOKEN,
        fullName: 'CI Administrator',
        email: 'admin-' + suffix + '@example.test',
        password: 'DriveGo-CI-Admin-2026!'
      }
    });
    assert.equal(admin.status, 201, admin.raw);
    assert.equal(admin.securityHeaders.contentTypeOptions, 'nosniff');
    assert.equal(admin.securityHeaders.frameOptions, 'DENY');
    assert.equal(admin.securityHeaders.referrerPolicy, 'strict-origin-when-cross-origin');
    assert.ok(admin.cookie, 'administrator bootstrap must establish a session');
    const adminDashboard = await request('/admin/dashboard', { cookie: admin.cookie });
    assert.equal(adminDashboard.status, 200, adminDashboard.raw.slice(0, 300));

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const invalidImage = await request('/api/admin/cars', {
      method: 'POST',
      cookie: admin.cookie,
      json: {
        name: 'CI Invalid Image ' + suffix,
        brand: 'DriveGo',
        model: 'Integration',
        year: 2025,
        dailyRate: 100,
        currency: 'AED',
        available: true,
        imageDataUrl: 'data:image/png;base64,' + Buffer.from('not a PNG file').toString('base64')
      }
    });
    assert.equal(invalidImage.status, 400, invalidImage.raw);

    const car = await request('/api/admin/cars', {
      method: 'POST',
      cookie: admin.cookie,
      json: {
        name: 'CI Test Sedan ' + suffix,
        brand: 'DriveGo',
        model: 'Integration',
        year: 2025,
        dailyRate: 100,
        currency: 'AED',
        available: true,
        imageDataUrl: 'data:image/png;base64,' + pngBytes.toString('base64')
      }
    });
    assert.equal(car.status, 201, car.raw);
    assert.match(car.data.car.imageUrl, /^\/api\/car-images\/[a-f0-9]{24}$/i);
    const firstImageUrl = car.data.car.imageUrl;
    const firstImageResponse = await fetch(base + firstImageUrl, { headers: { cookie: admin.cookie } });
    assert.equal(firstImageResponse.status, 200);
    assert.equal(firstImageResponse.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await firstImageResponse.arrayBuffer()), pngBytes);

    const replacementBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const replacedCar = await request('/api/admin/cars/' + car.data.car._id, {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { imageDataUrl: 'data:image/jpeg;base64,' + replacementBytes.toString('base64') }
    });
    assert.equal(replacedCar.status, 200, replacedCar.raw);
    assert.notEqual(replacedCar.data.car.imageUrl, firstImageUrl);
    const removedOldImage = await fetch(base + firstImageUrl);
    assert.equal(removedOldImage.status, 404);
    const removedPhoto = await request('/api/admin/cars/' + car.data.car._id, {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { removeImage: true }
    });
    assert.equal(removedPhoto.status, 200, removedPhoto.raw);
    assert.equal(removedPhoto.data.car.imageUrl, '');
    
    const agent = await request('/api/agents/admin', {
      method: 'POST',
      cookie: admin.cookie,
      json: {
        fullName: 'CI Agent',
        email: 'agent-' + suffix + '@example.test',
        password: 'DriveGo-Agent-2026!',
        commissionType: 'percentage',
        commissionValue: 5
      }
    });
    assert.equal(agent.status, 201, agent.raw);

    const agentLogin = await request('/api/agents/login', {
      method: 'POST',
      json: { email: agent.data.agent.email, password: 'DriveGo-Agent-2026!' }
    });
    assert.equal(agentLogin.status, 200, agentLogin.raw);
    assert.ok(agentLogin.cookie);
    const agentAdminAccess = await request('/api/admin/cars', { cookie: agentLogin.cookie });
    assert.equal(agentAdminAccess.status, 401, agentAdminAccess.raw);
    const agentDashboard = await request('/agent/dashboard', { cookie: agentLogin.cookie });
    assert.equal(agentDashboard.status, 200, agentDashboard.raw.slice(0, 300));

    const pickupAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const dropoffAt = new Date(pickupAt.getTime() + 24 * 60 * 60 * 1000);
    const customerEmail = 'customer-' + suffix + '@example.test';
    const agentBooking = await request('/api/agents/bookings', {
      method: 'POST',
      cookie: agentLogin.cookie,
      json: {
        carId: car.data.car._id,
        customerName: 'CI Customer',
        customerEmail,
        customerPhone: '0500000000',
        pickupLocation: 'CI pickup',
        dropoffLocation: 'CI return',
        pickupAt: pickupAt.toISOString(),
        dropoffAt: dropoffAt.toISOString(),
        plan: 'daily'
      }
    });
    assert.equal(agentBooking.status, 201, agentBooking.raw);
    assert.match(agentBooking.data.customerClaimToken, /^[a-f0-9]{64}$/i);

    const outsiderEmail = 'outsider-' + suffix + '@example.test';
    const outsiderRegistration = await request('/users/register', {
      method: 'POST',
      headers: { accept: 'application/json' },
      form: {
        fullname: 'CI Outsider',
        email: outsiderEmail,
        password: 'DriveGo-Outsider-2026!'
      }
    });
    assert.equal(outsiderRegistration.status, 200, outsiderRegistration.raw);
    assert.equal(outsiderRegistration.data.redirect, '/fleet');
    const unauthorizedClaim = await request('/api/my/bookings/claim', {
      method: 'POST', cookie: outsiderRegistration.cookie,
      json: { claimToken: agentBooking.data.customerClaimToken }
    });
    assert.equal(unauthorizedClaim.status, 404, unauthorizedClaim.raw);
    const outsiderBookings = await request('/api/my/bookings', { cookie: outsiderRegistration.cookie });
    assert.equal(outsiderBookings.status, 200, outsiderBookings.raw);
    assert.equal(outsiderBookings.data.bookings.length, 0, 'customers must not see another customer\'s booking');

    const customerRegistration = await request('/users/register', {
      method: 'POST',
      headers: { accept: 'application/json' },
      form: {
        fullname: 'CI Customer',
        email: customerEmail,
        password: 'DriveGo-Customer-2026!'
      }
    });
    assert.equal(customerRegistration.status, 200, customerRegistration.raw);
    assert.equal(customerRegistration.data.redirect, '/fleet');
    assert.ok(customerRegistration.cookie, 'customer registration must establish a session');
    const htmlFallback = await request('/users/register', {
      method: 'POST',
      headers: { accept: 'text/html' },
      form: { fullname: 'CI Customer', email: customerEmail, password: 'DriveGo-Customer-2026!' }
    });
    assert.equal(htmlFallback.status, 409, htmlFallback.raw);
    assert.match(htmlFallback.raw, /already exists/);

    const lenderEmail = 'lender-' + suffix + '@example.test';
    const lenderRegistration = await request('/api/lenders/register', {
      method: 'POST',
      json: {
        fullName: 'CI Vehicle Owner',
        email: lenderEmail,
        phone: '0500000002',
        password: 'DriveGo-Lender-2026!',
        accountType: 'individual'
      }
    });
    assert.equal(lenderRegistration.status, 201, lenderRegistration.raw);
    assert.ok(lenderRegistration.cookie, 'lender registration must establish a lender session');
    const lenderRecord = await require('../Models/lenderModel').findOne({ email: lenderEmail }).lean();
    const pdfBytes = Buffer.from('%PDF-1.4\\nDriveGo CI verification document');
    const pdfDataUrl = 'data:application/pdf;base64,' + pdfBytes.toString('base64');
    const identityDocument = await request('/api/lenders/documents', {
      method: 'POST',
      cookie: lenderRegistration.cookie,
      json: { purpose: 'identity', fileName: 'identity.pdf', dataUrl: pdfDataUrl }
    });
    assert.equal(identityDocument.status, 201, identityDocument.raw);
    const approveLender = await request('/api/lenders/admin/' + lenderRecord._id, {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { verificationStatus: 'approved', platformFeePercent: 20 }
    });
    assert.equal(approveLender.status, 200, approveLender.raw);
    const lenderDashboard = await request('/lender/dashboard', { cookie: lenderRegistration.cookie });
    assert.equal(lenderDashboard.status, 200, lenderDashboard.raw.slice(0, 300));
    const lenderAdminPage = await request('/admin/lenders', { cookie: admin.cookie });
    assert.equal(lenderAdminPage.status, 200, lenderAdminPage.raw.slice(0, 300));

    const lenderCar = await request('/api/lenders/cars', {
      method: 'POST',
      cookie: lenderRegistration.cookie,
      json: {
        name: 'CI Lender Sedan ' + suffix,
        brand: 'DriveGo',
        model: 'Owner Fleet',
        year: 2025,
        dailyRate: 150,
        currency: 'AED',
        pickupLocation: 'Sharjah',
        seats: 5
      }
    });
    assert.equal(lenderCar.status, 201, lenderCar.raw);
    assert.equal(lenderCar.data.car.approvalStatus, 'pending');
    assert.equal(lenderCar.data.car.available, false);
    const registrationDocument = await request('/api/lenders/documents', {
      method: 'POST', cookie: lenderRegistration.cookie,
      json: { purpose: 'vehicle_registration', carId: lenderCar.data.car._id, fileName: 'registration.pdf', dataUrl: pdfDataUrl }
    });
    assert.equal(registrationDocument.status, 201, registrationDocument.raw);
    const insuranceDocument = await request('/api/lenders/documents', {
      method: 'POST', cookie: lenderRegistration.cookie,
      json: { purpose: 'vehicle_insurance', carId: lenderCar.data.car._id, fileName: 'insurance.pdf', dataUrl: pdfDataUrl }
    });
    assert.equal(insuranceDocument.status, 201, insuranceDocument.raw);
    const approveLenderCar = await request('/api/lenders/admin/cars/' + lenderCar.data.car._id + '/review', {
      method: 'PATCH', cookie: admin.cookie, json: { approvalStatus: 'approved' }
    });
    assert.equal(approveLenderCar.status, 200, approveLenderCar.raw);
    const publicFleet = await request('/api/cars');
    assert.ok(publicFleet.data.cars.some(item => String(item._id) === String(lenderCar.data.car._id)));

    const lenderDocumentView = await request('/api/lenders/documents/' + identityDocument.data.document._id, { cookie: lenderRegistration.cookie });
    assert.equal(lenderDocumentView.status, 200, lenderDocumentView.raw);
    const otherLenderEmail = 'other-lender-' + suffix + '@example.test';
    const otherLender = await request('/api/lenders/register', {
      method: 'POST',
      json: { fullName: 'CI Other Owner', email: otherLenderEmail, phone: '0500000003', password: 'DriveGo-Other-Lender-2026!' }
    });
    assert.equal(otherLender.status, 201, otherLender.raw);
    const otherLenderDocument = await request('/api/lenders/documents/' + identityDocument.data.document._id, { cookie: otherLender.cookie });
    assert.equal(otherLenderDocument.status, 404, otherLenderDocument.raw);
    const adminDocumentView = await request('/api/lenders/admin/documents/' + identityDocument.data.document._id, { cookie: admin.cookie });
    assert.equal(adminDocumentView.status, 200, adminDocumentView.raw);

    const lenderPickupAt = new Date(Date.now() + 96 * 60 * 60 * 1000);
    const lenderDropoffAt = new Date(lenderPickupAt.getTime() + 24 * 60 * 60 * 1000);
    const lenderBooking = await request('/api/bookings', {
      method: 'POST', cookie: customerRegistration.cookie,
      json: {
        carId: lenderCar.data.car._id,
        customerPhone: '0500000000',
        pickupLocation: 'Sharjah',
        dropoffLocation: 'Dubai',
        pickupAt: lenderPickupAt.toISOString(),
        dropoffAt: lenderDropoffAt.toISOString(),
        plan: 'daily'
      }
    });
    assert.equal(lenderBooking.status, 201, lenderBooking.raw);
    assert.equal(lenderBooking.data.booking.lenderApprovalStatus, 'pending');
    const foreignDecision = await request('/api/lenders/bookings/' + lenderBooking.data.booking._id + '/decision', {
      method: 'POST', cookie: otherLender.cookie, json: { decision: 'accept' }
    });
    assert.equal(foreignDecision.status, 404, foreignDecision.raw);
    const lenderDecision = await request('/api/lenders/bookings/' + lenderBooking.data.booking._id + '/decision', {
      method: 'POST', cookie: lenderRegistration.cookie, json: { decision: 'accept' }
    });
    assert.equal(lenderDecision.status, 200, lenderDecision.raw);
    assert.equal(lenderDecision.data.booking.status, 'confirmed');

    const lenderPayment = await request('/api/admin/bookings/' + lenderBooking.data.booking._id + '/payments', {
      method: 'POST', cookie: admin.cookie, json: { amount: 150, method: 'cash', reference: 'CI-LENDER-PAYMENT' }
    });
    assert.equal(lenderPayment.status, 201, lenderPayment.raw);
    for (const status of ['active','completed']) {
      const update = await request('/api/admin/bookings/' + lenderBooking.data.booking._id + '/status', {
        method: 'PATCH', cookie: admin.cookie, json: { status }
      });
      assert.equal(update.status, 200, update.raw);
    }
    let lenderPayout = await require('../Models/lenderPayoutModel').findOne({ booking: lenderBooking.data.booking._id }).lean();
    assert.ok(lenderPayout, 'completed lender booking must create a payout ledger entry');
    assert.equal(lenderPayout.platformFeeAmount, 30);
    assert.equal(lenderPayout.payoutAmount, 120);
    assert.equal(lenderPayout.status, 'pending');
    const approvePayout = await request('/api/lenders/admin/payouts/' + lenderPayout._id + '/status', {
      method: 'PATCH', cookie: admin.cookie, json: { status: 'approved' }
    });
    assert.equal(approvePayout.status, 200, approvePayout.raw);
    const markPayoutPaid = await request('/api/lenders/admin/payouts/' + lenderPayout._id + '/status', {
      method: 'PATCH', cookie: admin.cookie, json: { status: 'paid' }
    });
    assert.equal(markPayoutPaid.status, 200, markPayoutPaid.raw);
    const refundAfterPayout = await request('/api/admin/payments/' + lenderPayment.data.payment._id + '/refund', {
      method: 'POST', cookie: admin.cookie, json: { amount: 10, reason: 'CI refund after lender payout' }
    });
    assert.equal(refundAfterPayout.status, 409, refundAfterPayout.raw);

    const overridePickup = new Date(lenderDropoffAt.getTime() + 48 * 60 * 60 * 1000);
    const overrideBooking = await request('/api/bookings', {
      method: 'POST', cookie: customerRegistration.cookie,
      json: {
        carId: lenderCar.data.car._id,
        customerPhone: '0500000000',
        pickupLocation: 'Sharjah',
        dropoffLocation: 'Dubai',
        pickupAt: overridePickup.toISOString(),
        dropoffAt: new Date(overridePickup.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        plan: 'daily'
      }
    });
    assert.equal(overrideBooking.status, 201, overrideBooking.raw);
    const missingOverride = await request('/api/admin/bookings/' + overrideBooking.data.booking._id + '/status', {
      method: 'PATCH', cookie: admin.cookie, json: { status: 'confirmed' }
    });
    assert.equal(missingOverride.status, 409, missingOverride.raw);
    const adminOverride = await request('/api/admin/bookings/' + overrideBooking.data.booking._id + '/status', {
      method: 'PATCH', cookie: admin.cookie,
      json: { status: 'confirmed', overrideLenderApproval: true, overrideReason: 'Owner did not respond before the booking deadline.' }
    });
    assert.equal(adminOverride.status, 200, adminOverride.raw);
    assert.equal(adminOverride.data.booking.lenderApprovalStatus, 'approved');

    const customerAdminAccess = await request('/api/admin/cars', { cookie: customerRegistration.cookie });
    assert.equal(customerAdminAccess.status, 401, customerAdminAccess.raw);

    const claim = await request('/api/my/bookings/claim', {
      method: 'POST',
      cookie: customerRegistration.cookie,
      json: { claimToken: agentBooking.data.customerClaimToken }
    });
    assert.equal(claim.status, 200, claim.raw);
    const reusedClaim = await request('/api/my/bookings/claim', {
      method: 'POST', cookie: customerRegistration.cookie,
      json: { claimToken: agentBooking.data.customerClaimToken }
    });
    assert.equal(reusedClaim.status, 404, reusedClaim.raw);
    const customerBookings = await request('/api/my/bookings', { cookie: customerRegistration.cookie });
    assert.equal(customerBookings.status, 200, customerBookings.raw);
    assert.equal(customerBookings.data.bookings.length, 3);
    const customerBookingIds = customerBookings.data.bookings.map(item => String(item._id));
    assert.ok(customerBookingIds.includes(String(agentBooking.data.booking._id)));
    assert.ok(customerBookingIds.includes(String(lenderBooking.data.booking._id)));
    assert.ok(customerBookingIds.includes(String(overrideBooking.data.booking._id)));

    const bookingId = agentBooking.data.booking._id;
    for (const status of ['confirmed', 'active', 'completed']) {
      const update = await request('/api/admin/bookings/' + bookingId + '/status', {
        method: 'PATCH',
        cookie: admin.cookie,
        json: { status }
      });
      assert.equal(update.status, 200, update.raw);
    }
    const commission = await require('../Models/commissionModel').findOne({ booking: bookingId }).lean();
    assert.ok(commission, 'completed agent booking must create a commission record');

    const prematureApproval = await request('/api/agents/admin/commissions/' + commission._id + '/status', {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { status: 'approved' }
    });
    assert.equal(prematureApproval.status, 409, prematureApproval.raw);

    const payment = await request('/api/admin/bookings/' + bookingId + '/payments', {
      method: 'POST',
      cookie: admin.cookie,
      json: { amount: 100, method: 'cash', reference: 'CI-FULL-PAYMENT' }
    });
    assert.equal(payment.status, 201, payment.raw);

    const approval = await request('/api/agents/admin/commissions/' + commission._id + '/status', {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { status: 'approved', note: 'CI full-payment check' }
    });
    assert.equal(approval.status, 200, approval.raw);
    const payout = await request('/api/agents/admin/commissions/' + commission._id + '/status', {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { status: 'paid', note: 'CI payout check' }
    });
    assert.equal(payout.status, 200, payout.raw);

    const agentRecord = await require('../Models/agentModel').findOne({ email: agent.data.agent.email }).lean();
    const deactivateAgent = await request('/api/agents/admin/' + agentRecord._id, {
      method: 'PATCH', cookie: admin.cookie, json: { active: false }
    });
    assert.equal(deactivateAgent.status, 200, deactivateAgent.raw);
    const staleAgentApi = await request('/api/agents/me', { cookie: agentLogin.cookie });
    assert.equal(staleAgentApi.status, 403, staleAgentApi.raw);
    const inactiveAgentPage = await request('/agent/dashboard', { cookie: agentLogin.cookie });
    assert.equal(inactiveAgentPage.status, 302, inactiveAgentPage.raw);

    const driverEmail = 'driver-' + suffix + '@example.test';
    const driver = await request('/api/drivers/admin', {
      method: 'POST',
      cookie: admin.cookie,
      json: {
        fullName: 'CI Driver',
        email: driverEmail,
        phone: '0500000001',
        password: 'DriveGo-Driver-2026!'
      }
    });
    assert.equal(driver.status, 201, driver.raw);
    const driverRecord = await require('../Models/driverModel').findOne({ email: driverEmail }).lean();
    assert.ok(driverRecord);

    const taxi = await request('/api/taxi-rides', {
      method: 'POST',
      cookie: customerRegistration.cookie,
      json: {
        customerName: 'CI Customer',
        customerEmail,
        customerPhone: '0500000000',
        pickupAddress: 'CI taxi pickup',
        dropoffAddress: 'CI taxi dropoff',
        scheduledAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
        passengers: 2,
        vehicleType: 'standard'
      }
    });
    assert.equal(taxi.status, 201, taxi.raw);

    const driverLogin = await request('/api/drivers/login', {
      method: 'POST',
      json: { email: driver.data.driver.email, password: 'DriveGo-Driver-2026!' }
    });
    assert.equal(driverLogin.status, 200, driverLogin.raw);
    assert.ok(driverLogin.cookie);
    const driverAdminAccess = await request('/api/admin/taxi-rides', { cookie: driverLogin.cookie });
    assert.equal(driverAdminAccess.status, 401, driverAdminAccess.raw);
    const driverDashboard = await request('/driver/dashboard', { cookie: driverLogin.cookie });
    assert.equal(driverDashboard.status, 200, driverDashboard.raw.slice(0, 300));

    const dispatch = await request('/api/admin/taxi-rides/' + taxi.data.ride._id, {
      method: 'PATCH',
      cookie: admin.cookie,
      json: { driverId: driverRecord._id }
    });
    assert.equal(dispatch.status, 200, dispatch.raw);

    for (const status of ['on_trip', 'completed']) {
      const tripUpdate = await request('/api/drivers/rides/' + taxi.data.ride._id + '/status', {
        method: 'PATCH',
        cookie: driverLogin.cookie,
        json: { status }
      });
      assert.equal(tripUpdate.status, 200, tripUpdate.raw);
    }

    const driverWorkspace = await request('/api/drivers/me', { cookie: driverLogin.cookie });
    assert.equal(driverWorkspace.status, 200, driverWorkspace.raw);
    assert.equal(driverWorkspace.data.rides[0].status, 'completed');
    const customerTaxiHistory = await request('/api/my/taxi-rides', { cookie: customerRegistration.cookie });
    assert.equal(customerTaxiHistory.status, 200, customerTaxiHistory.raw);
    assert.equal(customerTaxiHistory.data.rides.length, 1);

    const deactivateDriver = await request('/api/drivers/admin/' + driverRecord._id, {
      method: 'PATCH', cookie: admin.cookie, json: { active: false }
    });
    assert.equal(deactivateDriver.status, 200, deactivateDriver.raw);
    const staleDriverApi = await request('/api/drivers/me', { cookie: driverLogin.cookie });
    assert.equal(staleDriverApi.status, 403, staleDriverApi.raw);
    const inactiveDriverPage = await request('/driver/dashboard', { cookie: driverLogin.cookie });
    assert.equal(inactiveDriverPage.status, 302, inactiveDriverPage.raw);

    const adminEmail = 'admin-' + suffix + '@example.test';
    await require('../Models/adminModel').updateOne({ email: adminEmail }, { $set: { active: false } });
    const staleAdminApi = await request('/api/admin/cars', { cookie: admin.cookie });
    assert.equal(staleAdminApi.status, 403, staleAdminApi.raw);
    const inactiveAdminPage = await request('/admin/dashboard', { cookie: admin.cookie });
    assert.equal(inactiveAdminPage.status, 302, inactiveAdminPage.raw);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    Object.entries(previousEnv).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});


test('Mongo session store reconnects after the database connection drops', {
  skip: !uri,
  timeout: 30000
}, async () => {
  const suffix = new mongoose.Types.ObjectId().toString();
  const collectionName = 'ci_sessions_' + suffix;
  const previousUri = process.env.MONGODB_URI;
  process.env.MONGODB_URI = uri;
  // The HTTP workflow test above loads config with an isolated database URI.
  // Reload it here so reconnect after disconnect targets this test's database.
  delete require.cache[require.resolve('../config/config')];
  delete require.cache[require.resolve('../middleware/mongoSessionStore')];
  const MongoSessionStore = require('../middleware/mongoSessionStore');
  const store = new MongoSessionStore({ collectionName });

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    await new Promise((resolve, reject) => store.set('reconnect-check', {
      marker: 'persisted-before-disconnect',
      cookie: { maxAge: 60000 }
    }, error => error ? reject(error) : resolve()));

    await mongoose.disconnect();

    const restored = await new Promise((resolve, reject) => {
      store.get('reconnect-check', (error, value) => error ? reject(error) : resolve(value));
    });
    assert.equal(restored.marker, 'persisted-before-disconnect');
    assert.equal(mongoose.connection.readyState, 1);
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.collection(collectionName).drop().catch(() => {});
    }
    await mongoose.disconnect();
    process.env.MONGODB_URI = previousUri;
  }
});
