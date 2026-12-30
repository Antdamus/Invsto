# Extra shipments for completed eBay orders

Staff with inventory access can create a reminder or document a package that has already been sent. The original sale, its eBay tracking, packing checks, payment history, CGL status and inventory remain unchanged. This workflow does not send messages, buy postage, record a stock deduction or report a second shipment to eBay.

## Start from a completed item

- In **Pending Orders**, use **Add more items to this checkout** after completion. Select the correct item if several lines closed together. The shortcut covers the last checkout on this page. The **Fulfilled** filter and **Order History** also have **Add more items** on completed lines.
- For a previous order, open **Pending Orders → Extra shipments → Add more items**. Search by order number, buyer or item and choose a completed line. Selecting **Link another completed item** lets one package cover several lines or orders for that buyer.
- Describe what needs to go out, such as a CGL certificate, two spare links or a missing item. Use **Save to Pending Orders** for a shared reminder. Multiple packages can refer to the same item. Create a separate reminder for each package.

## Prepare and record the package

1. Open the reminder and select **Update or send**. Check the buyer and original order links. Get the shipping label from the usual provider.
2. Enter or scan tracking, or upload a one-page PDF or photo of the label (up to 10 MB). Check the detected number. Add the carrier and optional packing photos (up to 10 new JPG, PNG or WebP files of 20 MB each per update).
3. **Save changes** keeps the package in Pending, even with tracking. On the saved record use **Open label** or **Print label** to use a paired printer. A label alone is not confirmation of shipment.
4. After carrier handoff select **Mark as sent** and confirm the full tracking number. This is also available directly when creating an entry. The staff confirmation moves the package to **Extra shipments → History**.

Search the Extra shipments section by buyer, order, description or tracking. The original lines in Order History link to their extra shipments. Sent packages allow tracking corrections and more proof without replacing the original handoff time. Replace or remove an incorrect label before changing its tracking. The activity log retains prior labels, changes, workers and dates. Cancel a mistaken pending reminder with a reason. Cancelling does not void postage.

## Release and checks

Apply `supabase/migrations/20261230170000_ebay_extra_shipments.sql` before publishing the two order pages and shared extra-shipments assets. The migration uses the active inventory staff check from Customer follow-ups. The files live in the private `ebay-extra-shipments` bucket. Writes use idempotent request IDs and optimistic revisions.

Run `node --test tests/extra-shipments-database.test.mjs tests/extra-shipments-browser.test.mjs` with Playwright Chromium installed. Set `INVSTO_EXTRA_BROWSER=webkit` to use WebKit. The browser tests exercise real SQL in local PostgreSQL with simulated file storage, printer and network transport.
