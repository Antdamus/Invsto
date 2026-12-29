type Line = {lineItemId: string; legacyItemId: string; quantity: number};
type RemoteLine = Line & {lineItemFulfillmentStatus: string};
type Order = {
  orderId: string; buyer?: {username?: string}; lineItems?: RemoteLine[];
  orderPaymentStatus: string; orderFulfillmentStatus: string; cancelStatus?: {cancelState?: string};
};
type Fulfillment = {
  lineItems?: {lineItemId: string; quantity?: number | string}[];
  shippingCarrierCode?: string; shipmentTrackingNumber?: string; trackingNumber?: string;
};
export type Job = {
  event_id: string; run_id: string; order_number: string; buyer: string;
  carrier: string; tracking: string; items: Line[]; attempts: number; post_started_at: string | null;
};
export class Review extends Error {}
const lower = (v?: string) => String(v || "").trim().toLowerCase();

// Never replace a package. A successful or timed-out POST can already be
// visible in eBay even if Invsto never got to record the response.
export function plan(job: Job, order: Order, shipments: {fulfillments?: Fulfillment[]}) {
  if (order?.orderId !== job.order_number || !job.buyer || lower(order.buyer?.username) !== lower(job.buyer)) {
    throw new Review("The eBay order or buyer does not match the saved label.");
  }
  if (!Array.isArray(order.lineItems) || !job.items?.length ||
      new Set(job.items.map(i => i.lineItemId)).size !== job.items.length) {
    throw new Review("Check the order items in eBay.");
  }
  const packages = shipments?.fulfillments;
  if (!Array.isArray(packages)) throw new Review("eBay did not return a shipment list.");
  if (packages.some(f => !Array.isArray(f?.lineItems) || !f.lineItems.length || f.lineItems.some(l => !l.lineItemId))) {
    throw new Review("The eBay shipment does not identify its items.");
  }
  if (packages.some(f => f.lineItems!.some(l => l.quantity != null && !/^[1-9]\d*$/.test(String(l.quantity))))) {
    throw new Review("The eBay shipment has an invalid item quantity.");
  }
  const lineItems = [];
  for (const item of job.items) {
    const matches = order.lineItems.filter(l => l.lineItemId === item.lineItemId);
    const line = matches[0];
    if (matches.length !== 1 || !line.legacyItemId || line.legacyItemId !== item.legacyItemId ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1 || line.quantity !== item.quantity) {
      throw new Review("The item or quantity differs from eBay. Check the order.");
    }
    const linked = packages.filter(f => f.lineItems!.some(l => l.lineItemId === item.lineItemId));
    if (linked.length) {
      const same = linked.length === 1 && linked[0].lineItems!.filter(l => l.lineItemId === item.lineItemId).length === 1 &&
        // A unique reference to a single-unit purchase is unambiguous
        // even when eBay omits quantity on the shipping record.
        linked[0].lineItems!.some(l => l.lineItemId === item.lineItemId && Number(l.quantity ?? 1) === item.quantity) &&
        lower(linked[0].shippingCarrierCode) === lower(job.carrier) &&
        lower(linked[0].shipmentTrackingNumber || linked[0].trackingNumber) === lower(job.tracking);
      if (!same) throw new Review("eBay already has a different or partial shipment. Check it before making any change.");
    } else {
      if (line.lineItemFulfillmentStatus !== "NOT_STARTED") {
        throw new Review("This item is no longer awaiting shipment on eBay.");
      }
      lineItems.push({lineItemId: item.lineItemId, quantity: item.quantity});
    }
  }
  if (!lineItems.length) return null;
  if (order.orderPaymentStatus !== "PAID" || !["NOT_STARTED", "IN_PROGRESS"].includes(order.orderFulfillmentStatus) ||
      !["NONE_REQUESTED", "NOT_REQUESTED"].includes(order.cancelStatus?.cancelState || "")) {
    throw new Review("Check payment, cancellation and shipping status on eBay.");
  }
  if (packages.some(f => lower(f.shipmentTrackingNumber || f.trackingNumber) === lower(job.tracking))) {
    throw new Review("eBay has this tracking on other items in this order. Check the package.");
  }
  return {lineItems, shippingCarrierCode: job.carrier, trackingNumber: job.tracking};
}

export async function sync(job: Job, request: (path: string, payload?: object) => Promise<Response>,
                           reserve: () => Promise<boolean>) {
  const path = "/sell/fulfillment/v1/order/" + encodeURIComponent(job.order_number);
  const shipping = path + "/shipping_fulfillment";
  const [order, current] = await Promise.all([request(path), request(shipping)]);
  if (order.status === 404) throw new Review("Order not found in the connected eBay account.");
  if (!order.ok || !current.ok) throw Error("Order lookup unavailable");
  const existing = current.status === 204 ? {fulfillments: []} : await current.json();
  const details = await order.json();
  const payload = plan(job, details, existing);
  if (!payload) return {state: job.post_started_at ? "sent" : "existing", detail: null};
  if (job.post_started_at) throw Error("Waiting for eBay to confirm the previous request");
  // Persist the write attempt BEFORE contacting eBay. Lost responses only
  // trigger read-only reconciliation until a staff member requests a retry.
  if (!await reserve()) throw new Review("The label or order changed. Review it before retrying.");
  const result = await request(existing.fulfillments.length ? shipping + "/create_additional" : shipping, payload);
  if (result.status === 201) {
    const check = await request(shipping);
    if (check.status === 200 && plan(job, details, await check.json()) === null) {
      return {state: "sent", detail: null};
    }
    throw Error("Waiting for eBay to show the new tracking");
  }
  if (result.status >= 400 && result.status < 500 && result.status !== 408) {
    const info = await result.json().catch(() => null);
    const code = Number(info?.errors?.[0]?.errorId);
    const ref = Number.isSafeInteger(code) && code > 0 ? ` (${code})` : "";
    if (result.status === 429) return {state: "queued", detail: "eBay is busy.", post_started_at: null};
    const reason = [401, 403].includes(result.status) ? "Check the eBay connection." : "Check the tracking, carrier and order on eBay.";
    return {state: "review", detail: `eBay declined the update${ref}. ${reason}`, post_started_at: null};
  }
  throw Error("Unconfirmed shipping response");
}
