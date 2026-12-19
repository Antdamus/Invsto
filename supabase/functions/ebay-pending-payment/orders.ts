import { XMLParser, XMLValidator } from "npm:fast-xml-parser@5.12.1";

type Row = Record<string, any>;
const array = (value: any) => value == null || value === "" ? [] : Array.isArray(value) ? value : [value];
const text = (value: any) => String(value?.["#text"] ?? (typeof value === "object" ? "" : value ?? "")).trim();
const parser = new XMLParser({ignoreAttributes:false, parseTagValue:false, removeNSPrefix:true});
const pageSize = 100;

export function activeRequest(page: number, asOf: number, credentials: string) {
  const start = new Date(asOf - 90 * 86400000).toISOString();
  return `<GetOrdersRequest xmlns="urn:ebay:apis:eBLBaseComponents">${credentials}
    <CreateTimeFrom>${start}</CreateTimeFrom><CreateTimeTo>${new Date(asOf).toISOString()}</CreateTimeTo>
    <OrderRole>Seller</OrderRole><OrderStatus>Active</OrderStatus>
    <Pagination><EntriesPerPage>${pageSize}</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination>
    <DetailLevel>ReturnAll</DetailLevel></GetOrdersRequest>`;
}

function pendingOrder(order: Row, seller: string) {
  if (text(order.SellerUserID).toLowerCase() !== seller.toLowerCase()) throw Error("Unexpected eBay seller.");
  const transactions = array(order.TransactionArray?.Transaction);
  const checkout = order.CheckoutStatus || {};
  if (order.OrderStatus !== "Active" || order.PaidTime || order.ShippedTime || checkout.Status === "Complete"
    || !["", "NotApplicable", "None"].includes(text(order.CancelStatus))
    || transactions.some(t => t.PaidTime || t.ShippedTime || t.Status?.CompleteStatus === "Complete"
      || !["", "NotApplicable", "None"].includes(text(t.Status?.CancelStatus)))) return null;
  const number = text(order.OrderID);
  const created = Date.parse(order.CreatedTime);
  if (!number || !Number.isFinite(created) || !transactions.length) throw Error("Incomplete eBay order.");
  const items = transactions.map(t => {
    const quantity = Number(t.QuantityPurchased);
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw Error("Invalid eBay quantity.");
    const itemNumber = text(t.Item?.ItemID);
    const transactionId = text(t.TransactionID);
    const sold = timestamp(t.CreatedDate);
    return {
      itemNumber, transactionId,
      soldAt: Number.isFinite(sold) ? new Date(sold).toISOString() : null,
      ref: /^\d{6,20}$/.test(itemNumber) && /^\d{1,20}$/.test(transactionId) ? itemNumber + "-" + transactionId : "",
      title: text(t.Item?.Title) || text(t.Variation?.VariationTitle) || "eBay item",
      sku: text(t.Variation?.SKU) || text(t.Item?.SKU),
      quantity
    };
  });
  const amount = text(order.Total);
  return {
    number, buyer: text(order.BuyerUserID), soldAt:new Date(created).toISOString(),
    total: amount && Number.isFinite(Number(amount)) ? Number(amount) : null,
    currency: text(order.Total?.["@_currencyID"]),
    processing: checkout.Status === "Pending" || checkout.eBayPaymentStatus === "PaymentInProcess",
    items
  };
}

function response(xml: string) {
  if (/<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) throw Error("Invalid eBay response.");
  const result = parser.parse(xml).GetOrdersResponse;
  if (!["Success","Warning"].includes(result?.Ack)) {
    const code = text(array(result?.Errors)[0]?.ErrorCode);
    throw Error(/^\d{1,10}$/.test(code) ? `Trading ${code}` : "eBay order lookup failed.");
  }
  return result;
}

export function paidRequest(refs: string[], credentials: string) {
  if (!refs.length || refs.length > 20 || refs.some(ref => !/^(?:\d{6,20}-\d{1,20}|\d{2}-\d{5}-\d{5})$/.test(ref))) throw Error("Invalid order reference.");
  return `<GetOrdersRequest xmlns="urn:ebay:apis:eBLBaseComponents">${credentials}
    <OrderIDArray>${refs.map(ref => `<OrderID>${ref}</OrderID>`).join("")}</OrderIDArray>
    <OrderRole>Seller</OrderRole><DetailLevel>ReturnAll</DetailLevel></GetOrdersRequest>`;
}

// Fulfillment creationDate can describe checkout. Trading CreatedDate is
// the original commitment to buy, separately for each auction in the order.
export function transactionTimes(xml: string, numbers: string[], seller: string, now = Date.now()) {
  const rows = array(response(xml).OrderArray?.Order);
  const results = [];
  for (const order of rows) {
    if (text(order.SellerUserID).toLowerCase() !== seller.toLowerCase()) throw Error("Unexpected eBay seller.");
    const number = text(order.OrderID);
    if (!numbers.includes(number) || rows.filter(r => text(r.OrderID) === number).length !== 1
      || order.OrderStatus !== "Completed" || !["","NotApplicable","None"].includes(text(order.CancelStatus))) continue;
    const paid = timestamp(order.PaidTime);
    if (!Number.isFinite(paid) || paid > now) continue;
    const transactions = array(order.TransactionArray?.Transaction);
    const sales: Record<string,{sold:string,quantity:number}> = {};
    for (const line of transactions) {
      const item = text(line.Item?.ItemID);
      const sold = timestamp(line.CreatedDate);
      const quantity = Number(line.QuantityPurchased);
      if (!/^\d{6,20}$/.test(item) || transactions.filter(t => text(t.Item?.ItemID) === item).length !== 1
        || !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(sold) || sold > paid
        || !["","NotApplicable","None"].includes(text(line.Status?.CancelStatus))) continue;
      sales[item] = {sold:new Date(sold).toISOString(), quantity};
    }
    if (Object.keys(sales).length) results.push({number, paid:new Date(paid).toISOString(), sales});
  }
  return results;
}

function timestamp(value: unknown) {
  const raw = text(value);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? Date.parse(raw) : NaN;
}

// Fulfillment lineItemId differs from Trading TransactionID. Resolve the
// original transaction through eBay before looking up a local paid line.
export function paidMatches(xml: string, refs: string[], seller: string) {
  const matches: {ref:string, number:string, paidAt:string|null}[] = [];
  for (const order of array(response(xml).OrderArray?.Order)) {
    if (text(order.SellerUserID).toLowerCase() !== seller.toLowerCase()) throw Error("Unexpected eBay seller.");
    const number = text(order.OrderID);
    if (!/^\d{2}-\d{5}-\d{5}$/.test(number) || order.OrderStatus !== "Completed"
      || !["","NotApplicable","None"].includes(text(order.CancelStatus)) || order.RefundArray?.Refund) continue;
    const lines = array(order.TransactionArray?.Transaction);
    for (const line of lines) {
      const item = text(line.Item?.ItemID);
      const ref = item + "-" + text(line.TransactionID);
      if (!refs.includes(ref) || (line.OrderLineItemID && text(line.OrderLineItemID) !== ref)
        || !["","NotApplicable","None"].includes(text(line.Status?.CancelStatus))
        || lines.filter(l => text(l.Item?.ItemID) === item).length !== 1) continue;
      const paid = Date.parse(order.PaidTime);
      matches.push({ref, number, paidAt:Number.isFinite(paid) ? new Date(paid).toISOString() : null});
    }
  }
  return matches.filter(m => matches.filter(other => m.ref === other.ref).length === 1);
}

export async function loadPendingOrders(read: (page: number) => Promise<string>, seller: string) {
  const orders = [];
  const seen = new Set<string>();
  let expected = -1;
  for (let page = 1; page <= 50; page++) {
    const result = response(await read(page));
    const rows = array(result.OrderArray?.Order);
    const total = Number(result.PaginationResult?.TotalNumberOfEntries);
    if (!Number.isSafeInteger(total) || total < 0 || (page > 1 && expected !== total)) break;
    expected = total;
    for (const row of rows) {
      const number = text(row.OrderID);
      if (!number || seen.has(number)) throw Error("The eBay order list changed during refresh.");
      seen.add(number);
      const order = pendingOrder(row, seller);
      if (order) orders.push(order);
    }
    if (seen.size === expected && result.HasMoreOrders !== "true") {
      return orders.sort((a,b) => a.soldAt.localeCompare(b.soldAt));
    }
    if (!rows.length || result.HasMoreOrders === "false") break;
  }
  throw Error("Incomplete eBay order list. Refresh to try again.");
}
