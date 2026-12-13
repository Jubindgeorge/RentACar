const mongoose = require('mongoose');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');

// Serialize competing reservations for a vehicle by writing its version inside
// the same MongoDB transaction as the overlap check and booking insert.
async function createBookingWithoutOverlap(carId, start, end, data) {
  const session = await mongoose.startSession();
  let booking;
  try {
    await session.withTransaction(async () => {
      const car = await Car.findOneAndUpdate(
        { _id: carId, available: true, $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }] },
        { $inc: { bookingVersion: 1 } },
        { returnDocument: 'after', session }
      );
      if (!car) {
        const error = new Error('Vehicle is not available.');
        error.code = 'VEHICLE_UNAVAILABLE';
        throw error;
      }
      const conflict = await Booking.exists({
        car: car._id,
        status: { $in: ['pending', 'confirmed', 'active'] },
        pickupAt: { $lt: end },
        dropoffAt: { $gt: start }
      }).session(session);
      if (conflict) {
        const error = new Error('Vehicle already has an overlapping booking.');
        error.code = 'BOOKING_CONFLICT';
        throw error;
      }
      const created = await Booking.create([{ ...data, car: car._id, pickupAt: start, dropoffAt: end, currency: car.currency }], { session });
      booking = created[0];
    });
    return booking;
  } finally {
    await session.endSession();
  }
}

module.exports = createBookingWithoutOverlap;
