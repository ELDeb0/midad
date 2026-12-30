import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePassword,
  getCooldownSeconds,
  isValidGender,
  sanitizePlainText,
  validateDisplayName,
  validateEmail,
  validatePasswordConfirm,
} from './accountValidation.ts';

describe('accountValidation', () => {
  it('accepts valid 2+ word Arabic and Latin names', () => {
    assert.equal(validateDisplayName('عمر سعيد').valid, true);
    assert.equal(validateDisplayName('  فاطمة   الزهراء  ').normalized, 'فاطمة الزهراء');
    assert.equal(validateDisplayName('Omar Said').valid, true);
    assert.equal(validateDisplayName("Maryam O'Connor-Ali").valid, true);
  });

  it('rejects single words, digits, emojis, symbols, URLs, HTML, and repeated junk names', () => {
    assert.equal(validateDisplayName('عمر').valid, false);
    assert.equal(validateDisplayName('Omar123 Said').valid, false);
    assert.equal(validateDisplayName('عمر ٢ سعيد').valid, false);
    assert.equal(validateDisplayName('عمر 🌟 سعيد').valid, false);
    assert.equal(validateDisplayName('Omar @Said').valid, false);
    assert.equal(validateDisplayName('<b>Omar</b> Said').valid, false);
    assert.equal(validateDisplayName('https://evil.com test').valid, false);
    assert.equal(validateDisplayName('ااا ببب').valid, false);
    assert.equal(validateDisplayName('aaa bbb').valid, false);
    assert.equal(validateDisplayName('عمر ا').valid, false);
    assert.equal(validateDisplayName('a'.repeat(45) + ' ' + 'b'.repeat(45)).valid, false);
  });

  it('validates and normalizes email addresses strictly', () => {
    const ok = validateEmail('  Omar.Said@Example.COM  ');
    assert.equal(ok.valid, true);
    assert.equal(ok.normalized, 'omar.said@example.com');
    const bidi = validateEmail('\u200F\u202Areader@example.com\u202C\uFEFF');
    assert.equal(bidi.valid, true);
    assert.equal(bidi.normalized, 'reader@example.com');
    assert.equal(validateEmail('not-an-email').valid, false);
    assert.equal(validateEmail('omar@localhost').valid, false);
    assert.equal(validateEmail('').valid, false);
  });

  it('enforces strong password rules and rejects email username substrings', () => {
    assert.equal(evaluatePassword('   ').valid, false);
    assert.equal(evaluatePassword('Ab1!').valid, false);
    assert.equal(evaluatePassword('abcdefgh1!').valid, false); // no uppercase
    assert.equal(evaluatePassword('ABCDEFGH1!').valid, false); // no lowercase
    assert.equal(evaluatePassword('Abcdefgh!').valid, false); // no digit
    assert.equal(evaluatePassword('Abcdefgh1').valid, false); // no special
    assert.equal(evaluatePassword('Omar@1234!', 'omar@example.com').valid, false); // contains email user

    const strong = evaluatePassword('Midad#2026!', 'reader@example.com');
    assert.equal(strong.valid, true);
    assert.equal(strong.level, 'excellent');
    assert.equal(strong.labelAr, 'ممتازة');
  });

  it('checks password confirmation, gender allowlist, sanitization, and backoff', () => {
    assert.equal(validatePasswordConfirm('Midad#2026!', 'Midad#2026!'), null);
    assert.notEqual(validatePasswordConfirm('Midad#2026!', 'Other#2026!'), null);
    assert.equal(isValidGender('male'), true);
    assert.equal(isValidGender('female'), true);
    assert.equal(isValidGender('other'), false);
    assert.equal(sanitizePlainText('<script>x</script>  أهلاً  بك\u0000'), 'x أهلاً بك');
    assert.equal(getCooldownSeconds(4), 0);
    assert.equal(getCooldownSeconds(5), 15);
    assert.equal(getCooldownSeconds(6), 30);
    assert.equal(getCooldownSeconds(20), 300);
  });
});
