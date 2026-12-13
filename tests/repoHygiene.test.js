const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const test = require('node:test');

test('generated node_modules dependencies stay out of version control', () => {
  const ignoreRules = fs.readFileSync('.gitignore', 'utf8');
  assert.match(ignoreRules, /^node_modules\/$/m);
  const tracked = execFileSync('git', ['ls-files', '--', 'node_modules'], { encoding: 'utf8' }).trim();
  assert.equal(tracked, '', 'node_modules must be installed from package-lock.json, not committed');
});
