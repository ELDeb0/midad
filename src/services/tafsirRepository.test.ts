import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeTafsirHtmlToText} from './tafsirRepository.ts';

describe('tafsirRepository sanitizer', () => {
  it('strips raw HTML tags, scripts, and decodes entities while keeping paragraphs', () => {
    const raw =
      '<p lang="ar" class="ar ">الفقرة الأولى &amp; فيها &quot;بيان&quot;.</p><script>alert(1)</script><p>الفقرة الثانية&nbsp;مع<br/>سطر جديد.</p>';
    const cleaned = sanitizeTafsirHtmlToText(raw);
    assert.ok(!cleaned.includes('<p'));
    assert.ok(!cleaned.includes('<script'));
    assert.ok(!cleaned.includes('alert(1)'));
    assert.ok(!cleaned.includes('&amp;'));
    assert.ok(!cleaned.includes('&quot;'));
    assert.ok(cleaned.includes('الفقرة الأولى & فيها "بيان".'));
    assert.ok(cleaned.includes('\n\n'));
    assert.ok(cleaned.includes('الفقرة الثانية مع\nسطر جديد.'));
  });

  it('handles empty input gracefully', () => {
    assert.equal(sanitizeTafsirHtmlToText(''), '');
    assert.equal(sanitizeTafsirHtmlToText('<p>   </p>'), '');
  });
});
