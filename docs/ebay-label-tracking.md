# Tracking on manual eBay labels

In **Pending Orders → Shipping labels**, upload a PDF or photo. Check the tracking number, the carrier and the orders on that package. **Send tracking to eBay on save** is checked for eBay orders. Saving can mark those items shipped and notify the buyer. Clear the checkbox for a reference copy or a label that should stay in Invsto.

- One package can cover multiple orders from the same buyer. Each checked order gets a separate eBay update for the item lines selected when opening the upload screen.
- Use one tracking number per label. Assign separate PDFs to their respective orders. For an extra package covering the same items or a correction to tracking already on eBay, manage the shipment on eBay and save the copy with sending turned off.
- The carrier menu supports FedEx, UPS, USPS and DHL Express. Confirm the carrier when it cannot be read from the label. A bare 12-digit scan requires a selection.
- **Saved shipping labels** shows confirmations and exceptions. A matching shipment counts as confirmed. If an order needs review, check it on eBay before choosing **Retry eBay update**. The retry checks the current shipment again.
- Saving does not count as a physical label scan, inventory deduction, packing completion or carrier pickup. eBay extension imports and older uploads do not start new sends.

## Operations

Apply `20261229060500_ebay_label_tracking.sql` and deploy `ebay-label-tracking` with its database ticket configuration before updating the web assets. The existing seller connection needs the `sell.fulfillment` scope. Only the attachment procedure can queue new sends for inventory staff. It records the original attachment ID and the exact line selection inside the label transaction.

After commit, pg_net invokes the worker. The `invsto-ebay-label-tracking` cron job recovers expired claims and dispatches remaining batches. Each call handles at most ten orders with one active worker per order. The worker verifies live eBay buyer, payment, cancellation, items, quantities and existing shipments, then reserves the write after rechecking local data. It checks the saved tracking on eBay after a successful write. An uncertain write keeps its reservation and retries only the read until verified or flagged for review. Only a staff retry can release that reservation. Inspect `ebay_label_tracking_jobs` by state and order number. Treat worker tickets as private.

Run `node --test tests/ebay-label-tracking.test.mjs tests/order-shipping-labels.test.mjs` with Playwright Chromium installed. Set `INVSTO_LABEL_BROWSER=webkit` for phone WebKit checks. Tests use fake orders, local PostgreSQL and simulated eBay responses.

See [eBay order management](https://www.developer.ebay.com/develop/guides/sell/order-management-guide) and [tracking items you’ve sold](https://www.ebay.com/help/selling/shipping-items/tracking-items-youve-sold?id=4088).
