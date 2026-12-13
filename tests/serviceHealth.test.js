const assert = require('node:assert/strict');
const test = require('node:test');
const createServiceHealthHandler = require('../middleware/serviceHealth');

function invoke(readyState) {
  const response = {
    statusCode: 200,
    headers: {},
    body: null,
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  createServiceHealthHandler({ readyState })({}, response);
  return response;
}

test('health probe reports ready when MongoDB is connected', () => {
  const response = invoke(1);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.database, 'connected');
  assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('health probe reports unavailable while MongoDB is disconnected', () => {
  const response = invoke(0);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.ok, false);
  assert.equal(response.body.database, 'disconnected');
});
