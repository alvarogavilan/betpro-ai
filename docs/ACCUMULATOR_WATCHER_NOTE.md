# Prematch accumulator watcher contract

The production watcher may build a prematch accumulator candidate only from already validated prematch selections.

The generated candidate remains `PENDING_HUMAN_REVIEW`, requires Bet365-backed upstream evidence, and must never trigger automatic Telegram, X, payment, or betting actions.

When fewer than two distinct eligible prematch selections exist, the watcher records `ACCUMULATOR_REQUIRES_MULTIPLE_VALIDATED_PREMATCH_PICKS` instead of fabricating a combination.
