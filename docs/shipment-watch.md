# Shipment Watch

Open `shipment-watch.html` from Dashboard → Operations or the shared navigation.

## Workflow

1. A worker scans the physical label through the existing packing check and closes the selected items. Consuming that proof records a package in the same transaction. Failed completion rolls everything back.
2. The full saved tracking number is used, even when the scanner matched a unique partial barcode. Items sharing that number are grouped; each line retains its platform, order, label references, quantity, closing time, and scan session. Customer-wide history is never used as a package boundary.
3. While monitoring is enabled, the server registers tracking with Shippo. Webhooks update carrier status, with a six-hour polling fallback. A worker's barcode scan does not establish carrier possession.
4. eBay packages use the earliest saved `ebay_orders.ship_by_date` among their linked orders, exactly as synchronized from eBay. The UI labels this **eBay ship-by deadline** and keeps it separate from actual carrier scan timestamps. Late closure does not extend it. Order deadline changes and package/order link changes automatically recalculate it, including for historical packages. If none is available, **Invsto fallback deadline** uses the policy captured at packing/import: by default 8 pm New York time on the next business day, skipping weekends but not holidays. Administrators can choose one to five business days for future fallback deadlines; that setting never overrides an eBay deadline.
5. Fresh `PRE_TRANSIT` after the deadline produces **No scan · overdue**. Missing data, stale checks, unrecognized carrier, or a connection error produces a separate **needs tracking check** warning. Carrier acceptance clears the initial no-scan warning and starts movement monitoring; delivery finishes monitoring. Carrier failures/returns remain visible.
6. After carrier acceptance, **No movement · 1 business day** flags a package when a fresh carrier check confirms no newer movement scan by the same New York time on the next weekday. Friday 10 am → Monday 10 am; weekends are skipped, holidays are not excluded. Each new movement scan resets this independent timer, without changing the eBay ship-by deadline. Scan times come from Shippo tracking history (`status_date`), never polling/object-update timestamps; known delay and scheduling substatuses do not reset it. Duplicate and out-of-order events cannot move the clock backward or falsely certify fresh history. A check is scheduled by the movement deadline, and stale/unavailable history is shown as needing verification rather than a confirmed stall. Existing received packages are refreshed using their current trackers before applying this flag.
7. Administrators and the worker who closed the package receive persistent in-app Updates. These types do not enter the existing SMS/email notification queues. The package page offers notes, exact item/order links, and an audited administrator-only stop action for voided/replaced labels.

No-movement confirmation requires a requested carrier lookup with dated tracking history. Repeated webhooks cannot renew that confirmation or postpone a pending poll; they still apply new movement and delivery immediately. Incomplete lookup results require verification. Updates checks each shipment warning against the current package state and scan before counting or displaying it, including in Recent Updates. Resolved, delivered, newly moving, and outdated warnings remain in audit storage but no longer appear as current alerts.

New packing checks remain the automatic source of verified closures. An explicitly requested historical audit imports saved label/shipment records separately: it never fabricates physical scan sessions or claims that an imported closure proves packing. Existing order photos remain in order history, reachable from each item.

## Historical coverage

`import_shipment_watch_history(from, to)` is service-only, bounded to 93 days and idempotent for an order/tracking association. It uses eBay shipment/label/closure dates, TikTok shipping/closure dates, and Whatnot original purchase/closure dates. Bulk-import timestamps never substitute for Whatnot purchase dates. Each imported package shows its date basis and links to the original orders.

Existing eBay all-line delivery evidence and Whatnot shipment delivery status are retained as **marketplace delivery confirmations**. Those packages are not registered for paid checks. Multiple or conflicting labels, cross-buyer tracking reuse, and uncertain shipping dates are withheld from automatic registration and shown for administrator review. Missing full tracking numbers appear in a separate coverage list; they are not counted as confirmed no-scan packages. Administrators can document a label review to release that package for checking, or stop monitoring a voided label. No operator action fabricates a carrier scan.

The first user-requested audit covers October and November 2026, through the import time. Historical registrations consume the allowance in the month they are requested, not the original shipping month. This store approved 2,000 registrations per month, approximately $40 at the published external-tracking rate. Already-delivered packages and review gaps do not consume registrations. Initial historical records wait for their first carrier check (or one day without a result) before generating unavailable-tracking alerts.

Missing eBay tracking can be recovered using the existing authenticated `ebay-order-sync` `shipmentsOnly` lookup and the service-only `recover_shipment_watch_ebay_tracking(evidence, from, to)` RPC. Evidence contains the lookup's `checkedAt` and `results`, must be fresh, and is retained in the private `shipment_watch_ebay_recovery` audit table. Only orders already on the tracking-gap list qualify. A single full tracking code must cover all the order's eBay line IDs, and eBay must report the order fulfilled. Existing local tracking and labels are never overwritten. Carrier identity from eBay is preserved, including FedEx numbers that cannot be identified from digits alone.

The recovery links the exact code into historical coverage and removes a gap only after that association exists. Multiple/replacement labels, missing tracking, incomplete item coverage and unavailable lookups remain visible with the specific eBay finding. Recovery does not change order completion, inventory, photos or physical label-scan proof, and a shipping-fulfillment record never establishes carrier possession. The regular Shippo allowance applies to any newly registered recovered package.

`verify_shipment_watch_ebay(evidence, from, to)` reconciles an explicitly reviewed historical watchlist against fresh, complete eBay order/item shipping evidence. This also repairs long label barcodes, extracted address text, replaced tracking and incorrect associations from bulk PDFs. The service-only verification table supplies the exact carrier and tracking on subsequent historical imports; the original attachment metadata is preserved. Unique tracking is saved on the order. Previous tracking and watch associations are retained in the private recovery audit before historical links are rebuilt. Empty superseded watch records stop monitoring with an explanation; packing completion, inventory and physical scan records are unchanged.

When eBay associates the same items with multiple labels, all corroborated labels can receive carrier checks within the existing monthly cap. Those records retain a review warning and do not invent a quantity allocation. A carrier scan can establish possession of a particular package, but does not establish which duplicated item references it contained. Missing or incomplete eBay evidence stays unresolved. Packages from verified physical closures cannot be remapped by this historical tool.

## Shippo connection

An Invsto administrator opens **Shippo settings**, pastes a live Shippo API token into the password field, and clicks **Connect Shippo**. The backend validates authentication with a read-only webhook request, stores the token in Supabase Vault, and creates a `track_updated` webhook with a secret URL token. Browser users cannot read the token back. Do not put live keys in repository files, issue comments, chat, or local storage.

Connection does not enable paid tracking. The administrator selects a monthly registration cap, explicitly enables live tracking, and saves. Default: 1,000 registrations per calendar month (database UTC), approximately $20 at Shippo's published $0.02 external-tracking price. The actual Shippo agreement controls billing. This cap applies only to registrations initiated by this feature, not other account usage.

Reservations are serialized in the database before registration requests. A timed-out POST is not blindly retried: later checks use GET. Failed/uncertain attempts retain their quota reservation to prevent accidental overspending. Tracking jobs are batched, leased, bounded by request timeouts, and stop polling delivered/stopped packages or packages older than 90 days. Older unresolved packages remain visible for manual follow-up. A selected carrier must be confirmed manually when its barcode format is ambiguous.

Stopping live monitoring pauses outgoing registration/polling; already registered Shippo webhooks may still supply carrier updates. It does not delete or unregister trackers from the Shippo account. Changing the fallback policy affects new packages only. Correcting an eBay deadline clears premature overdue notifications; warnings can reopen when the corrected deadline is reached. Carrier evidence, delivery, closure records and tracker registrations remain unchanged.

## Backend and security

- `20261128010000_shipment_watch.sql`: package and item records; closure trigger; staff read/note RPCs; admin carrier/stop actions; notification deduplication; service-only event application and quota reservation.
- `20261128011000_shipment_watch_service.sql`: Vault access, administrator controls, minute cron, and single-use scheduler tokens.
- `20261128020000_shipment_watch_history.sql`: historical sources, import provenance, marketplace delivery, missing tracking coverage, and administrator label review.
- `20261128030000_shipment_watch_ebay_recovery.sql`: audited recovery of missing eBay tracking, complete item coverage checks, explicit carrier identity, and unresolved label findings.
- `20261128040000_shipment_watch_ebay_verification.sql`: exact historical eBay reconciliation, durable carrier/tracking mappings, original-association audit, and bounded checks for corroborated alternative labels.
- `20261128050000_shipment_watch_ebay_deadlines.sql`: marketplace deadline precedence, historical backfill, synchronization triggers, retained fallback policy and corrected notification lifecycle.
- `20261128060000_shipment_watch_movement.sql`: separate carrier movement timer, fresh-evidence checks, monotonic scan history, stall alerts and automatic recovery.
- `20261202010000_shipment_alert_accuracy.sql`: poll-only movement confirmation, preserved polling deadlines, current-state notification filtering, and rechecks for legacy freshness stamps.
- `shipment-watch` Edge Function: deploy with gateway JWT verification disabled because webhooks and scheduler calls are authenticated separately. It verifies a random webhook capability, a one-use scheduler token, or a valid administrator user JWT, depending on the request. No unauthenticated action can register tracking or access credentials.
- Provider identity is checked against exact carrier/tracking. Test events are ignored. Older status events cannot undo newer events, and confirmed acceptance/delivery is preserved. Impossible/very old tracking dates require review. No shipping addresses or raw provider payloads are stored in watch records.

## Verification

### Delivery and funds report

The default report calls the read-only, admin-only `shipment_funds_worklist` once per visible minute. It checks all active packages, preserves delivered siblings of split orders, and keeps open shared-label checks. It includes the saved eBay hold ledger, open issues and pending finance work. A released sale can re-enter on a new hold, dispute, refund or changed evidence regardless of order age. Absence from the ledger alone never establishes release. An available eBay balance is distinct from a bank deposit. TikTok and Whatnot deliveries need current settlement coverage before leaving the live check.

The browser requests financial details in batches of at most 50 for new, changed and missing records. It retains successful batches for up to 15 minutes within the current report session. It always rechecks the saved hold list and follow-up evidence. **Download current CSV** uses the current report. **Download full history CSV** explicitly reads the selected marketplace's complete tracked history, excluding stopped labels, without adding it to the automatic refresh or changing the 48-hour graph. Earlier orders also remain searchable in Shipment Watch.

Deploy `20261224003000_shipment_funds_worklist.sql` after the scan queue migration, then `20261224010500_shipment_funds_check_result.sql` before publishing the report assets.

**Shipping handoff** keeps the work leading up to carrier acceptance together. The first two cards list open orders without a monitored package. **No tracking number** links to orders that need a number. **Tracking saved · packing open** links to orders that already have a number but are still in Pending Orders. Expand a deadline to open the order. Open eBay orders use eBay's shipping day, just as in Pending Orders. The report sets aside orders with a past-due saved label, conflicting shipping evidence, or a known order issue under **Check before shipping**. Check the existing shipment before preparing another package.

The other two cards link to Shipment Watch. **Awaiting first carrier scan** means the carrier reports pre-transit. **Awaiting carrier update** means the first check is pending or a recent check returned no usable status. A pickup scan can appear after handoff. The report shows failed checks, stale results, unknown carriers and label problems separately. A passed deadline with an unknown pickup status prompts a handoff check. Tracked packages use the earliest outstanding package deadline in Eastern time. A package may use INVSTO's fallback deadline when eBay has no ship-by date.

**Carrier accepted · delivery pending** takes priority if any outstanding package has an acceptance scan. The scan queue also identifies pending items linked to accepted or delivered shared labels. Tracked order totals count each order once across the three tracked shipment groups. Open orders without trackers appear separately in the current CSV and stay outside tracked totals, full tracking history and the 48-hour release graph. The private packing query runs in the same admin worklist snapshot as the scan queue. It creates no tracker, carrier request or financial job.

The tracking worker verifies unknown numerical carrier identities against fresh eBay shipping fulfillments before registering them. Every linked order and purchased item must corroborate the same 12-digit FedEx number, matching the saved number or the suffix of its 32/34-digit scanned label. Ambiguous labels, competing package records, registered trackers and incomplete lookups remain for review. `shipment_watch_reconcile_fedex` is service-only and stores the complete evidence privately. The physical scan, packing sessions and order links remain intact; later closures with that same barcode reuse the corrected package. Verification never creates acceptance or delivery evidence. Lookup failures are throttled for six hours, and existing registration limits still apply.

Administrators can verify a carrier with eBay or recheck an existing registered tracker from package details. A carrier returning an empty history remains **Tracking status unconfirmed**. Delivered holds continue to use actual held funds rather than merchandise values.

**Delivered · under 2 days** and **2 days after delivery · still on hold** are mutually exclusive. Each order belongs to one payment group based on the last active package delivery. Both groups exclude active returns, payment disputes, buyer claims, cancellations, recorded refunds and explicit issue-related hold explanations. Closed provider cases do not exclude an order merely because a local work task remains open. Issue data is read through the admin-only, read-only `shipment_funds_followup` RPC in batches of 50. Missing or over-24-hour issue checks withhold an order from routine payment totals instead of silently treating it as clear. Exclusion counts appear separately; their dollars never enter either card. Missing dates, unknown amounts and stale checks go to **Needs verification**. Each view exports only the selected group.

**2 days after delivery · still on hold** is the default eBay call list. The waiting group ends exactly 48 hours after delivery, including weekends and holidays. It requires delivery of every active package, the latest verified delivery timestamp (or an exact verified eBay order delivery timestamp), a positive known USD hold, and payment evidence checked at or after the 48-hour mark and within the last 24 hours. Missing dates and human-readable delivery descriptions without a year/time are not guessed. Partial holds use the remaining held amount; successful payouts retain their existing precedence. Available balances and initiated payouts are not described as unpaid bank deposits.

We measure elapsed time from the latest verified delivery timestamp. The report shows New York time and the CSV includes the exact UTC cutoff and elapsed hours. eBay’s release estimate is separate. This threshold does not guarantee a release or bank deposit. The call list excludes orders with issues or incomplete evidence. The complete report CSV retains their verification and exclusion labels.

Validation: `node --test tests/shipment-funds-worklist-database.test.mjs tests/shipment-delivery-window.test.mjs tests/shipment-funds-report.test.mjs tests/shipment-funds-followup-database.test.mjs tests/shipment-funds-report-browser.test.mjs tests/shipment-watch-money.test.mjs`.

### Carrier scans and Pending Orders

In **Shipment & funds report**, expand either amount under **Carrier accepted · delivery pending** to open the matching orders. The split uses net item value for the whole order, counted once even with several labels. The eBay account table uses the same split for eligible held credits. Those two measures should be read separately.

The admin-only `shipment_funds_scan_queue` reader checks current line membership on each shipment refresh. A pending or partially fulfilled eBay line keeps the order open. TikTok and Whatnot use their own pending queue rules. Missing evidence stays unverified. A saved label, staff scan or marketplace status alone cannot qualify an order. The carrier must have recorded acceptance on an active package.

When a worker closes only part of a combined shipment, the report can also match a remaining open line by marketplace, buyer, exact tracking number and the same saved label reference. The review list keeps delivered labels separate from in-transit totals. Check the actual contents before closing anything in Pending Orders. A label match alone never creates a delivered hold or changes packing, payment, inventory or tracking records. Labels with no associated carrier tracker remain outside the split.

Apply `20261223230000_shipment_funds_scan_queue.sql` before publishing the updated report. Run `node --test tests/shipment-funds-scan-queue.test.mjs tests/shipment-funds-scan-queue-database.test.mjs tests/shipment-funds-report-browser.test.mjs` to check the queues and review links.

### Values, buyer reports and transit filters

Shipment Watch loads a complete lightweight index before paginating, so value, first-scan date and elapsed-transit sorting applies to the entire matching result. Financial evidence loads separately in batches of at most 50 orders with three concurrent requests; carrier records stay usable during that work. The overview deduplicates orders across split/replacement labels and counts each linked order once. Card values describe the **whole linked orders**, not a fabricated allocation to individual packages. USD net item values and earnings reuse the dashboard/history reconciliation, including refunds, cancellations, incomplete deductions and negative earnings. Missing values remain unverified and are excluded from value ranges; unknown values sort last.

Financial data and value controls retain the existing active-administrator restriction. eBay funds labels reuse saved Finance API / Seller Hub evidence and exact payout references: on hold, processing, available for payout, payout initiated, paid out, mixed or unconfirmed. Release to an eBay balance does not establish a bank payout, delivery or retained earnings after refunds. Detail records show the saved payment source and check time. TikTok and Whatnot reuse their dashboard values and refund-feed coverage; their funds status stays unconfirmed without verified payment evidence.

Buyer usernames appear below the name and copy on tap, with a visible success/failure indication. eBay's Full history report opens the existing complete buyer report, including its print/PDF controls. Other marketplace links open the buyer's history and existing report tools.

First carrier scan date ranges use New York calendar dates. The live elapsed counter shows days and hours for accepted, undelivered, unstopped packages; its clock measures calendar hours and does not reset on later movement. Delivered or stopped records have no active transit clock. The **In transit · over 8 days** group requires strictly more than 192 elapsed hours from acceptance, and excludes unscanned/delivered/stopped records. It can overlap the no-movement group; it does not alter carrier status or assert that a package is lost. Selected overview tiles use a check mark, dark background, outline and `aria-pressed`; the current view also appears as text and stays synchronized with the dropdown.

`node --test tests/shipment-watch-money.test.mjs tests/weekly-marketplace-sales.test.mjs tests/shipment-watch-browser.test.mjs`

The weekly financial database suite calls `tests/shipment-watch-financial-fixture.mjs` against the real shared calculations and the new read-only RPCs. It verifies refunds, zero/negative earnings, payment evidence, permissions, global indexing and the eight-day cutoff.

`node --test tests/shipment-watch.test.mjs tests/shipping-label-scan-database.test.mjs`

`node --test tests/shipment-watch-browser.test.mjs`

`deno check --no-lock supabase/functions/shipment-watch/index.ts`

Database tests execute the real packing guard and watch migrations against PGlite (Vault, HTTP dispatch and cron are stubbed). Browser tests use invented orders and cover desktop Chromium and phone WebKit, setup limits, escaped notes, evidence links and staff permissions. Live Shippo validation requires the account connection and an explicitly approved registration allowance.

Provider references: https://docs.goshippo.com/tracking/tracking · https://docs.goshippo.com/tracking/webhooks · https://docs.goshippo.com/tracking/webhook-security · https://goshippo.com/pricing/api
