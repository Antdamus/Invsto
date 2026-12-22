export function messageAccount() {
  const value = (Deno.env.get("EBAY_ENV") || "production").trim().toLowerCase();
  const environment = ["production", "sandbox"].includes(value) ? value : "unknown";
  const seller = Deno.env.get("EBAY_SELLER_USERNAME")?.trim() || Deno.env.get("EBAY_ACCOUNT_USERNAME")?.trim();
  const account = Deno.env.get("EBAY_SELLER_ACCOUNT_KEY")?.trim() || `${environment}:${seller || "default"}`;
  const base = environment === "sandbox" ? "https://api.sandbox.ebay.com" : "https://api.ebay.com";
  return { environment, account, base };
}

export async function refreshMessageToken(signal?: AbortSignal) {
  const clientId = Deno.env.get("EBAY_CLIENT_ID")?.trim() || Deno.env.get("EBAY_APP_ID")?.trim();
  const secret = Deno.env.get("EBAY_CLIENT_SECRET")?.trim() || Deno.env.get("EBAY_CERT_ID")?.trim();
  const refresh = Deno.env.get("EBAY_REFRESH_TOKEN")?.trim();
  const scope = Deno.env.get("EBAY_MESSAGE_SCOPE")?.trim() || "https://api.ebay.com/oauth/api_scope/commerce.message";
  if (!clientId || !secret || !refresh) throw new Error("missing_ebay_oauth_secret");
  const res = await fetch(`${messageAccount().base}/identity/v1/oauth2/token`, {
    method: "POST",
    signal,
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, scope }),
  });
  if (!res.ok) throw new Error("ebay_oauth_refresh_failed");
  const token = (await res.json())?.access_token?.trim();
  if (!token) throw new Error("ebay_oauth_missing_access_token");
  return token as string;
}
