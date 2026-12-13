const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');
const requireAdmin = require('../middleware/requireAdmin');
const createBookingWithoutOverlap = require('../services/createBookingWithoutOverlap');
const loginRateLimit = require('../middleware/loginRateLimit');


const router = express.Router();

// Minimal identity for the signed-in navigation; populated only by successful authentication.
router.get('/session/me', (req, res) => {
  const s = req.session || {};
  const role = String(s.role || (s.userId ? 'customer' : ''));
  const identities = {
    admin: { name: s.adminName, email: s.adminEmail, href: '/admin/dashboard', logout: '/api/admin/auth/logout' },
    agent: { name: s.agentName, email: s.agentEmail, href: '/agent/dashboard', logout: '/api/agents/logout' },
    driver: { name: s.driverName, email: s.driverEmail, href: '/driver/dashboard', logout: '/api/drivers/logout' },
    lender: { name: s.lenderName, email: s.lenderEmail, href: '/lender/dashboard', logout: '/api/lenders/logout' },
    customer: { name: s.userName, email: s.userEmail, href: '/account', logout: '/users/logout' }
  };
  const identity = identities[role];
  res.set('Cache-Control', 'no-store');
  if (!identity || !identity.name) return res.json({ authenticated: false });
  res.json({ authenticated: true, role, ...identity });
});

const { GridFSBucket, ObjectId } = require('mongodb');
const VEHICLE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
function imageBucket() {
  if (!mongoose.connection.db) throw new Error('Database is not ready for image storage.');
  return new GridFSBucket(mongoose.connection.db, { bucketName: 'vehicleImages' });
}
async function saveVehicleImage(dataUrl) {
  if (!dataUrl) return '';
  if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(VEHICLE_IMAGE_MAX_BYTES * 4 / 3) + 200) {
    const error = new Error('Vehicle image must be 4 MB or smaller.'); error.status = 413; throw error;
  }
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/);
  if (!match) { const error = new Error('Choose a JPG, PNG or WebP image.'); error.status = 400; throw error; }
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > VEHICLE_IMAGE_MAX_BYTES) {
    const error = new Error('Vehicle image must be 4 MB or smaller.'); error.status = 413; throw error;
  }
  // Do not trust the browser-supplied MIME type; verify the actual file signature.
  const detectedType = buffer.length >= 12 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    ? 'image/jpeg'
    : buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      ? 'image/png'
      : buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP'
        ? 'image/webp'
        : null;
  if (detectedType !== match[1]) {
    const error = new Error('The selected file is not a valid JPG, PNG or WebP image.');
    error.status = 400;
    throw error;
  }
  const bucket = imageBucket();
  const id = new ObjectId();
  await new Promise((resolve, reject) => {
    const stream = bucket.openUploadStreamWithId(id, 'vehicle-' + Date.now(), {
      metadata: { purpose: 'vehicle-image', contentType: match[1] }
    });
    stream.on('error', reject); stream.on('finish', resolve); stream.end(buffer);
  });
  return '/api/car-images/' + id.toString();
}
async function deleteVehicleImage(imageUrl) {
  const match = String(imageUrl || '').match(/^\/api\/car-images\/([a-f0-9]{24})$/i);
  if (!match) return;
  try { await imageBucket().delete(new ObjectId(match[1])); } catch (error) {
    if (error.code !== 26) throw error;
  }
}

function hasBookingAccess(booking, req) {
  const supplied = req.get('x-booking-token') || '';
  if (!booking.locationAccessTokenHash || !supplied) return false;
  const actual = crypto.createHash('sha256').update(supplied).digest();
  const expected = Buffer.from(booking.locationAccessTokenHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);


router.post('/admin/auth/bootstrap', loginRateLimit, asyncRoute(async (req, res) => {
  const suppliedToken = Buffer.from(String(req.body.bootstrapToken || ''));
  const expectedToken = Buffer.from(String(process.env.ADMIN_BOOTSTRAP_TOKEN || ''));
  if (!expectedToken.length || suppliedToken.length !== expectedToken.length || !crypto.timingSafeEqual(suppliedToken, expectedToken)) return res.status(403).json({ error: 'Invalid administrator setup token.' });
  const Admin = require('../Models/adminModel');
  if (await Admin.exists({})) return res.status(409).json({ error: 'An administrator account already exists. Ask an existing administrator to manage access.' });
  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!fullName || !email || email.length > 254 || /\s/.test(email) || password.length < 12) return res.status(400).json({ error: 'Enter a username (email format is optional) and a password of at least 12 characters.' });
  const admin = await Admin.create({ fullName, email, password, superAdmin: true });
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.role = 'admin';
  req.session.adminId = admin._id.toString();
  req.session.adminName = admin.fullName;
  req.session.adminEmail = admin.email;
  req.session.adminAuthenticated = true;
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  res.status(201).json({ message: 'Administrator account created.', admin: { fullName, email } });
}));

router.post('/admin/auth/reset-password', loginRateLimit, asyncRoute(async (req, res) => {
  const suppliedToken = Buffer.from(String(req.body.resetToken || ''));
  const expectedToken = Buffer.from(String(process.env.ADMIN_PASSWORD_RESET_TOKEN || ''));
  if (!expectedToken.length || suppliedToken.length !== expectedToken.length || !crypto.timingSafeEqual(suppliedToken, expectedToken)) return res.status(403).json({ error: 'Invalid password reset authorization.' });
  const email = String(req.body.email || req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || email.length > 254 || /\s/.test(email) || password.length < 12 || password.length > 128) return res.status(400).json({ error: 'Enter the Admin username and a new password of 12–128 characters.' });
  const Admin = require('../Models/adminModel');
  const admin = await Admin.findOne({ email, active: true });
  if (!admin) return res.status(404).json({ error: 'Active administrator account not found.' });
  admin.password = password;
  await admin.save();
  res.json({ message: 'Administrator password updated. Sign in with the new password.' });
}));
router.post('/admin/auth/login', loginRateLimit, asyncRoute(async (req, res) => {
  const email = String(req.body.email || req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const Admin = require('../Models/adminModel');
  const admin = email && email.length <= 254 && !/\s/.test(email) ? await Admin.findOne({ email, active: true }).select('+password') : null;
  if (!admin || !(await admin.verifyPassword(password))) return res.status(401).json({ error: 'Username or password is incorrect.' });
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.role = 'admin';
  req.session.adminId = admin._id.toString();
  req.session.adminName = admin.fullName;
  req.session.adminEmail = admin.email;
  req.session.adminAuthenticated = true;
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  res.json({ message: 'Administrator signed in.', admin: { fullName: admin.fullName, email: admin.email } });
}));

router.get('/admin/auth/me', requireAdmin, asyncRoute(async (req, res) => {
  const admin = await require('../Models/adminModel').findById(req.session.adminId).select('fullName email active').lean();
  if (!admin || !admin.active) return res.status(401).json({ error: 'Administrator account is inactive.' });
  res.json({ admin });
}));

router.post('/admin/auth/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('rentacar.sid');
    res.json({ message: 'Administrator signed out.' });
  });
});

router.get('/health', (req, res) => {
  res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
    ok: mongoose.connection.readyState === 1,
    database: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown',
    service: 'RentACar API'
  });
});

router.get('/car-images/:id', asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
  const bucket = imageBucket();
  const files = await bucket.find({ _id: new mongoose.Types.ObjectId(req.params.id), 'metadata.purpose': 'vehicle-image' }).limit(1).toArray();
  if (!files.length) return res.status(404).end();
  res.set('Content-Type', (files[0].metadata && files[0].metadata.contentType) || 'application/octet-stream');
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  bucket.openDownloadStream(files[0]._id).on('error', () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); }).pipe(res);
}));

router.get('/cars', asyncRoute(async (req, res) => {
  const filter = { available: true, $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }] };
  if (req.query.category) filter.category = String(req.query.category).slice(0, 80);
  const cars = await Car.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ cars });
}));

router.get('/cars/:id', asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid car ID.' });
  const car = await Car.findOne({ _id: req.params.id, available: true, $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }] }).lean();
  if (!car) return res.status(404).json({ error: 'Car not found or unavailable.' });
  res.json({ car });
}));

router.get('/admin/cars', requireAdmin, asyncRoute(async (req, res) => {
  const cars = await Car.find().sort({ createdAt: -1 }).lean();
  res.json({ cars });
}));

router.post('/admin/cars', requireAdmin, asyncRoute(async (req, res) => {
  const allowed = ['name','brand','model','year','category','transmission','fuel','seats','dailyRate','currency','description','pickupLocation','available'];
  const data = {};
  allowed.forEach(key => { if (req.body[key] !== undefined) data[key] = req.body[key]; });
  let uploadedImageUrl = '';
  if (req.body.imageDataUrl) {
    uploadedImageUrl = await saveVehicleImage(req.body.imageDataUrl);
    data.imageUrl = uploadedImageUrl;
  }
  let car;
  try {
    car = await Car.create(data);
  } catch (error) {
    if (uploadedImageUrl) await deleteVehicleImage(uploadedImageUrl).catch(cleanupError => {
      console.error('Unable to clean up an unused vehicle image:', cleanupError.message);
    });
    throw error;
  }
  res.status(201).json({ message: 'Car created.', car });
}));

router.patch('/admin/cars/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid car ID.' });
  const car = await Car.findById(req.params.id);
  if (!car) return res.status(404).json({ error: 'Car not found.' });
  const allowed = ['name','brand','model','year','category','transmission','fuel','seats','dailyRate','currency','description','pickupLocation','available'];
  allowed.forEach(key => { if (req.body[key] !== undefined) car[key] = req.body[key]; });
  if (req.body.imageDataUrl && req.body.removeImage === true) {
    return res.status(400).json({ error: 'Choose either a new vehicle photo or remove the current photo, not both.' });
  }
  const oldImage = car.imageUrl;
  let replacementImageUrl = '';
  if (req.body.imageDataUrl) {
    replacementImageUrl = await saveVehicleImage(req.body.imageDataUrl);
    car.imageUrl = replacementImageUrl;
  } else if (req.body.removeImage === true) {
    car.imageUrl = '';
  }
  try {
    await car.save();
  } catch (error) {
    if (replacementImageUrl) await deleteVehicleImage(replacementImageUrl).catch(cleanupError => {
      console.error('Unable to clean up a failed vehicle image replacement:', cleanupError.message);
    });
    throw error;
  }
  if (replacementImageUrl || req.body.removeImage === true) {
    await deleteVehicleImage(oldImage).catch(cleanupError => {
      console.error('Unable to delete the previous vehicle image:', cleanupError.message);
    });
  }
  res.json({ message: 'Car updated.', car });
}));

router.delete('/admin/cars/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid car ID.' });
  const car = await Car.findByIdAndUpdate(req.params.id, { available: false }, { returnDocument: 'after' });
  if (!car) return res.status(404).json({ error: 'Car not found.' });
  res.json({ message: 'Car marked unavailable; booking history is preserved.', car });
}));

router.post('/bookings', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in or register before requesting a booking.' });
  const { carId, customerPhone, pickupLocation, dropoffLocation, pickupAt, dropoffAt } = req.body;
  if (![carId, customerPhone, pickupLocation, dropoffLocation, pickupAt, dropoffAt].every(v => typeof v === 'string' && v.trim())) {
    return res.status(400).json({ error: 'Please provide all required booking details.' });
  }
  if (!mongoose.isValidObjectId(carId)) return res.status(400).json({ error: 'Invalid car ID.' });
  const start = new Date(pickupAt), end = new Date(dropoffAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || start < new Date()) {
    return res.status(400).json({ error: 'Choose a future pickup time and a later drop-off time.' });
  }
  const car = await Car.findOne({ _id: carId, available: true });
  if (!car) return res.status(404).json({ error: 'Car is not available.' });
  const User = require('../Models/userModel');
  const customer = await User.findById(req.session.userId).select('fullname email');
  if (!customer) return res.status(401).json({ error: 'Customer account is no longer available. Please sign in again.' });
  const days = Math.max(1, Math.ceil((end - start) / 86400000));
  const requestedPlan = ['daily','weekly','monthly'].includes(req.body.plan) ? req.body.plan : 'daily';
  const RentalPlan = require('../Models/rentalPlanModel');
  const configuredPlan = await RentalPlan.findOne({ code: requestedPlan, active: true }).lean();
  const durationDays = configuredPlan ? configuredPlan.durationDays : (requestedPlan === 'weekly' ? 7 : requestedPlan === 'monthly' ? 30 : 1);
  const discountPercent = configuredPlan ? configuredPlan.discountPercent : 0;
  const totalPrice = Math.ceil(days / durationDays) * durationDays * car.dailyRate * (1 - discountPercent / 100);
  const locationAccessToken = crypto.randomBytes(32).toString('hex');
  const locationAccessTokenHash = crypto.createHash('sha256').update(locationAccessToken).digest('hex');
  let booking;
  try {
    booking = await createBookingWithoutOverlap(car._id, start, end, {
      locationAccessTokenHash, customerUser: req.session.userId, lender: car.owner || null,
      lenderApprovalStatus: car.owner ? 'pending' : 'not_required', rentalPlan: requestedPlan,
      customerName: customer.fullname, customerEmail: customer.email,
      customerPhone: customerPhone.trim(), pickupLocation: pickupLocation.trim(),
      dropoffLocation: dropoffLocation.trim(), totalPrice
    });
  } catch (error) {
    if (error.code === 'BOOKING_CONFLICT') return res.status(409).json({ error: error.message });
    if (error.code === 'VEHICLE_UNAVAILABLE') return res.status(404).json({ error: error.message });
    throw error;
  }
  res.status(201).json({ message: 'Booking request received. Save the location access token securely; it is shown only once.', booking, locationAccessToken });
}));



router.post('/my/bookings/claim', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in to claim a booking.' });
  const token = String(req.body.claimToken || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(400).json({ error: 'Enter the 64-character booking claim code.' });
  const User = require('../Models/userModel');
  const customer = await User.findById(req.session.userId).select('email');
  if (!customer) return res.status(401).json({ error: 'Customer account is no longer available. Please sign in again.' });
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const booking = await Booking.findOneAndUpdate(
    { customerClaimTokenHash: tokenHash, customerUser: null, customerEmail: customer.email.toLowerCase() },
    { $set: { customerUser: customer._id, customerClaimedAt: new Date() }, $unset: { customerClaimTokenHash: 1 } },
    { returnDocument: 'after', runValidators: true }
  ).populate('car', 'name brand model imageUrl');
  if (!booking) return res.status(404).json({ error: 'Booking claim code is invalid, already used, or does not belong to this account email.' });
  res.json({ message: 'Booking linked to your customer account.', booking });
}));

router.post('/my/bookings/:id/cancel', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in.' });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  const session = await mongoose.startSession();
  let booking;
  try {
    await session.withTransaction(async () => {
      booking = await Booking.findOne({ _id: req.params.id, customerUser: req.session.userId }).session(session);
      if (!booking) {
        const error = new Error('Booking not found for this customer.');
        error.code = 'BOOKING_NOT_FOUND';
        throw error;
      }
      if (!['pending','confirmed'].includes(booking.status) || booking.pickupAt <= new Date()) {
        const error = new Error('This booking can no longer be cancelled online. Contact the operations team.');
        error.code = 'BOOKING_NOT_CANCELLABLE';
        throw error;
      }
      booking.status = 'cancelled';
      await booking.save({ session });
      const Commission = require('../Models/commissionModel');
      const commission = await Commission.findOne({ booking: booking._id }).session(session);
      if (commission && ['pending','approved'].includes(commission.status)) {
        const fromStatus = commission.status;
        commission.status = 'reversed';
        await commission.save({ session });
        await require('../Models/commissionEventModel').create([{
          commission: commission._id, fromStatus, toStatus: 'reversed',
          note: 'Automatically reversed because the customer cancelled the booking.'
        }], { session });
      }

    });
  } catch (error) {
    if (error.code === 'BOOKING_NOT_FOUND') return res.status(404).json({ error: error.message });
    if (error.code === 'BOOKING_NOT_CANCELLABLE') return res.status(409).json({ error: error.message });
    throw error;
  } finally {
    await session.endSession();
  }
  res.json({ message: 'Booking cancelled. Any refund due will be handled by the operations team.', booking });
}));

router.get('/my/bookings', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in.' });
  const bookings = await Booking.find({ customerUser: req.session.userId }).populate('car', 'name brand model imageUrl').sort({ createdAt: -1 }).lean();
  res.json({ bookings });
}));

router.get('/admin/users', requireAdmin, asyncRoute(async (req, res) => {
  const users = await require('../Models/userModel').find().select('fullname email createdAt').sort({ createdAt: -1 }).limit(500).lean();
  res.json({ users });
}));

router.get('/admin/login-activity', requireAdmin, asyncRoute(async (req, res) => {
  const LoginActivity = require('../Models/loginActivityModel');
  const activity = await LoginActivity.find().select('email event ipAddress userAgent createdAt').sort({ createdAt: -1 }).limit(200).lean();
  res.json({ activity });
}));

router.get('/admin/bookings', requireAdmin, asyncRoute(async (req, res) => {
  const bookings = await Booking.find().populate('car').sort({ createdAt: -1 }).lean();
  res.json({ bookings });
}));



router.post('/admin/payments/:id/refund', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid payment ID.' });
  const session = await mongoose.startSession();
  let payment;
  let booking;
  try {
    await session.withTransaction(async () => {
      const Payment = require('../Models/paymentModel');
      payment = await Payment.findById(req.params.id).session(session);
      if (!payment) {
        const error = new Error('Payment not found.');
        error.code = 'PAYMENT_NOT_FOUND';
        throw error;
      }
      if (!['completed','partially_refunded'].includes(payment.status)) {
        const error = new Error('This payment has no refundable balance.');
        error.code = 'PAYMENT_NOT_REFUNDABLE';
        throw error;
      }
      booking = await Booking.findById(payment.booking).session(session);
      if (!booking) {
        const error = new Error('Linked booking not found.');
        error.code = 'BOOKING_NOT_FOUND';
        throw error;
      }
      const alreadyRefunded = Number(payment.amountRefunded || 0);
      const refundableBalance = Math.round((payment.amount - alreadyRefunded) * 100) / 100;
      const requestedRefund = req.body.amount === undefined || req.body.amount === '' ? refundableBalance : Number(req.body.amount);
      if (!Number.isFinite(requestedRefund) || requestedRefund <= 0 || requestedRefund > refundableBalance + 0.001) {
        const error = new Error('Refund amount must be greater than zero and cannot exceed this payment’s remaining refundable balance.');
        error.code = 'INVALID_REFUND_AMOUNT';
        throw error;
      }
      if (requestedRefund > Number(booking.amountPaid || 0) + 0.001) {
        const error = new Error('Refund exceeds the booking’s recorded net payments. Reconcile the payment ledger first.');
        error.code = 'REFUND_EXCEEDS_BOOKING_BALANCE';
        throw error;
      }
      payment.amountRefunded = Math.round((alreadyRefunded + requestedRefund) * 100) / 100;
      payment.status = payment.amountRefunded >= payment.amount - 0.001 ? 'refunded' : 'partially_refunded';
      payment.refundedAt = new Date();
      payment.notes = [payment.notes, String(req.body.reason || 'Refund recorded by administrator').trim().slice(0, 300), 'Refund: ' + requestedRefund.toFixed(2) + ' ' + payment.currency].filter(Boolean).join(' | ').slice(0, 500);
      await payment.save({ session });
      booking.amountPaid = Math.max(0, Math.round((booking.amountPaid - requestedRefund) * 100) / 100);
      booking.paymentStatus = booking.amountPaid === 0
        ? (payment.amountRefunded > 0 ? 'refunded' : 'unpaid')
        : booking.amountPaid + 0.001 >= booking.totalPrice ? 'paid' : 'partial';
      await booking.save({ session });      const lenderPayout = await require('../Models/lenderPayoutModel').findOne({ booking: booking._id }).session(session);
      if (lenderPayout) {
        if (lenderPayout.status === 'paid') {
          const error = new Error('The lender payout has already been released. Reconcile the lender settlement before recording a refund.');
          error.code = 'PAYOUT_ALREADY_RELEASED';
          throw error;
        }
        if (['pending','approved','held'].includes(lenderPayout.status)) {
          lenderPayout.status = booking.paymentStatus === 'refunded' ? 'reversed' : 'held';
          lenderPayout.notes = 'Held or reversed automatically because a booking refund was recorded; administrator review required.';
          await lenderPayout.save({ session });
        }
      }
      const Commission = require('../Models/commissionModel');
      const commission = await Commission.findOne({ booking: booking._id }).session(session);
      if (commission && ['pending','approved'].includes(commission.status)) {
        const fromStatus = commission.status;
        commission.status = 'reversed';
        await commission.save({ session });
        await require('../Models/commissionEventModel').create([{
          commission: commission._id, fromStatus, toStatus: 'reversed',
          actorAdmin: req.session.adminId || null,
          note: 'Automatically reversed because the linked booking payment was refunded.'
        }], { session });
      }
    });
  } catch (error) {
    if (error.code === 'PAYMENT_NOT_FOUND') return res.status(404).json({ error: error.message });
    if (['PAYMENT_NOT_REFUNDABLE','BOOKING_NOT_FOUND','INVALID_REFUND_AMOUNT','REFUND_EXCEEDS_BOOKING_BALANCE','PAYOUT_ALREADY_RELEASED'].includes(error.code)) return res.status(409).json({ error: error.message });
    throw error;
  } finally {
    await session.endSession();
  }
  res.json({ message: 'Refund recorded. Coordinate the actual transfer through the payment provider or bank.', payment, booking });
}));

router.get('/admin/payments', requireAdmin, asyncRoute(async (req, res) => {
  const payments = await require('../Models/paymentModel').find().populate('booking','customerName totalPrice currency').sort({ createdAt: -1 }).limit(500).lean();
  res.json({ payments });
}));

router.patch('/admin/bookings/:id/status', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  const transitions = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['active', 'cancelled'],
    active: ['completed', 'cancelled'],
    completed: [],
    cancelled: []
  };
  const nextStatus = String(req.body.status || '');
  if (!Object.prototype.hasOwnProperty.call(transitions, nextStatus)) return res.status(400).json({ error: 'Invalid booking status.' });

  const session = await mongoose.startSession();
  let booking;
  let commission = null;
  try {
    await session.withTransaction(async () => {
      booking = await Booking.findById(req.params.id).session(session);
      if (!booking) {
        const error = new Error('Booking not found.');
        error.code = 'BOOKING_NOT_FOUND';
        throw error;
      }
      if (booking.status !== nextStatus && !transitions[booking.status].includes(nextStatus)) {
        const error = new Error(`Booking cannot move from ${booking.status} to ${nextStatus}.`);
        error.code = 'INVALID_BOOKING_TRANSITION';
        throw error;
      }

      if (nextStatus === 'confirmed' && booking.lender && booking.lenderApprovalStatus !== 'approved') {
        const overrideReason = String(req.body.overrideReason || '').trim();
        if (req.body.overrideLenderApproval !== true || overrideReason.length < 8) {
          const error = new Error('This vehicle requires lender approval. Use an explicit administrator override with a reason of at least 8 characters.');
          error.code = 'LENDER_APPROVAL_REQUIRED';
          throw error;
        }
        booking.lenderApprovalStatus = 'approved';
        booking.lenderDecisionAt = new Date();
        booking.lenderDecisionNote = 'Administrator override: ' + overrideReason.slice(0, 260);
      }

      if (booking.status !== nextStatus) {
        booking.status = nextStatus;
        await booking.save({ session });
      }

      // Completion and its commission ledger entry commit together. The unique
      // commission.booking index prevents duplicate payouts under concurrent requests.
      if (nextStatus === 'completed' && booking.agent) {
        const Agent = require('../Models/agentModel');
        const Commission = require('../Models/commissionModel');
        commission = await Commission.findOne({ booking: booking._id }).session(session);
        if (!commission) {
          const agent = await Agent.findById(booking.agent).session(session);
          if (agent) {
            const lender = booking.lender ? await require('../Models/lenderModel').findById(booking.lender).session(session) : null;
            const commissionBasis = booking.lender && lender ? Math.round(booking.totalPrice * lender.platformFeePercent) / 100 : booking.totalPrice;
            const amount = agent.commissionType === 'percentage'
              ? Math.round(commissionBasis * agent.commissionValue) / 100
              : Math.min(agent.commissionValue, commissionBasis);
            const created = await Commission.create([{
              booking: booking._id, agent: agent._id, agentIdSnapshot: booking.agentIdSnapshot || agent.agentId,
              basisAmount: commissionBasis, currency: booking.currency,
              ruleType: agent.commissionType, ruleValue: agent.commissionValue,
              amount: Math.round(amount * 100) / 100
            }], { session });
            commission = created[0];
          }
        }
      } else if (nextStatus === 'cancelled') {
        const Commission = require('../Models/commissionModel');
        commission = await Commission.findOne({ booking: booking._id }).session(session);
        if (commission && ['pending','approved'].includes(commission.status)) {
          const fromStatus = commission.status;
          commission.status = 'reversed';
          await commission.save({ session });
          await require('../Models/commissionEventModel').create([{
            commission: commission._id, fromStatus, toStatus: 'reversed',
            actorAdmin: req.session.adminId || null,
            note: 'Automatically reversed because the administrator cancelled the booking.'
          }], { session });
        }
      }
      if (nextStatus === 'completed' && booking.lender) {
        const Lender = require('../Models/lenderModel');
        const LenderPayout = require('../Models/lenderPayoutModel');
        const existingPayout = await LenderPayout.findOne({ booking: booking._id }).session(session);
        if (!existingPayout) {
          const lender = await Lender.findById(booking.lender).session(session);
          if (lender) {
            const grossAmount = Math.round(Number(booking.totalPrice) * 100) / 100;
            const platformFeePercent = Number(lender.platformFeePercent || 0);
            const platformFeeAmount = Math.round(grossAmount * platformFeePercent) / 100;
            const fullyPaid = booking.paymentStatus === 'paid' && booking.amountPaid + 0.001 >= booking.totalPrice;
            await LenderPayout.create([{
              booking: booking._id, lender: lender._id, grossAmount, platformFeePercent,
              platformFeeAmount, payoutAmount: Math.max(0, Math.round((grossAmount - platformFeeAmount) * 100) / 100),
              currency: booking.currency, status: fullyPaid ? 'pending' : 'held',
              notes: fullyPaid ? '' : 'Held automatically until the booking is fully paid.'
            }], { session });
          }
        }
      }
      if (nextStatus === 'cancelled' && booking.lender) {
        const LenderPayout = require('../Models/lenderPayoutModel');
        const payout = await LenderPayout.findOne({ booking: booking._id }).session(session);
        if (payout && ['pending','approved','held'].includes(payout.status)) {
          payout.status = 'reversed';
          payout.notes = 'Automatically reversed because the administrator cancelled the booking.';
          payout.actorAdmin = req.session.adminId || null;
          await payout.save({ session });
        }
      }
    });
  } catch (error) {
    if (error.code === 'BOOKING_NOT_FOUND') return res.status(404).json({ error: error.message });
    if (['INVALID_BOOKING_TRANSITION','LENDER_APPROVAL_REQUIRED'].includes(error.code)) return res.status(409).json({ error: error.message });
    if (error.code === 11000) {
      const [existingCommission, existingPayout] = await Promise.all([
        require('../Models/commissionModel').findOne({ booking: req.params.id }),
        require('../Models/lenderPayoutModel').findOne({ booking: req.params.id })
      ]);
      if (!existingCommission && !existingPayout) throw error;
      commission = existingCommission;
      booking = await Booking.findById(req.params.id);
    } else {
      throw error;
    }
  } finally {
    await session.endSession();
  }
  res.json({ message: 'Booking status updated.', booking, commission });
}));


router.get('/my/payments', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in.' });
  const Payment = require('../Models/paymentModel');
  // Include older payments created before an agent-created booking was claimed
  // by the customer; the booking ownership is the durable relationship.
  const bookingIds = await Booking.find({ customerUser: req.session.userId }).distinct('_id');
  const payments = await Payment.find({
    $or: [
      { customerUser: req.session.userId },
      { booking: { $in: bookingIds } }
    ]
  }).populate('booking', 'customerName totalPrice currency status')
    .sort({ createdAt: -1 }).lean();
  res.json({ payments });
}));

// Record a real payment only after the funds have been received/confirmed externally.
router.post('/admin/bookings/:id/payments', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  const amount = Number(req.body.amount);
  const method = String(req.body.method || '');
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero.' });
  if (!['cash','card','bank_transfer','online'].includes(method)) return res.status(400).json({ error: 'Select a supported payment method.' });
  const session = await mongoose.startSession();
  let payment;
  let updatedBooking;
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(req.params.id).session(session);
      if (!booking) {
        const error = new Error('Booking not found.');
        error.code = 'BOOKING_NOT_FOUND';
        throw error;
      }
      if (booking.status === 'cancelled') {
        const error = new Error('Payments cannot be added to a cancelled booking.');
        error.code = 'BOOKING_CANCELLED';
        throw error;
      }
      const outstanding = Math.max(0, Math.round((booking.totalPrice - booking.amountPaid) * 100) / 100);
      if (amount > outstanding + 0.001) {
        const error = new Error('Payment exceeds the outstanding booking balance.');
        error.code = 'PAYMENT_EXCEEDS_BALANCE';
        throw error;
      }
      const created = await require('../Models/paymentModel').create([{
        booking: booking._id, customerUser: booking.customerUser || null,
        amount: Math.round(amount * 100) / 100, currency: booking.currency,
        method, reference: String(req.body.reference || '').trim().slice(0, 120),
        receivedBy: String(req.body.receivedBy || '').trim().slice(0, 120),
        notes: String(req.body.notes || '').trim().slice(0, 500)
      }], { session });
      payment = created[0];
      booking.amountPaid = Math.round((booking.amountPaid + amount) * 100) / 100;
      booking.paymentStatus = booking.amountPaid >= booking.totalPrice ? 'paid' : 'partial';
      await booking.save({ session });
      if (booking.status === 'completed' && booking.paymentStatus === 'paid') {
        const payout = await require('../Models/lenderPayoutModel').findOne({ booking: booking._id }).session(session);
        if (payout && payout.status === 'held') {
          payout.status = 'pending';
          payout.notes = 'Booking is now fully paid; payout is ready for administrator review.';
          await payout.save({ session });
        }
      }
      updatedBooking = booking;
    });
  } catch (error) {
    if (['BOOKING_NOT_FOUND','BOOKING_CANCELLED','PAYMENT_EXCEEDS_BALANCE'].includes(error.code)) {
      return res.status(error.code === 'BOOKING_NOT_FOUND' ? 404 : 409).json({ error: error.message });
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.status(201).json({ message: 'Payment recorded.', payment, booking: updatedBooking });
}));


router.get('/rental-plans', asyncRoute(async (req, res) => {
  const RentalPlan = require('../Models/rentalPlanModel');
  let plans = await RentalPlan.find({ active: true }).sort({ durationDays: 1 }).lean();
  if (!plans.length) plans = [
    { code: 'daily', label: 'Daily', durationDays: 1, discountPercent: 0 },
    { code: 'weekly', label: 'Weekly', durationDays: 7, discountPercent: 0 },
    { code: 'monthly', label: 'Monthly', durationDays: 30, discountPercent: 0 }
  ];
  res.json({ plans });
}));

router.put('/admin/rental-plans/:code', requireAdmin, asyncRoute(async (req, res) => {
  const code = String(req.params.code || '');
  if (!['daily','weekly','monthly'].includes(code)) return res.status(400).json({ error: 'Invalid rental plan.' });
  const label = String(req.body.label || '').trim();
  const durationDays = Number(req.body.durationDays);
  const discountPercent = Number(req.body.discountPercent);
  if (!label || !Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365 || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) return res.status(400).json({ error: 'Provide a plan name, duration (1–365 days), and discount (0–100%).' });
  const plan = await require('../Models/rentalPlanModel').findOneAndUpdate(
    { code }, { code, label, durationDays, discountPercent, active: req.body.active !== false },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  res.json({ plan });
}));

router.post('/taxi-rides', asyncRoute(async (req, res) => {
  const customerUser = req.session && req.session.userId ? req.session.userId : null;
  const customerName = String(req.body.customerName || '').trim();
  const customerEmail = String(req.body.customerEmail || '').trim().toLowerCase();
  const customerPhone = String(req.body.customerPhone || '').trim();
  const pickupAddress = String(req.body.pickupAddress || '').trim();
  const dropoffAddress = String(req.body.dropoffAddress || '').trim();
  const scheduledAt = new Date(req.body.scheduledAt);
  const passengers = Number(req.body.passengers || 1);
  const vehicleType = String(req.body.vehicleType || 'standard');
  if (!customerName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || !customerPhone || !pickupAddress || !dropoffAddress || !Number.isFinite(scheduledAt.getTime()) || scheduledAt < new Date() || !Number.isInteger(passengers) || passengers < 1 || passengers > 8 || !['standard','comfort','van'].includes(vehicleType)) return res.status(400).json({ error: 'Enter valid contact, pickup/drop-off, future pickup time, passenger count and vehicle type.' });
  const ride = await require('../Models/taxiRideModel').create({ customerUser, customerName, customerEmail, customerPhone, pickupAddress, dropoffAddress, scheduledAt, passengers, vehicleType });
  res.status(201).json({ message: 'Taxi request received. The operations team will confirm your fare and driver.', ride });
}));

router.get('/my/taxi-rides', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Sign in to view your taxi requests.' });
  const rides = await require('../Models/taxiRideModel').find({ customerUser: req.session.userId }).sort({ createdAt: -1 }).lean();
  res.json({ rides });
}));

router.get('/admin/taxi-rides', requireAdmin, asyncRoute(async (req, res) => {
  const rides = await require('../Models/taxiRideModel').find().sort({ scheduledAt: 1 }).lean();
  res.json({ rides });
}));

router.patch('/admin/taxi-rides/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid taxi request ID.' });
  const TaxiRide = require('../Models/taxiRideModel');
  const ride = await TaxiRide.findById(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Taxi request not found.' });
  const transitions = {
    requested: ['confirmed', 'driver_assigned', 'cancelled'],
    confirmed: ['driver_assigned', 'cancelled'],
    driver_assigned: ['on_trip', 'cancelled'],
    on_trip: ['completed'],
    completed: [],
    cancelled: []
  };
  const update = {};
  let nextStatus = ride.status;
  if (req.body.status !== undefined) {
    if (!Object.prototype.hasOwnProperty.call(transitions, req.body.status)) return res.status(400).json({ error: 'Invalid taxi ride status.' });
    if (req.body.status !== ride.status && !transitions[ride.status].includes(req.body.status)) {
      return res.status(409).json({ error: 'Taxi ride cannot move from ' + ride.status + ' to ' + req.body.status + '.' });
    }
    nextStatus = req.body.status;
    update.status = nextStatus;
  }
  if (req.body.driverId !== undefined) {
    if (req.body.status === 'cancelled') return res.status(400).json({ error: 'A cancelled ride cannot be assigned a driver in the same update.' });
    if (!mongoose.isValidObjectId(req.body.driverId)) return res.status(400).json({ error: 'Invalid driver account ID.' });
    if (!['requested','confirmed','driver_assigned'].includes(ride.status)) return res.status(409).json({ error: 'A driver cannot be assigned or changed after a taxi trip has started or ended.' });
    const driver = await require('../Models/driverModel').findOne({ _id: req.body.driverId, active: true }).select('fullName phone');
    if (!driver) return res.status(404).json({ error: 'Active driver account not found.' });
    update.driver = driver._id;
    update.driverName = driver.fullName;
    update.driverPhone = driver.phone;
    nextStatus = 'driver_assigned';
    update.status = nextStatus;
  }
  if (nextStatus === 'driver_assigned' && !(update.driver || ride.driver)) return res.status(409).json({ error: 'Assign an active driver before setting this ride to driver assigned.' });
  if (req.body.driverName !== undefined) update.driverName = String(req.body.driverName).trim().slice(0,120);
  if (req.body.driverPhone !== undefined) update.driverPhone = String(req.body.driverPhone).trim().slice(0,40);
  if (req.body.operatorNotes !== undefined) update.operatorNotes = String(req.body.operatorNotes).trim().slice(0,500);
  if (req.body.quotedFare !== undefined && req.body.quotedFare !== null && req.body.quotedFare !== '') {
    const fare = Number(req.body.quotedFare);
    if (!Number.isFinite(fare) || fare < 0) return res.status(400).json({ error: 'Taxi fare must be zero or greater.' });
    update.quotedFare = Math.round(fare * 100) / 100;
  }
  const updatedRide = await TaxiRide.findOneAndUpdate({ _id: req.params.id, status: ride.status }, update, { returnDocument: 'after', runValidators: true });
  if (!updatedRide) return res.status(409).json({ error: 'Taxi request changed while you were editing it. Refresh and try again.' });
  res.json({ ride: updatedRide });
}));

// Location sharing is opt-in per booking. Admins cannot enable it on a customer's behalf.
router.post('/bookings/:id/location-consent', asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  if (req.body.consent !== true && req.body.consent !== false) return res.status(400).json({ error: 'Explicit consent value is required.' });
  const booking = await Booking.findById(req.params.id).select('+locationAccessTokenHash');
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (!hasBookingAccess(booking, req)) return res.status(403).json({ error: 'Valid booking access token required.' });
  booking.locationSharingConsent = req.body.consent;
  booking.locationSharingEnabled = req.body.consent;
  if (!req.body.consent) booking.lastSharedLocation = {};
  await booking.save();
  res.json({ message: req.body.consent ? 'Location sharing enabled by explicit consent.' : 'Location sharing stopped.', locationSharingEnabled: booking.locationSharingEnabled });
}));

router.post('/bookings/:id/location', asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  const { latitude, longitude } = req.body;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return res.status(400).json({ error: 'Valid numeric latitude and longitude are required.' });
  }
  const booking = await Booking.findById(req.params.id).select('+locationAccessTokenHash');
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (!hasBookingAccess(booking, req)) return res.status(403).json({ error: 'Valid booking access token required.' });
  if (!booking.locationSharingConsent || !booking.locationSharingEnabled) return res.status(403).json({ error: 'Location sharing is not enabled for this booking.' });
  booking.lastSharedLocation = { latitude, longitude, updatedAt: new Date() };
  await booking.save();
  res.json({ message: 'Location updated while sharing is enabled.' });
}));

router.get('/admin/location-sharing', requireAdmin, asyncRoute(async (req, res) => {
  const bookings = await Booking.find({ locationSharingConsent: true, locationSharingEnabled: true, 'lastSharedLocation.updatedAt': { $exists: true } })
    .select('customerName customerEmail car lastSharedLocation').populate('car', 'name brand model').lean();
  res.json({ locations: bookings });
}));

module.exports = router;
