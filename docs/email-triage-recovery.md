# Email Triage loading and recovery

For the Important tab, business hours, automatic receipts, and deployment,
see [After-hours customer service](email-triage/after-hours.md).

## AI connection and credit failures

Email reply generation, Improve Text, and translation use the project's
`OPENAI_API_KEY`, the same server-side credential used by inventory copy and
image processing. They do not have a separate email AI account. Switching
between features cannot restore an exhausted shared account balance.

The draft function distinguishes billing/credit failures from temporary rate
limits and credential failures. The reply editor shows the actionable message
and preserves unsent text. Only allowlisted provider error codes are returned;
raw provider messages (which can contain credential fragments) are omitted.
Credit or spend-limit failures are not classified as retryable throttling.

On October 13, 2026, a live translation check using fictional sample text
returned HTTP 429 with `credit_balance_exhausted`. No buyer conversation was
sent for this check, no buyer message was sent, and the credential was unchanged.
Restoring access requires replenishing that account or having an administrator
replace `OPENAI_API_KEY` with a key from a funded API account in Supabase secrets.

Tests: `draft-provider-errors.test.mjs` and the AI credit failure cases in
`workspace-browser.test.mjs` (phone and desktop).

The inbox reads the canonical Supabase mailbox first. eBay ingestion runs
independently; loading the inbox is not evidence that every eBay conversation
has just been reconciled.

## Delivery paths

- Verified `NEW_MESSAGE` notifications persist before fetching the conversation.
  A notification is successful only when its expected message is stored.
  Duplicate IDs retain their original verified payload and successful status.
- `invsto-message-recovery` runs every minute. A three-minute, single-use database
  lease prevents overlapping cron workers; no service key is stored in cron.
  Each run retries up to ten failed/stalled notifications, rechecks two recent
  member conversations, and rotates through one older member conversation.
  New failures take priority over the historical backlog; the worker also stops
  starting batches after 70 seconds and lets unprocessed leases expire safely.
- Every five minutes, recovery alternates the first member-conversation page
  with a continuing archive page. Unchanged recent details are skipped.
- Failed notifications back off from two minutes to six hours. Unavailable old
  conversations have a separate backoff so they cannot block the rotation.
- Opening a conversation checks eBay in the background if its details are more
  than a minute old. Refresh explicitly checks the selected conversation.
  Visible pages refresh saved data every minute and on online/reconnect events.
  Background recovery continues with the browser closed.

Incoming notifications remain the fast path. Reconciliation is bounded and
eventual, especially for old or inaccessible conversations; it is not an
instantaneous full-account sync. Token revocation still requires reconnecting
the eBay account. The inbox shows background-check time and outstanding retries.

## Loading protections

Mailbox RLS retains its existing access rules but evaluates user authorization
once per statement. Message-body search text is built only when searching.
Timeline reads page beyond the former 200-message cutoff. Cached timelines
expire, concurrent loads are deduplicated, and responses started before a
realtime message cannot overwrite that newer message. Drafts survive refresh.
Timeouts do not launch the heavier legacy mailbox scan.

Incremental imports retain a fixed start/end window across pages, resume their
offset, overlap the previous watermark by five minutes, and advance the
watermark only after exhausting the provider result set. Message recovery skips
order and finance sync, bulk classification and historical staff SMS. Its
existing minute tick also starts a separate service worker for queued changes.
Only the service worker can reserve an after-hours acknowledgment.

## Deployment and verification

1. Apply `20261009000000_email_triage_read_performance.sql` and
   `20261009001000_ebay_message_recovery.sql`.
2. Deploy `ebay-message-sync` and `ebay-message-notification`, preserving their
   existing JWT/signature configuration and the shared context module.
3. Apply `20261009002000_ebay_message_recovery_schedule.sql` and
   `20261009003000_ebay_message_recovery_priority.sql`, then publish the
   frontend. Inspect worker timestamps, recent sync runs, and retry counts.

The worker table is private. Authorized staff can read only the safe health RPC.
Avoid selecting the worker dispatch token or logging request credentials.

Tests: `message-api-reliability.test.mjs`, `message-sync-reliability.test.mjs`,
`message-recovery-database.test.mjs`, `notification-recovery.test.mjs`, and
`workspace-browser.test.mjs` under `tests/email-triage/`. Browser tests use
isolated fixtures and run in Chromium and WebKit, at 320–1920px.

Live validation on October 8, 2026: mailbox results were identical across six
folder/search samples in a rolled-back comparison. The measured mailbox RPC
fell from 4,283ms to 448ms after applying the database changes (single comparison;
end-to-end loading also includes assets, selected messages, and context).


## Chat order links

The v8 conversation context shows up to 80 recent purchases for the identified
buyer, with bounded item previews. These remain separate from chat matches and
are not added to task targets until linked. Exact username lookup ignores case
and escapes wildcard characters.

Timeline refreshes preserve list-only eBay references and native summaries.
For a conversation whose reference was previously erased, targeted refresh
checks up to three buyer-filtered eBay list pages (50 conversations per page),
accepting only the exact conversation ID. Failure to recover a reference never
prevents importing its messages. Verified buyer aliases are accepted only when
eBay fulfillment identity evidence is bound to the exact order number.

Buyer chats now require purchase identifiers: an explicit order number or a
listing/transaction reference that resolves uniquely for that buyer. Typed eBay
metadata takes precedence over incidental references in message text. Message
IDs are not listing IDs. Reused auction labels, similar titles, and purchase-date
proximity no longer create buyer-chat order associations. A missing referenced
order or repeat purchases of the same listing stay unresolved; the buyer's
orders remain available for staff selection.

Context reads re-evaluate automatic matches from the stored eBay metadata, so
old guesses cannot appear in the order card, draft context, or classification
context while waiting for another sync. Sync marks obsolete automatic order
links `stale`, preserving their audit history and operator selections. The main
order card uses the directly linked order and item even when related history
groups include other purchases or sibling lines.

Staff can select one buyer order through the existing authenticated context
endpoint. The server checks the conversation participant against the order buyer,
saves an operator selection, and gives it precedence over automated suggestions.
Changing it replaces that selection; removing it marks the selection rejected
and restores the automatic context. Neither operation modifies order status,
stock, fulfillment, or buyer messages. Context reads expire after 60 seconds,
and an older in-flight read cannot overwrite a new operator selection.

Live diagnosis on October 8: geraldo3700 had 16 stored orders and luilop_10 had
13 older purchases (the newest shown was February 16), so its recent chat had no recent match. geraldo3700 had multiple possible orders without a specific reference. cc-chope and el_8610 had no stored
orders under those exact usernames. A missing local order is not proof that the
buyer never purchased; it can also require an order import or identity check.
Tests: order-linking.test.mjs and the Buyer order choices browser cases.

Release v8 by publishing `email-triage.js` and deploying the updated shared
context module with all four consumers: `ebay-conversation-context`,
`ebay-message-sync`, `ebay-conversation-draft`, and `ebay-conversation-classify`.
Preserve each function's existing JWT configuration and unrelated deployed
behavior. No schema migration or buyer-message send is needed. Only the
interactive endpoint requests buyer order choices. The older
`scripts/patch-deployed-order-selection.mjs` patch alone does not include this fix.

Regression fixtures cover pirelli0425's watch order `16-15429-83826` versus the
incorrect necklace order `18-15441-13719`, stale-link cleanup, reused listings,
missing orders, and conflicting references in `order-linking.test.mjs`. These
are synthetic provider payloads based on the supplied screenshots, not a live
eBay verification. `workspace-browser.test.mjs` checks the linked watch's title,
order number, value, and eBay order URL on phone and desktop.

December 1, 2026: the four backend functions were deployed with their existing
JWT settings preserved. The existing Supabase login was accessible outside the
sandbox; no new account login was required. Live eBay GET diagnostics confirmed
conversation `129862365703` references listing `287735453304`, while the necklace
listing has no corresponding conversation. eBay's detail response omits the
reference that its list response supplies; targeted refresh had been replacing
the saved reference with null and enabling the recent-purchase fallback.

The watch order's existing details-only refresh verified the buyer's name change
from `pir-6097` to `pirelli0425`. The conversation now resolves to the confirmed
watch order `16-15429-83826` and its `#007` watch line. Two subsequent targeted
refreshes retained that association. Classification and SMS enqueueing were
disabled for these checks; no buyer message was sent, and fulfillment status
remained unchanged.

Validation: 51 Node checks passed in the isolated release checkout across order
linking, context lines, message API/sync reliability, notification recovery, and
order chat; three optional older-deployment compatibility tests were skipped
there because their historical backups were absent. The shared module and
message-sync entry point passed `deno check`; the frontend passed `node --check`. Chromium's full
workspace suite passed 35/37; the two inbox-position failures at 320px/390px
also reproduce with the original frontend at exactly the same position.
The four focused purchase-context/order-selection checks passed in both
Chromium and WebKit. Five new matching regressions were also run against the
original context source and failed as expected, including the necklace match.


## Photos in eBay replies

The Message composer supports Add photos, previews, removal and Save draft. Attach up to five JPG, PNG or WebP files, each at most 10 MB, with the reply text. Uploading prepares the photo without sending a buyer message. Failed uploads and sends leave the written reply and successfully uploaded photos in the composer. Save draft stores the selection; Improve Text preserves it.

The authenticated `ebay-conversation-draft` function accepts multipart photo uploads and uses eBay Media `createImageFromFile` with the existing refresh token and `sell.inventory` scope. It selects the full-resolution EPS URL when available. The response includes a signed, conversation-specific attachment reference and eBay's expiration date. Draft snapshots retain these references. Photo changes invalidate prior approval, and the existing send-attempt duplicate protection is retained. Send requests include native `messageMedia`; saved and optimistic outbound messages retain their images. Expired unsent photos must be attached again.

No database migration is required. Keep `verify_jwt = true` when deploying this function. Frontend assets are versioned together. Tests use mocked buyer sends; the live integration check uploads only a labeled sample image and sends no buyer message.

API references: [eBay communications guide](https://developer.ebay.com/develop/guides/sell/sell-communications-guide), [Message OpenAPI specification](https://developer.ebay.com/api-docs/master/commerce/message/openapi/3/commerce_message_v1_oas3.json), [Media OpenAPI specification](https://developer.ebay.com/api-docs/master/commerce/media/openapi/3/commerce_media_v1_beta_oas3.json).
