import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';
const { allowedDesktopRequest } = sourceLoader()('lib/desktop-request.ts');
test('desktop gate is fail closed and does not change personal Web access', () => {
  assert.equal(allowedDesktopRequest(undefined, undefined, null), true);
  assert.equal(allowedDesktopRequest('1', undefined, null), false);
  assert.equal(allowedDesktopRequest('1', 'secret', 'other'), false);
  assert.equal(allowedDesktopRequest('1', 'secret', 'secret'), true);
});
