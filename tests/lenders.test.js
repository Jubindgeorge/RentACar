const test = require('node:test');
const assert = require('node:assert/strict');
const Lender = require('../Models/lenderModel');
const LenderPayout = require('../Models/lenderPayoutModel');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');
const lenders = require('../routes/lenders');

test('lender accounts have unique generated IDs and explicit verification states',()=>{
  assert.equal(Lender.schema.path('lenderId').options.unique,true);
  assert.equal(Lender.schema.path('verificationStatus').options.default,'pending');
  assert.equal(Lender.schema.path('password').options.select,false);
  assert.deepEqual(Lender.schema.path('verificationStatus').enumValues,['pending','approved','rejected','suspended']);
});

test('lender-owned vehicles require an explicit approval state and owner reference',()=>{
  assert.equal(Car.schema.path('owner').options.ref,'Lender');
  assert.equal(Car.schema.path('approvalStatus').options.default,'approved');
  assert.deepEqual(Car.schema.path('approvalStatus').enumValues,['pending','approved','rejected','suspended']);
});

test('bookings record lender decision separately from the general booking lifecycle',()=>{
  assert.equal(Booking.schema.path('lender').options.ref,'Lender');
  assert.deepEqual(Booking.schema.path('lenderApprovalStatus').enumValues,['not_required','pending','approved','rejected']);
});

test('lender payout ledger is unique per booking and has controlled payout transitions',()=>{
  assert.equal(LenderPayout.schema.path('booking').options.unique,true);
  assert.deepEqual(LenderPayout.schema.path('status').enumValues,['pending','approved','paid','held','reversed']);
});

test('lender APIs expose registration, document upload, owner-scoped bookings and admin review',()=>{
  const paths=lenders.stack.filter(x=>x.route).map(x=>x.route.path);
  for(const path of ['/register','/login','/me','/documents','/cars','/cars/:id','/bookings/:id/decision','/admin','/admin/:id','/admin/cars/:id/review','/admin/payouts/:id/status'])assert.ok(paths.includes(path),path);
});

test('lender booking decisions are owner-scoped and atomically transition pending requests',()=>{
  const source=require('fs').readFileSync(require.resolve('../routes/lenders'),'utf8');
  assert.match(source,/findOneAndUpdate\(/);
  assert.match(source,/lender:req\.session\.lenderId,status:'pending',lenderApprovalStatus:'pending'/);
  assert.match(source,/lenderApprovalStatus:decision==='accept'\?'approved':'rejected'/);
});
test('lender payouts are held until full payment and platform fee funds agent commission',()=>{
  const source=require('fs').readFileSync(require.resolve('../routes/api'),'utf8');
  assert.match(source,/fullyPaid \? 'pending' : 'held'/);
  assert.match(source,/commissionBasis = booking\.lender && lender \? Math\.round\(booking\.totalPrice \* lender\.platformFeePercent\) \/ 100/);
  assert.match(source,/PAYOUT_ALREADY_RELEASED/);
});
