# قائمة التحقق لتغليف «مِداد | Midad» كتطبيق Android و iOS عبر Capacitor

## 1. التهيئة الأولية
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Midad" "com.omarsameh.midad" --web-dir=dist
npm run build
npx cap add android
npx cap add ios
```

## 2. إعداد `capacitor.config.ts` المقترح
- `appId`: `"com.omarsameh.midad"`
- `appName`: `"مِداد"`
- `webDir`: `"dist"`
- `backgroundColor`: `"#111312"` (يطابق لوحة حبر الليل لمنع أي وميض أبيض عند الفتح)
- `plugins.SplashScreen.backgroundColor`: `"#111312"`
- `plugins.StatusBar.style`: `"DARK"` مع `backgroundColor: "#111312"` (ويتغيّر ديناميكياً عند التحول إلى ورق المصحف النهاري)

## 3. الإضافات الأصلية (Native Plugins)
- **شريط الحالة والهوامش الآمنة:** `@capacitor/status-bar` (مواءمة ألوان الثيمات الأربعة مع `env(safe-area-inset-*)`).
- **الصوت في الخلفية وشاشة القفل:** ربط `audioFocusBridge` داخل `src/services/audioEngine.ts` مع `@capawesome-team/capacitor-android-foreground-service` أو إضافة Media Session أصلية لضمان استمرار التلاوة عند قفل الشاشة والتوقف المؤقت عند المكالمات.
- **إبقاء الشاشة مضاءة:** ربط `wakeLockBridge` في `src/platform/nativeBridge.ts` مع `@capacitor-community/keep-awake`.
- **تذكير الختمة الهادئ (اختياري):** ربط `khatmaService.updateReminder` مع `@capacitor/local-notifications` (تذكير يومي واحد فقط وبإذن صريح من المستخدم).
- **مشاركة البطاقات والتخزين:** `@capacitor/filesystem` و `@capacitor/share` لتصدير صور البطاقات والنسخة الاحتياطية `.json` على الهاتف بسلاسة.

## 4. فحص ما قبل النشر
- تشغيل `npx cap sync` بعد كل `npm run build`.
- التحقق من وضع الطيران بعد الفتح الأول: المصحف، الفهرس، التفسير الميسّر، البحث المحلي، الفواصل، الملاحظات، والختمة تعمل كاملة دون اتصال.
- التأكد من عدم وجود أي SDK إعلاني أو تحليلي، وأن الأذونات المطلوبة في `AndroidManifest.xml` / `Info.plist` تقتصر على التخزين الاختياري والصوت في الخلفية فقط.
