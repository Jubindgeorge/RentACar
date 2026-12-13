const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');
const Commission = require('../Models/commissionModel');
const LenderPayout = require('../Models/lenderPayoutModel');
const TaxiRide = require('../Models/taxiRideModel');

test('Kerala launch defaults new financial records to INR and new cars to Kerala', () => {
  for (const Model of [Car, Booking, Commission, LenderPayout, TaxiRide]) {
    assert.equal(Model.schema.path('currency').defaultValue, 'INR', Model.modelName + ' currency default');
  }
  assert.equal(Car.schema.path('pickupLocation').defaultValue, 'Kerala');
});

test('public and staff pages use Kerala/INR defaults rather than UAE defaults', () => {
  const home = fs.readFileSync(path.join(__dirname, '../views/index.hbs'), 'utf8');
  const fleet = fs.readFileSync(path.join(__dirname, '../views/user/fleet.hbs'), 'utf8');
  const admin = fs.readFileSync(path.join(__dirname, '../views/admin/dashboard.hbs'), 'utf8');
  const agent = fs.readFileSync(path.join(__dirname, '../views/agent/dashboard.hbs'), 'utf8');
  const lender = fs.readFileSync(path.join(__dirname, '../views/lender/dashboard.hbs'), 'utf8');
  assert.match(home, /Kerala/);
  assert.doesNotMatch(home, /UAE|United Arab Emirates/);
  assert.match(fleet, /car\\.currency\\|\\|'INR'/);
  assert.match(fleet, /car\\.pickupLocation\\|\\|'Kerala'/);\n  assert.doesNotMatch(fleet, /Abu Dhabi/);
  for (const page of [admin, agent, lender]) assert.doesNotMatch(page, /AED/);
});
