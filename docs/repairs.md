# Repairs & Exchanges

Use this queue for a shipped eBay item that a customer sends back directly for repair or exchange. The case is an internal record. It never opens an eBay return, requests a refund, changes fulfillment, receives inventory, or sends anything to the customer.

## Start a case

1. Find the original shipped item in **eBay Order History** and select **Return to store for repair or exchange**. If an active case exists for that item, Invsto opens its details.
2. Choose **Repair** or **Exchange**, the quantity and the requested work. Review the buyer, order number and available receipt screenshots. Each case covers one purchased line, up to the shipped quantity.
3. Choose **In person** for a store drop-off and follow the steps below. For **By mail**, choose who supplies the return label and who pays for return shipping. You can record **Customer pays**, **Store pays**, **Store pays later** or **Decide later**. No payment is collected.
4. For a store label, attach an individual Shippo or other carrier PDF or label photo and verify the detected number. You can also enter the full tracking number without a file. When the customer supplies the label, tracking may be left blank. Use **Details → Edit details** to add it later.
5. Choose **Start case**. The case appears in **Awaiting delivery**. Create and send the label through your usual provider. Carrier delivery events do not start the timer.

## Check in a customer at the store

- **Coming later** — Select **In person** and **Start case**. The case stays in **Awaiting delivery** with an **Awaiting drop-off** label. When the customer arrives, find the buyer or order and select **Check in**. Verify the item and quantity, then choose **Confirm check-in**.
- **Already here** — Select **In person**, check **I have the item in hand**, and choose **Start & check in**. The watch moves to **In store** and the timer starts immediately.
- **A label was already issued** — Open **Check in** on that case and select **Customer returned it in person**. The original label stays on file. Only confirm after checking the buyer and item.

For a regular return, choose **Start Return** in **Order History** and set **Return method** to **In person · expected later** or **In person · receiving now**. For an existing case in **Returns**, choose **Plan in-person return** or **Receive returned items**. When opening a physical return from a dispute, choose **In person** and then **Create for later** or **Create & receive**. An in-person receipt requires the usual photos or video and inspection choices. Planning a return leaves stock and refunds unchanged.

## Check in a package

Scan the physical label in **Repairs & Exchanges → Check in a return** with a barcode reader or the camera button. You can also choose **Check in** on the expected item. Review the displayed item and buyer before selecting **Confirm check-in**.

- A full match takes precedence. A longer carrier barcode can contain the saved tracking number. A partial scan needs at least 12 characters and must identify one tracking number and buyer across non-cancelled service cases, including history.
- For a shared label, confirm each purchased line separately. If the barcode matches another case, open the correct case. For an ambiguous scan, scan the full number.
- If there is no matching return label, choose the correct case by order number or buyer. Check the full printed tracking number, buyer and contents. Confirm the verification and add a note. Invsto keeps the original tracking, scanned barcode, tracking received, time and staff member.
- **In store** shows the longest-held items first. Elapsed time starts at confirmed receipt and includes nights and weekends. Editing payment responsibility leaves the timer running.
- **Cancel case** is available before receipt and requires a reason. Cancelled cases stay in **History**.

## Document the work and ship back

1. Open **In store** and choose **Record outcome**. Select **Repaired** or **Exchanged** according to what happened. The original request stays visible if the decision changed.
2. Take or choose 1–10 photos of the finished piece or replacement, up to 20 MB each. Preview and remove any mistakes, add optional notes, then confirm you checked the item. Choose **Save & add label**.
3. Invsto saves the work, photos, worker and time before prompting for the new shipping label. Choose **Add later** to leave the case in **Needs label** for another worker.
4. Verify the destination, attach the shipping label to the customer as a PDF or label photo and check its tracking number. Enter it manually if the label reader cannot find it. **Save shipping label** moves the case to **Ready to ship**. **Replace label** is available until handoff. **Ship later** leaves the timer running.
5. After handing the package to the carrier, choose **Mark as sent**, verify the tracking number, check the handoff box and choose **Confirm sent**. Invsto records the staff member and time, stops the time in store and moves the case to **History**. The entry records the worker's confirmation. Carrier acceptance and delivery are not independently verified.

Use **History → Show only packages sent to customers** to see the shipping register. Search by buyer, order, item, incoming tracking or outgoing tracking. The service filter uses the actual outcome once recorded. **Details** includes the photos, both directions of shipping, the saved label and the staff activity log. Older manually finished cases without a recorded handoff stay separate from the sent list.

## Release and checks

For store drop-offs, apply `20261231010000_repair_drop_off.sql` after repair shipping and `20261231010100_customer_drop_off.sql` after dispute physical returns. Publish the Returns and Order History screens together with `customer-issues.js` and the repair assets.

Apply `supabase/migrations/20261228190000_repair_cases.sql` after the packaging, customer return barcode, customer follow-up and shipping label scan migrations. Then apply `supabase/migrations/20261228220000_repair_shipping.sql` before publishing the updated screen. The queue uses the active inventory staff permission from Customer follow-ups. The second migration adds private completion photo and outbound label storage, preserves previous records, and retires the free-text close action.

Publish `repairs.html`, `repairs.css`, `repairs.js`, `admin-nav.js`, `dashboard.html`, `worker-dashboard.html`, `ebay-order-history.html`, `ebay-order-history.css` and `ebay-order-history.js` with the existing barcode scanner, shipping label reader, PDF and ZXing assets. The page reads the label locally and uploads the PDF only when saving. It requests temporary links to the private label and existing screenshot files.

Run `npm run test:repairs` with the project's Playwright Chromium browser installed. Set `INVSTO_REPAIRS_BROWSER=webkit` to exercise the same screens in WebKit. Tests use an in-memory PostgreSQL database and local fixtures. The scan tests include a barcode image, a partial scan and a different label. The store's physical reader and live camera require an on-site check.
