# Tracking on manual eBay labels

In **Pending Orders → Shipping labels**, upload a PDF or photo. Check the tracking number, the carrier and the orders on that package. **Send tracking to eBay on save** is checked for eBay orders. Saving can mark those items shipped and notify the buyer. Clear the checkbox for a reference copy or a label that should stay in Invsto.

- One package can cover multiple orders from the same buyer. Each checked order gets a separate eBay update for the item lines selected when opening the upload screen.
- Use one tracking number per label. Assign separate PDFs to their respective orders. For an extra package covering the same items or a correction to tracking already on eBay, manage the shipment on eBay and save the copy with sending turned off.
- The carrier menu supports FedEx, UPS, USPS and DHL Express. Confirm the carrier when it cannot be read from the label. A bare 12-digit scan requires a selection.
- **Saved shipping labels** shows confirmations and exceptions. A matching shipment counts as confirmed. If an order needs review, check it on eBay before choosing **Retry eBay update**. The retry checks the current shipment again.
- Saving does not count as a physical label scan, inventory deduction, packing completion or carrier pickup. eBay extension imports and older uploads do not start new sends.

## Removing a mistaken label

In **Pending Orders**, open **View saved labels** or use the saved label card in checkout. Choose **Remove label** on the incorrect PDF. Check the tracking number and, for shared files, select the orders to detach. Confirm the removal. Other orders keep the PDF. If the main label is removed, the next active extra becomes the main label. Removing the last label returns the order to **Awaiting label**.

Removal cancels unsent Invsto updates for those orders. A request already submitted to eBay may finish. Removing a label does not retract tracking from eBay or void postage with a carrier. Check eBay separately if a wrong number was submitted.

Completed orders and labels already used for a completed scan are protected. A change to the available barcodes requires a new scan before checkout. The private PDF and an administrative record of the prior associations are retained.

## Order History and recovery

Staff can choose **Delete label** on a main or extra label in **Order History**. Confirm the file, tracking and affected orders. A shared main label can be removed from individual orders. The archive retains the original private PDF, its association with each order, the staff member’s name and account ID, and the server time. This also covers new removals in Pending Orders. The action does not cancel postage or change eBay tracking, stock, payment or completed scans.

Admins open **Order History → Deleted labels** to search by order, tracking, file or employee, preview the PDF and restore it to the original order. A newer main label stays in place. If shipping is blocked on a closed order, the PDF returns as historical proof only. A pending order with a payment hold must be reviewed before a label can be restored. Restoration does not submit any tracking to eBay.

Choose **Restoration history** to see both actions and who performed them. There is no permanent-delete action. Storage policies prevent Invsto users, including admins, from overwriting or deleting retained PDFs even after restoration.

## Operations

Apply `20261229060500_ebay_label_tracking.sql` and deploy `ebay-label-tracking` with its database ticket configuration before updating the web assets. The existing seller connection needs the `sell.fulfillment` scope. Only the attachment procedure can queue new sends for inventory staff. It records the original attachment ID and the exact line selection inside the label transaction.

After commit, pg_net invokes the worker. The `invsto-ebay-label-tracking` cron job recovers expired claims and dispatches remaining batches. Each call handles at most ten orders with one active worker per order. The worker verifies live eBay buyer, payment, cancellation, items, quantities and existing shipments, then reserves the write after rechecking local data. It checks the saved tracking on eBay after a successful write. An uncertain write keeps its reservation and retries only the read until verified or flagged for review. Only a staff retry can release that reservation. Inspect `ebay_label_tracking_jobs` by state and order number. Treat worker tickets as private.

Apply `20261229063500_remove_pending_shipping_label.sql` after the tracking migration and before publishing removal controls. The inventory staff procedure validates the exact file and label events for each selected order. The existing scan triggers refresh the barcode index. Administrators can inspect `ebay_order_label_clear_events` for the previous associations.

Apply `20261229065500_history_label_archive.sql` before the Order History frontend. It shares the label removal transaction across the two screens. Only active inventory staff can remove a link. Recovery and archive listing validate active admin membership on the server. The archive stores a snapshot, and the original PDF stays in the private `ebay-labels` bucket. Keep both the database records and the private objects in backups.

Run `node --test tests/ebay-label-tracking.test.mjs tests/order-shipping-labels.test.mjs tests/shipping-label-scan-database.test.mjs tests/history-label-archive.test.mjs` with Playwright Chromium installed. Set `INVSTO_LABEL_BROWSER=webkit` for phone WebKit checks. Tests use fake orders, local PostgreSQL and simulated eBay responses.

See [eBay order management](https://www.developer.ebay.com/develop/guides/sell/order-management-guide) and [tracking items you’ve sold](https://www.ebay.com/help/selling/shipping-items/tracking-items-youve-sold?id=4088).
