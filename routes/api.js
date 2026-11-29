const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');
const requireAdmin = require('../middleware/requireAdmin');
const createBookingWithoutOverlap = require('../services/createBookingWithoutOverlap');

const router = express.Router();
function hasBookingAccess(booking, req) {
  const supplied = req.get('x-booking-token') || '';
  if (!booking.locationAccessTokenHash || !supplied) return false;
  const actual = crypto.createHash('sha256').update(supplied).digest();
  const expected = Buffer.from(booking.locationAccessTokenHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);


router.post('/admin/auth/bootstrap', asyncRoute(async (req, res) => {
  if (!process.env.ADMIN_BOOTSTRAP_TOKEN || !crypto.timingSafeEqual(
    Buffer.from(String(req.body.bootstrapToken || '')),
    Buffer.from(String(process.env.ADMIN_BOOTSTRAP_TOKEN))
  )) return res.status(403).json({ error: 'Invalid administrator setup token.' });
  const Admin = require('../Models/adminModel');
  if (await Admin.exists({})) return res.status(409).json({ error: 'An administrator account already exists. Ask an existing administrator to manage access.' });
  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) return res.status(400).json({ error: 'Enter a valid name/email and a password of at least 12 characters.' });
  const admin = await Admin.create({ fullName, email, password });
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.role = 'admin';
  req.session.adminId = admin._id.toString();
  req.session.adminAuthenticated = true;
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  res.status(201).json({ message: 'Administrator account created.', admin: { fullName, email } });
}));

router.post('/admin/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const Admin = require('../Models/adminModel');
  const admin = await Admin.findOne({ email, active: true }).select('+password');
  if (!admin || !(await admin.verifyPassword(password))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.role = 'admin';
  req.session.adminId = admin._id.toString();
  req.session.adminAuthenticated = true;
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  res.json({ message: 'Administrator signed in.', admin: { fullName: admin.fullName, email: admin.email } });
}));

router.get('/admin/auth/me', requireAdmin, asyncRoute(async (req, res) => {
  const admin = await require('../Models/adminModel').findById(req.session.adminId).select('fullName email active').lean();
  if (!admin || !admin.active) return res.status(401).json({ error: 'Administrator account is inactive.' });
  res.json({ admin });
}));

router.post('/admin/auth/logout', requireAdmin, (req, res, next) => {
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

router.get('/cars', asyncRoute(async (req, res) => {
  const filter = { available: true };
  if (req.query.category) filter.category = String(req.query.category).slice(0, 80);
  const cars = await Car.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ cars });
}));

router.get('/cars/:id', asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid car ID.' });
  const car = await Car.findOne({ _id: req.params.id, available: true }).lean();
  if (!car) return res.status(404).json({ error: 'Car not found or unavailable.' });
  res.json({ car });
}));

router.get('/admin/cars', requireAdmin, asyncRoute(async (req, res) => {
  const cars = await Car.find().sort({ createdAt: -1 }).lean();
  res.json({ cars });
}));

router.post('/admin/cars', requireAdmin, asyncRoute(async (req, res) => {
  const allowed = ['name','brand','model','year','category','transmission','fuel','seats','dailyRate','currency','imageUrl','description','pickupLocation','available'];
  const data = {};
  allowed.forEach(key => { if (req.body[key] !== undefined) data[key] = req.body[key]; });
  const car = await Car.create(data);
  res.status(201).json({ message: 'Car created.', car });
}));

router.patch('/admin/cars/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid car ID.' });
  const allowed = ['name','brand','model','year','category','transmission','fuel','seats','dailyRate','currency','imageUrl','description','pickupLocation','available'];
  const update = {};
  allowed.forEach(key => { if (req.body[key] !== undefined) update[key] = req.body[key]; });
  const car = await Car.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!car) return res.status(404).json({ error: 'Car not found.' });
  res.json({ message: 'Car updated.', car });
}));

router.delete('/admin/cars/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid car ID.' });
  const car = await Car.findByIdAndUpdate(req.params.id, { available: false }, { new: true });
  if (!car) return res.status(404).json({ error: 'Car not found.' });
  res.json({ message: 'Car marked unavailable; booking history is preserved.', car });
}));

router.post('/bookings', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in or register before requesting a booking.' });
  const { carId, customerName, customerPhone, pickupLocation, dropoffLocation, pickupAt, dropoffAt } = req.body;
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
  const locationAccessToken = crypto.randomBytes(32).toString('hex');
  const locationAccessTokenHash = crypto.createHash('sha256').update(locationAccessToken).digest('hex');
  let booking;
  try {
    booking = await createBookingWithoutOverlap(car._id, start, end, {
      locationAccessTokenHash, customerUser: req.session.userId,
      customerName: customer.fullname, customerEmail: customer.email,
      customerPhone: customerPhone.trim(), pickupLocation: pickupLocation.trim(),
      dropoffLocation: dropoffLocation.trim(), totalPrice: days * car.dailyRate
    });
  } catch (error) {
    if (error.code === 'BOOKING_CONFLICT') return res.status(409).json({ error: error.message });
    if (error.code === 'VEHICLE_UNAVAILABLE') return res.status(404).json({ error: error.message });
    throw error;
  }
  res.status(201).json({ message: 'Booking request received. Save the location access token securely; it is shown only once.', booking, locationAccessToken });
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

router.patch('/admin/bookings/:id/status', requireAdmin, asyncRoute(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  const allowed = ['pending','confirmed','active','completed','cancelled'];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: 'Invalid booking status.' });
  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.status === 'completed' && req.body.status !== 'completed') return res.status(409).json({ error: 'Completed bookings cannot be reopened through this endpoint.' });
  booking.status = req.body.status;
  await booking.save();
  let commission = null;
  if (booking.status === 'completed' && booking.agent) {
    const Agent = require('../Models/agentModel');
    const Commission = require('../Models/commissionModel');
    const agent = await Agent.findById(booking.agent);
    if (agent) {
      const existing = await Commission.findOne({ booking: booking._id });
      if (!existing) {
        const amount = agent.commissionType === 'percentage'
          ? Math.round(booking.totalPrice * agent.commissionValue) / 100
          : agent.commissionValue;
        commission = await Commission.create({
          booking: booking._id, agent: agent._id, agentIdSnapshot: booking.agentIdSnapshot || agent.agentId,
          basisAmount: booking.totalPrice, currency: booking.currency,
          ruleType: agent.commissionType, ruleValue: agent.commissionValue,
          amount: Math.round(amount * 100) / 100
        });
      } else commission = existing;
    }
  }
  res.json({ message: 'Booking status updated.', booking, commission });
}));


router.get('/my/payments', asyncRoute(async (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'Please sign in.' });
  const Payment = require('../Models/paymentModel');
  const payments = await Payment.find({ customerUser: req.session.userId })
    .populate('booking', 'customerName totalPrice currency status')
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
