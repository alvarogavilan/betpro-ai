# BetPro AI social launch setup

This document lists the production secrets required to send approved private picks and publish approved acquisition content.

## Cloudflare Worker secrets

- BETPRO_ADMIN_TOKEN
- TELEGRAM_BOT_TOKEN
- TELEGRAM_CHAT_ID

## GitHub Actions production environment secrets

- BETPRO_TELEGRAM_BOT_TOKEN
- BETPRO_TELEGRAM_FREE_CHANNEL_ID
- BETPRO_X_CONSUMER_KEY
- BETPRO_X_CONSUMER_SECRET
- BETPRO_X_ACCESS_TOKEN
- BETPRO_X_ACCESS_TOKEN_SECRET

Never commit secret values. Human approval, approval reference and evidence reference remain mandatory for every external publication.
