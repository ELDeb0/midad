import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {extractErrorInfo, getAuthErrorMessageAr} from './authErrorMessages.ts';

describe('authErrorMessages', () => {
  it('maps core Firebase Auth and configuration errors cleanly without leaking raw codes', () => {
    const cases: Array<[string, string]> = [
      ['auth/operation-not-allowed', 'غير مفعّل'],
      ['auth/unauthorized-domain', 'النطاقات المصرّح بها'],
      ['auth/api-key-not-valid', 'مفتاح الاتصال'],
      ['auth/invalid-credential', 'غير صحيحة'],
      ['auth/user-not-found', 'غير صحيحة'],
      ['auth/wrong-password', 'غير صحيحة'],
      ['auth/invalid-email', 'صيغة البريد'],
      ['auth/email-already-in-use', 'مسجّل بالفعل'],
      ['auth/weak-password', 'شروط الأمان'],
      ['auth/expired-action-code', 'انتهت صلاحية'],
      ['auth/invalid-action-code', 'تم استخدامه مسبقاً'],
      ['auth/network-request-failed', 'تعذّر الاتصال'],
      ['auth/too-many-requests', 'إيقاف المحاولات'],
      ['auth/unauthorized-continue-uri', 'توجيه رابط'],
      ['auth/operation-not-supported-in-this-environment', 'حفظ الجلسة'],
      ['permission-denied', 'قاعدة البيانات'],
    ];

    for (const [code, expectedSubstring] of cases) {
      const res = getAuthErrorMessageAr({code});
      assert.equal(res.code, code);
      assert.ok(
        res.messageAr.includes(expectedSubstring),
        `Expected "${res.messageAr}" to include "${expectedSubstring}"`
      );
      assert.equal(
        res.messageAr.includes('auth/'),
        false,
        `User-facing message should never expose raw auth code: ${res.messageAr}`
      );
    }
  });

  it('extracts Firestore error codes from serialized FirestoreErrorInfo JSON strings', () => {
    const err = new Error(
      JSON.stringify({
        operationType: 'create',
        path: 'users/abc',
        error: 'Missing or insufficient permissions (permission-denied)',
      })
    );
    const info = extractErrorInfo(err);
    assert.equal(info.code, 'permission-denied');
    const mapped = getAuthErrorMessageAr(err);
    assert.equal(mapped.code, 'permission-denied');
  });

  it('detects PASSWORD_LOGIN_DISABLED in error messages', () => {
    const mapped = getAuthErrorMessageAr(new Error('400 PASSWORD_LOGIN_DISABLED'));
    assert.equal(mapped.code, 'auth/operation-not-allowed');
  });
});
