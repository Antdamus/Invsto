import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { activeRequest, loadPendingOrders, paidMatches, paidRequest, transactionTimes } from "./orders.ts";

const env = (name: string) => Deno.env.get(name)?.trim() || "";
const dbUrl = env("SUPABASE_URL");
const db = createClient(dbUrl, env("SUPABASE_SERVICE_ROLE_KEY"), {auth:{persistSession:false, autoRefreshToken:false}});
const api = env("EBAY_ENV") === "sandbox" ? "https://api.sandbox.ebay.com" : "https://api.ebay.com";
const seller = env("EBAY_SELLER_USER_ID") || env("EBAY_SELLER_USERNAME");
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "private, no-store"
};
const reply = (status:number, data:unknown) => Response.json(data, {status, headers:cors});

async function authorized(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (key && auth === "Bearer " + key) return true;
  const staff = createClient(dbUrl, env("SUPABASE_ANON_KEY"), {
    global:{headers:{Authorization:auth}}, auth:{persistSession:false, autoRefreshToken:false}
  });
  const user = await staff.auth.getUser(auth.slice(7));
  if (user.error || !user.data.user) return false;
  const access = await staff.rpc("can_manage_inventory");
  return !access.error && access.data === true;
}

async function oauth() {
  const client = env("EBAY_CLIENT_ID") || env("EBAY_APP_ID");
  const secret = env("EBAY_CLIENT_SECRET") || env("EBAY_CERT_ID");
  const response = await fetch(api + "/identity/v1/oauth2/token", {
    method:"POST", signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Basic " + btoa(client + ":" + secret), "Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"refresh_token", refresh_token:env("EBAY_REFRESH_TOKEN")})
  });
  if (!response.ok) throw Error("eBay authorization failed.");
  const {access_token} = await response.json();
  if (!access_token) throw Error("No eBay access token.");
  return access_token;
}

type Lookup<T> = (read:(body:string)=>Promise<string>, credentials:string)=>Promise<T>;
async function lookup<T>(task: Lookup<T>, legacy: boolean) {
  const headers: Record<string,string> = {
    "Content-Type":"text/xml", "X-EBAY-API-CALL-NAME":"GetOrders",
    "X-EBAY-API-SITEID":env("EBAY_SITE_ID") || "0",
    "X-EBAY-API-COMPATIBILITY-LEVEL":env("EBAY_COMPATIBILITY_LEVEL") || "1225"
  };
  let credentials = "";
  if (legacy) {
    const token = env("EBAY_AUTH_TOKEN").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    credentials = `<RequesterCredentials><eBayAuthToken>${token}</eBayAuthToken></RequesterCredentials>`;
    headers["X-EBAY-API-DEV-NAME"] = env("EBAY_DEV_ID");
    headers["X-EBAY-API-APP-NAME"] = env("EBAY_APP_ID");
    headers["X-EBAY-API-CERT-NAME"] = env("EBAY_CERT_ID");
  } else headers["X-EBAY-API-IAF-TOKEN"] = await oauth();
  return await task(async body => {
    const response = await fetch(api + "/ws/api.dll", {
      method:"POST", headers, body, signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    return await response.text();
  }, credentials);
}

async function trading<T>(task: Lookup<T>) {
  if (!seller) throw Error("Seller is not configured.");
  try { return await lookup(task, false); }
  catch (e) {
    if (!env("EBAY_AUTH_TOKEN") || !/^(Trading \d+|HTTP 40[13]|eBay authorization failed)/.test((e as Error).message)) throw e;
    return await lookup(task, true);
  }
}

async function refresh() {
  const now = Date.now();
  const checkedAt = new Date(now).toISOString();
  const orders = await trading((read, credentials) =>
    loadPendingOrders(page => read(activeRequest(page, now, credentials)), seller));
  const items = orders.flatMap(o => o.items.filter(i => i.ref).map(i => ({
    ref:i.ref, unpaid_order:o.number, buyer:o.buyer, title:i.title, sku:i.sku, quantity:i.quantity,
    sold_at:i.soldAt ?? o.soldAt, amount:o.total, currency:o.currency, last_seen:checkedAt
  })));
  if (items.length) {
    const {error} = await db.from("ebay_payment_review_items").upsert(items, {onConflict:"ref"});
    if (error) throw error;
  }
  return {checkedAt, orders};
}

async function reconcile(ticket: string) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(ticket)) return reply(403, {});
  const {data:refs,error} = await db.rpc("claim_payment_reviews", {_ticket:ticket});
  if (error) throw error;
  if (!refs?.length) return reply(403, {});
  const paid = await trading(async (read, credentials) =>
    paidMatches(await read(paidRequest(refs, credentials)), refs, seller));
  let linked = 0;
  for (const item of paid) {
    const result = await db.rpc("link_paid_payment_review", {_ref:item.ref, _order:item.number, _paid_at:item.paidAt});
    if (result.error) throw result.error;
    if (result.data) linked++;
  }
  return reply(200, {linked});
}

async function verifySaleTimes(ticket: string) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(ticket)) return reply(403, {});
  const {data:numbers,error} = await db.rpc("claim_ebay_sale_times", {_ticket:ticket});
  if (error) throw error;
  if (!numbers?.length) return reply(403, {});
  const times = await trading(async (read, credentials) =>
    transactionTimes(await read(paidRequest(numbers, credentials)), numbers, seller));
  if (times.length) {
    const checked = new Date().toISOString();
    const {error} = await db.from("ebay_order_time_checks").upsert(times.map(t => ({
      order_number:t.number, paid_at:t.paid, sales:t.sales, checked_at:checked
    })),{onConflict:"order_number"});
    if (error) throw error;
  }
  return reply(200,{verified:times.length});
}

// Share concurrent reads only. A subsequent review must recheck eBay because
// the buyer may have paid or the order may have been canceled in the interim.
let request: ReturnType<typeof refresh> | null = null;
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", {headers:cors});
  if (req.method !== "POST") return reply(405, {error:"POST required."});
  try {
    const body = await req.json().catch(() => null);
    if (typeof body?.saleTimeTicket === "string") return await verifySaleTimes(body.saleTimeTicket);
    if (typeof body?.paymentTicket === "string") return await reconcile(body.paymentTicket);
    if (!await authorized(req)) return reply(403, {error:"Sign in with inventory access."});
    request ??= refresh().finally(() => { request = null; });
    return reply(200, await request);
  } catch (e) {
    const message = (e as Error).message;
    const reason = /^(?:Trading \d+|HTTP \d+|Invalid eBay response\.|Unexpected eBay seller\.|Incomplete eBay order.*|The eBay order list changed.*|eBay authorization failed\.)$/.test(message) ? message : "Lookup unavailable.";
    console.warn("Pending payment refresh failed", reason);
    return reply(502, {error:"Could not verify pending payments with eBay. " + reason});
  }
});
