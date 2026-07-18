# BetPro AI social launch setup

The production Worker and GitHub workflow reuse existing secret names where available.

## Private Telegram

Accepted in priority order:

- Bot token: `TELEGRAM_BOT_TOKEN`, then `BETPRO_ALERT_BOT_TOKEN`.
- Private chat: `TELEGRAM_CHAT_ID`, then `BETPRO_ALERT_CHAT_ID`.

The controlled social workflow also accepts the historical `BETPRO_TELEGRAM_BOT_TOKEN` and `BETPRO_TELEGRAM_FREE_CHANNEL_ID` names.

## X

Required production secrets:

- `BETPRO_X_CONSUMER_KEY`
- `BETPRO_X_CONSUMER_SECRET`
- `BETPRO_X_ACCESS_TOKEN`
- `BETPRO_X_ACCESS_TOKEN_SECRET`

No secret values are logged. Pick publication remains blocked until explicit human approval. Betting and payments remain disabled.