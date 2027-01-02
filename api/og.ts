import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_TITLE,
  decodeSafePhotoDataUrl,
  escapeHtml,
  fetchPublicMemorialViaRest,
  fetchUthmaniAyahText,
  getQueryParam,
  getSurahInfo,
  isSafeHttpsImageUrl,
  isValidSadaqahId,
  resolveSafeOrigin,
  toArabicIndicDigits,
  truncateText,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

interface OgPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
}

function normalizePath(raw: string): string {
  const withoutQuery = String(raw || '/').split('?')[0] ?? '/';
  let decoded = withoutQuery;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    decoded = '/';
  }
  if (!decoded.startsWith('/') || decoded.startsWith('//') || /[\u0000-\u001F\u007F\\]/.test(decoded)) {
    return '/';
  }
  return decoded.replace(/\/+$/, '') || '/';
}

function buildDefaultOg(origin: string, path = '/'): OgPayload {
  const img = `${origin}${DEFAULT_OG_IMAGE_PATH}`;
  return {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    canonicalUrl: `${origin}${path}`,
    imageUrl: img,
    imageAlt: 'مِداد — القرآن الكريم قراءة واستماع وتفسير بلا إعلانات',
    imageWidth: 1200,
    imageHeight: 630,
  };
}

function renderOgHtml(og: OgPayload): string {
  const title = escapeHtml(og.title);
  const desc = escapeHtml(og.description);
  const url = escapeHtml(og.canonicalUrl);
  const image = escapeHtml(og.imageUrl);
  const imageAlt = escapeHtml(og.imageAlt);
  const dimensionTags =
    og.imageWidth && og.imageHeight
      ? `\n  <meta property="og:image:width" content="${og.imageWidth}" />\n  <meta property="og:image:height" content="${og.imageHeight}" />`
      : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  <link rel="canonical" href="${url}" />
  <meta property="og:site_name" content="مِداد | Midad" />
  <meta property="og:locale" content="ar_AR" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${url}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:image" content="${image}" />${dimensionTags}
  <meta property="og:image:alt" content="${imageAlt}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${desc}" />
  <meta name="twitter:image" content="${image}" />
</head>
<body style="background:#111312;color:#EDE6D6;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:48px 24px;">
  <h1 style="font-size:24px;margin:0 0 12px;">${title}</h1>
  <p style="font-size:16px;opacity:0.85;max-width:560px;margin:0 auto 24px;line-height:1.7;">${desc}</p>
  <a href="${url}" style="color:#C6A265;text-decoration:none;">فتح الصفحة على مِداد</a>
</body>
</html>`;
}

export async function resolveOgForPath(rawPath: string, origin: string): Promise<OgPayload> {
  const path = normalizePath(rawPath);
  const defaultImg = `${origin}${DEFAULT_OG_IMAGE_PATH}`;

  // 1. Direct Sadaqah Jariyah memorial card: /sadaqah/:id
  const sadaqahMatch = path.match(/^\/sadaqah\/([^/]+)$/);
  if (sadaqahMatch) {
    const candidateId = sadaqahMatch[1];
    if (candidateId !== 'submit' && candidateId !== 'review' && isValidSadaqahId(candidateId)) {
      const doc = await fetchPublicMemorialViaRest(candidateId, 4000);
      if (doc) {
        const honorific = doc.deceasedGender === 'female' ? 'رحمها الله' : 'رحمه الله';
        const fallbackDua =
          doc.deceasedGender === 'female'
            ? `اللهم اغفر لها وارحمها وعافها واعفُ عنها وأكرم نزلها`
            : `اللهم اغفر له وارحمه وعافه واعفُ عنه وأكرم نزله`;
        const descBody = truncateText(doc.shortDua || fallbackDua, 180);
        const hasValidPhoto =
          (doc.photoUrl && isSafeHttpsImageUrl(doc.photoUrl)) ||
          Boolean(doc.photoDataUrl && decodeSafePhotoDataUrl(doc.photoDataUrl, 350 * 1024));
        return {
          title: `ادعُ لـ ${doc.deceasedName} ${honorific} | مِداد`,
          description: `${descBody} — صدقة جارية على مِداد`,
          canonicalUrl: `${origin}/sadaqah/${encodeURIComponent(candidateId)}`,
          imageUrl: hasValidPhoto
            ? `${origin}/api/og-image?type=sadaqah&id=${encodeURIComponent(candidateId)}`
            : defaultImg,
          imageAlt: `بطاقة دعاء وصدقة جارية لـ ${doc.deceasedName} ${honorific}`,
          ...(hasValidPhoto ? {} : {imageWidth: 1200, imageHeight: 630}),
        };
      }
    }
    return {
      title: 'الصدقة الجارية ودعاء الميت | مِداد',
      description:
        'واحة هادئة للأدعية المأثورة عن النبي ﷺ والدعاء بالرحمة والمغفرة لمن سبقونا إلى الله على مِداد.',
      canonicalUrl: `${origin}/sadaqah`,
      imageUrl: defaultImg,
      imageAlt: 'الصدقة الجارية ودعاء الميت — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  // 2. Single Ayah deep link: /read/:surah/:ayah
  const ayahMatch = path.match(/^\/read\/(\d+)\/(\d+)$/);
  if (ayahMatch) {
    const surahNum = Number(ayahMatch[1]);
    const ayahNum = Number(ayahMatch[2]);
    const meta = getSurahInfo(surahNum);
    if (meta && Number.isInteger(ayahNum) && ayahNum >= 1 && ayahNum <= meta.ayahCount) {
      const ayahArabic = toArabicIndicDigits(ayahNum);
      const verseText = await fetchUthmaniAyahText(surahNum, ayahNum, 3500);
      const snippet = verseText
        ? `${truncateText(verseText, 160)} — اقرأ واستمع وتدبّر على مِداد`
        : `اقرأ الآية ${ayahArabic} من سورة ${meta.nameAr} برسم عثماني واضح مع التلاوة والتفسير على مِداد.`;
      return {
        title: `سورة ${meta.nameAr} • الآية ${ayahArabic} | مِداد`,
        description: snippet,
        canonicalUrl: `${origin}/read/${surahNum}/${ayahNum}`,
        imageUrl: defaultImg,
        imageAlt: `سورة ${meta.nameAr} الآية ${ayahArabic} — مِداد`,
        imageWidth: 1200,
        imageHeight: 630,
      };
    }
  }

  // 3. Mushaf page deep link: /read/page/:page
  const pageMatch = path.match(/^\/read\/page\/(\d+)$/);
  if (pageMatch) {
    const pg = Number(pageMatch[1]);
    if (Number.isInteger(pg) && pg >= 1 && pg <= 604) {
      const pgAr = toArabicIndicDigits(pg);
      return {
        title: `صفحة ${pgAr} من المصحف الشريف | مِداد`,
        description: `تلاوة وقراءة صفحة ${pgAr} من المصحف المدني ذي ١٥ سطراً مع التفسير وأدوات الحفظ دون اتصال أو إعلانات.`,
        canonicalUrl: `${origin}/read/page/${pg}`,
        imageUrl: defaultImg,
        imageAlt: `صفحة ${pgAr} من المصحف الشريف — مِداد`,
        imageWidth: 1200,
        imageHeight: 630,
      };
    }
  }

  // 4. Surah deep link: /read/:surah
  const surahMatch = path.match(/^\/read\/(\d+)$/);
  if (surahMatch) {
    const surahNum = Number(surahMatch[1]);
    const meta = getSurahInfo(surahNum);
    if (meta) {
      const countAr = toArabicIndicDigits(meta.ayahCount);
      return {
        title: `سورة ${meta.nameAr} | مِداد`,
        description: `اقرأ سورة ${meta.nameAr} (${countAr} آية) برسم عثماني واضح مع التلاوة الصوتية والتفسير المختصر على مِداد.`,
        canonicalUrl: `${origin}/read/${surahNum}`,
        imageUrl: defaultImg,
        imageAlt: `سورة ${meta.nameAr} — مِداد`,
        imageWidth: 1200,
        imageHeight: 630,
      };
    }
  }

  // 5. Core section routes
  if (path === '/sadaqah') {
    return {
      title: 'الصدقة الجارية ودعاء الميت | مِداد',
      description:
        'واحة هادئة للأدعية المأثورة عن النبي ﷺ والدعاء بالرحمة والمغفرة لمن سبقونا إلى الله.',
      canonicalUrl: `${origin}/sadaqah`,
      imageUrl: defaultImg,
      imageAlt: 'الصدقة الجارية ودعاء الميت — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }
  if (path === '/adhkar') {
    return {
      title: 'الأذكار والأدعية الموثّقة | مِداد',
      description:
        'أذكار الصباح والمساء والنوم وما بعد الصلاة والأدعية المأثورة مع عداد هادئ يعمل دون اتصال.',
      canonicalUrl: `${origin}/adhkar`,
      imageUrl: defaultImg,
      imageAlt: 'الأذكار والأدعية الموثّقة — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }
  if (path === '/ruqyah') {
    return {
      title: 'الرقية الشرعية وآيات السكينة | مِداد',
      description:
        'الرقية الشرعية من القرآن الكريم والسنة الصحيحة، وآيات السكينة والطمأنينة وجبر الخاطر، وآداب الرقية بهدوء ودون اتصال.',
      canonicalUrl: `${origin}/ruqyah`,
      imageUrl: defaultImg,
      imageAlt: 'الرقية الشرعية وآيات السكينة — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }
  if (path === '/display') {
    return {
      title: 'وضع الشاشة الثابتة — للبيت والمسجد | مِداد',
      description:
        'شاشة هادئة دائمة العرض للساعة والتاريخ الهجري ومواقيت الصلاة وعدّاد الإقامة والآيات المفسّرة دون اتصال أو إعلانات.',
      canonicalUrl: `${origin}/display`,
      imageUrl: defaultImg,
      imageAlt: 'وضع الشاشة الثابتة — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }
  if (path === '/hifz') {
    return {
      title: 'مختبر الحفظ والتسميع | مِداد',
      description:
        'تلقين صوتي وترديد بالمعلم الحصري واختبار إخفاء الكلمات ومراجعة المتشابهات بهدوء تام.',
      canonicalUrl: `${origin}/hifz`,
      imageUrl: defaultImg,
      imageAlt: 'مختبر الحفظ والتسميع — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }
  if (path === '/prayer') {
    return {
      title: 'مواقيت الصلاة ومتابعة الفرائض | مِداد',
      description:
        'مواقيت الصلاة الدقيقة حسب مدينتك دون تتبع خفي مع متابعة يومية هادئة للصلوات.',
      canonicalUrl: `${origin}/prayer`,
      imageUrl: defaultImg,
      imageAlt: 'مواقيت الصلاة — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }
  if (path === '/share') {
    return {
      title: 'استوديو بطاقة الآية | مِداد',
      description:
        'صمّم بطاقات قرآنية أنيقة عالية الدقة بخط عثماني مضبوط ومشاركة فورية بلا إعلانات.',
      canonicalUrl: `${origin}/share`,
      imageUrl: defaultImg,
      imageAlt: 'استوديو بطاقة الآية — مِداد',
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  return buildDefaultOg(origin, path);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const origin = resolveSafeOrigin(req);
  const rawPath = getQueryParam(req, 'path') || '/';
  const og = await resolveOgForPath(rawPath, origin);
  const html = renderOgHtml(og);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('Vary', 'User-Agent');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(html);
}
