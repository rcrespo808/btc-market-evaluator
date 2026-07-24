import { eq } from 'drizzle-orm';
import webpush from 'web-push';
import { loadConfig, EngineThresholds } from '@bme/config';
import {
  notificationPreferences,
  pushSubscriptions,
  tradeNotifications,
  type Database,
} from '@bme/database';
import type { NotificationSeverity, NotificationType } from '@bme/shared-types';
import { log } from './log.js';
import { notifyChannel } from './notify.js';

export type NotifyInput = {
  userId: string;
  tradeIntentId: string;
  tradeEvaluationId?: string | null;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  previousState?: string | null;
  currentState?: string | null;
  evidenceSummary?: Record<string, unknown>;
  deduplicationKey: string;
  /** Absolute score delta vs. the prior evaluation, when applicable (gates trivial score ticks). */
  scoreChange?: number;
  dataQualityScore?: number;
  dataQualityState?: string;
  /** Set false for purely informational notices that should bypass the data-quality gate. */
  isActionable?: boolean;
};

export type NotifyResult = { created: boolean; reason?: string; id?: string };

export type NotificationMetrics = {
  created: number;
  deduped: number;
  suppressedQuietHours: number;
  suppressedCooldown: number;
  suppressedDataQuality: number;
  suppressedMinScoreChange: number;
  suppressedPreferences: number;
  pushSent: number;
  pushFailed: number;
};

const DEFAULT_COOLDOWN_MS = 60_000;
const POOR_DATA_QUALITY_STATES = new Set(['poor', 'unusable']);

function isWithinQuietHours(
  startHour: number,
  endHour: number,
  tz: string | null | undefined,
  nowMs: number,
): boolean {
  if (startHour === endHour) return false;
  const date = new Date(nowMs);
  let hour = date.getUTCHours();
  if (tz) {
    try {
      hour = Number(
        new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: tz }).format(date),
      ) % 24;
    } catch {
      hour = date.getUTCHours();
    }
  }
  return startHour < endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
}

/**
 * Central gate for all trade notifications: applies data-quality, cooldown, quiet-hours,
 * per-user preference, and minimum-score-change filters before persisting + broadcasting.
 */
export class NotificationEngine {
  private readonly cooldowns = new Map<string, number>();
  private vapidConfigured = false;
  private vapidChecked = false;
  private readonly metrics: NotificationMetrics = {
    created: 0,
    deduped: 0,
    suppressedQuietHours: 0,
    suppressedCooldown: 0,
    suppressedDataQuality: 0,
    suppressedMinScoreChange: 0,
    suppressedPreferences: 0,
    pushSent: 0,
    pushFailed: 0,
  };

  constructor(private readonly db: Database | undefined) {}

  getMetrics(): NotificationMetrics {
    return { ...this.metrics };
  }

  async notify(input: NotifyInput, now: number = Date.now()): Promise<NotifyResult> {
    if (!this.db) return { created: false, reason: 'no_database' };

    if (
      input.isActionable !== false &&
      input.dataQualityState &&
      POOR_DATA_QUALITY_STATES.has(input.dataQualityState)
    ) {
      this.metrics.suppressedDataQuality += 1;
      log('warn', 'notification suppressed: insufficient data quality', {
        type: input.type,
        tradeIntentId: input.tradeIntentId,
        dataQualityState: input.dataQualityState,
      });
      return { created: false, reason: 'insufficient_data_quality' };
    }

    const cooldownMs =
      (EngineThresholds.notificationCooldownsMs as Record<string, number>)[input.type] ??
      DEFAULT_COOLDOWN_MS;
    const cooldownKey = `${input.tradeIntentId}:${input.type}`;
    const lastSentAt = this.cooldowns.get(cooldownKey);
    if (lastSentAt !== undefined && now - lastSentAt < cooldownMs) {
      this.metrics.suppressedCooldown += 1;
      return { created: false, reason: 'cooldown' };
    }

    const preferenceRows = await this.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, input.userId))
      .limit(1);
    const prefs = preferenceRows[0];

    if (prefs && !prefs.globalEnabled) {
      this.metrics.suppressedPreferences += 1;
      return { created: false, reason: 'notifications_disabled' };
    }
    const perType = (prefs?.perType as Record<string, boolean> | undefined) ?? {};
    if (perType[input.type] === false) {
      this.metrics.suppressedPreferences += 1;
      return { created: false, reason: 'type_disabled' };
    }
    if (
      input.severity !== 'critical' &&
      prefs?.quietHoursStart != null &&
      prefs?.quietHoursEnd != null &&
      isWithinQuietHours(prefs.quietHoursStart, prefs.quietHoursEnd, prefs.quietHoursTz, now)
    ) {
      this.metrics.suppressedQuietHours += 1;
      return { created: false, reason: 'quiet_hours' };
    }

    const minScoreChange = prefs?.minScoreChange ?? EngineThresholds.minNotificationScoreChange;
    if (input.scoreChange !== undefined && Math.abs(input.scoreChange) < minScoreChange) {
      this.metrics.suppressedMinScoreChange += 1;
      return { created: false, reason: 'min_score_change' };
    }

    const inserted = await this.db
      .insert(tradeNotifications)
      .values({
        userId: input.userId,
        tradeIntentId: input.tradeIntentId,
        tradeEvaluationId: input.tradeEvaluationId ?? null,
        type: input.type,
        severity: input.severity,
        title: input.title,
        message: input.message,
        previousState: input.previousState ?? null,
        currentState: input.currentState ?? null,
        evidenceSummary: input.evidenceSummary ?? {},
        deduplicationKey: input.deduplicationKey,
      })
      .onConflictDoNothing({
        target: [tradeNotifications.userId, tradeNotifications.deduplicationKey],
      })
      .returning({ id: tradeNotifications.id });

    if (!inserted.length) {
      this.metrics.deduped += 1;
      return { created: false, reason: 'deduplicated' };
    }

    this.cooldowns.set(cooldownKey, now);
    this.metrics.created += 1;
    const notificationId = inserted[0]!.id;
    log('info', 'trade notification created', {
      id: notificationId,
      type: input.type,
      tradeIntentId: input.tradeIntentId,
      severity: input.severity,
    });

    await notifyChannel(this.db, 'trade_alert', {
      id: notificationId,
      userId: input.userId,
      tradeIntentId: input.tradeIntentId,
      tradeEvaluationId: input.tradeEvaluationId ?? null,
      type: input.type,
      severity: input.severity,
      title: input.title,
      message: input.message,
      previousState: input.previousState ?? null,
      currentState: input.currentState ?? null,
      createdAt: new Date(now).toISOString(),
    });

    if (prefs?.webPushEnabled) {
      await this.sendWebPush(input.userId, input.title, input.message, input.type, input.severity);
    }

    return { created: true, id: notificationId };
  }

  private ensureVapid(): boolean {
    if (this.vapidChecked) return this.vapidConfigured;
    this.vapidChecked = true;
    const config = loadConfig();
    if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY) {
      this.vapidConfigured = false;
      return false;
    }
    try {
      webpush.setVapidDetails(
        config.VAPID_SUBJECT ?? 'mailto:ops@example.com',
        config.VAPID_PUBLIC_KEY,
        config.VAPID_PRIVATE_KEY,
      );
      this.vapidConfigured = true;
    } catch (error) {
      log('warn', 'failed to configure web-push VAPID details', {
        error: error instanceof Error ? error.message : 'unknown web-push error',
      });
      this.vapidConfigured = false;
    }
    return this.vapidConfigured;
  }

  private async sendWebPush(
    userId: string,
    title: string,
    message: string,
    type: string,
    severity: string,
  ): Promise<void> {
    if (!this.db || !this.ensureVapid()) return;
    const subscriptions = await this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    if (!subscriptions.length) return;

    const payload = JSON.stringify({ title, body: message, type, severity });
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            payload,
          );
          this.metrics.pushSent += 1;
        } catch (error) {
          this.metrics.pushFailed += 1;
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await this.db!.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id));
          } else {
            log('warn', 'web-push delivery failed', {
              userId,
              error: error instanceof Error ? error.message : 'unknown web-push error',
            });
          }
        }
      }),
    );
  }
}
