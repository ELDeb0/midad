import {db} from '../../../db/schema';
import type {KhatmaPlanRecord} from '../../../types';
import {
  buildNewKhatmaPlan,
  extendPlanEndDate,
  getLocalDayKey,
  redistributePlanGently,
  type CreateKhatmaInput,
} from '../utils/khatmaMath';
import {
  applyVoiceAyahToKhatmaPlan,
  type VoiceKhatmaCompletionResult,
} from '../utils/khatmaVoiceSync';

export interface ReminderSupportResult {
  granted: boolean;
  supported: boolean;
  messageAr: string;
}

/**
 * Local IndexedDB repository for multiple simultaneous calm Khatma plans
 * plus polite single-reminder Notification API hook (Capacitor LocalNotifications ready).
 */
export const khatmaService = {
  async createPlan(input: CreateKhatmaInput): Promise<KhatmaPlanRecord> {
    const plan = buildNewKhatmaPlan(input);
    // Keep other plans stored seamlessly while focusing the new one
    await db.transaction('rw', db.khatmaPlans, async () => {
      const existing = await db.khatmaPlans.toArray();
      for (const p of existing) {
        if (p.isActive) {
          await db.khatmaPlans.update(p.id, {isActive: false});
        }
      }
      await db.khatmaPlans.put(plan);
    });
    return plan;
  },

  async setActivePlan(id: string): Promise<void> {
    await db.transaction('rw', db.khatmaPlans, async () => {
      const existing = await db.khatmaPlans.toArray();
      for (const p of existing) {
        await db.khatmaPlans.update(p.id, {isActive: p.id === id});
      }
    });
  },

  async logPages(plan: KhatmaPlanRecord, deltaPages: number): Promise<KhatmaPlanRecord> {
    const key = getLocalDayKey();
    const nextLog = {...(plan.dailyLog ?? {})};
    nextLog[key] = Math.max(0, (nextLog[key] ?? 0) + deltaPages);
    const nextCompleted = Math.max(0, Math.min(plan.totalPages, plan.completedPages + deltaPages));
    const nextCurrent = Math.max(1, Math.min(plan.totalPages, nextCompleted + 1));
    const updated: KhatmaPlanRecord = {
      ...plan,
      completedPages: nextCompleted,
      currentPage: nextCurrent,
      dailyLog: nextLog,
      updatedAt: Date.now(),
    };
    await db.khatmaPlans.put(updated);
    return updated;
  },

  async redistributeGently(plan: KhatmaPlanRecord): Promise<KhatmaPlanRecord> {
    const updated = redistributePlanGently(plan);
    await db.khatmaPlans.put(updated);
    return updated;
  },

  async extendEndDate(plan: KhatmaPlanRecord): Promise<KhatmaPlanRecord> {
    const updated = extendPlanEndDate(plan);
    await db.khatmaPlans.put(updated);
    return updated;
  },

  async updateReminder(
    plan: KhatmaPlanRecord,
    enabled: boolean,
    time: string
  ): Promise<ReminderSupportResult> {
    let messageAr = 'تم إيقاف التذكير الهادئ.';
    let granted = true;
    let supported = true;

    if (enabled) {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        supported = false;
        granted = false;
        messageAr = 'حُفظ وقت التذكير محلياً (إشعارات المتصفح غير مدعومة هنا).';
      } else if (Notification.permission === 'granted') {
        messageAr = `سيُحفظ تذكير واحد هادئ عند الساعة ${time} دون رسائل مزعجة.`;
      } else if (Notification.permission !== 'denied') {
        const res = await Notification.requestPermission();
        granted = res === 'granted';
        messageAr = granted
          ? `فُعّل التذكير الهادئ عند الساعة ${time}.`
          : 'حُفظ الوقت محلياً دون إذن الإشعارات.';
      } else {
        granted = false;
        messageAr = 'حُفظ الوقت محلياً؛ يمكنك تفعيل الإشعارات من إعدادات المتصفح.';
      }
    }

    await db.khatmaPlans.put({
      ...plan,
      reminderEnabled: enabled,
      reminderTime: time,
      updatedAt: Date.now(),
    });
    return {granted, supported, messageAr};
  },

  async listPlans(): Promise<KhatmaPlanRecord[]> {
    const all = await db.khatmaPlans.toArray();
    return all.sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.updatedAt - a.updatedAt);
  },

  async recordVoiceAyahCompleted(
    planId: string,
    input: {
      ayahKey: string;
      pageNumber: number;
      isLastAyahOfPage: boolean;
      nextAyahKey?: string;
    }
  ): Promise<VoiceKhatmaCompletionResult | null> {
    return db.transaction('rw', db.khatmaPlans, async () => {
      const plan = await db.khatmaPlans.get(planId);
      if (!plan) return null;
      const result = applyVoiceAyahToKhatmaPlan(plan, input);
      if (result.newlyCountedAyah || result.newlyCompletedPage || result.updatedPlan.voiceResumeAyahKey !== plan.voiceResumeAyahKey) {
        await db.khatmaPlans.put(result.updatedPlan);
      }
      return result;
    });
  },

  async deletePlan(id: string): Promise<void> {
    await db.khatmaPlans.delete(id);
  },
};
