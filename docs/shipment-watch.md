# Shipment Watch

Open `shipment-watch.html` from Dashboard → Operations or the shared navigation.

## Workflow

1. A worker scans the physical label through the existing packing check and closes the selected items. Consuming that proof records a package in the same transaction. Failed completion rolls everything back.
2. The full saved tracking number is used, even when the scanner matched a unique partial barcode. Items sharing that number are grouped; each line retains its platform, order, label references, quantity, closing time, and scan session. Customer-wide history is never used as a package boundary.
3. While monitoring is enabled, the server registers tracking with Shippo. Webhooks update carrier status, with a six-hour polling fallback. A worker's barcode scan does not establish carrier possession.
4. By default, a first scan is due at 8 pm New York time on the next business day. Weekends are skipped; holidays are not. Administrators can choose one to five business days for future packages.
5. Fresh `PRE_TRANSIT` after the deadline produces **No scan · overdue**. Missing data, stale checks, unrecognized carrier, or a connection error produces a separate **needs tracking check** warning. Carrier acceptance or movement clears the outstanding warning; delivery finishes monitoring. Carrier failures/returns remain visible.
6. Administrators and the worker who closed the package receive persistent in-app Updates. These types do not enter the existing SMS/email notification queues. The package page offers notes, exact item/order links, and an audited administrator-only stop action for voided/replaced labels.

This starts with verified closures after deployment. Historical closures without exact consumed scan evidence are not backfilled or inferred from customer groups. Imported API/forced closures do not prove physical packing and do not enter this verified-package workflow. Existing order photos remain in order history, reachable from each item.

## Shippo connection

An Invsto administrator opens **Shippo settings**, pastes a live Shippo API token into the password field, and clicks **Connect Shippo**. The backend validates authentication with a read-only webhook request, stores the token in Supabase Vault, and creates a `track_updated` webhook with a secret URL token. Browser users cannot read the token back. Do not put live keys in repository files, issue comments, chat, or local storage.

Connection does not enable paid tracking. The administrator selects a monthly registration cap, explicitly enables live tracking, and saves. Default: 1,000 registrations per calendar month (database UTC), approximately $20 at Shippo's published $0.02 external-tracking price. The actual Shippo agreement controls billing. This cap applies only to registrations initiated by this feature, not other account usage.

Reservations are serialized in the database before registration requests. A timed-out POST is not blindly retried: later checks use GET. Failed/uncertain attempts retain their quota reservation to prevent accidental overspending. Tracking jobs are batched, leased, bounded by request timeouts, and stop polling delivered/stopped packages or packages older than 90 days. Older unresolved packages remain visible for manual follow-up. A selected carrier must be confirmed manually when its barcode format is ambiguous.

Stopping live monitoring pauses outgoing registration/polling; already registered Shippo webhooks may still supply carrier updates. It does not delete or unregister trackers from the Shippo account. Changing the handoff policy affects new packages only.

## Backend and security

- `20261128010000_shipment_watch.sql`: package and item records; closure trigger; staff read/note RPCs; admin carrier/stop actions; notification deduplication; service-only event application and quota reservation.
- `20261128011000_shipment_watch_service.sql`: Vault access, administrator controls, minute cron, and single-use scheduler tokens.
- `shipment-watch` Edge Function: deploy with gateway JWT verification disabled because webhooks and scheduler calls are authenticated separately. It verifies a random webhook capability, a one-use scheduler token, or a valid administrator user JWT, depending on the request. No unauthenticated action can register tracking or access credentials.
- Provider identity is checked against exact carrier/tracking. Test events are ignored. Older status events cannot undo newer events, and confirmed acceptance/delivery is preserved. Impossible/very old tracking dates require review. No shipping addresses or raw provider payloads are stored in watch records.

## Verification

`node --test tests/shipment-watch.test.mjs tests/shipping-label-scan-database.test.mjs`

`node --test tests/shipment-watch-browser.test.mjs`

`deno check --no-lock supabase/functions/shipment-watch/index.ts`

Database tests execute the real packing guard and watch migrations against PGlite (Vault, HTTP dispatch and cron are stubbed). Browser tests use invented orders and cover desktop Chromium and phone WebKit, setup limits, escaped notes, evidence links and staff permissions. Live Shippo validation requires the account connection and an explicitly approved registration allowance.

Provider references: https://docs.goshippo.com/tracking/tracking · https://docs.goshippo.com/tracking/webhooks · https://docs.goshippo.com/tracking/webhook-security · https://goshippo.com/pricing/api
