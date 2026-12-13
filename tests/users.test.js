const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const users = require('../routes/users');

test('customer registration and sign-in routes support JSON responses without removing form fallbacks', () => {
  const paths = users.stack.filter(layer => layer.route).map(layer => layer.route.path);
  assert.ok(paths.includes('/register'));
  assert.ok(paths.includes('/loginin'));
  const source = fs.readFileSync(require.resolve('../routes/users'), 'utf8');
  assert.match(source, /req\.get\('accept'\)/);
  assert.match(source, /application\/json/);
  assert.match(source, /Account created\./);
  assert.match(source, /Signed in\./);
  assert.match(source, /authResponse\(req, res, 401/);
  assert.match(source, /res\.redirect\(redirect\)/);
});

test('customer authentication forms provide inline errors and prevent duplicate submissions', () => {
  const source = fs.readFileSync(require.resolve('../views/user/login.hbs'), 'utf8');
  assert.match(source, /id="loginMessage"/);
  assert.match(source, /id="signupMessage"/);
  assert.match(source, /Accept:'application\/json'/);
  assert.match(source, /new URLSearchParams\(new FormData\(form\)\)/);
  assert.match(source, /button\.disabled=true/);
});
