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
