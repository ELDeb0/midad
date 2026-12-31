import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuthActionUrl,
  getAuthActionCodeSettings,
  parseAuthActionParams,
} from './authActionHelpers.ts';

describe('authActionHelpers', () => {
  it('builds canonical /auth/action URL from explicit or origin base without double slashes', () => {
    assert.equal(buildAuthActionUrl('https://midad.app/'), 'https://midad.app/auth/action');
    assert.equal(buildAuthActionUrl('https://midad.app'), 'https://midad.app/auth/action');
    const settings = getAuthActionCodeSettings('https://midad.app/');
    assert.deepEqual(settings, {
      url: 'https://midad.app/auth/action',
      handleCodeInApp: false,
    });
  });

  it('parses verifyEmail and resetPassword action query parameters cleanly', () => {
    assert.deepEqual(
      parseAuthActionParams('?mode=verifyEmail&oobCode=abc123&lang=ar'),
      {
        mode: 'verifyEmail',
        rawMode: 'verifyEmail',
        oobCode: 'abc123',
        continueUrl: null,
        lang: 'ar',
      }
    );

    assert.deepEqual(
      parseAuthActionParams('?mode=resetPassword&oobCode=xyz987&continueUrl=https://midad.app/account'),
      {
        mode: 'resetPassword',
        rawMode: 'resetPassword',
        oobCode: 'xyz987',
        continueUrl: 'https://midad.app/account',
        lang: null,
      }
    );
  });

  it('flags missing or unsupported action modes safely', () => {
    assert.equal(parseAuthActionParams('').mode, 'missing');
    assert.equal(parseAuthActionParams('?oobCode=only-code').mode, 'missing');
    assert.equal(parseAuthActionParams('?mode=somethingElse&oobCode=123').mode, 'unsupported');
  });
});
