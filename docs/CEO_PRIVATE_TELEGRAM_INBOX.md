# CEO Private Telegram Inbox

BetPro AI uses a private CEO-only Telegram destination for operational review. It is separate from the free public channel.

## Required production secrets

- `BETPRO_TELEGRAM_CEO_BOT_TOKEN`
- `BETPRO_TELEGRAM_CEO_CHAT_ID`

GitHub does not expose secret values, so workflow execution validates only that both are present. The bot must already have an open private conversation with the CEO chat ID.

## Pick alerts

The hourly first-pick watcher sends a private alert only after a new immutable Shadow Ledger record is created with `PENDING_HUMAN_REVIEW`. HTTP 409 duplicates do not trigger another notification.

The message contains fixture, market, selection, Bet365 odds, sporting thesis and documented risks. It never places a bet or publishes externally.

## X manual-publication alerts

The marketing workflow checks Madrid local time and sends copy-ready X instructions during the morning, midday and evening operating windows. Duplicate UTC schedules cover daylight-saving changes; only the execution matching `Europe/Madrid` sends a message.

X publishing remains manual. The CEO receives the copy at the recommended time and posts it personally.

## Safety

- public Telegram remains disabled;
- X API publishing remains disabled;
- betting and payments remain disabled;
- pick review remains mandatory;
- delivery failures fail the workflow visibly and retain evidence artifacts for 14 days.
