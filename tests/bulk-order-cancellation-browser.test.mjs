import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { test, before, after } from "node:test";
import { chromium } from "@playwright/test";

const root = new URL("../", import.meta.url);
let server, browser, origin;
before(async () => {
  server = createServer(async (req, res) => {
    const name = new URL(req.url, "http://localhost").pathname.slice(1);
    if (!/^[\w./-]+$/.test(name) || name.includes("..")) return res.writeHead(404).end();
    try {
      let content = await readFile(new URL(name, root));
      if (name.endsWith(".html")) content = content.toString().replace(/<script\b[\s\S]*?<\/script>/gi, "");
      res.setHeader("Content-Type", name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html");
      res.end(content);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
});

for (const width of [390, 1366]) test(`bulk cancellation can select and sign nine refunded lines at ${width}px`, async (t) => {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  t.after(() => context.close());
  await context.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/pending-orders.html`);
  await page.addScriptTag({ url: `${origin}/bulk-order-cancellation.js` });
  await page.addScriptTag({ url: `${origin}/pending-orders.js` });
  await page.evaluate(() => {
    window.calls = [];
    window.signatures = 0;
    window.dbLines = Array.from({ length: 10 }, (_, i) => ({
      id: `line-${i}`, order_id: `order-${i}`, line_status: "pending", quantity: 1, fulfilled_quantity: 0,
      item_title: `Refunded item ${i + 1}`, item_number: `item-${i}`,
      order: { order_number: `12-34567-${10000 + i}`, buyer_username: i === 9 ? "other-buyer" : "fixture-buyer" },
    }));
    window.supabase = {
      from: () => ({ select: () => ({ in: async (_, ids) => ({ data: structuredClone(dbLines.filter((line) => ids.includes(line.id))) }) }) }),
      rpc: async (name, payload) => {
        calls.push({ name, payload: structuredClone(payload) });
        await new Promise((resolve) => setTimeout(resolve, 30));
        dbLines.filter((line) => payload._order_line_ids.includes(line.id)).forEach((line) => { line.line_status = "cancelled"; });
        return { data: [{ updated_lines: payload._order_line_ids.length }] };
      },
    };
    state.user = { id: "operator", email: "operator@example.test" };
    state.employee = { role: "admin", active: true };
    state.orders = structuredClone(dbLines);
    state.filteredOrders = state.orders.slice(0, 9);
    getLineFulfillmentBlock = () => "Refunded on eBay";
    verifyCurrentUserPassword = async () => { signatures++; return true; };
    loadNoInventoryCaptureStations = async () => [];
    persistWorkerCancelEvidencePhotos = async () => [];
    renderOrders = renderSelectedOrder = renderSummaryStrip = () => {};
    loadOrders = async () => {};
    postEbayPendingQueueChanged = () => {};
    clearSelection = () => {};
    getNextPackableLine = () => null;
    setupListeners();
    renderAdminOrderActions();
  });
  const bulk = page.locator("#admin-bulk-cancel");
  assert.equal(await bulk.isEnabled(), true);
  assert.equal(await page.locator("#admin-select-visible-pending").isEnabled(), false);
  await bulk.click();
  await page.locator("#worker-cancel-order-modal").waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-worker-cancel-line]").count(), 9);
  assert.equal(await page.locator("[data-worker-cancel-line]:checked").count(), 0);
  assert.equal(await page.locator("#open-ebay-cancel-flow").isVisible(), false);
  await page.locator("#select-all-worker-cancel-order").click();
  assert.match(await page.locator("#worker-cancel-order-count").innerText(), /9 line.*9 order/);
  await page.locator("#worker-cancel-order-note").fill("Package sent to the wrong recipient; refunds verified.");
  await page.locator("#worker-cancel-order-password").fill("fixture-signature");
  const layout = await page.locator("#worker-cancel-order-modal .no-inventory-card").evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { left: box.left, right: box.right, width: innerWidth };
  });
  assert.ok(layout.left >= 0 && layout.right <= layout.width, JSON.stringify(layout));
  await mkdir(new URL("../outputs/bulk-cancellation/", import.meta.url), { recursive: true });
  await page.screenshot({ path: new URL(`../outputs/bulk-cancellation/review-${width}.png`, import.meta.url).pathname.replace(/^\/(\w:)/, "$1") });
  await page.locator("#confirm-worker-cancel-order").click();
  await page.locator("#worker-cancel-order-modal").waitFor({ state: "hidden" });
  const result = await page.evaluate(() => ({ signatures, calls, statuses: dbLines.map((line) => line.line_status) }));
  assert.equal(result.signatures, 1);
  assert.deepEqual(result.calls.map((call) => call.payload._order_line_ids.length), [3, 3, 3]);
  assert.deepEqual(result.statuses, [...Array(9).fill("cancelled"), "pending"]);
  assert.deepEqual(errors, []);
});
