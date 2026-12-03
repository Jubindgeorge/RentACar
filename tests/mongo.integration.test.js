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
