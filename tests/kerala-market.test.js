const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');
const Commission = require('../Models/commissionModel');
const LenderPayout = require('../Models/lenderPayoutModel');
const TaxiRide = require('../Models/taxiRideModel');

test('Kerala launch defaults new financial records to INR without rewriting stored records', () => {
  for (const Model of [Car, Booking, Commission, LenderPayout, TaxiRide]) {
    assert.equal(Model.schema.path('currency').defaultValue, 'INR', Model.modelName + ' currency default');
  }
  assert.equal(Car.schema.path('pickupLocation').defaultValue, 'Kerala');
});

test('
  }
});

test('public homepage and fleet fallback identify Kerala and INR, not UAE defaults', () => {
  const home = fs.readFileSync(path.join(__dirname, '../views/index.hbs'), 'utf8');
  const fleet = fs.readFileSync(path.join(__dirname, '../views/user/fleet.hbs'), 'utf8');
  assert.match(home, /Kerala/);
  assert.doesNotMatch(home, /UAE|United Arab Emirates/);
  assert.match(fleet, /car\.currency\|\|'INR'/);
  assert.match(fleet, /car\.pickupLocation\|\|'Kerala'/);
});
