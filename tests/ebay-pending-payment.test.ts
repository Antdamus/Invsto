import { activeRequest, loadPendingOrders, paidMatches, paidRequest, transactionTimes } from "../supabase/functions/ebay-pending-payment/orders.ts";

function check(ok: unknown) {
  if (!ok) throw Error("Unexpected pending payment result");
}

function order(number: string, extra = "", date = "2026-12-02T07:00:00Z") {
  return `<Order><OrderID>${number}</OrderID><OrderStatus>Active</OrderStatus>
    <CreatedTime>${date}</CreatedTime><SellerUserID>seller</SellerUserID>
    <BuyerUserID>case-1</BuyerUserID><Total currencyID="USD">103.40</Total>${extra}
    <TransactionArray><Transaction><TransactionID>98765432101</TransactionID><QuantityPurchased>2</QuantityPurchased>
      <Item><ItemID>001234567890</ItemID><Title>Ring &amp; pendant</Title><SKU>0023</SKU></Item>
    </Transaction></TransactionArray>
  </Order>`;
}
function page(rows:string[], total=rows.length, more=false) {
  return `<GetOrdersResponse xmlns="urn:ebay:apis:eBLBaseComponents"><Ack>Success</Ack>
    <PaginationResult><TotalNumberOfEntries>${total}</TotalNumberOfEntries></PaginationResult>
    <HasMoreOrders>${more}</HasMoreOrders><OrderArray>${rows.join("")}</OrderArray></GetOrdersResponse>`;
}

Deno.test("requests only seller commitments and reads every page, preserving transaction references", async () => {
  const request=activeRequest(2,Date.parse("2026-12-02T07:00:00Z"),"");
  check(request.includes("<OrderRole>Seller</OrderRole><OrderStatus>Active</OrderStatus>"));
  check(request.includes("<PageNumber>2</PageNumber>"));
  const oldest = order("001234567890-11111111111111","<CancelStatus>NotApplicable</CancelStatus>","2026-12-01T06:00:00Z");
  const orders=await loadPendingOrders(async n=>n===1?page([order("2")],2,true):page([oldest],2),"Seller");
  check(orders.length===2 && orders[0].number==="001234567890-11111111111111");
  check(orders[0].total===103.4 && orders[0].currency==="USD");
  const line=orders[0].items[0];
  check(line.ref==="001234567890-98765432101");
  check(line.itemNumber==="001234567890" && line.quantity===2 && line.sku==="0023" && line.title==="Ring & pendant");
});

Deno.test("a combined unpaid checkout retains each auction's own replay time",async () => {
  const combined=order("123456789012-123").replace("<Transaction>","<Transaction><CreatedDate>2026-12-01T11:40:30Z</CreatedDate>")
    .replace("</TransactionArray>",`<Transaction><TransactionID>123</TransactionID><QuantityPurchased>1</QuantityPurchased>
      <Item><ItemID>123456789012</ItemID></Item><CreatedDate>2026-12-02T06:58:41Z</CreatedDate></Transaction></TransactionArray>`);
  const [result]=await loadPendingOrders(async()=>page([combined]),"seller");
  check(result.items[0].soldAt==="2026-12-01T11:40:30.000Z" && result.items[1].soldAt==="2026-12-02T06:58:41.000Z");
  check(result.soldAt==="2026-12-02T07:00:00.000Z");
});

Deno.test("only an exact transaction on one completed seller order can carry evidence", () => {
  const refs=["001234567890-98765432101"];
  check(paidRequest(refs,"").includes("<OrderID>001234567890-98765432101</OrderID>"));
  const row=order("16-15429-83826","<PaidTime>2026-12-04T12:59:23Z</PaidTime>").replace("Active","Completed");
  const [match]=paidMatches(page([row]),refs,"seller");
  check(match.ref===refs[0] && match.number==="16-15429-83826" && match.paidAt==="2026-12-04T12:59:23.000Z");
  for(const rows of [[row.replace("98765432101","98765432102")],[row.replace("Completed","Active")],
    [row.replace("<PaidTime>","<CancelStatus>CancelComplete</CancelStatus><PaidTime>")],
    [row.replace("<Transaction>","<Transaction><OrderLineItemID>other</OrderLineItemID>")],
    [row,row.replace("83826","83827")],[row.replace("</TransactionArray>","<Transaction><Item><ItemID>001234567890</ItemID></Item></Transaction></TransactionArray>")]]) {
    check(!paidMatches(page(rows),refs,"seller").length);
  }
});

Deno.test("completed orders retain the earlier auction time for each unique line and a separate paid time", () => {
  const ids=["16-15429-83826"];
  check(paidRequest(ids,"").includes("<OrderID>16-15429-83826</OrderID>"));
  const now=Date.parse("2026-12-19T15:00:00Z");
  const first="2026-12-16T07:41:42Z", second="2026-12-18T14:05:01Z", paid="2026-12-19T12:02:15Z";
  const row=order(ids[0],`<PaidTime>${paid}</PaidTime>`,paid).replace("Active","Completed")
    .replace("<Transaction>",`<Transaction><CreatedDate>${first}</CreatedDate>`)
    .replace("</TransactionArray>",`<Transaction><Item><ItemID>123456789001</ItemID></Item><CreatedDate>${second}</CreatedDate>
      <QuantityPurchased>1</QuantityPurchased></Transaction></TransactionArray>`);
  const lookup=(xml:string)=>transactionTimes(page([xml]),ids,"seller",now);
  const [record]=lookup(row);
  check(record.paid===new Date(paid).toISOString() && record.sales["001234567890"].sold===new Date(first).toISOString());
  check(record.sales["123456789001"].sold===new Date(second).toISOString() && record.sales["001234567890"].quantity===2);
  check(!lookup(row.replace(ids[0],"12-11111-22222")).length);
  check(!lookup(row.replace("Completed","Active")).length);
  check(!lookup(row.replace("123456789001","001234567890")).length);
  check(!lookup(row.replace(first,"2026-12-19T15:00:00Z"))[0].sales["001234567890"]);
  check(!lookup(row.replace(first,"2026-12-16"))[0].sales["001234567890"]);
  check(!lookup(row.replaceAll(paid,"invalid")).length);
  check(!transactionTimes(page([row,row]),ids,"seller",now).length);
  let rejected=false;
  try {lookup(row.replace(">seller<",">wrong<"));} catch {rejected=true;}
  check(rejected);
});

Deno.test("paid, shipped, canceled and completed purchases cannot appear as awaiting payment", async () => {
  const rows=[order("1","<PaidTime>2026-12-03</PaidTime>"),order("2","<ShippedTime>2026-12-04</ShippedTime>"),
    order("3","<CancelStatus>CancelClosedNoRefund</CancelStatus>"),order("4").replace("Active","Cancelled"),
    order("5","<CheckoutStatus><Status>Complete</Status></CheckoutStatus>"),order("6").replace("Active","Completed"),
    order("7","<CheckoutStatus><Status>Pending</Status></CheckoutStatus>")];
  const orders=await loadPendingOrders(async()=>page(rows),"seller");
  check(orders.length===1 && orders[0].number==="7" && orders[0].processing);
  check((await loadPendingOrders(async()=>page([]),"seller")).length===0);
});

Deno.test("wrong account, broken pagination, errors and malformed responses never look like an empty queue",async()=>{
  for (const data of [page([order("a")]).replace(">seller<",">someone_else<"),page([order("a")],2),
    page([order("a"),order("a")]),page([]).replace("Success","Failure"),"<bad", "<html/>"]) {
    let rejected=false;
    try { await loadPendingOrders(async()=>data,"seller"); } catch { rejected=true; }
    check(rejected);
  }
});
