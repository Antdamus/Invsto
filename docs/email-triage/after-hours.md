# After-hours customer service

## Using the inbox

Email Triage receives eBay member conversations. Staff handle replies Monday through Friday from 10 AM until 7 PM in New York. Important classification also runs during the day. The service worker can only send the fixed OG Jewelers receipt when both arrival and dispatch fall in the same closed period. Friday at 7 PM through Monday before 10 AM is one period, even when the clocks change.

- Choose **Customers** for conversations with eBay members or **eBay** for notices sent directly by the platform. **All senders** shows both. Use these with **All**, **Unread**, **Important** or **Read**. Switching sender keeps your date, read tab, search terms and unrelated filters. It replaces an existing sender restriction, including the Members or eBay Notifications folder.
- eBay supplies the conversation type. A buyer thread stays under Customers even if a staff reply or automated acknowledgment is the latest message. Filtering leaves receipts and priority unchanged.
- Open **Important** to see flagged conversations, including ones the team has read. Urgent cases appear first. The badge counts unread incoming messages across all matching pages. Date, folder and search filters still apply.
- **Mark important** and **Unmark important** override automatic priority for the entire conversation. Choose **Triage history → Restore automatic priority** to resume the automatic decision. A manual removal leaves the urgency warning and unread state intact.
- Reading or replying leaves priority in place. Explicit resolution can clear automatic priority once linked work is complete. Staff can also remove priority directly.
- **Automated acknowledgment** identifies a receipt in the timeline. **Awaiting staff review** means the team still has unread work. An acknowledgment never creates a staff read receipt, a reply draft, a staff send attempt or a task update. Opening a chat keeps it unread. Staff can mark it read or send a human reply as usual.
- **Triage history** shows reasons, timestamps, manual changes, send outcomes and retries. An unconfirmed delivery calls for checking eBay. Never repeat the automated message based only on a timeout.

## Processing and safeguards

A verified `NEW_MESSAGE` wakes the worker after targeted sync stores the expected message. Inbound changes queue one row per conversation. The existing one-minute `invsto-message-recovery` schedule also claims up to three due conversations per run, including newly linked tasks, missed wake-ups and retries. It uses the existing single-use recovery token. There is no additional eBay polling schedule. Empty claims make no model or provider calls. A new inbound or task change invalidates an old classification lease. Ingestion and background delivery have separate outcomes.

The worker uses the configured eBay classifier model with a strict service classification schema. Input includes the chronological conversation, earlier priority, staff status and scoped team, order, buyer and customer follow-up tasks. It omits automated receipts, raw metadata, attachments and staff notes. The model cannot supply the recipient or the outgoing text. Urgent requests, uncertain senders, automated mail, inactive conversations and unverified accounts cannot receive a receipt. Incomplete syncs and model failures go to staff review with backoff. Attachment-only messages without a subject or body and inputs over 300,000 characters go to review without a send.

The database reserves one receipt per conversation and next Eastern opening. It checks identity, the latest message, explicit reads and staff sends. The worker checks the opening again immediately before posting. A confirmed send writes a separate outbound timeline row with a persistent marker. Provider sync can replace the raw metadata without erasing that marker. The team inbox uses explicit staff receipts independently of eBay's read flags.

A two-minute lease recovers abandoned scans. Classification, OAuth and confirmed rejection failures back off from two minutes to six hours. New sends become ineligible at opening. The [eBay Message API specification](https://developer.ebay.com/api-docs/master/commerce/message/openapi/3/commerce_message_v1_oas3.json) documents a successful send response with a provider message ID and no client idempotency key. A crash during submission, network timeout or ambiguous server response therefore holds the period. The next matching outbound echo confirms the send. Without an ID, reconciliation requires this conversation, the exact receipt body, an outstanding reservation and a provider timestamp within 30 seconds before to five minutes after submission. An absent echo leaves the reservation in place for staff review.

## Release

1. Confirm the existing recovery schedule, signed eBay subscription, seller OAuth configuration and funded server-side `OPENAI_API_KEY`. Keep the existing function authentication settings in `supabase/config.toml`. Use `EBAY_TRIAGE_ACKNOWLEDGMENTS_ENABLED=false` for a classification-only rollout or to pause future automatic sends. The default enables acknowledgments when the worker is deployed. Changing the switch does not cancel submissions already in flight.
2. Apply `20261221120000_ebay_service_triage.sql` and then `20261221121000_ebay_triage_important_mailbox.sql`. The second migration checks the prior canonical mailbox definition and stops on an unexpected query. The initial queue covers open work and the last seven days of unread latest inbound messages for classification only. Historical replay and backfill imports do not trigger sends.
3. Deploy `ebay-message-sync`, `ebay-conversation-context`, `ebay-conversation-draft` and `ebay-conversation-classify` with their shared modules. Publish the versioned Email Triage assets. Deploy `ebay-message-notification` last. The new worker runs in that function.
4. Verify an authorized test conversation in a sandbox. Check the Important count before and after a read, the receipt label, the pending task and the absence of staff send/read events after a receipt. Check **Triage history** for failures. If using the pause switch, set it to `true` when ready. Skipped messages remain with staff.

For diagnostics, authorized staff can read `ebay_triage_actions`. A database operator can inspect the following aggregate counts without exposing private tokens or customer content.

```sql
select count(*) filter (where next_scan_at <= now()) as due,
       count(*) filter (where needs_review) as needs_review,
       min(next_scan_at) filter (where next_scan_at <= now()) as oldest_due
from public.ebay_triage_state;

select status, count(*) as receipts
from public.ebay_triage_receipts
where started_at > now() - interval '7 days'
group by status;
```

## Local verification

Run `node --test tests/email-triage/service-triage.test.mjs` for the PostgreSQL, notification, sync, classification policy, delivery and recovery fixtures. Run `node --test tests/email-triage/workspace-browser.test.mjs` with installed Playwright browsers for staff workflows. The fixtures simulate external services. They do not measure live model accuracy or send buyer messages.
