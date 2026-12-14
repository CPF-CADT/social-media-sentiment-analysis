# User acceptance evidence

## Release review, 14 December 2026

Automated scenarios passed on native services for registration, session reload, logout, profile and settings persistence, admin denial, CSV mapping with duplicate and empty rows, idempotent commit, unavailable inference, retry and cancellation. Original run 38ff9e9d-f90d-4dce-80d1-b6f0d502d55e produced retry 69ef6e04-4beb-4cfa-b565-ec446ff6e978. Admin disable and re-enable generated two management and two PATCH audit events. An old token remained invalid after re-enabling.

Fixture journeys cover comparison and download UI. Repeat with approved real data after qualification. Human acceptance, live YouTube access and production hosting sign-off remain outstanding.

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

## Observed user journey · 13 December 2026

Chrome registered an isolated creator, saved onboarding, restored a session and signed out. A malformed input and two equivalent forms of the same ID produced three submitted and zero valid. The UI explained missing authorization and removed the selected line. This result says nothing about the video's privacy.

The four-row CSV contained original QA sentences written for this test. The browser confirmed mapping. The server trimmed whitespace, retained two unique comments and excluded an empty row and a repeated ID. SQL confirmed run 87ae2210-dc89-481c-bf60-55f9b5ae7f1a and score task ef02199a-dc14-4a48-94ca-e6933ff7ba41 failed with MODEL_UNAVAILABLE. The RQ wrapper completed normally after recording that failure. The second account received 404. Retry created 97702d56-af2e-4545-9e98-174911769bc4 and cancellation persisted. History returned total 2, cursor 1 and the correct failed run. Overview showed no results. Model & Health showed no active model.

This establishes the unavailable path only. No real predictions, independent accuracy, production reports or authorized YouTube processing are accepted.

## Earlier review and supporting notes

13 December 2026. See [the 18-group matrix](ACCEPTANCE_MATRIX.md) for screen-level disposition. Conditional local acceptance remains appropriate. No external production systems were used.

| Exercise | Actual evidence | Remaining gap |
| --- | --- | --- |
| Authentication and isolation | Prior Chrome registration, reload, rotation, sign-out and role checks. Backend owner denials, invalid sessions and Redis limiter tests | Verify two live tenants across every operation, expiry under concurrent tabs and proxy-aware rate limiting |
| CSV | New malformed extension, encoding, duplicate header, empty and broken quote checks. Existing multipart, retry, Redis job loss, requeue and unavailable-model tests | No approved real scoring corpus and trusted active model |
| Dashboard through exports | Synthetic results exercise persistence, totals, feedback and reports. Prior fixture journeys cover URL submission, detail, filters, comparison and reporting | Live scoring, mixed-version caveats, historical navigation and evidence drill-down remain partial |
| Languages | Original research cleaning plus langid accepted one English sentence, flagged numeric input empty and Japanese and Spanish unsupported | No representative multilingual accuracy or short-text calibration |
| Accessibility and layouts | Previous desktop journeys, 390px session width check and axe checkpoints | No complete manual keyboard, screen-reader, zoom or device audit |
| Administration | Backend role and activation tests plus demo administrator navigation | No approved production activation or rollback |

## Reproducible real-data check

Use a disposable PostgreSQL database migrated to head, private Redis, real reconciler, scoring and reports workers and an isolated resident service. All processes must share the intended settings and secrets. Require APP_ENV=test, APP_MODE=production and YOUTUBE_APPROVED=false. Register the reviewed model in this environment. Check its identity and qualification before activation. Supply ACCEPTANCE_CSV, APPROVED_CSV_SHA256 from an authorized review, ACCEPTANCE_VERSION and ACCEPTANCE_MAPPING as JSON such as `{"text":"comment","comment_id":"comment_id"}`. Use valid unique rows and enough English text for scored results.

Run `python -m pytest tests/real_csv_acceptance.py -q -s --tb=short` separately. The check uses the real API in process, actual database, external workers and resident service. It checks submission idempotency, persisted model versions, counts, dashboard, detail, filters, test-account feedback, CSV rows and PDF framing. It removes its temporary account. Keep test feedback out of training. This check has not run against an approved model. Separately repeat with a browser against the same services and inspect rendered charts and both downloads before release.
