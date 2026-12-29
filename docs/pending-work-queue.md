# Pending Orders work queue

Every shipping-date view supports **Ready to work**, **Waiting**, and **All**.
Ready means there is no explicit processing hold, not that stock, payment,
labels, photos, or every other shipping prerequisite has been verified. Existing
fulfillment safeguards still apply. Buyer bundles are never split by this filter.
Searches, scans and incoming order links include both queues so held orders can
always be found. Desktop date summaries show ready/waiting buyer counts; the
phone uses the same secondary controls below its date tabs. CGL counts item lines.

**Set as waiting** on a collapsed buyer card records a reason or links an existing
open customer task. It never creates a generic task or changes task ownership.
A linked task stops blocking after final resolution/acceptance/cancellation;
`completed_by_employee` still waits for review. Reopening the task restores the
hold while its scoped items are still pending. Manual holds require an explicit
release reason. Releasing one blocker never releases another one. Ordinary
customer tasks remain compact notes without automatically holding a package.

New waiting holds show a persistent **Undo** notice until dismissed or replaced
by the next change. Undo releases only the hold just created, using its original
revision; a changed CGL requirement cannot be accidentally undone. Later, open
**Manage waiting → Remove from waiting** for a manual/task hold; a reason is
optional and the release is audited. Linked tasks stay open, and other blockers
still apply. CGL/missing-watch corrections keep their dedicated correction flows.

### Working on a buyer batch

**Working now** lists staff on each buyer card and in its packing panel. Open
the items, select a line, scan a matching bag or work on the buyer's order to
appear there. Multiple people can work on the same batch. The indicator leaves
assignments, holds and fulfillment unchanged.

To find a person, choose **Working now → View batches** below the shipment tabs
or open **Team → Working now** in the header. Search by staff name, buyer or
order number. Select a batch to show its buyer card. When the full batch is
outside your view or you have packing or a bag scan open, the link opens a
new tab so the original queue stays in place. Looking at the directory or
following a link leaves other workers' activity unchanged.

Each amount uses the buyer card's line totals across the buyer's open orders,
including lines hidden by your filters. Completed lines are excluded. A
**Shared batch** shows the same amount for each person. Count it once when
adding up batches. **Total unavailable** means the app couldn't confirm the
full dollar amount. The found count covers the whole batch across staff.

Switch batches, collapse the card or use **Step away** to clear activity for
that tab. After three minutes without interaction the tab steps away automatically.
If a connection drops, the indicator expires within 75 seconds of the last update.
Each open tab tracks its own batch. A person appears only once per batch.

**My latest find** jumps to the last open item you marked found within the
current filters. Choose **Team** to see your own latest find and select another
person's latest find. This leaves your personal shortcut in place. The link
inside a buyer card still jumps to the most recent find for that buyer across
the team. Looking up a find alone does not mark you as working on the batch.

Apply `20261228174000_pending_batch_activity.sql` before publishing the page.
The staff-only function derives the user and buyer on the server.

### Identifying a found watch

Staff can choose the brand or mark **Item found** first. The second step asks for
a model number, serial number, or up to three photos of that watch. **Mark watch
found** on a missing-watch alert uses the same details. Marking an item missing
doesn't require details. Cancel leaves the current action unfinished.

On a phone, use **Take photo** for the camera or **Choose photos** for saved pictures.
Check the preview before saving. Use photos of the actual watch. Invsto keeps
these private pictures separate from existing order screenshots, receipt images,
and certificate copies. Only photos added here count for identification.

Use **Work status → Serial number not visible** to see open watches identified
by photo. Combine it with **Pending CGL** to narrow the list. Open **View photo**
or **View photos** on a matching watch. Each watch counts once regardless of the number of photos.

**Watch → Set Pending CGL** reuses that watch's saved details. If none are saved,
the same form opens. A model or serial saved here also appears on the buyer's
Waiting summary and in the certificate details. Earlier requests remain usable.
Save a copy in the certificate panel and confirm that it belongs to the watch.
Confirmation is available in Pending Orders, Packaging and History. A voided
certificate reopens its requirement. Staff need a correction reason to remove it.

Before publishing the page, apply `20261228170000_pending_watch_identification.sql`
followed by `20261228173000_pending_watch_three_photos.sql`. These updates
preserve existing photos and certificate confirmation.

Select **Pending CGL** and use **Find a pending CGL** to search the saved model
or serial number. Partial numbers work. Capitalization, spaces and punctuation
are ignored. Matches are highlighted and the other items for the same buyer
stay visible. **Clear** restores the full filtered list. **Find an order** also
matches these numbers alongside normal order and tracking searches. Only active
requests with a saved number can be found by number.

**Watch → Watch missing** creates a separate hold for that item. The missing-watch
filter and summary count watch item lines and keep the entire buyer package together.
**Mark watch found** requires staff to confirm they located and checked the watch;
its release is audited. A correction reason can clear a mistaken marker. Finding
the watch does not clear CGL or other blockers. Apply migration
`20261011012000_pending_missing_watches.sql` before publishing this control.

**Item not found** filters the existing explicit not-found markers across Ready
and Waiting. The count is pending item lines; buyer packages stay together. Items
with no marker are not treated as missing. Marking an item found removes it from
the count and removes its buyer from this view once no other items are missing.
The existing item-search update stream keeps this filter current. This filter
does not create tasks, holds, or new item statuses.

Blockers are audited in `pending_order_work_events` and scoped to saved line IDs
in `pending_order_work_blocker_lines`, with normalized buyer grouping. They do not
follow later purchases after their original lines leave the pending queue.
Missing watches, missing boxes, pending CGLs and CGL remakes hold only the marked
lines. Leave those lines unchecked and complete the available lines together,
even within the same order. The buyer stays in Waiting while any requirement
remains open. Selecting a held item still rejects the entire save. Manual, task
and pending-cancellation holds retain their buyer-wide completion checks.

Completed lines enter Packaging even when other lines of the order are pending.
Only completed lines can be added to the box. The package shows a partial-shipment
notice. Before marking a package ready or dispatched, Invsto checks its contents
for item holds, including voided CGLs. If no contents are recorded, it checks
all lines on the included orders. Shipping tasks stay open until every remaining
item is completed and dispatched. Service
imports can preserve fulfillment facts reported by eBay. No inventory, payment,
task, or existing order data is backfilled or reclassified by this migration.

Private order broadcasts refresh statuses across staff clients; reconnect,
foreground, online and a 60-second fallback refresh cover missed broadcasts.
Failed reads show an explicit retry state and never imply an unknown buyer is
ready. Mutations are server-validated, audited, and use idempotent create IDs or
revision checks. Read requests are batched and paginated.

Deploy `20261011010000_pending_work_blockers.sql` and
`20261011011000_pending_work_responsibility.sql` before publishing the page and
shared certificate assets. Focused tests: `pending-work-database.test.mjs`,
`pending-work-client.test.mjs`, `pending-watch-flags.test.mjs`, and the existing
customer task-note tests. Responsive interaction QA uses the actual pending
page renderer with isolated fixture data, plus a read-only check of the live UI.

Partial shipments require `20261013201000_partial_pending_watch_fulfillment.sql`
and `20261013202000_partial_order_packaging.sql` before publishing the pending
and packaging pages. Apply `20261229031530_pending_cgl_partial_fulfillment.sql`
after the CGL remake migration and publish the updated Pending Orders page and
scripts together. No existing order, hold or package is completed by deployment.
# Partial refunds and completion

An eBay finance refund remains blocked until reviewed, including when eBay still reports PAID. The finance feed does not supply a reliable full-versus-partial classification in every imported record; do not compare a seller payout or hold amount to the order total to make that decision.

Active managers/admins can choose **Review partial refund** on an affected pending item. The review lists every item in that eBay order, links to eBay, and requires a reason with the verified refund amount, confirmation that payment remains and the items should ship, and the current manager's password. Approval enables normal completion, labels, and packaging dispatch for the reviewed order. It does not complete the order itself or bypass photos, missing-item checks, or inventory rules. Known full/pending refunds, cancellations, closed items, and unpaid statuses remain blocked.

Approvals are stored separately in `ebay_partial_refund_approvals` with the server-authenticated signer, timestamp, reason, and exact refund/item snapshot. The database requires a password authentication within five minutes using the signed [Supabase AMR claim](https://supabase.com/docs/guides/auth/jwt-fields). Passwords are never sent to the approval RPC or saved in audit records. A changed refund, payment/cancellation state, item identity, quantity, or price invalidates approval and holds active packaging. A new review is required; unchanged poll timestamps do not invalidate approval.

Deploy `20261022020000_ebay_partial_refund_review.sql` after the fulfillment-payment safety and manager-permission migrations, then publish `pending-partial-refunds.js`, `pending-orders.js`, `pending-orders.html`, and `pending-orders.css` together. No extension update is needed. Tests: `fulfillment-payment-safety`, `partial-refund-browser`, `shared-inventory-database`, `noninventory-database`, `pending-checkout`, and `ebay-combined-shipping`.
