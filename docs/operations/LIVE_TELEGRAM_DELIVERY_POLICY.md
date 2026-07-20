# Automatic LIVE Telegram delivery

Updated: 2026-07-20
Decision owner: CEO

## CEO decision

Verified LIVE picks must not wait for manual approval because the opportunity may expire. Once a LIVE candidate has passed the existing production gates, it is delivered immediately and idempotently to:

1. the private Telegram channel;
2. the free Telegram channel;
3. the premium Telegram channel.

Prematch candidates continue through private human review before any wider publication.

## Gates that remain mandatory

Automatic LIVE delivery does not bypass:

- a real LIVE fixture;
- Bet365 verification;
- valid market, selection and odds;
- LIVE statistics and the upstream radar requirements;
- historical, sporting and market evidence required by the proposal pipeline;
- committee approval with no active veto;
- durable Shadow Ledger persistence;
- idempotency per record and destination channel.

Automated betting, payments and X publication remain disabled.

## Failure behaviour

The delivery fails closed before network use when any required gate, credential, KV binding or destination is missing. A partial Telegram failure is recorded as `LIVE_TELEGRAM_DELIVERY_INCOMPLETE`; successful channels are reserved independently so retries do not duplicate them.

A successfully delivered record moves to `LIVE_AUTO_TELEGRAM_SENT` and records the three channel results in its audit trail. A blocked record remains `SHADOW_PENDING_HUMAN_REVIEW` for recovery and inspection.
