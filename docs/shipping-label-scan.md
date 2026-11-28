# Required package-label check

Before completing selected items in eBay, TikTok or Whatnot, the worker scans the **shipping label attached to the physical package**. Invsto compares it with the saved label for those exact items and customer. A successful check does not close anything automatically: the worker still selects **Label verified · continue closing**.

Use a USB/Bluetooth barcode reader in the tracking field, or **Scan with camera** on the current device. For a computer without a camera, expand **Use my phone to scan**, scan the pairing QR with the phone's camera, and sign in with an Invsto inventory-staff account. The phone scans the package barcode and the computer updates automatically. Existing phone photo capture remains separate and unchanged.

## Matching and failure behavior

- Full saved tracking numbers match after case, whitespace, hyphen and scanner-prefix normalization. Leading zeroes are preserved. Postal routing prefixes on saved tracking are normalized.
- Longer carrier barcodes can contain the full tracking number.
- A partial scan needs at least **12 characters** and must identify one tracking number and one customer across the saved label records, including historical records. Full matches take precedence over partial matches. Short full carrier tracking numbers remain eligible for exact matching.
- Ambiguous, unknown or wrong-customer codes block completion. A wrong scan clears earlier approvals for the current attempt. The full expected tracking code is not prefilled into the scanner.
- One scan can cover multiple selected items sharing the same label. Every selected item must be covered; separate packages require their respective labels. Complete one customer's shipment at a time.
- Missing labels or missing full tracking metadata block completion. Correct the saved shipping-label attachment/mapping first. Bulk eBay PDFs use the matching order's label row, not all tracking numbers found in the document.
- Checks expire after 15 minutes. New checks invalidate that worker's prior attempt. Changed label files, tracking, customer, item quantities or fulfillment state require another check. Lost connections disable the Continue button; server enforcement remains authoritative.

## Server enforcement and audit

Deploy `supabase/migrations/20261127160000_shipping_label_scan_gate.sql` with the versioned frontend assets. Triggers cover eBay fulfillment quantity/status changes, TikTok line completion (including legacy order completion), and Whatnot completion. Old clients cannot skip the check. eBay manager **fulfilled** closeouts also require it. Cancellation/refund-only bookkeeping does not claim a physical shipment and does not require a label scan. Service imports retain external historical facts.

RPCs are restricted to signed-in inventory staff. The paired phone is bound to its authenticated user, and the completion proof belongs to the originating worker and selected line IDs. Random session IDs are sent in URL fragments; QR codes are rendered locally. Tables have RLS and no direct client write grants.

A private normalized label index keeps phone polling and barcode checks fast as order history grows. Order, item and label changes refresh the affected index records in the same transaction, including replacements and deletions. The initial index includes saved historical labels so partial matches are checked against other customers too.

The server records the raw normalized scan, matching method, full matching tracking, saved label references, customer and item snapshot, scanning worker, timestamps and completed quantity. Completion consumes each proof atomically; an unsuccessful transaction rolls that consumption back. A partial-quantity shipment requires another scan for the remaining quantity. Label edits lock the affected orders against simultaneous completion.

## Deployment and verification

Publish together: `shipping-label-scan.html`, `.js`, `.css`, `barcode-scanner.js`, `pending-orders.html`, `pending-orders.js`, `pending-tiktok-orders.html`, `tiktok-fulfillment.js`, `pending-whatnot-orders.html`, and `whatnot-orders.js`. Install the database migration before activating the frontend. Verify saved-label metadata coverage in production first; do not infer or backfill a customer's tracking from another order.

Run `npm run test:shipping-label-scan`. Database tests exercise actual PostgreSQL functions and triggers using PGlite; browser tests cover desktop/phone pairing, mismatches, partial scans, stale state, connectivity, cancellation and mobile WebKit. Existing fulfillment and barcode tests cover stock deduction, packing evidence, selection, and actual photo/video decoding. A physical worker-phone scan is the final on-site acceptance check.
