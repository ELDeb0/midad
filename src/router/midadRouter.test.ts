import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoutePath,
  getTopLevelNavDestination,
  getViewTitleAr,
  parseRoute,
} from './midadRouter.ts';

describe('midadRouter', () => {
  it('parses all required web routes accurately', () => {
    assert.deepEqual(parseRoute('/'), {view: 'home'});
    assert.deepEqual(parseRoute('/read/page/25'), {view: 'reader', page: 25});
    assert.deepEqual(parseRoute('/read/2/255'), {view: 'reader', surah: 2, ayah: 255});
    assert.deepEqual(parseRoute('/index', '?tab=search&q=الصبر'), {
      view: 'index',
      indexTab: 'search',
      searchQuery: 'الصبر',
    });
    assert.deepEqual(parseRoute('/khatma'), {view: 'khatma'});
    assert.deepEqual(parseRoute('/hifz'), {view: 'hifz'});
    assert.deepEqual(parseRoute('/reciters'), {view: 'reciters'});
    assert.deepEqual(parseRoute('/notes'), {view: 'notes'});
    assert.deepEqual(parseRoute('/share'), {view: 'share'});
    assert.deepEqual(parseRoute('/settings', '?section=storage'), {
      view: 'settings',
      settingsSection: 'storage',
    });
    assert.deepEqual(parseRoute('/more'), {view: 'more'});
  });

  it('routes unknown paths and out-of-range Mushaf/Surah routes to notFound', () => {
    assert.deepEqual(parseRoute('/random-missing-page'), {view: 'notFound'});
    assert.deepEqual(parseRoute('/read/page/999'), {view: 'notFound'});
    assert.deepEqual(parseRoute('/read/page/0'), {view: 'notFound'});
    assert.deepEqual(parseRoute('/read/200/1'), {view: 'notFound'});
    assert.deepEqual(parseRoute('/read/1/99'), {view: 'notFound'});
  });

  it('builds canonical paths round-tripping cleanly', () => {
    assert.equal(buildRoutePath({view: 'home'}), '/');
    assert.equal(buildRoutePath({view: 'reader', page: 42}), '/read/page/42');
    assert.equal(buildRoutePath({view: 'reader', surah: 18, ayah: 10}), '/read/18/10');
    assert.equal(
      buildRoutePath({view: 'index', indexTab: 'bookmarks'}),
      '/index?tab=bookmarks'
    );
    assert.equal(
      buildRoutePath({view: 'settings', settingsSection: 'sources'}),
      '/settings?section=sources'
    );
  });

  it('maps every sub-page cleanly into the 4 primary destinations', () => {
    assert.equal(getTopLevelNavDestination('home'), 'home');
    assert.equal(getTopLevelNavDestination('reader'), 'reader');
    assert.equal(getTopLevelNavDestination('index'), 'index');
    assert.equal(getTopLevelNavDestination('more'), 'more');
    assert.equal(getTopLevelNavDestination('khatma'), 'more');
    assert.equal(getTopLevelNavDestination('hifz'), 'more');
    assert.equal(getTopLevelNavDestination('reciters'), 'more');
    assert.equal(getTopLevelNavDestination('notes'), 'more');
    assert.equal(getTopLevelNavDestination('share'), 'more');
    assert.equal(getTopLevelNavDestination('settings'), 'more');
  });

  it('returns clear Arabic titles for every route and settings section', () => {
    assert.equal(getViewTitleAr('khatma'), 'الختمة المرنة');
    assert.equal(getViewTitleAr('settings', 'guide'), 'كيف أستخدم مِداد؟');
    assert.equal(getViewTitleAr('settings', 'appearance'), 'الخطوط والمظهر');
    assert.equal(getViewTitleAr('notFound'), 'الصفحة غير موجودة');
  });
});
