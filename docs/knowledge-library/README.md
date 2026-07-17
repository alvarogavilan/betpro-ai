# BetPro AI Knowledge Library

This division exposes the company's research corpus to the CEO and to internal knowledge engines.

## Goals

- Let the CEO browse every approved source by subject, author, language, licence and ingestion status.
- Provide a direct reading link when the source is legally accessible.
- Provide an audio option only when the licence, public-domain status or owner permission allows full-text narration.
- Provide an original BetPro AI summary and training note for all approved sources.
- Record whether the source has been validated and incorporated into team knowledge.

## Rights policy

Only legally obtained material may be stored or reproduced. Full text and full audio are allowed for public-domain works, open licences that permit redistribution/adaptation, official public documents, or material supplied by the rights holder. For protected works without permission, the library stores bibliographic metadata, lawful purchase/reading links, short quotations within applicable limits, and original summaries or learning notes.

## Catalogue fields

Each item records:

- identity and bibliographic metadata;
- subject areas and entity coverage;
- source URL and access type;
- licence evidence and verification date;
- reading availability;
- audio eligibility and audio status;
- validation and ingestion status;
- internal learning outputs and provenance.

## Knowledge states

- `DISCOVERED`: found but not yet reviewed.
- `RIGHTS_VERIFIED`: access and licence checked.
- `VALIDATED`: quality and relevance reviewed.
- `INGESTED`: structured knowledge made available to internal engines.
- `TRAINING_READY`: learning summary or course unit available.
- `AUDIO_READY`: lawful audio asset or approved text-to-speech rendition available.
- `REJECTED`: excluded with a recorded reason.

## Initial divisions

- Football tactics and coaching
- Teams, players, managers and referees
- Match and event data
- Sports betting and market microstructure
- Probability, statistics and machine learning
- Risk, bankroll and decision science
- Investing, finance and trading
- Psychology, integrity and responsible gambling
- Product, marketing and business operations

The catalogue is machine-readable in `catalog.json`. A future protected CEO interface will render the same records without creating a second source of truth.
