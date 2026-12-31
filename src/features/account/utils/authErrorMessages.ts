/**
 * Safely extracts only non-PII diagnostic metadata (code + error name).
 * Never returns email addresses, passwords, tokens, or raw stack traces.
 */
export function extractErrorInfo(error: unknown): {code: string; name: string} {
  const name =
    error instanceof Error
      ? error.name
      : typeof error === 'object' && error !== null && 'name' in error
        ? String((error as {name?: unknown}).name ?? 'Error')
        : 'UnknownError';

  if (typeof error === 'object' && error !== null && 'code' in error) {
    const rawCode = String((error as {code?: unknown}).code ?? '').trim();
    if (rawCode) return {code: rawCode, name};
  }

  if (error instanceof Error && error.message) {
    const msg = error.message;
    // Detect serialized FirestoreErrorInfo JSON strings if ever passed here
    if (msg.startsWith('{') && msg.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(msg) as {error?: string};
        const inner = String(parsed.error ?? '');
        const match = inner.match(
          /\b(permission-denied|unavailable|failed-precondition|resource-exhausted|unauthenticated|not-found)\b/i
        );
        if (match) return {code: match[1].toLowerCase(), name};
      } catch {
        // Fall through to keyword detection
      }
    }
    if (msg.includes('PASSWORD_LOGIN_DISABLED')) {
      return {code: 'auth/operation-not-allowed', name};
    }
    if (msg.includes('INVALID_LOGIN_CREDENTIALS')) {
      return {code: 'auth/invalid-credential', name};
    }
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      return {code: 'permission-denied', name};
    }
    if (msg.includes('the client is offline') || msg.includes('unavailable')) {
      return {code: 'unavailable', name};
    }
  }

  return {code: 'unknown', name};
}

/**
 * Translates Firebase Auth and Firestore error codes into calm, dignified Arabic messages
 * alongside the concise technical error code for troubleshooting.
 */
export function getAuthErrorMessageAr(error: unknown): {
  code: string;
  messageAr: string;
} {
  const {code: rawCode} = extractErrorInfo(error);

  switch (rawCode) {
    case 'auth/email-already-in-use':
      return {
        code: rawCode,
        messageAr:
          'هذا البريد الإلكتروني مسجّل بالفعل لدينا. يمكنك تسجيل الدخول مباشرة أو استعادة كلمة المرور.',
      };
    case 'auth/invalid-email':
      return {
        code: rawCode,
        messageAr: 'صيغة البريد الإلكتروني غير صحيحة؛ يرجى مراجعته والمحاولة مجدداً.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code: rawCode,
        messageAr: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      };
    case 'auth/weak-password':
      return {
        code: rawCode,
        messageAr:
          'كلمة المرور لا تستوفي شروط الأمان المطلوبة (٨ أحرف، حرف كبير وصغير، رقم، ورمز خاص).',
      };
    case 'auth/too-many-requests':
      return {
        code: rawCode,
        messageAr:
          'تم إيقاف المحاولات مؤقتاً لحماية حسابك. يرجى الانتظار دقائق قليلة ثم المحاولة مجدداً.',
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        messageAr:
          'تعذّر الاتصال حالياً. يمكنك متابعة القراءة دون إنترنت والمحاولة عند عودة الاتصال.',
      };
    case 'auth/requires-recent-login':
      return {
        code: rawCode,
        messageAr:
          'لحماية حسابك، يرجى تأكيد كلمة المرور الحالية لإتمام هذا الإجراء.',
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        messageAr: 'تم تعطيل هذا الحساب مؤقتاً. يرجى التواصل مع الدعم عند الحاجة.',
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        messageAr:
          'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعّل بعد في إعدادات الخدمة. يمكنك المتابعة كزائر إلى أن يتم تفعيله.',
      };
    case 'auth/unauthorized-domain':
    case 'auth/app-not-authorized':
      return {
        code: rawCode,
        messageAr:
          'نطاق هذه الصفحة غير مضاف بعد إلى قائمة النطاقات المصرّح بها في إعدادات المصادقة.',
      };
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
    case 'auth/missing-continue-uri':
      return {
        code: rawCode,
        messageAr:
          'تعذّر توجيه رابط التفعيل إلى هذا النطاق حالياً. يرجى المحاولة من الرابط الرسمي للتطبيق.',
      };
    case 'auth/api-key-not-valid':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
      return {
        code: rawCode,
        messageAr:
          'إعدادات مفتاح الاتصال بالخدمة غير صالحة حالياً. يرجى التحقق من تهيئة التطبيق.',
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        code: rawCode,
        messageAr:
          'بيئة المتصفح الحالية تقيّد حفظ الجلسة محلياً. حاول تحديث الصفحة أو فتح التطبيق في تبويب مستقل.',
      };
    case 'auth/popup-blocked':
      return {
        code: rawCode,
        messageAr: 'حظر المتصفح النافذة المنبثقة. يرجى السماح بها والمحاولة مجدداً.',
      };
    case 'auth/internal-error':
      return {
        code: rawCode,
        messageAr:
          'حدث تعذّر مؤقت في خدمة المصادقة. يرجى المحاولة مرة أخرى بعد لحظات.',
      };
    case 'auth/missing-password':
      return {
        code: rawCode,
        messageAr: 'يرجى إدخال كلمة المرور للمتابعة.',
      };
    case 'auth/expired-action-code':
      return {
        code: rawCode,
        messageAr:
          'انتهت صلاحية هذا الرابط لأن مدته قد انقضت. يمكنك طلب رابط جديد والمتابعة بهدوء.',
      };
    case 'auth/invalid-action-code':
      return {
        code: rawCode,
        messageAr:
          'هذا الرابط غير صالح أو تم استخدامه مسبقاً. يرجى طلب رابط جديد.',
      };
    case 'permission-denied':
      return {
        code: rawCode,
        messageAr:
          'تعذّر الوصول إلى قاعدة البيانات السحابية بسبب قيود الصلاحيات. تبقى بياناتك محفوظة محلياً.',
      };
    case 'unavailable':
      return {
        code: rawCode,
        messageAr:
          'الخدمة السحابية غير متاحة مؤقتاً. ستتم المزامنة تلقائياً عند عودة الاتصال.',
      };
    case 'failed-precondition':
      return {
        code: rawCode,
        messageAr:
          'تعذّر إتمام مزامنة السحابة حالياً لعدم اكتمال تهيئة قاعدة البيانات.',
      };
    case 'resource-exhausted':
      return {
        code: rawCode,
        messageAr: 'تم بلوغ حد الطلبات المؤقت. يرجى الانتظار قليلاً ثم المحاولة مجدداً.',
      };
    default:
      return {
        code: rawCode || 'unknown',
        messageAr: 'حدث تعذّر غير متوقع؛ يرجى المحاولة مرة أخرى بعد لحظات.',
      };
  }
}
