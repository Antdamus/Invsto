import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../pending-orders.js", import.meta.url), "utf8");
const batchSource = readFileSync(new URL("../bulk-order-cancellation.js", import.meta.url), "utf8");
const batchContext = vm.createContext({});
vm.runInContext(batchSource, batchContext);
const run = batchContext.BulkOrderCancellation.run;
const plain = (value) => JSON.parse(JSON.stringify(value));
const ids = Array.from({ length: 12 }, (_, i) => `line-${i + 1}`);

function database(lineIds = ids) {
  const rows = new Map(lineIds.map((id) => [id, { id, line_status: "pending" }]));
  const calls = [];
  return {
    rows, calls,
    readLines: async (batch) => batch.flatMap((id) => rows.has(id) ? [{ ...rows.get(id) }] : []),
    saveBatch: async (batch) => {
      calls.push([...batch]);
      for (const id of batch) rows.get(id).line_status = "cancelled";
    },
  };
}

test("twelve explicitly selected lines use four bounded transactions; unrelated lines stay open", async () => {
  const db = database([...ids, "unrelated"]);
  const result = await run({ lineIds: [...ids, ids[0]], ...db });
  assert.deepEqual(plain(db.calls), [ids.slice(0, 3), ids.slice(3, 6), ids.slice(6, 9), ids.slice(9)]);
  assert.deepEqual(plain(result.completedIds), ids);
  assert.equal(db.rows.get("unrelated").line_status, "pending");
});

test("a statement timeout falls back to single lines without repeating prior commits", async () => {
  const db = database();
  const saveBatch = async (batch) => {
    if (batch.includes(ids[3]) && batch.length > 1) {
      db.calls.push([...batch]);
      throw { code: "57014", message: "canceling statement due to statement timeout" };
    }
    await db.saveBatch(batch);
  };
  await run({ lineIds: ids, ...db, saveBatch });
  assert.deepEqual(plain(db.calls), [ids.slice(0, 3), ids.slice(3, 6), [ids[3]], [ids[4]], [ids[5]], ids.slice(6, 9), ids.slice(9)]);
});

test("a lost response after commit is reconciled without duplicate writes", async () => {
  const db = database();
  await run({ lineIds: ids, ...db, saveBatch: async (batch) => {
    await db.saveBatch(batch);
    throw new Error("Network response lost");
  } });
  assert.equal(db.calls.length, 4);
});

test("partial failure reports exact completed and remaining IDs and stops later writes", async () => {
  const db = database();
  await assert.rejects(run({ lineIds: ids, ...db, saveBatch: async (batch) => {
    if (batch.includes(ids[3])) throw new Error("Database unavailable");
    await db.saveBatch(batch);
  } }), (error) => {
    assert.deepEqual(plain(error.completedIds), ids.slice(0, 3));
    assert.deepEqual(plain(error.remainingIds), ids.slice(3));
    return true;
  });
  assert.equal(db.calls.length, 1);
});

test("already canceled lines are skipped, and fulfilled or missing lines prevent a write", async () => {
  const db = database();
  db.rows.get(ids[0]).line_status = "cancelled";
  await run({ lineIds: ids.slice(0, 3), ...db });
  assert.deepEqual(plain(db.calls), [ids.slice(1, 3)]);
  db.rows.get(ids[4]).line_status = "fulfilled";
  await assert.rejects(run({ lineIds: ids.slice(3, 6), ...db }), /now fulfilled/);
  await assert.rejects(run({ lineIds: ["missing"], ...db }), /could not be verified/);
  assert.equal(db.calls.length, 1);
});

test("a successful RPC that does not cancel the lines is not reported as success", async () => {
  const db = database();
  await assert.rejects(run({ lineIds: ids, ...db, saveBatch: async () => {} }), (error) => {
    assert.equal(error.completedIds.length, 0);
    return /not marked canceled/.test(error.message);
  });
});

function functionSource(name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.notEqual(start, -1, name);
  const end = source.slice(start + 1).search(/\n(?:async )?function /);
  return source.slice(start, end < 0 ? undefined : start + 1 + end);
}

function fixture({ validPassword = true, failBatch = false } = {}) {
  const db = database([...ids, "unrelated"]);
  const lines = ids.map((id, i) => ({ id, order_id: `order-${i}`, line_status: "pending", order: { order_number: `order-${i}` } }));
  const nodes = new Map();
  const element = (id) => {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", textContent: "", disabled: false, hidden: false,
      classList: { toggle() {}, remove() {}, add() {} },
      focus() {}, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [],
      toggleAttribute(name, on) { this[name] = on; },
    });
    return nodes.get(id);
  };
  const events = { auth: 0, uploads: 0, writes: [], closed: 0, renders: 0 };
  const state = {
    busy: false, user: { email: "operator@example.test" }, orders: lines,
    selectedLine: null, filteredOrders: lines.slice(0, 9), workerCancelCandidates: lines.slice(0, 9),
    workerCancelLineIds: new Set(ids.slice(0, 9)), workerCancelMode: "cancelled",
    workerCancelEvidencePhotos: [], workerCancelEvidencePhotoUploadKeys: new Set(),
    stagedFulfillments: new Map(), checkoutStoreId: "store-1",
  };
  const context = vm.createContext({
    state, $: element, window: { BulkOrderCancellation: { run }, postMessage() {}, location: { origin: "https://example.test" } },
    console: { error() {}, warn() {} }, setTimeout() {}, URL,
    isAdminUser: () => true, getLineFulfillmentBlock: (line) => line.refunded ? "Refunded" : "",
    verifyCurrentUserPassword: async () => { events.auth++; return validPassword; },
    getSelectedWorkerCancelEvidencePhotos: () => [], setWorkerCancelPhotoStatus() {},
    persistWorkerCancelEvidencePhotos: async () => { events.uploads++; return []; },
    normalizeEbayOrderNumber: (value) => value,
    supabase: {
      from: () => ({ select: () => ({ in: async (_, batch) => ({ data: await db.readLines(batch) }) }) }),
      rpc: async (name, payload) => {
        events.writes.push({ name, payload: plain(payload) });
        if (failBatch && events.writes.length === 2) return { error: { message: "Database unavailable" } };
        await db.saveBatch(payload._order_line_ids);
        return { data: [{ updated_lines: payload._order_line_ids.length }] };
      },
    },
    closeWorkerCancelOrderModal: () => { events.closed++; },
    setStatus() {}, loadOrders: async () => {}, postEbayPendingQueueChanged() {},
    getNextPackableLine: () => null, clearSelection() {},
    renderOrders: () => { events.renders++; }, renderAdminOrderActions() {},
    renderWorkerCancelOrderList() {}, renderWorkerCancelEvidencePhotos() {}, openModal() {},
    loadNoInventoryCaptureStations: async () => {},
  });
  for (const name of ["isOpenOrderLine", "isAdminCloseoutSelectable", "getCancelableOrderLines", "openWorkerCancelOrderModal", "isRpcSchemaCacheMiss", "buildCancellationEvidenceFallbackNote", "saveSignedWorkerCancellation", "confirmWorkerCancelOrder", "setAllWorkerCancelOrderLines", "setWorkerCancelOrderLineSelection"]) {
    vm.runInContext(functionSource(name), context);
  }
  element("worker-cancel-order-note").value = "Package sent to the wrong recipient; eBay refunds verified.";
  element("worker-cancel-order-password").value = "test-signature";
  return { context, state, element, events, db };
}

test("the actual confirmation signs once and carries the same audit note and identity across nine lines", async () => {
  const f = fixture();
  f.state.workerCancelLineIds.add("unrelated"); // Not in the reviewed candidate set.
  await f.context.confirmWorkerCancelOrder();
  assert.equal(f.events.auth, 1);
  assert.equal(f.events.uploads, 1);
  assert.equal(f.events.writes.length, 3);
  assert.deepEqual(f.events.writes.flatMap(({ payload }) => payload._order_line_ids), ids.slice(0, 9));
  for (const { name, payload } of f.events.writes) {
    assert.equal(name, "cancel_ebay_order_lines");
    assert.equal(payload._signed_by_email, "operator@example.test");
    assert.equal(payload._checkout_store_id, "store-1");
    assert.match(payload._notes, /wrong recipient/);
  }
  assert.equal(f.events.closed, 1);
  assert.equal(f.element("worker-cancel-order-password").value, "");
});

test("a rejected signature performs no uploads or cancellation writes", async () => {
  const f = fixture({ validPassword: false });
  await f.context.confirmWorkerCancelOrder();
  assert.equal(f.events.auth, 1);
  assert.equal(f.events.uploads, 0);
  assert.equal(f.events.writes.length, 0);
  assert.match(f.element("worker-cancel-order-error").textContent, /Incorrect password/);
});

test("partial completion keeps only unfinished lines selected for a later retry", async () => {
  const f = fixture({ failBatch: true });
  await f.context.confirmWorkerCancelOrder();
  assert.deepEqual([...f.state.workerCancelLineIds], ids.slice(3, 9));
  assert.deepEqual(f.state.workerCancelCandidates.map((line) => line.id), ids.slice(3, 9));
  assert.equal(f.events.closed, 0);
  assert.match(f.element("worker-cancel-order-error").textContent, /3 of 9.*6 remain/);
});

test("bulk review contains only filtered open lines, including refunds, with no automatic selection", () => {
  const f = fixture();
  f.state.filteredOrders[0].refunded = true;
  f.state.filteredOrders[1].line_status = "fulfilled";
  f.context.openWorkerCancelOrderModal({ bulk: true });
  assert.deepEqual(plain(f.state.workerCancelCandidates.map((line) => line.id)), [ids[0], ...ids.slice(2, 9)]);
  assert.equal(f.state.workerCancelLineIds.size, 0);
  assert.equal(f.context.isAdminCloseoutSelectable(f.state.filteredOrders[0]), false);
  assert.match(f.element("worker-cancel-order-subtitle").textContent, /does not issue eBay refunds/);
  f.context.setAllWorkerCancelOrderLines(true);
  assert.equal(f.state.workerCancelLineIds.size, 8);
  f.state.busy = true;
  f.context.setAllWorkerCancelOrderLines(false);
  f.context.setWorkerCancelOrderLineSelection(ids[0], false);
  assert.equal(f.state.workerCancelLineIds.size, 8);
});

test("individual cancellation still opens just the selected order", () => {
  const f = fixture();
  f.state.selectedLine = f.state.orders[2];
  f.context.openWorkerCancelOrderModal({ lineIds: [ids[2]] });
  assert.deepEqual(plain(f.state.workerCancelCandidates.map((line) => line.id)), [ids[2]]);
  assert.deepEqual([...f.state.workerCancelLineIds], [ids[2]]);
});
