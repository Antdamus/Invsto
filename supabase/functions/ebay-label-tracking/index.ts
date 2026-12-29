import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { type Job, Review, sync } from "./shipping.ts";

const env = (name: string) => Deno.env.get(name)?.trim() || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: {persistSession: false, autoRefreshToken: false}
});
const api = env("EBAY_ENV").toLowerCase() === "sandbox" ? "https://api.sandbox.ebay.com" : "https://api.ebay.com";

async function accessToken() {
  const client = env("EBAY_CLIENT_ID") || env("EBAY_APP_ID");
  const secret = env("EBAY_CLIENT_SECRET") || env("EBAY_CERT_ID");
  const response = await fetch(api + "/identity/v1/oauth2/token", {
    method: "POST", signal: AbortSignal.timeout(10000), redirect: "error",
    headers: {Authorization: "Basic " + btoa(client + ":" + secret), "Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({grant_type: "refresh_token", refresh_token: env("EBAY_REFRESH_TOKEN"),
      scope: "https://api.ebay.com/oauth/api_scope/sell.fulfillment"})
  });
  if ([400, 401, 403].includes(response.status)) throw new Review("Reconnect eBay with permission to update shipping.");
  if (!response.ok) throw Error("eBay unavailable");
  const {access_token} = await response.json();
  if (!access_token) throw Error("No token");
  return access_token as string;
}

async function processJob(job: Job, token: Promise<string>) {
  let result: {state: string; detail: string | null; post_started_at?: null};
  let uncertain = Boolean(job.post_started_at);
  try {
    const auth = await token;
    result = await sync(job, (path, payload) => fetch(api + path, {
      method: payload ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: {Authorization: "Bearer " + auth, Accept: "application/json", "Content-Type": "application/json"},
      body: payload ? JSON.stringify(payload) : undefined,
    }), async () => {
      const {data, error} = await db.rpc("reserve_ebay_label_post", {_id: job.event_id, _run: job.run_id});
      if (error) throw Error("Could not reserve write");
      uncertain = data === true;
      return uncertain;
    });
  } catch (error) {
    if (error instanceof Review) result = {state: "review", detail: error.message};
    else result = {state: "queued", detail: uncertain ?
      "No confirmation yet. Check eBay before retrying." : "Could not reach eBay."};
  }
  if (result.state === "queued" && job.attempts >= 5) result.state = "review";
  const {error} = await db.from("ebay_label_tracking_jobs").update({
    ...result, run_id: null, lease_until: null, updated_at: new Date().toISOString(),
    next_attempt: new Date(Date.now() + 60000 * 2 ** Math.min(job.attempts - 1, 4)).toISOString(),
  }).eq("event_id", job.event_id).eq("run_id", job.run_id);
  if (error) throw Error("Could not record outcome");
}

// pg_net supplies a short-lived, single-use capability. No client-supplied
// order numbers, label data, credentials or action flags are accepted.
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response(null, {status: 405});
  const ticket = (await req.json().catch(() => null))?.ticket;
  if (typeof ticket !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ticket)) {
    return new Response(null, {status: 403});
  }
  const {data, error} = await db.rpc("claim_ebay_label_tracking", {_ticket: ticket});
  if (error) return new Response(null, {status: 503});
  if (!data?.length) return new Response(null, {status: 403});
  const token = accessToken();
  const results = await Promise.allSettled(data.map((job: Job) => processJob(job, token)));
  return new Response(null, {status: results.some(r => r.status === "rejected") ? 503 : 204});
});
