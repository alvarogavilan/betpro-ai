# Provider runtime diagnostics

Protected remote readiness responses expose the real The Odds API ingestion path under:

`provider.attempts[].runtimeDiagnostics`

Fields:

- `enabled`: whether active football discovery was enabled;
- `mode`: `active_football`, `legacy_fallback`, or `configured_provider_url`;
- `fallback`: bounded fallback status and redacted reason;
- `discovery`: active discovery metrics, including competitions scanned and request failures;
- `bet365ReferenceCatalog`: number of Bet365 reference fixtures available to guide discovery.

No API keys, authorization headers, raw provider payloads, betting actions, publishing actions, payments, or Telegram sends are exposed or enabled by this diagnostic.
