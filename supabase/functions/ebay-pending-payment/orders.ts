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
    return {
      itemNumber: text(t.Item?.ItemID),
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

export async function loadPendingOrders(read: (page: number) => Promise<string>, seller: string) {
  const orders = [];
  const seen = new Set<string>();
  let expected = -1;
  for (let page = 1; page <= 50; page++) {
    const xml = await read(page);
    if (/<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) throw Error("Invalid eBay response.");
    const result = parser.parse(xml).GetOrdersResponse;
    if (!["Success","Warning"].includes(result?.Ack)) {
      const code = text(array(result?.Errors)[0]?.ErrorCode);
      throw Error(/^\d{1,10}$/.test(code) ? `Trading ${code}` : "eBay order lookup failed.");
    }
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
