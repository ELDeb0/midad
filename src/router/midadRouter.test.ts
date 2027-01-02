import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoutePath,
  getTopLevelNavDestination,
  getViewTitleAr,
  parseRoute,
  sanitizeSafeInternalRedirect,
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
    assert.deepEqual(parseRoute('/hifz', '?mode=echo&surah=112&ayah=1'), {
      view: 'hifz',
      hifzMode: 'echo',
      surah: 112,
      ayah: 1,
    });
    assert.deepEqual(parseRoute('/hifz', '?mode=reveal&page=604'), {
      view: 'hifz',
      hifzMode: 'reveal',
      page: 604,
    });
    assert.deepEqual(parseRoute('/hifz', '?mode=echo&khatma=1'), {
      view: 'hifz',
      hifzMode: 'echo',
      hifzKhatmaLink: true,
    });
    assert.deepEqual(parseRoute('/hifz', '?mode=repeat&surah=2&ayah=255'), {
      view: 'hifz',
      hifzMode: 'echo',
      surah: 2,
      ayah: 255,
    });
    assert.deepEqual(parseRoute('/reciters'), {view: 'reciters'});
    assert.deepEqual(parseRoute('/notes'), {view: 'notes'});
    assert.deepEqual(parseRoute('/share'), {view: 'share'});
    assert.deepEqual(parseRoute('/share', '?surah=2&ayah=255'), {view: 'share', surah: 2, ayah: 255});
    assert.deepEqual(parseRoute('/adhkar'), {view: 'adhkar'});
    assert.deepEqual(parseRoute('/adhkar/morning'), {view: 'adhkar', adhkarCategoryId: 'morning'});
    assert.deepEqual(parseRoute('/adhkar/after-prayer'), {view: 'adhkar', adhkarCategoryId: 'post-prayer'});
    assert.deepEqual(parseRoute('/ruqyah'), {view: 'ruqyah'});
    assert.deepEqual(parseRoute('/display'), {view: 'display'});
    assert.deepEqual(parseRoute('/prayer'), {view: 'prayer'});
    assert.deepEqual(parseRoute('/downloads'), {view: 'downloads'});
    assert.deepEqual(parseRoute('/account'), {view: 'account'});
    assert.deepEqual(parseRoute('/account', '?tab=signup'), {view: 'account', authTab: 'signup'});
    assert.deepEqual(parseRoute('/account', '?tab=login'), {view: 'account', authTab: 'signin'});
    assert.deepEqual(parseRoute('/account', '?tab=login&redirect=/feedback'), {
      view: 'account',
      authTab: 'signin',
      redirect: '/feedback',
    });
    assert.deepEqual(parseRoute('/account', '?tab=signup&redirect=https://evil.com'), {
      view: 'account',
      authTab: 'signup',
    });
    assert.equal(sanitizeSafeInternalRedirect('//evil.com'), undefined);
    assert.equal(sanitizeSafeInternalRedirect('javascript:alert(1)'), undefined);
    assert.equal(sanitizeSafeInternalRedirect('/feedback'), '/feedback');
    assert.equal(sanitizeSafeInternalRedirect('/sadaqah/submit'), '/sadaqah/submit');
    assert.deepEqual(parseRoute('/sadaqah'), {view: 'sadaqah'});
    assert.deepEqual(parseRoute('/sadaqah', '?tab=wall'), {view: 'sadaqah', sadaqahTab: 'wall'});
    assert.deepEqual(parseRoute('/sadaqah/submit'), {view: 'sadaqahSubmit'});
    assert.deepEqual(parseRoute('/sadaqah/review'), {view: 'sadaqahReview'});
    assert.deepEqual(parseRoute('/sadaqah/abc_123-XYZ'), {
      view: 'sadaqah',
      sadaqahTab: 'wall',
      sadaqahId: 'abc_123-XYZ',
    });
    assert.deepEqual(parseRoute('/sadaqah/bad!id'), {view: 'notFound'});
    assert.deepEqual(parseRoute('/account', '?tab=login&redirect=/sadaqah/submit'), {
      view: 'account',
      authTab: 'signin',
      redirect: '/sadaqah/submit',
    });
    assert.deepEqual(parseRoute('/forgot-password'), {view: 'forgotPassword'});
    assert.deepEqual(parseRoute('/auth/action', '?mode=verifyEmail&oobCode=123'), {
      view: 'authAction',
    });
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
    assert.equal(buildRoutePath({view: 'adhkar'}), '/adhkar');
    assert.equal(buildRoutePath({view: 'adhkar', adhkarCategoryId: 'evening'}), '/adhkar/evening');
    assert.equal(buildRoutePath({view: 'ruqyah'}), '/ruqyah');
    assert.equal(buildRoutePath({view: 'display'}), '/display');
    assert.equal(buildRoutePath({view: 'prayer'}), '/prayer');
    assert.equal(buildRoutePath({view: 'downloads'}), '/downloads');
    assert.equal(buildRoutePath({view: 'account'}), '/account');
    assert.equal(
      buildRoutePath({view: 'account', authTab: 'signin', redirect: '/feedback'}),
      '/account?tab=login&redirect=/feedback'
    );
    assert.equal(
      buildRoutePath({view: 'account', authTab: 'signup', redirect: '/feedback'}),
      '/account?tab=signup&redirect=/feedback'
    );
    assert.equal(buildRoutePath({view: 'forgotPassword'}), '/forgot-password');
    assert.equal(buildRoutePath({view: 'sadaqah'}), '/sadaqah');
    assert.equal(buildRoutePath({view: 'sadaqah', sadaqahTab: 'wall'}), '/sadaqah?tab=wall');
    assert.equal(buildRoutePath({view: 'sadaqahSubmit'}), '/sadaqah/submit');
    assert.equal(buildRoutePath({view: 'sadaqahReview'}), '/sadaqah/review');
    assert.equal(
      buildRoutePath({view: 'sadaqah', sadaqahTab: 'wall', sadaqahId: 'abc_123-XYZ'}),
      '/sadaqah/abc_123-XYZ'
    );
    assert.equal(
      buildRoutePath({view: 'account', authTab: 'signup', redirect: '/sadaqah/submit'}),
      '/account?tab=signup&redirect=/sadaqah/submit'
    );
    assert.equal(buildRoutePath({view: 'authAction'}), '/auth/action');
    assert.equal(
      buildRoutePath({view: 'index', indexTab: 'bookmarks'}),
      '/index?tab=bookmarks'
    );
    assert.equal(
      buildRoutePath({view: 'settings', settingsSection: 'sources'}),
      '/settings?section=sources'
    );
    assert.equal(
      buildRoutePath({view: 'hifz', hifzMode: 'echo', surah: 112, ayah: 1}),
      '/hifz?mode=echo&surah=112&ayah=1'
    );
    assert.equal(
      buildRoutePath({view: 'hifz', hifzMode: 'reveal', page: 604}),
      '/hifz?mode=reveal&page=604'
    );
    assert.equal(
      buildRoutePath({view: 'hifz', hifzMode: 'echo', hifzKhatmaLink: true}),
      '/hifz?mode=echo&khatma=1'
    );
  });

  it('maps every sub-page cleanly into the 5 primary destinations', () => {
    assert.equal(getTopLevelNavDestination('home'), 'home');
    assert.equal(getTopLevelNavDestination('reader'), 'reader');
    assert.equal(getTopLevelNavDestination('adhkar'), 'adhkar');
    assert.equal(getTopLevelNavDestination('prayer'), 'prayer');
    assert.equal(getTopLevelNavDestination('more'), 'more');
    assert.equal(getTopLevelNavDestination('ruqyah'), 'more');
    assert.equal(getTopLevelNavDestination('display'), 'more');
    assert.equal(getTopLevelNavDestination('index'), 'more');
    assert.equal(getTopLevelNavDestination('downloads'), 'more');
    assert.equal(getTopLevelNavDestination('khatma'), 'more');
    assert.equal(getTopLevelNavDestination('hifz'), 'more');
    assert.equal(getTopLevelNavDestination('reciters'), 'more');
    assert.equal(getTopLevelNavDestination('notes'), 'more');
    assert.equal(getTopLevelNavDestination('share'), 'more');
    assert.equal(getTopLevelNavDestination('settings'), 'more');
    assert.equal(getTopLevelNavDestination('account'), 'more');
    assert.equal(getTopLevelNavDestination('forgotPassword'), 'more');
    assert.equal(getTopLevelNavDestination('authAction'), 'more');
  });

  it('returns clear Arabic titles for every route and settings section', () => {
    assert.equal(getViewTitleAr('adhkar'), 'الأذكار والأدعية');
    assert.equal(getViewTitleAr('ruqyah'), 'الرقية الشرعية وآيات السكينة');
    assert.equal(getViewTitleAr('display'), 'وضع الشاشة الثابتة');
    assert.equal(getViewTitleAr('prayer'), 'مواقيت الصلاة والمتابعة');
    assert.equal(getViewTitleAr('downloads'), 'مركز التحميلات والأوفلاين');
    assert.equal(getViewTitleAr('khatma'), 'الختمة المرنة');
    assert.equal(getViewTitleAr('account'), 'الحساب والمزامنة السحابية');
    assert.equal(getViewTitleAr('forgotPassword'), 'استعادة كلمة المرور');
    assert.equal(getViewTitleAr('authAction'), 'تأكيد إجراء الحساب');
    assert.equal(getViewTitleAr('settings', 'guide'), 'كيف أستخدم مِداد؟');
    assert.equal(getViewTitleAr('settings', 'appearance'), 'الخطوط والمظهر');
    assert.equal(getViewTitleAr('notFound'), 'الصفحة غير موجودة');
  });
});
