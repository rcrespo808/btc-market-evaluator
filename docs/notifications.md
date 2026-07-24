# Notifications

Channels in v0.2:

- **In-app** rows in `trade_notifications` (authenticated API)
- **Web Push** via VAPID to stored `push_subscriptions`

Not implemented: email, Telegram, Discord, native mobile push (see roadmap).

## Types (selection)

`trade_entry_approaching`, `trade_entry_reached`, `trade_activation_confirmed`, `trade_strengthened`, `trade_weakened`, `trade_at_risk`, `trade_invalidated`, `trade_expired`, `target_reached`, `stop_approaching`, `liquidation_risk`, `leverage_warning`, `data_quality_warning`, `market_instability`

Severities: `info` · `warning` · `critical`

## Throttling and suppression

The collector `NotificationEngine` gates every alert:

| Gate | Behavior |
|------|----------|
| Deduplication | Unique `(user_id, deduplication_key)` while unacknowledged |
| Cooldown | Per-type cooldowns from `EngineThresholds.notificationCooldownsMs` (e.g. strengthened/weakened 120s; invalidated 0; data-quality 300s) |
| Min score change | Default 5 points (`minNotificationScoreChange` / user preference) — ignores trivial score ticks |
| Quiet hours | User preference window skips non-critical noise |
| Per-type preferences | User can disable categories |
| Data quality | Poor/unusable suppresses actionable alerts |
| VAPID missing | In-app still works; push skipped |

Critical invalidation / liquidation-style alerts use short or zero cooldowns so they are not accidentally swallowed.

## Client delivery

Created notifications are persisted (live mode) and broadcast on the `trade_alert` realtime channel to the owning user only. Demo scenario playback can emit `trade_alert.created` in memory without DB writes.
