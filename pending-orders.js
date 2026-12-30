const state = {
  user: null,
  employee: null,
  orders: [],
  filteredOrders: [],
  stores: [],
  sellers: [],
  checkoutStoreId: "",
  selectedLine: null,
  selectedItem: null,
  stockRows: [],
  selectedStockRow: null,
  activeBuyerKey: "",
  expandedBuyerKeys: new Set(),
  expandedCardToolKeys: new Set(),
  collapsedBuyerKeys: new Set(),
  expandedBuyerNoteKeys: new Set(),
  buyerPromiseSignatures: new Map(),
  sharedOrderNoteHistory: new Map(),
  customerTaskNotes: new Map(),
  orderNotesObserver: null,
  stagedFulfillments: new Map(),
  pieceLineId: "",
  pieceScans: [],
  adminSelectedLineIds: new Set(),
  adminCloseoutAction: "",
  adminCloseoutScope: "selected",
  orderSort: "created_asc",
  orderDueFilter: "all",
  overnightSales: false,
  pendingItemCandidate: null,
  itemSearchTimer: null,
  locationSearchTimer: null,
  quantityAutoTimer: null,
  inventoryLookupGeneration: 0,
  checkoutRequests: new Map(),
  liveLotSearchTimer: null,
  selectedLiveLot: null,
  selectedLiveLotItems: [],
  liveBagConnection: null,
  liveBagConnectionsUI: null,
  liveBagLoadGeneration: 0,
  liveLotMatchedLineIds: new Set(),
  liveLotOrderMatches: [],
  ebayLaunchOrderNumbers: new Set(),
  ebayLaunchBuyerKeys: new Set(),
  ebayLaunchAllOrderNumbers: new Set(),
  ebayLaunchSelectedCount: 0,
  ebayLaunchTotalCount: 0,
  ebayLaunchSnapshot: null,
  workerNoInventoryGps: null,
  workerNoInventoryCandidates: [],
  workerNoInventoryLineIds: new Set(),
  workerNoInventoryVerifiedOnly: false,
  noInventoryCaptureStations: [],
  selectedNoInventoryCaptureStationId: "",
  noInventoryEvidencePhotos: [],
  noInventoryEvidencePhotoUploadKeys: new Set(),
  noInventoryCaptureBusy: false,
  workerCancelCandidates: [],
  workerCancelLineIds: new Set(),
  workerCancelMode: "cancelled",
  workerCancelBulk: false,
  workerCancelEvidencePhotos: [],
  workerCancelEvidencePhotoUploadKeys: new Set(),
  workerCancelCaptureBusy: false,
  ebayLabelPreviewUrls: new Map(),
  handledEbayLabelTransferIds: new Set(),
  handledEbayReportTransferIds: new Set(),
  handledVideoReceiptPhotoTransferIds: new Set(),
  handledEbayCancelProofTransferIds: new Set(),
  handledEbayCancellationTransferIds: new Set(),
  handledEbayFocusBuyerRequestIds: new Set(),
  queuedEbayLabelTransfers: [],
  queuedEbayReportTransfers: [],
  queuedVideoReceiptPhotoTransfers: [],
  queuedEbayCancelProofTransfers: [],
  queuedEbayCancellationTransfers: [],
  ebayTransferReceiverReady: false,
  ebayTransferReceiverSetup: false,
  ebayLabelReturnContext: null,
  ebayLabelBusy: false,
  ebayReportBusy: false,
  ebayCancellationImportBusy: false,
  ebayOrderSyncBusy: false,
  ebayReconciliationBusy: false,
  ebayReconciliationPreview: [],
  orderTaskAssignees: [],
  selectedOrderTasks: [],
  selectedOrderTaskEvents: new Map(),
  activeOrderTaskId: "",
  activeOrderTaskDetailsId: "",
  orderTaskMode: "create",
  pendingApprovalOrderIds: [],
  pendingApprovalLineIds: [],
  orderTaskPhotos: [],
  orderTaskPhotoUploadKeys: new Set(),
  orderTaskCaptureBusy: false,
  orderTaskAssignmentsByLineId: new Map(),
  orderApprovalTasksByLineId: new Map(),
  orderVideoReceipts: new Map(),
  videoReceiptEvidenceByLineId: new Map(),
  manualVideoReceiptLineId: "",
  manualVideoReceiptLineIds: [],
  manualVideoReceiptScope: "line",
  manualVideoReceiptMode: "evidence",
  manualVideoReceiptPhoto: null,
  manualVideoReceiptPreviewUrl: "",
  manualVideoReceiptBusy: false,
  savedEvidenceVideoLineId: "",
  savedEvidenceVideoScope: "line",
  savedEvidenceVideos: [],
  savedEvidenceVideoLoadToken: 0,
  lineNoteLineId: "",
  lineNoteHistoryLoadToken: 0,
  lineNotePhotos: [],
  lineNoteBusy: false,
  queueVideoReceiptTasks: [],
  queueVideoReceiptTaskEvents: new Map(),
  queueVideoReceiptLoadedOrderIds: new Set(),
  queueVideoReceiptHydrateTimer: null,
  queueVideoReceiptHydrateRunId: 0,
  orderRenderFrame: 0,
  orderRenderRunId: 0,
  evidencePhotoViewerZoom: 1,
  evidencePhotoViewerPanX: 0,
  evidencePhotoViewerPanY: 0,
  evidencePhotoViewerPanning: false,
  evidencePhotoViewerPanStart: null,
  evidencePhotoViewerLoadToken: 0,
  launchOrderTaskId: "",
  busy: false,
};

const NO_INVENTORY_CAPTURE_STATION_TABLE = "capture_stations";
const NO_INVENTORY_CAPTURE_JOB_TABLE = "capture_jobs";
const NO_INVENTORY_CAPTURE_PHOTO_TABLE = "capture_job_photos";
const NO_INVENTORY_CAPTURE_POLL_TIMEOUT_MS = 60 * 60 * 1000;
const NO_INVENTORY_CAPTURE_POLL_INTERVAL_MS = 1_500;
const NO_INVENTORY_CAPTURE_PHOTO_SETTLE_MS = 3_000;
const NO_INVENTORY_EVIDENCE_SIGNED_URL_TTL_SECONDS = 60 * 60;
const NO_INVENTORY_PREVIEW_TRANSFORM = { width: 1800, height: 1800, resize: "contain", quality: 82 };
const NO_INVENTORY_THUMBNAIL_TRANSFORM = { width: 240, height: 240, resize: "contain", quality: 55 };
const NO_INVENTORY_EVIDENCE_BUCKET = "order-evidence-photos";
const EVIDENCE_DERIVATIVE_MIME_TYPE = "image/jpeg";
const EVIDENCE_PREVIEW_MAX_DIMENSION = 1800;
const EVIDENCE_PREVIEW_QUALITY = 0.86;
const EVIDENCE_THUMBNAIL_MAX_DIMENSION = 420;
const EVIDENCE_THUMBNAIL_QUALITY = 0.74;
const EBAY_LABEL_BUCKET = "ebay-labels";
const EVIDENCE_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif", "gif"]);
const EVIDENCE_VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "webm", "ogg"]);
const EBAY_SINGLE_LABEL_BASE_URL = "https://www.ebay.com/ship/single/";
const EBAY_BULK_LABEL_BASE_URL = "https://www.ebay.com/ship/bulk";
const ORDER_QUEUE_PAGE_SIZE = 1000;
const QUEUE_VIDEO_RECEIPT_PREVIEW_LIMIT = 80;
const QUEUE_VIDEO_RECEIPT_PREVIEW_DELAY_MS = 150;
const ORDER_RENDER_INITIAL_GROUPS = 32;
const ORDER_RENDER_CHUNK_GROUPS = 24;
const EBAY_ORDER_NUMBER_PATTERN = /^\d{2}-\d{5}-\d{5}$/;
const CLOSED_EBAY_IMPORT_STATUSES = new Set(["fulfilled", "cancelled", "archived"]);
const PENDING_ORDERS_FULL_ACCESS_FOR_ACTIVE_STAFF = true;

function $(id) {
  return document.getElementById(id);
}

function nowMs() {
  return window.performance?.now ? window.performance.now() : Date.now();
}

function shouldLogPendingOrderPerf() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has("debugPending") || window.localStorage?.getItem("og.pendingOrdersDebug") === "1";
  } catch {
    return false;
  }
}

function logPendingOrderPerf(label, startedAt, details = {}) {
  if (!shouldLogPendingOrderPerf()) return;
  const elapsedMs = Math.round((nowMs() - startedAt) * 10) / 10;
  console.info(`[pending-orders] ${label}: ${elapsedMs}ms`, details);
}

function waitForSupabaseReady() {
  return new Promise((resolve) => {
    if (window.supabase) return resolve(window.supabase);
    document.addEventListener("supabase-ready", () => resolve(window.supabase), { once: true });
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseMoney(value) {
  const number = Number(String(value || "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "$0.00";
  return number.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function isEbayDateOnly(value) {
  return /^(?:[A-Za-z]{3}-\d{1,2}-\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/.test(String(value || "").trim());
}

function getOrderDatePrecision(order, field) {
  const raw = order?.raw_payload || {};
  const precision = raw.date_precision?.[field];
  if (precision === "day" || precision === "timestamp") return precision;
  const columns = {sale_date: "Sale Date", paid_on_date: "Paid On Date", ship_by_date: "Ship By Date", shipped_on_date: "Shipped On Date"};
  const csvValue = csvCell(raw.first_row || {}, columns[field] || "");
  // Older CSV imports used noon UTC as a storage placeholder. Only hide the
  // clock when its original date-only value still matches the saved value.
  if (isEbayDateOnly(csvValue) && parseEbayDate(csvValue) === new Date(order[field]).toISOString()) return "day";
  return isEbayDateOnly(order?.[field]) ? "day" : "timestamp";
}

function formatOrderDate(order, field) {
  const value = order?.[field];
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  if (getOrderDatePrecision(order, field) === "day") {
    const day = date.toLocaleDateString([], {month: "short", day: "numeric", timeZone: "UTC"});
    return day + (field === "sale_date" || field === "paid_on_date" ? " · time not provided" : "");
  }
  return date.toLocaleString([], {month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    ...(field === "ship_by_date" ? {timeZone: "America/Los_Angeles"} :
      field === "paid_on_date" ? {timeZone: "America/New_York", second: "2-digit"} :
      field === "sale_date" ? {timeZone: "America/New_York"} : {})});
}

function formatPaidTime(order) {
  const label = `Paid ${formatOrderDate(order, "paid_on_date")}`;
  if (!order.sale_date || !order.paid_on_date ||
      ["sale_date","paid_on_date"].some(field => getOrderDatePrecision(order, field) === "day")) return label;
  const minutes = Math.floor((Date.parse(order.paid_on_date) - Date.parse(order.sale_date)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return label;
  const elapsed = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60]
    .map((n, i) => n ? n + ["d","h","m"][i] : "").filter(Boolean).join(" ");
  return `${label} · ${elapsed} later`;
}

function orderTimeline(line) {
  const order = line.order || getOrderFromLine(line);
  const created = `${getOrderCreatedLabel(line)} ${formatOrderCreatedDate(line)}`;
  return order?.sale_date && order.paid_on_date ? `${created} · ${formatPaidTime(order)}` : created;
}

function getGroupShipByOrder(group) {
  return group.lines?.find(line => line.order?.ship_by_date === group.nextShipBy)?.order;
}

function formatOrderCreatedDate(line) {
  const order = line?.order || getOrderFromLine(line);
  const field = ["sale_date", "paid_on_date", "imported_at"].find(key => order?.[key]);
  return field ? formatOrderDate(order, field) : formatDate(line?.created_at);
}

function formatGroupOrderDate(group, field) {
  const value = field === "ship_by_date" ? group.nextShipBy : group.earliestPendingOrderCreatedAt;
  const line = group.lines.find(line => (field === "ship_by_date" ? line.order?.ship_by_date : getOrderCreatedAt(line)) === value);
  if (!line) return getCompactQueueDate(value);
  return field === "ship_by_date" ? formatOrderDate(line.order, field) : formatOrderCreatedDate(line);
}

function toLocalDateInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function toOrderDateInputValue(order, field) {
  const value = order?.[field];
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return getOrderDatePrecision(order, field) === "day"
    ? date.toISOString().slice(0, 10)
    : toLocalDateInputValue(value);
}

function toDateTimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function localDateTimeToIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatFileSize(bytes) {
  const size = Number(bytes || 0);
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function firstItemPhoto(item) {
  const photos = Array.isArray(item?.photos) ? item.photos : [];
  return photos.find(Boolean) || item?.photo_url || "";
}

async function resolvePhotoUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const cleanPath = String(path).replace(/^photos\//, "");
  const { data, error } = await supabase.storage.from("photos").createSignedUrl(cleanPath, 3600);
  if (error) {
    console.warn("Could not sign item photo:", error);
    return "";
  }
  return data?.signedUrl || "";
}

function formatElapsed(seconds) {
  const safe = Math.max(0, Number(seconds || 0));
  const minutes = Math.floor(safe / 60);
  const remaining = Math.floor(safe % 60);
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function getSourceRole(source = {}) {
  if (source.is_tray || source.location_role === "tray") return "tray";
  if (source.location_role === "container") return "container";
  return "storage_location";
}

function getSourceKindLabel(source = {}) {
  const role = getSourceRole(source);
  if (role === "tray") return "Tray";
  if (role === "container") return "Storage Container";
  return "Storage";
}

function getSourceKindClass(source = {}) {
  const role = getSourceRole(source);
  if (role === "tray") return "is-tray";
  if (role === "container") return "is-container";
  return "is-storage";
}

function sameLocalDay(value, reference = new Date()) {
  if (!value) return false;
  const date = new Date(value);
  return date.getFullYear() === reference.getFullYear()
    && date.getMonth() === reference.getMonth()
    && date.getDate() === reference.getDate();
}

function startOfLocalDay(value = new Date()) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function getShipTimestamp(value) {
  if (!value) return Number.MAX_SAFE_INTEGER;
  const date = new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
}

function getOrderCreatedAt(line) {
  const order = line?.order || getOrderFromLine(line);
  return order?.sale_date || order?.paid_on_date || order?.imported_at || line?.created_at || "";
}

function getOrderCreatedLabel(line) {
  const order = line?.order || getOrderFromLine(line);
  if (order?.sale_date) return "Sale date";
  if (order?.paid_on_date) return "Paid date";
  if (order?.imported_at || line?.created_at) return "Pending created";
  return "Order date";
}

function getOrderCreatedTimestamp(value) {
  if (!value) return Number.MAX_SAFE_INTEGER;
  const date = new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
}

const ebayShippingDayFormatters = new Map();
function getEbayShippingDay(value, timeZone = "America/Los_Angeles") {
  if (!ebayShippingDayFormatters.has(timeZone)) {
    ebayShippingDayFormatters.set(timeZone, new Intl.DateTimeFormat("en-US", {timeZone, year: "numeric", month: "2-digit", day: "2-digit"}));
  }
  const parts = ebayShippingDayFormatters.get(timeZone).formatToParts(value);
  const part = type => parts.find(entry => entry.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function getOrderUrgency(value, order = null, now = new Date()) {
  if (!value) return null;
  const shipBy = new Date(value);
  if (Number.isNaN(shipBy.getTime())) return null;

  // API deadlines are exact instants. CSV dates have no clock: noon UTC is
  // only a storage placeholder, so keep them due through that eBay day.
  const dateOnly = order ? getOrderDatePrecision(order, "ship_by_date") === "day" : isEbayDateOnly(value);
  const shipDay = getEbayShippingDay(shipBy, dateOnly ? "UTC" : "America/Los_Angeles");
  const today = getEbayShippingDay(now);
  const tomorrow = new Date(`${today}T12:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  if (dateOnly ? shipDay < today : shipBy.getTime() < now.getTime()) {
    return {
      level: "overdue",
      label: "Overdue",
      icon: "alert-triangle",
    };
  }

  if (shipDay === today) {
    return {
      level: "today",
      label: "Due today",
      icon: "clock",
    };
  }

  if (shipDay === tomorrow.toISOString().slice(0, 10)) {
    return {
      level: "tomorrow",
      label: "Due tomorrow",
      icon: "calendar-days",
    };
  }

  return null;
}

let orderDeadlineSignature = "";
let orderDeadlineTimer = null;
function getOrderDeadlineSignature() {
  const saleDay = state.overnightSales && !$("order-sale-date-filter")?.value ? getEbayShippingDay(new Date(), saleTimeZone) : "";
  return saleDay + JSON.stringify(state.orders.filter(isOpenOrderLine).map(line =>
    [line.id, getOrderUrgency(line.order?.ship_by_date, line.order)?.level || ""]));
}

function refreshOrderDeadlines() {
  if (document.hidden || state.busy || getOrderDeadlineSignature() === orderDeadlineSignature) return;
  applyOrderFilters();
}

function startOrderDeadlineUpdates() {
  if (orderDeadlineTimer !== null || !state.user?.id) return;
  orderDeadlineTimer = window.setInterval(refreshOrderDeadlines, 60000);
  document.addEventListener("visibilitychange", refreshOrderDeadlines);
  window.addEventListener("focus", refreshOrderDeadlines);
  refreshOrderDeadlines();
}

function setStatus(message = "", type = "info") {
  if ($("piece-status")) {
    const waiting = state.pieceScans.length - 1;
    const hint = waiting > 0 && type === "error" ? ` Press Clear to continue with ${waiting} waiting.` : "";
    $("piece-status").textContent = inPieceMode() ? message + hint : "";
    $("piece-status").classList.toggle("is-error", type === "error");
    $("piece-status").classList.toggle("is-success", type === "success");
    $("piece-clear-scan")?.classList.toggle("has-queue", waiting > 0);
  }
  const el = $("fulfill-status");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", type === "error");
}

function setImportStatus(message = "", type = "info") {
  const el = $("import-status");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function openModal(id) {
  $(id)?.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeModal(id) {
  $(id)?.classList.add("hidden");
  if (
    !$("attach-inventory-modal")?.classList.contains("hidden")
    ||
    !$("item-confirm-modal")?.classList.contains("hidden")
    || !$("bundle-review-modal")?.classList.contains("hidden")
    || !$("completion-photos-modal")?.classList.contains("hidden")
    || !$("order-shipping-labels-modal")?.classList.contains("hidden")
    || !$("phone-camera-pair-modal")?.classList.contains("hidden")
    || !$("worker-no-inventory-modal")?.classList.contains("hidden")
    || !$("worker-cancel-order-modal")?.classList.contains("hidden")
    || !$("no-inventory-photo-viewer-modal")?.classList.contains("hidden")
    || !$("ebay-completed-conflicts-modal")?.classList.contains("hidden")
    || !$("order-task-modal")?.classList.contains("hidden")
    || !$("order-task-details-modal")?.classList.contains("hidden")
    || !$("manual-video-receipt-modal")?.classList.contains("hidden")
    || !$("line-note-modal")?.classList.contains("hidden")
    || !$("admin-order-closeout-modal")?.classList.contains("hidden")
  ) return;
  document.body.classList.remove("modal-open");
}

function getOrderFromLine(line) {
  const order = line?.ebay_orders || line?.order || {};
  return Array.isArray(order) ? order[0] || {} : order;
}

function getOrderSyncMismatch(line) {
  const order = getOrderFromLine(line);
  const apiStatus = order?.ebay_api_status || line?.ebay_api_status || null;
  const mismatch = order?.raw_payload?.pending_order_sync_mismatch
    || line?.raw_payload?.pending_order_sync_mismatch
    || (apiStatus?.review_reason || apiStatus?.review_message
      ? {
          reason: apiStatus.review_reason || "",
          message: apiStatus.review_message || "",
          ebayPaymentStatus: apiStatus.payment_status || "",
          ebayFulfillmentStatus: apiStatus.fulfillment_status || "",
          ebayCancelStatus: apiStatus.cancel_status || "",
          detectedAt: apiStatus.review_detected_at || apiStatus.checked_at || "",
        }
      : null);
  return mismatch && typeof mismatch === "object" ? mismatch : null;
}

function normalizeEbayApiStatusText(value) {
  return String(value || "").trim().toUpperCase();
}

function getRawPayloadValue(source, ...paths) {
  const root = source?.raw_payload || {};
  for (const path of paths) {
    const parts = Array.isArray(path) ? path : String(path || "").split(".");
    let current = root;
    for (const part of parts) {
      if (!part && part !== 0) continue;
      current = current && typeof current === "object" ? current[part] : undefined;
      if (current === undefined || current === null) break;
    }
    if (current !== undefined && current !== null && String(current).trim() !== "") return current;
  }
  return "";
}

function getCancellationPageCase(line = {}) {
  const order = getOrderFromLine(line);
  const candidates = [
    line?.raw_payload?.api_cancellation_case,
    line?.raw_payload?.cancellation_page_case,
    order?.raw_payload?.api_cancellation_case,
    order?.raw_payload?.cancellation_page_case,
  ].filter((entry) => entry && typeof entry === "object");
  return candidates[0] || null;
}

function buildCancellationPageCaseMessage(caseInfo = {}) {
  if (!caseInfo || typeof caseInfo !== "object") return "";
  const status = caseInfo.cancelStatus || caseInfo.cancellationStatus || caseInfo.status || "cancellation";
  const reason = caseInfo.cancelReason || caseInfo.cancellationReason || caseInfo.reason || "";
  const parts = [
    `eBay cancellations page shows ${status}.`,
    reason ? `Reason: ${reason}.` : "",
    caseInfo.cancellationId || caseInfo.cancelId ? `Cancel ID: ${caseInfo.cancellationId || caseInfo.cancelId}.` : "",
  ].filter(Boolean);
  return parts.join(" ");
}

function normalizeEbayCancellationDetailsUrl(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw, "https://www.ebay.com");
    if (!/(^|\.)ebay\.com$/i.test(url.hostname)) return "";
    if (!/\/Cancel\/Details$/i.test(url.pathname)) return "";
    if (!url.searchParams.get("cancelId")) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function getCancellationCaseId(caseInfo = {}) {
  return String(
    caseInfo?.cancellationId
    || caseInfo?.cancelId
    || caseInfo?.requestId
    || caseInfo?.caseId
    || ""
  ).trim();
}

function buildEbayCancellationDetailsUrl(cancelId = "") {
  const cleanId = String(cancelId || "").trim();
  if (!cleanId) return "";
  const url = new URL("https://www.ebay.com/Cancel/Details");
  url.searchParams.set("cancelId", cleanId);
  return url.toString();
}

function getEbayCancellationDetailsUrl(line = {}) {
  const caseInfo = getCancellationPageCase(line);
  if (!caseInfo) return "";
  return normalizeEbayCancellationDetailsUrl(caseInfo.detailsUrl || caseInfo.detailUrl || caseInfo.actionUrl)
    || buildEbayCancellationDetailsUrl(getCancellationCaseId(caseInfo));
}

function getLineEbayApiStatus(line) {
  const order = getOrderFromLine(line);
  const mismatch = getOrderSyncMismatch(line);
  const cancellationPageCase = getCancellationPageCase(line);
  const orderApiStatus = order?.ebay_api_status || {};
  const lineApiStatus = line?.ebay_api_status || {};
  return {
    paymentStatus: normalizeEbayApiStatusText(
      mismatch?.ebayPaymentStatus
      || orderApiStatus.payment_status
      || lineApiStatus.payment_status
      || getRawPayloadValue(order, "orderPaymentStatus", "order.orderPaymentStatus", ["order", "paymentSummary", "payments", 0, "paymentStatus"])
      || getRawPayloadValue(line, "orderPaymentStatus")
    ),
    fulfillmentStatus: normalizeEbayApiStatusText(
      mismatch?.ebayFulfillmentStatus
      || orderApiStatus.fulfillment_status
      || lineApiStatus.fulfillment_status
      || getRawPayloadValue(order, "orderFulfillmentStatus", "order.orderFulfillmentStatus", "order.orderFulfillmentState")
      || getRawPayloadValue(line, "orderFulfillmentStatus")
    ),
    cancelStatus: normalizeEbayApiStatusText(
      mismatch?.ebayCancelStatus
      || orderApiStatus.cancel_status
      || lineApiStatus.cancel_status
      || cancellationPageCase?.cancelStatus
      || cancellationPageCase?.cancellationStatus
      || cancellationPageCase?.status
      || getRawPayloadValue(order, "orderCancelStatus", "order.cancelStatus.cancelState", "order.cancelStatus.cancelStatus")
      || getRawPayloadValue(line, "orderCancelStatus")
    ),
    reviewReason: String(mismatch?.reason || orderApiStatus.review_reason || lineApiStatus.review_reason || (cancellationPageCase ? "ebay_cancellations_page" : "") || "").trim(),
    reviewMessage: String(mismatch?.message || orderApiStatus.review_message || lineApiStatus.review_message || buildCancellationPageCaseMessage(cancellationPageCase) || "").trim(),
    checkedAt: String(orderApiStatus.checked_at || lineApiStatus.checked_at || mismatch?.detectedAt || cancellationPageCase?.importedAt || cancellationPageCase?.capturedAt || "").trim(),
  };
}

function isNormalEbayCancelStatus(status) {
  return !status || ["NONE_REQUESTED", "NOT_REQUESTED", "NO_CANCEL", "NOT_CANCELLED"].includes(status);
}

function isNormalEbayPaymentStatus(status) {
  return !status || ["PAID", "FULLY_PAID"].includes(status);
}

function isCancellationReviewMode(status = $("order-status-filter")?.value || "") {
  return String(status || "").toLowerCase() === "cancellations";
}

function getQueueLoadStatus(status = $("order-status-filter")?.value || "pending") {
  return isCancellationReviewMode(status) ? "pending" : status;
}

function getCancellationReviewDecision(line = {}) {
  const order = getOrderFromLine(line);
  const candidates = [
    order?.raw_payload?.cancellation_review,
    line?.raw_payload?.cancellation_review,
  ].filter((entry) => entry && typeof entry === "object");
  return candidates[0] || null;
}

function isCancellationReviewKeptPending(line = {}) {
  return String(getCancellationReviewDecision(line)?.decision || "").toLowerCase() === "keep_pending";
}

function getLineCancellationSignal(line = {}) {
  const status = getLineEbayApiStatus(line);
  if (isNormalEbayCancelStatus(status.cancelStatus)) return null;
  return {
    ...status,
    label: status.cancelStatus.includes("PENDING") || status.cancelStatus.includes("REQUEST")
      ? "Cancel pending"
      : "Cancelled",
  };
}

function isActiveCancellationReviewLine(line = {}) {
  return isOpenOrderLine(line)
    && Boolean(getLineFulfillmentBlock(line));
}

const awaitingBuyerPayment = new Set(["NOT_PAID", "UNPAID", "PENDING", "PAYMENT_PENDING", "AWAITING_PAYMENT", "FAILED", "PAYMENT_FAILED", "PARTIALLY_PAID"]);

function isUnpaidOrderLine(line) {
  return awaitingBuyerPayment.has(getLineEbayApiStatus(line).paymentStatus);
}

function getLineFulfillmentBlock(line) {
  const reason = getLineFulfillmentBlockUnreviewed(line);
  return /^Refund/.test(reason) && window.OGPartialRefunds?.approved(line) ? "" : reason;
}

function getLineFulfillmentBlockUnreviewed(line) {
  if (!line) return "Select an order item.";
  if (["cancelled","canceled","closed","archived","refunded"].includes(String(getOrderFromLine(line)?.status || "").toLowerCase())) return "Order cancelled or closed · do not ship";
  if (["cancelled","canceled","closed","skipped","refunded"].includes(String(line.line_status || "").toLowerCase())) return "Item cancelled or closed · do not ship";
  const status = getLineEbayApiStatus(line);
  const finance = getFinancePayload(line);
  if (Array.isArray(finance?.transactions) && finance.transactions.some(t => String(t.transactionType || "").toUpperCase() === "REFUND" && !["FAILED","CANCELLED","CANCELED","REJECTED"].includes(String(t.transactionStatus || "").toUpperCase()))) return "Refund recorded by eBay Finances · do not ship";
  if (["REFUNDED","FULLY_REFUNDED","PARTIALLY_REFUNDED","REFUND_PENDING","PENDING_REFUND"].includes(status.paymentStatus)) return "Refund reported · completion and labels blocked";
  if (status.cancelStatus && !["NONE_REQUESTED","NOT_REQUESTED","NO_CANCEL","NOT_CANCELLED","CANCEL_REJECTED","CANCEL_CLOSED_WITHOUT_REFUND"].includes(status.cancelStatus)) return "Cancellation reported · completion and labels blocked";
  if (awaitingBuyerPayment.has(status.paymentStatus)) return "Payment not confirmed · do not ship";
  return "";
}

async function checkShippingLabelEligibility(lines) {
  const blocked = lines.find(line => getLineFulfillmentBlock(line));
  if (blocked) throw new Error(getLineFulfillmentBlock(blocked));
  const {data,error} = await supabase.rpc("check_ebay_fulfillment_allowed", {_line_ids: [...new Set(lines.map(line => line.id))]});
  if (error) throw error;
  if (data?.length) throw new Error(`Do not ship ${data[0].order_number}: ${data[0].reason}. Refresh the queue to review this order.`);
}

function getActiveCancellationReviewLines(lines = state.orders) {
  return (lines || []).filter(isActiveCancellationReviewLine);
}

function buildCancellationReviewTitle(line = {}, status = getLineCancellationSignal(line) || {}) {
  const decision = getCancellationReviewDecision(line);
  const base = buildEbayApiStatusTitle(status, "eBay reported a cancellation state for this order.");
  if (!decision) return base;
  const actor = decision.reviewedByEmail || decision.reviewed_by_email || "OG user";
  const reviewedAt = decision.reviewedAt || decision.reviewed_at || "";
  const note = decision.note || "";
  return [
    base,
    `Reviewed: keep pending by ${actor}${reviewedAt ? ` on ${formatDate(reviewedAt)}` : ""}`,
    note ? `Note: ${note}` : "",
  ].filter(Boolean).join(" | ");
}

function buildEbayApiStatusTitle(status, fallback = "Verify this order in eBay before acting.") {
  const parts = [
    status.reviewMessage,
    status.paymentStatus ? `Payment: ${status.paymentStatus}` : "",
    status.fulfillmentStatus ? `Fulfillment: ${status.fulfillmentStatus}` : "",
    status.cancelStatus ? `Cancel: ${status.cancelStatus}` : "",
    status.checkedAt ? `Checked: ${formatDate(status.checkedAt)}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" | ") : fallback;
}

function getEbayApiStatusBadge(line) {
  const status = getLineEbayApiStatus(line);
  const hasReview = Boolean(status.reviewReason || status.reviewMessage);
  const title = buildEbayApiStatusTitle(status);

  if (status.paymentStatus.includes("REFUND")) {
    return { label: "Refund", tone: "is-cancelled", icon: "rotate-ccw", severity: 50, title };
  }

  if (!isNormalEbayCancelStatus(status.cancelStatus)) {
    if (isCancellationReviewKeptPending(line)) {
      return {
        label: "Kept pending",
        tone: "is-review",
        icon: "check-circle-2",
        severity: 34,
        title: buildCancellationReviewTitle(line, status),
      };
    }
    const label = status.cancelStatus.includes("PENDING") || status.cancelStatus.includes("REQUEST")
      ? "Cancel pending"
      : "Cancelled";
    return { label, tone: "is-cancelled", icon: "ban", severity: 50, title };
  }

  if (status.paymentStatus && !isNormalEbayPaymentStatus(status.paymentStatus)) {
    return { label: "Payment issue", tone: "is-payment", icon: "circle-dollar-sign", severity: 45, title };
  }

  if (status.fulfillmentStatus === "FULFILLED") {
    return { label: "Fulfilled", tone: "is-fulfilled", icon: "package-check", severity: 40, title };
  }

  if (hasReview) {
    return { label: "Check eBay", tone: "is-review", icon: "shield-alert", severity: 35, title };
  }

  return null;
}

function getFinancePayload(source = {}) {
  const order = getOrderFromLine(source);
  const candidates = [
    source?.raw_payload?.ebayFinance,
    source?.ebay_finance,
    source?.finance,
    order?.raw_payload?.ebayFinance,
    order?.ebay_finance,
    order?.finance,
  ].filter((entry) => entry && typeof entry === "object");
  return candidates
    .sort((left, right) => getFinancePayloadRank(right) - getFinancePayloadRank(left))[0] || null;
}

const livePendingHolds=new WeakMap(),pendingHoldChecked=new WeakMap();
let nextPendingHoldCheck=0,checkingPendingHolds=false;
function getLineHoldExplanation(line) {
  return livePendingHolds.has(line)?livePendingHolds.get(line):window.OGEbayHoldDetails?.fromLine(line) || null;
}
async function refreshVisiblePendingHolds(){
  const api=window.OGEbayHoldDetails,lines=state.orders;
  const editing=()=>document.hidden||state.busy||document.activeElement?.matches('#orders-list input,#orders-list textarea,#orders-list select')||
    Array.from(document.querySelectorAll('[role="dialog"]:not([hidden]):not(.hidden)')).some(d=>d.getClientRects().length>0);
  if(!api||!lines?.length||checkingPendingHolds||Date.now()<nextPendingHoldCheck||editing())return;
  const ids=[...new Set(lines.filter(isOpenOrderLine).map(l=>getOrderFromLine(l).order_number).filter(Boolean))];
  if(!ids.length)return;
  checkingPendingHolds=true;nextPendingHoldCheck=Date.now()+60000;
  try{
    const evidence={};for(let i=0;i<ids.length;i+=500){
      const {data,error}=await supabase.rpc('pending_ebay_hold_updates',{_orders:ids.slice(i,i+500)});
      if(error)return;Object.assign(evidence,data);
    }
    if(state.orders!==lines||editing())return;
    const signature=m=>m?JSON.stringify([m.memos,m.categories,m.estimates,m.actions,m.codes,m.delivery]):'';
    let changed=false;
    for(const l of lines){
      const id=getOrderFromLine(l).order_number,e=evidence[id];if(!e)continue;
      const current=getLineHoldExplanation(l),at=Date.parse(e.finance?.syncedAt)||0;
      const order=getOrderFromLine(l);
      const latest=Math.max(pendingHoldChecked.get(l)||0,...[current?.financeChecked,order.raw_payload?.ebayFinance?.syncedAt,
        l.raw_payload?.ebayFinance?.syncedAt,order.ebay_finance?.syncedAt,l.ebay_finance?.syncedAt].map(s=>Date.parse(s)||0));
      if(latest>at||!e.finance?.transactions?.length&&!e.payments?.length)continue;
      const next=api.model(id,e);
      if(!next&&current&&!e.finance?.transactions?.some(t=>t.transactionType==='SALE'&&t.bookingEntry==='CREDIT'&&
        (t.orderNumber===id||!t.orderNumber&&e.finance.orderNumber===id&&e.finance.source==='ebay_finances_api')&&
        ['FUNDS_AVAILABLE_FOR_PAYOUT','PAYOUT_INITIATED','PAYOUT','PAID_OUT'].includes(t.transactionStatus)))continue;
      if(signature(next)!==signature(current))changed=true;
      livePendingHolds.set(l,next);
      pendingHoldChecked.set(l,at);
    }
    if(changed)applyOrderFilters();
  }finally{checkingPendingHolds=false;}
}

function filterOrderHoldReasons(lines) {
  const api = window.OGEbayHoldDetails, select = $("pending-hold-reason");
  if (!api || !select) return lines;
  const value = select.value || "all", orders = new Map();
  for (const line of lines) {
    const order = getOrderFromLine(line);
    if (!orders.has(order.order_number)) orders.set(order.order_number, getLineHoldExplanation(line));
  }
  select.innerHTML = api.options([...orders.values()], value);
  select.value = value;
  const dateSelect = $("pending-hold-release-date"), date = dateSelect?.value || "all";
  if (dateSelect) {
    dateSelect.innerHTML = api.dateOptions([...orders.values()].filter(m => api.matches(m, value)), date);
    dateSelect.value = date;
  }
  return lines.filter(line => {
    const info = orders.get(getOrderFromLine(line).order_number);
    return api.matches(info, value) && api.matchesDate(info, date);
  });
}

function renderGroupHoldReasons(lines) {
  const api = window.OGEbayHoldDetails;
  if (!api) return "";
  const held = new Map();
  for (const line of lines) { const info = getLineHoldExplanation(line); if (info) held.set(info.id, info); }
  if (!held.size) return "";
  const counts = Object.entries(api.labels).map(([key, label]) => {
    const n = [...held.values()].filter(m => m.categories.includes(key)).length;
    return n ? `${label}: ${n}` : "";
  }).filter(Boolean).join(" · ");
  return `<p class="eh-group-summary"><strong>${held.size} ${held.size === 1 ? "order" : "orders"} with funds on hold</strong> · ${escapeHtml(counts)}</p>`;
}

function normalizeFinanceStatus(value = "") {
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "";
  if (text.includes("hold")) return "on_hold";
  if (text.includes("process")) return "processing";
  if (text.includes("available")) return "available";
  if (text.includes("payout") || text.includes("paid")) return "paid_out";
  return text;
}

function getFinancePayloadRank(payload = {}) {
  const status = normalizeFinanceStatus(payload?.status || payload?.transactionStatus || payload?.transaction_status);
  const transactions = Array.isArray(payload?.transactions) ? payload.transactions : [];
  const activityKind = getFinanceActivityKind(payload);
  if (activityKind) return 100 + getFinanceStatusRank(status);
  if (payload?.source === "ebay_finances_api" && status === "unknown" && transactions.length === 0) return 1;
  return getFinanceStatusRank(status);
}

function getFinanceActivityKind(payload = {}) {
  const transactions = Array.isArray(payload?.transactions) ? payload.transactions : [];
  const text = [
    payload?.memo,
    ...transactions.flatMap((transaction) => [
      transaction?.transactionType,
      transaction?.transactionId,
      transaction?.memo,
      transaction?.bookingEntry,
    ]),
  ].filter(Boolean).join(" ").toLowerCase();
  if (/(dispute|claim|chargeback|case)/i.test(text)) return "dispute";
  if (/(refund|return)/i.test(text)) return "refund";
  if (/\bdebit\b/i.test(text) && !/\bsale\b/i.test(text)) return "adjustment";
  return "";
}

function getFinanceStatusLabel(status = "") {
  if (status === "on_hold") return "On hold";
  if (status === "paid_out") return "Paid out";
  if (status === "available") return "Available";
  if (status === "processing") return "Processing";
  return "Payout unknown";
}

function getFinanceStatusDescription(status = "") {
  if (status === "on_hold") return "eBay is holding these funds. Treat this as money at risk until the hold, return, or dispute is cleared.";
  if (status === "paid_out") return "eBay has attached this transaction to a payout. This is the closest API signal that the money was paid out.";
  if (status === "available") return "eBay says the funds are available for payout, but they are not tied to a payout ID yet.";
  if (status === "processing") return "eBay is still processing the funds before they become available or paid out.";
  return "No eBay Finances status is saved for this line yet. Run the eBay sync/backfill or check the sync warning.";
}

function getFinanceActivityDescription(activityKind = "", statusLabel = "") {
  if (activityKind === "dispute") return `eBay attached dispute/claim finance activity to this order. ${statusLabel} describes that finance transaction's payout ledger state, not a clean sale payout.`;
  if (activityKind === "refund") return `eBay attached refund activity to this order. ${statusLabel} describes that refund transaction's payout ledger state, not that the original sale is untouched.`;
  if (activityKind === "adjustment") return `eBay attached a debit/adjustment to this order. ${statusLabel} describes that adjustment transaction's payout ledger state.`;
  return "";
}

function getFinanceStatusRank(status = "") {
  if (status === "on_hold") return 50;
  if (status === "processing") return 40;
  if (status === "available") return 30;
  if (status === "paid_out") return 20;
  return 10;
}

function getFinanceHoldDetails(payload = {}) {
  if (!payload || typeof payload !== "object") return null;
  const signals = Array.isArray(payload.holdSignals) ? payload.holdSignals.filter((signal) => signal && typeof signal === "object") : [];
  const amount = [payload.holdAmount, payload.onHoldAmount, ...signals.map((signal) => signal.amount)]
    .map(parseMoney)
    .find((value) => Number.isFinite(value) && value > 0) || 0;
  const amountText = payload.holdAmountText || payload.onHoldAmountText || signals.map((signal) => signal.amountText).find(Boolean) || "";
  const requestIds = [
    ...(Array.isArray(payload.requestIds) ? payload.requestIds : []),
    ...signals.flatMap((signal) => Array.isArray(signal.requestIds) ? signal.requestIds : []),
  ].filter(Boolean);
  const returnIds = [
    ...(Array.isArray(payload.returnIds) ? payload.returnIds : []),
    ...signals.flatMap((signal) => Array.isArray(signal.returnIds) ? signal.returnIds : []),
  ].filter(Boolean);
  const requestDetailsUrl = payload.requestDetailsUrl || signals.map((signal) => signal.requestDetailsUrl).find(Boolean) || "";
  const transactionListUrl = payload.transactionListUrl || signals.map((signal) => signal.transactionListUrl).find(Boolean) || "";
  const hasHold = normalizeFinanceStatus(payload.status || payload.transactionStatus || payload.transaction_status) === "on_hold"
    || signals.length
    || amount > 0
    || /\b(on hold|funds held|held for)\b/i.test([payload.memo, ...signals.map((signal) => signal.memo)].filter(Boolean).join(" "));
  if (!hasHold) return null;
  return {
    amount,
    amountLabel: amount ? formatMoney(amount) : amountText,
    requestIds: [...new Set(requestIds.map(String))],
    returnIds: [...new Set(returnIds.map(String))],
    requestDetailsUrl,
    transactionListUrl,
  };
}

function getFinanceStatusBadge(line = {}) {
  const payload = getFinancePayload(line);
  const status = normalizeFinanceStatus(payload?.status || payload?.transactionStatus || payload?.transaction_status);
  const transactions = Array.isArray(payload?.transactions) ? payload.transactions : [];
  const activityKind = getFinanceActivityKind(payload);
  const holdDetails = getFinanceHoldDetails(payload);
  const checkedWithNoTransactions = payload?.source === "ebay_finances_api"
    && status === "unknown"
    && transactions.length === 0;
  const statusLabel = holdDetails
    ? `On hold${holdDetails.amountLabel ? ` ${holdDetails.amountLabel}` : ""}`
    : payload?.statusLabel || payload?.status_label || getFinanceStatusLabel(status);
  const label = checkedWithNoTransactions
    ? "No payout data"
    : holdDetails
      ? statusLabel
    : activityKind
      ? `${activityKind === "dispute" ? "Dispute" : activityKind === "refund" ? "Refund" : "Adjustment"} / ${statusLabel}`
      : statusLabel;
  const payoutIds = Array.isArray(payload?.payoutIds) ? payload.payoutIds : [payload?.payoutId].filter(Boolean);
  const transactionIds = Array.isArray(payload?.transactionIds) ? payload.transactionIds : [payload?.transactionId].filter(Boolean);
  const activityDescription = getFinanceActivityDescription(activityKind, statusLabel);
  const parts = [
    checkedWithNoTransactions
      ? "Checked eBay Finances: eBay returned no transaction data for this order."
      : activityDescription
        ? activityDescription
      : `${label}: ${getFinanceStatusDescription(status)}`,
    holdDetails?.requestIds?.length ? `Request ${holdDetails.requestIds.slice(0, 2).join(", ")}` : "",
    holdDetails?.returnIds?.length ? `Return ${holdDetails.returnIds.slice(0, 2).join(", ")}` : "",
    holdDetails?.requestDetailsUrl ? "Click to open eBay request details." : holdDetails?.transactionListUrl ? "Click to open eBay on-hold transactions." : "",
    payload?.memo,
    payoutIds.length ? `Payout ${payoutIds.slice(0, 2).join(", ")}` : "",
    transactionIds.length ? `Transaction ${transactionIds.slice(0, 2).join(", ")}` : "",
    payload?.syncedAt ? `Checked ${formatDate(payload.syncedAt)}` : "",
  ].filter(Boolean);
  return {
    label,
    status: holdDetails ? "on_hold" : activityKind || status || "unknown",
    rank: holdDetails ? 150 : activityKind ? 100 + getFinanceStatusRank(status) : getFinanceStatusRank(status),
    title: parts.join(" | ") || "No eBay Finances payout status has been synced for this line yet.",
    url: holdDetails?.requestDetailsUrl || holdDetails?.transactionListUrl || "",
  };
}

function renderFinanceBadgeMarkup(badge, className = "finance-status-pill") {
  if (!badge) return "";
  const attrs = `class="${escapeHtml(className)} is-${escapeHtml(badge.status || "unknown")}" title="${escapeHtml(badge.title || badge.label)}"`;
  return badge.url
    ? `<a ${attrs} href="${escapeHtml(badge.url)}" target="_blank" rel="noopener">${escapeHtml(badge.label)}</a>`
    : `<span ${attrs}>${escapeHtml(badge.label)}</span>`;
}

function getGroupFinanceStatus(lines = []) {
  const badges = lines.map(getFinanceStatusBadge).filter(Boolean);
  if (!badges.length) return null;
  return badges.sort((left, right) => Number(right.rank || 0) - Number(left.rank || 0))[0];
}

function normalizePostOrderIssueType(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text.includes("dispute") || text.includes("case")) return "dispute";
  if (text.includes("return")) return "return_request";
  return text || "";
}

function getLinePostOrderIssue(line) {
  if (!isOpenOrderLine(line)) return null;
  const issue = line?.post_order_issue || null;
  const count = Number(issue?.count || 0);
  if (!issue || count <= 0) return null;
  if ([issue.status,issue.payload?.status,issue.payload?.returnStatus,issue.payload?.returnState].some(status =>
    /(^|_)(closed|cancelled|canceled|resolved|seller_won|seller_lost|dispute_reversed)($|_)/i.test(String(status || "").trim()))) return null;
  return {
    count,
    type: normalizePostOrderIssueType(issue.type),
    label: String(issue.label || "").trim() || "Request",
    status: String(issue.status || "").trim(),
    reason: String(issue.reason || "").trim(),
    latestAt: issue.latest_at || "",
    scope: String(issue.scope || "").trim() || "line",
    url: String(issue.url || issue.payload?.detailsUrl || "").trim(),
    payload: issue.payload || {},
  };
}

function buildPostOrderIssueTitle(issue, fallback = "Open this eBay request before shipping.") {
  const payload = issue?.payload || {};
  const parts = [
    issue?.scope === "order" ? "Post-order request" : "Line-level request",
    payload.ebayReturnId ? `Return ID: ${payload.ebayReturnId}` : "",
    payload.escalationCaseId ? `Case ID: ${payload.escalationCaseId}` : "",
    issue?.status ? `Status: ${issue.status}` : "",
    issue?.reason ? `Reason: ${issue.reason}` : "",
    issue?.latestAt ? `Opened: ${formatDate(issue.latestAt)}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" | ") : fallback;
}

function openLineDisputes(line) {
  if (!isOpenOrderLine(line)) return [];
  const order = getOrderFromLine(line);
  const records = order?.raw_payload?.open_disputes;
  if (Array.isArray(records)) return records;
  // Older queue responses can only identify a dispute linked to this line.
  const issue = getLinePostOrderIssue(line);
  if (issue?.type !== "dispute") return [];
  return [{id:issue.payload.caseId || line.id,order:order.order_number,
    items:issue.scope === "line" && line.item_number ? [line.item_number] : [],
    action:issue.status === "ACTION_NEEDED", url:issue.url}];
}

function disputeScope(d, line) {
  if (!d.order || d.order !== getOrderFromLine(line).order_number) return "buyer";
  if (line.id && d.lines?.length) return d.lines.includes(line.id) ? "item" : "other-item";
  if (!d.items?.length) return "order";
  return d.items.includes(String(line.item_number)) ? "item" : "other-item";
}

function updateDisputeJump(button, list) {
  if (!button || !list) return;
  const alerts = [...list.querySelectorAll(".open-dispute")];
  button.hidden = !alerts.length;
  button.onclick = null;
  if (!alerts.length) return;
  const buyers = new Set(alerts.map(a => a.closest("[data-buyer-key]")?.dataset.buyerKey ||
    a.closest(".payment-order")?.querySelector(".payment-buyer strong")?.textContent.trim().toLowerCase()));
  let index = 0;
  button.textContent = buyers.size === 1 ? "Open dispute · Jump to buyer ↓" : `${buyers.size} buyers with open disputes · Jump to first ↓`;
  button.onclick = () => {
    const target = alerts[index];
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"center"});
    index = (index+1) % alerts.length;
    if (alerts.length > 1) button.textContent = `Jump to next alert (${index+1} of ${alerts.length}) ↓`;
  };
}

function renderOpenDisputes(lines) {
  const cases = new Map();
  for (const line of lines) for (const d of openLineDisputes(line)) cases.set(d.id,d);
  if (!cases.size) return "";
  const warnings = [...cases.values()].sort((a,b) => Number(b.action) - Number(a.action));
  return warnings.map(d => {
    const affected = lines.filter(line => disputeScope(d,line) === "item");
    const sameOrder = lines.some(line => disputeScope(d,line) !== "buyer");
    const context = !d.order ? "This buyer has an open dispute"
      : !sameOrder ? `Another order · ${d.order}`
      : !affected.length && lines.some(line => disputeScope(d,line) === "other-item") ? `Another item on order ${d.order}`
      : `Order ${d.order}`;
    const items = affected.map(l => [l.item_title,l.item_number].filter(Boolean).join(" · ")).join(" / ");
    const due = d.action && Number.isFinite(Date.parse(d.due))
      ? new Date(d.due).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/New_York",timeZoneName:"short"}) : "";
    const link = d.canView && /^[a-f0-9-]{36}$/i.test(d.id) ? `ebay-returns.html?caseId=${encodeURIComponent(d.id)}`
      : /^https:\/\/(?:[\w-]+\.)*ebay\.com\//i.test(d.url || "") ? d.url : "";
    return `<aside class="open-dispute" tabindex="-1" aria-label="Open dispute">
      <div class="open-dispute-copy">
        <div class="open-dispute-title"><span aria-hidden="true">!</span>
          <strong>${d.payment ? "Open payment dispute" : "Open eBay dispute"}</strong>
          ${d.action ? `<b>Response needed</b>` : ""}</div>
        <span>${escapeHtml(context)}${items ? ` · ${escapeHtml(items)}` : ""}</span>
        ${due ? `<span class="open-dispute-due">Response due ${escapeHtml(due)}</span>` : ""}
      </div>
      ${link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">View dispute ↗</a>` : ""}
    </aside>`;
  }).join("");
}

function getPostOrderIssueBadge(line) {
  const issue = getLinePostOrderIssue(line);
  if (!issue || issue.type === "dispute") return null;
  const label = issue.scope === "order" ? "Order request" : "Line request";
  return {
    label: issue.count > 1 ? `${label} x${issue.count}` : label,
    tone: "is-request",
    icon: "undo-2",
    severity: 75,
    title: buildPostOrderIssueTitle(issue),
    url: issue.url,
    issue,
  };
}

function renderIssueBadgeMarkup(badge, className) {
  if (!badge) return "";
  const tag = badge.url ? "a" : "span";
  const href = badge.url ? ` href="${escapeHtml(badge.url)}" target="_blank" rel="noopener"` : "";
  return `
    <${tag} class="${escapeHtml(className)} ${escapeHtml(badge.tone)}" title="${escapeHtml(badge.title)}"${href}>
      <i data-lucide="${escapeHtml(badge.icon)}"></i>
      ${escapeHtml(badge.label)}
    </${tag}>
  `;
}

function getGroupEbayApiStatus(lines = []) {
  return lines
    .map(getEbayApiStatusBadge)
    .filter(Boolean)
    .sort((a, b) => b.severity - a.severity)[0] || null;
}

function getGroupPostOrderIssueStatus(lines = []) {
  const badges = lines
    .map(getPostOrderIssueBadge)
    .filter(Boolean)
    .sort((a, b) => b.severity - a.severity);
  if (!badges.length) return null;
  const affectedLineCount = badges.length;
  const totalIssueCount = badges.reduce((sum, badge) => sum + Number(badge.issue?.count || 1), 0);
  const top = badges[0];
  const labelBase = "Requests";
  return {
    ...top,
    label: totalIssueCount > 1 ? `${labelBase} x${totalIssueCount}` : labelBase,
    severity: 80,
    title: `${affectedLineCount.toLocaleString()} affected line${affectedLineCount === 1 ? "" : "s"} in this buyer group. ${top.title}`,
  };
}

function getRemainingLineQuantity(line) {
  return Math.max(0, Number(line?.quantity || 0) - Number(line?.fulfilled_quantity || 0));
}

function getBuyerKey(line) {
  const username = String(line?.order?.buyer_username || "").trim().toLowerCase();
  return username || `order:${line?.order?.order_number || line?.order_id || "unknown"}`;
}

function getBuyerLabel(line) {
  return String(line?.order?.buyer_username || "").trim() || "No buyer username";
}

function getOrderCustomerName(order = {}) {
  const candidates = [
    order?.buyer_name,
    order?.raw_payload?.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo?.fullName,
    order?.raw_payload?.buyer?.buyerRegistrationAddress?.fullName,
    order?.raw_payload?.buyer_name,
  ];
  return String(candidates.find((value) => String(value || "").trim()) || "").trim();
}

function getLineCustomerName(line) {
  return getOrderCustomerName(line?.order || getOrderFromLine(line));
}

function getLineSourceLabel(line = {}) {
  const source = String(line.raw_payload?.source || "").toLowerCase();
  if (source.includes("api")) return "eBay API";
  if (source.includes("report") || source.includes("csv")) return "Report";
  return "eBay";
}

function getGroupCustomerSummary(group = {}) {
  const names = [...(group.customerNames || [])].filter(Boolean);
  if (!names.length) return "";
  if (names.length === 1) return names[0];
  return `${names[0]} + ${names.length - 1} more`;
}

async function copyTextToClipboard(value, label = "Value") {
  const text = String(value || "").trim();
  if (!text) {
    setStatus(`No ${label.toLowerCase()} available to copy.`, "error");
    return false;
  }

  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-1000px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      if (!copied) throw new Error("Browser clipboard fallback failed.");
    }

    setStatus(`${label} ${text} copied to clipboard.`, "success");
    return true;
  } catch (error) {
    console.error("Clipboard copy failed:", error);
    setStatus(`Could not copy ${label.toLowerCase()}.`, "error");
    return false;
  }
}

function removeOrderNumberActionMenu() {
  document.querySelectorAll(".order-number-action-menu").forEach((menu) => menu.remove());
}

function openEbayOrderDetailsPage(orderNumber = "") {
  const url = buildEbayOrderDetailsUrl(orderNumber);
  if (!url) {
    setStatus("No eBay order number available to open.", "error");
    return false;
  }
  window.open(url, "_blank", "noopener");
  setStatus(`Opening eBay order ${orderNumber}.`, "success");
  return true;
}

function positionOrderNumberActionMenu(menu, anchor) {
  const rect = anchor.getBoundingClientRect();
  const margin = 10;
  const menuRect = menu.getBoundingClientRect();
  let left = rect.left;
  let top = rect.bottom + 8;

  if (left + menuRect.width > window.innerWidth - margin) {
    left = window.innerWidth - menuRect.width - margin;
  }
  if (left < margin) left = margin;
  if (top + menuRect.height > window.innerHeight - margin) {
    top = rect.top - menuRect.height - 8;
  }
  if (top < margin) top = margin;

  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

function showOrderNumberActionMenu(anchor, orderNumber = "") {
  const cleanNumber = normalizeEbayOrderNumber(orderNumber);
  if (!anchor || !cleanNumber) return;

  const existing = document.querySelector(".order-number-action-menu");
  if (existing?.dataset.orderNumber === cleanNumber && existing.dataset.anchorId === anchor.dataset.orderActionAnchorId) {
    removeOrderNumberActionMenu();
    return;
  }

  removeOrderNumberActionMenu();
  if (!anchor.dataset.orderActionAnchorId) {
    anchor.dataset.orderActionAnchorId = `order-action-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  const menu = document.createElement("div");
  menu.className = "order-number-action-menu";
  menu.dataset.orderNumber = cleanNumber;
  menu.dataset.anchorId = anchor.dataset.orderActionAnchorId;
  menu.innerHTML = `
    <div class="order-number-action-menu-title">
      <span>eBay Order</span>
      <strong>${escapeHtml(cleanNumber)}</strong>
    </div>
    <button type="button" data-order-action-copy>
      <i data-lucide="copy"></i>
      Copy number
    </button>
    <button type="button" data-order-action-open>
      <i data-lucide="external-link"></i>
      Open in eBay
    </button>
  `;

  document.body.appendChild(menu);
  window.lucide?.createIcons?.();
  positionOrderNumberActionMenu(menu, anchor);

  const closeSoon = () => window.setTimeout(removeOrderNumberActionMenu, 80);
  menu.querySelector("[data-order-action-copy]")?.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await copyTextToClipboard(cleanNumber, "Order number");
    closeSoon();
  });
  menu.querySelector("[data-order-action-open]")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openEbayOrderDetailsPage(cleanNumber);
    closeSoon();
  });
}

function handleOrderNumberActionClick(event) {
  const button = event.currentTarget;
  event.preventDefault();
  event.stopPropagation();
  showOrderNumberActionMenu(button, button.dataset.orderNumber || button.dataset.copyOrderNumber || "");
}

document.addEventListener("click", (event) => {
  if (event.target.closest(".order-number-action-menu,[data-order-number-action]")) return;
  removeOrderNumberActionMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") removeOrderNumberActionMenu();
});

window.addEventListener("resize", removeOrderNumberActionMenu);

function getCheckoutStoreStorageKey() {
  return `og-pending-orders-checkout-store:${state.user?.id || "anonymous"}`;
}

function readSavedCheckoutStoreId() {
  try {
    return localStorage.getItem(getCheckoutStoreStorageKey()) || "";
  } catch (error) {
    console.warn("Could not read saved checkout store:", error);
    return "";
  }
}

function saveCheckoutStoreId(storeId) {
  try {
    if (storeId) localStorage.setItem(getCheckoutStoreStorageKey(), storeId);
    else localStorage.removeItem(getCheckoutStoreStorageKey());
  } catch (error) {
    console.warn("Could not save checkout store:", error);
  }
}

function getCheckoutStore() {
  return state.stores.find((store) => store.id === state.checkoutStoreId) || null;
}

function getCheckoutStoreName(storeId = state.checkoutStoreId) {
  return state.stores.find((store) => store.id === storeId)?.name || "";
}

function requireCheckoutStore() {
  if (state.checkoutStoreId) return true;
  setStatus("Select the checkout store before scanning items.", "error");
  window.PendingOrdersMobile?.openTools();
  $("checkout-store-select")?.focus();
  return false;
}

async function loadCurrentWorker() {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData?.session) {
    window.location.href = "index.html";
    return false;
  }

  state.user = sessionData.session.user;
  const { data: employee, error } = await supabase
    .from("employees")
    .select("id, user_id, email, display_name, role, active")
    .eq("user_id", state.user.id)
    .maybeSingle();

  if (error || !employee || employee.active === false) {
    window.location.href = "index.html";
    return false;
  }

  state.employee = employee;
  return true;
}

function getSellerLabel(seller = {}) {
  return seller.display_name || seller.email || "Unnamed seller";
}

async function loadPackingSellerDirectory() {
  let data = [];
  let error = null;

  const rpcResult = await supabase.rpc("get_live_sale_seller_directory");
  if (rpcResult.error) {
    const fallback = await supabase
      .from("employees")
      .select("id, display_name, email, role, active")
      .eq("active", true)
      .in("role", ["seller", "employee", "manager", "admin"])
      .order("display_name", { ascending: true });
    data = fallback.data || [];
    error = fallback.error;
  } else {
    data = rpcResult.data || [];
  }

  if (error) {
    console.warn("Could not load packing seller directory:", error);
    data = [];
  }

  const byId = new Map();
  [...data, state.employee].filter(Boolean).forEach((seller) => {
    if (!seller.id) return;
    byId.set(String(seller.id), {
      id: seller.id,
      display_name: seller.display_name || seller.email || "Unnamed seller",
      email: seller.email || "",
      role: seller.role || "",
      active: seller.active !== false,
    });
  });

  state.sellers = [...byId.values()]
    .filter((seller) => seller.active !== false)
    .sort((a, b) => getSellerLabel(a).localeCompare(getSellerLabel(b)));

  renderFulfillmentSellerSelect();
  return state.sellers;
}

function canImportOrders() {
  return Boolean(state.employee && state.employee.active !== false);
}

function isRealAdminUser() {
  return String(state.employee?.role || "").toLowerCase() === "admin";
}

function isAdminUser() {
  return isRealAdminUser() || (PENDING_ORDERS_FULL_ACCESS_FOR_ACTIVE_STAFF && canImportOrders());
}

function setupImportVisibility() {
  const panel = $("order-import-panel");
  if (panel) panel.classList.toggle("hidden", !canImportOrders());
  $("admin-order-actions-panel")?.classList.toggle("hidden", !isAdminUser());
  document.querySelectorAll(".admin-money-field").forEach((field) => {
    field.classList.toggle("hidden", !isAdminUser());
  });
  setupOrderSortOptions();
  renderAdminOrderActions();
}

function setupOrderSortOptions() {
  const select = $("order-sort");
  if (!select) return;

  const current = select.value || state.orderSort || "created_asc";
  const options = [
    ["created_asc", "Sale date oldest first"],
    ["created_desc", "Sale date newest first"],
    ["price_desc", "Item price high to low"],
    ["price_asc", "Item price low to high"],
    ["urgency_asc", "Urgency highest first"],
    ["urgency_desc", "Urgency lowest first"],
    ["due_asc", "Due date soonest"],
    ["due_desc", "Due date latest"],
    ["total_desc", "Order total high to low"],
    ["total_asc", "Order total low to high"],
    ["buyer_asc", "Username A to Z"],
    ["buyer_desc", "Username Z to A"],
    ["refund_history", "Group by refund history"],
  ];

  select.innerHTML = options
    .map(([value, label]) => `<option value="${value}">${label}</option>`)
    .join("");

  state.orderSort = options.some(([value]) => value === current) ? current : "created_asc";
  select.value = state.orderSort;
}

async function loadCheckoutStores() {
  const select = $("checkout-store-select");
  if (select) select.disabled = true;

  const { data, error } = await supabase
    .from("store_locations")
    .select("id, name, active")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) {
    console.error("Failed to load checkout stores:", error);
    state.stores = [];
    setStatus("Could not load checkout stores.", "error");
    if (select) select.disabled = false;
    return;
  }

  state.stores = data || [];
  const savedStoreId = readSavedCheckoutStoreId();
  const savedStore = state.stores.find((store) => store.id === savedStoreId);
  state.checkoutStoreId = savedStore?.id || (state.stores.length === 1 ? state.stores[0].id : "");
  if (state.checkoutStoreId) saveCheckoutStoreId(state.checkoutStoreId);
  renderCheckoutStoreSelect();
}

function renderCheckoutStoreSelect() {
  const select = $("checkout-store-select");
  if (!select) return;

  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select checkout store";
  select.appendChild(placeholder);

  state.stores.forEach((store) => {
    const option = document.createElement("option");
    option.value = store.id;
    option.textContent = store.name || "Unnamed store";
    select.appendChild(option);
  });

  select.value = state.checkoutStoreId || "";
  select.disabled = false;
  updateCheckoutStoreGate();
}

function updateCheckoutStoreGate() {
  const hasStore = Boolean(state.checkoutStoreId);
  const blocked = Boolean(state.selectedLine && getLineFulfillmentBlock(state.selectedLine));
  $("item-scan")?.toggleAttribute("disabled", !hasStore);
  $("find-item")?.toggleAttribute("disabled", !hasStore);
  // Reading and linking a bag does not require selecting an inventory checkout store.
  $("global-live-lot-scan")?.removeAttribute("disabled");
  $("global-find-live-lot")?.removeAttribute("disabled");
  $("location-scan")?.toggleAttribute("disabled", !hasStore);
  $("find-location")?.toggleAttribute("disabled", !hasStore);
  $("stage-current-line")?.toggleAttribute("disabled", !hasStore || blocked);
  $("stage-without-inventory")?.toggleAttribute("disabled", !hasStore || blocked);
  $("fulfill-order")?.toggleAttribute("disabled", !hasStore || blocked);
  renderPiecePanel();
}

async function handleCheckoutStoreChange() {
  if (state.busy) { $("checkout-store-select").value = state.checkoutStoreId; return; }
  invalidateInventoryLookup();
  const nextStoreId = $("checkout-store-select")?.value || "";
  state.checkoutStoreId = nextStoreId;
  saveCheckoutStoreId(nextStoreId);
  clearQuantityAutoStage();
  clearItemSearchTimer();
  clearLocationSearchTimer();
  state.selectedItem = null;
  state.selectedStockRow = null;
  state.stockRows = [];
  clearLiveLotSelection({ render: true });
  if (state.stagedFulfillments.size) state.stagedFulfillments.clear();
  renderBuyerBundlePanel();
  renderSelectionSummary();
  renderItemResults([]);
  renderLocationResults([]);
  if ($("item-scan")) $("item-scan").value = "";
  if ($("location-scan")) $("location-scan").value = "";
  updateCheckoutStoreGate();

  if (!nextStoreId) {
    setStatus("Select the checkout store before scanning items.", "error");
    return;
  }

  setStatus(`Checkout store set to ${getCheckoutStoreName(nextStoreId)}. Select an order and scan item barcodes. A bag label is optional.`, "info");
  if (!isMobilePendingOrderLayout()) setTimeout(() => (state.selectedLine ? $("item-scan") : $("order-search"))?.focus(), 80);
}

function setupDashboardShell() {
  const greeting = $("pending-greeting");
  if (greeting) {
    const name = state.employee?.display_name ? `, ${state.employee.display_name}` : "";
    greeting.textContent = `Pending eBay Orders${name}`;
  }

  document.querySelectorAll(".nav-link").forEach((link) => {
    const href = (link.getAttribute("href") || "").split("/").pop();
    link.classList.toggle("active", href === "pending-orders.html");
  });

  document.querySelectorAll(".mobile-nav-links a").forEach((link) => {
    const href = (link.getAttribute("href") || "").split("/").pop();
    link.classList.toggle("active", href === "pending-orders.html");
  });

  $("menu-toggle")?.addEventListener("click", () => {
    $("mobile-menu")?.classList.toggle("show");
  });

  const signOut = async (event) => {
    event.preventDefault();
    await Promise.race([window.OGPendingBatches?.release(), new Promise(resolve => setTimeout(resolve, 1000))]);
    await supabase.auth.signOut();
    window.location.href = "index.html";
  };

  $("logout")?.addEventListener("click", signOut);
  $("logout-mobile")?.addEventListener("click", signOut);
}

function normalizeLine(line) {
  const order = getOrderFromLine(line);
  const labelSearchText = getLabelMetadataSearchText(line.label_metadata, order.label_metadata);
  const videoReceiptUrl = getOrderVideoReceiptUrl({ ...line, order });
  const orderCreatedAt = getOrderCreatedAt({ ...line, order });
  const postOrderIssue = getLinePostOrderIssue(line);
  const postOrderIssueText = postOrderIssue ? [
    postOrderIssue.label,
    postOrderIssue.status,
    postOrderIssue.reason,
    postOrderIssue.payload?.ebayReturnId,
    postOrderIssue.payload?.escalationCaseId,
  ].filter(Boolean).join(" ") : "";
  const ebayApiStatusText = [
    line.ebay_api_status?.payment_status,
    line.ebay_api_status?.fulfillment_status,
    line.ebay_api_status?.cancel_status,
    line.ebay_api_status?.review_reason,
    line.ebay_api_status?.review_message,
    order.ebay_api_status?.payment_status,
    order.ebay_api_status?.fulfillment_status,
    order.ebay_api_status?.cancel_status,
    order.ebay_api_status?.review_reason,
    order.ebay_api_status?.review_message,
    getCancellationPageCase({ ...line, order })?.cancelStatus,
    getCancellationPageCase({ ...line, order })?.cancellationStatus,
    getCancellationPageCase({ ...line, order })?.cancelReason,
    getCancellationPageCase({ ...line, order })?.cancellationReason,
    getCancellationPageCase({ ...line, order })?.cancellationId,
    getCancellationPageCase({ ...line, order })?.cancelId,
  ].filter(Boolean).join(" ");
  return {
    ...line,
    order,
    orderCreatedAt,
    videoReceiptUrl,
    searchText: [
      order.order_number,
      order.sales_record_number,
      order.buyer_username,
      order.buyer_name,
      formatOrderCreatedDate({...line, order}),
      line.item_number,
      line.transaction_id,
      line.item_title,
      line.custom_label,
      videoReceiptUrl,
      labelSearchText,
      window.OGPendingShipments?.search({...line, order}) || "",
      ebayApiStatusText,
      postOrderIssueText,
    ].filter(Boolean).join(" ").toLowerCase(),
  };
}

function flattenLabelMetadataValues(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap(flattenLabelMetadataValues);
  if (typeof value === "object") return Object.values(value).flatMap(flattenLabelMetadataValues);
  return [String(value)];
}

function getLabelMetadataSearchText(...metadataObjects) {
  const keys = [
    "trackingNumber",
    "trackingNumbers",
    "shippingBarcodeNumber",
    "shippingBarcodeNumbers",
    "shipmentId",
    "shipmentIds",
    "labelId",
    "labelIds",
    "videoReceiptUrl",
    "videoReceiptUrls",
    "lookupKeys",
    "labelRows",
  ];
  return metadataObjects.flatMap((metadata) => {
    if (!metadata || typeof metadata !== "object") return [];
    return keys.flatMap((key) => flattenLabelMetadataValues(metadata[key]));
  }).filter(Boolean).join(" ");
}

function normalizeLabelMetadata(metadata = {}, additions = {}) {
  const trackingNumbers = [...new Set([
    metadata.trackingNumber,
    metadata.shippingBarcodeNumber,
    ...(Array.isArray(metadata.trackingNumbers) ? metadata.trackingNumbers : []),
    ...(Array.isArray(metadata.shippingBarcodeNumbers) ? metadata.shippingBarcodeNumbers : []),
    ...(Array.isArray(metadata.labelRows) ? metadata.labelRows.flatMap((row) => row?.trackingNumbers || row?.shippingBarcodeNumbers || []) : []),
  ].filter(Boolean).map(String))];
  const shipmentIds = [...new Set([
    metadata.shipmentId,
    ...(Array.isArray(metadata.shipmentIds) ? metadata.shipmentIds : []),
  ].filter(Boolean).map(String))];
  const orderIds = [...new Set([
    ...(Array.isArray(metadata.orderIds) ? metadata.orderIds : []),
    ...(Array.isArray(metadata.orderNumbers) ? metadata.orderNumbers : []),
    ...(Array.isArray(additions.orderNumbers) ? additions.orderNumbers : []),
  ].map(normalizeEbayOrderNumber).filter(Boolean))];

  return {
    ...metadata,
    trackingNumber: trackingNumbers[0] || "",
    trackingNumbers,
    shippingBarcodeNumber: trackingNumbers[0] || "",
    shippingBarcodeNumbers: trackingNumbers,
    shipmentId: shipmentIds[0] || metadata.shipmentId || "",
    shipmentIds,
    lookupKeys: [...new Set([
      metadata.orderId,
      metadata.orderNumber,
      ...orderIds,
      metadata.labelId,
      ...shipmentIds,
      ...trackingNumbers,
      ...(Array.isArray(metadata.lookupKeys) ? metadata.lookupKeys : []),
    ].filter(Boolean).map(String))],
  };
}

function getLabelTrackingDisplay(metadata = {}) {
  return [...new Set([
    metadata.trackingNumber,
    metadata.shippingBarcodeNumber,
    ...(Array.isArray(metadata.trackingNumbers) ? metadata.trackingNumbers : []),
    ...(Array.isArray(metadata.shippingBarcodeNumbers) ? metadata.shippingBarcodeNumbers : []),
    ...(Array.isArray(metadata.labelRows) ? metadata.labelRows.flatMap((row) => row?.trackingNumbers || row?.shippingBarcodeNumbers || []) : []),
  ].filter(Boolean).map(String))].join(", ");
}

function getMetadataVideoReceiptUrl(metadata = {}) {
  return getMetadataVideoReceiptUrls(metadata)[0] || "";
}

function getMetadataVideoReceiptUrls(metadata = {}) {
  if (!metadata || typeof metadata !== "object") return [];
  const detail = metadata.returnDetails && typeof metadata.returnDetails === "object" ? metadata.returnDetails : {};
  return [
    metadata.videoReceiptUrl,
    metadata.videoReceiptURL,
    ...(Array.isArray(metadata.videoReceiptUrls) ? metadata.videoReceiptUrls : []),
    detail.videoReceiptUrl,
    detail.videoReceiptURL,
    ...(Array.isArray(detail.videoReceiptUrls) ? detail.videoReceiptUrls : []),
  ].filter(Boolean).map((url) => String(url || "").trim()).filter(Boolean);
}

function normalizeVideoReceiptUrlForLine(url = "", line = {}) {
  const cleanUrl = String(url || "").trim().replace(/&amp;/g, "&");
  if (!cleanUrl) return "";
  let parsed;
  try {
    parsed = new URL(cleanUrl);
  } catch (_) {
    return "";
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port
    || !/(^|\.)ebay\.com$/i.test(parsed.hostname) || !/^\/ebaylive\/events\/[^/]+(?:\/stream)?\/?$/i.test(parsed.pathname)) return "";

  const itemNumber = String(line.item_number || line.itemNumber || "").trim();
  if (!itemNumber) return parsed.toString();

  const selectedItemId = String(parsed.searchParams.get("selectedItemId") || "").trim();
  const itemIds = String(parsed.searchParams.get("itemIds") || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (selectedItemId === itemNumber) return parsed.toString();
  if (itemIds.includes(itemNumber)) {
    parsed.searchParams.set("selectedItemId", itemNumber);
    if (!parsed.searchParams.get("playback")) parsed.searchParams.set("playback", "true");
    return parsed.toString();
  }
  return "";
}

function getOrderVideoReceiptUrl(line = {}) {
  const order = line.order || {};
  return [
    ...getMetadataVideoReceiptUrls(line.raw_payload),
    ...getMetadataVideoReceiptUrls(line.label_metadata),
    ...getMetadataVideoReceiptUrls(order.label_metadata),
    state.orderVideoReceipts.get(line.order_id),
    state.orderVideoReceipts.get(order.id),
    state.orderVideoReceipts.get(order.order_number),
    line.videoReceiptUrl,
  ].map((url) => normalizeVideoReceiptUrlForLine(url, line)).find(Boolean) || "";
}

// A screenshot can carry the original item link even when the shipping label
// doesn't. Read the current attachments at click time so removal is respected.
function capturedReceiptUrl(line) {
  if (!line.id || !line.item_number) return "";
  for (const photo of getVideoReceiptEvidencePhotosForLine(line)) {
    if (photo.metadata?.orderLineId && photo.metadata.orderLineId !== line.id) continue;
    if (photo.receiptOrderId && photo.receiptOrderId !== line.order_id) continue;
    const url = [...getMetadataVideoReceiptUrls(photo.metadata), photo.source_path]
      .map(value => normalizeVideoReceiptUrlForLine(value,line)).find(Boolean);
    if (url) return url;
  }
  return "";
}

// Batch by final line ID or Trading reference. Never use a buyer's other
// receipt URL, which can include different selected items or tracking fields.
async function loadReceiptShows(client, rows, unpaid = false) {
  const targets = new Map(rows.filter(row => /^\d{6,20}$/.test(row.item_number))
    .map(row => [unpaid ? row.ref : row.id,row]).filter(([key]) => key));
  const keys = [...targets.keys()];
  for (let i = 0; i < keys.length; i += 500) {
    const batch = keys.slice(i,i+500);
    try {
      const {data,error} = await client.rpc("pending_receipt_shows", {
        _line_ids:unpaid ? [] : batch, _refs:unpaid ? batch : []
      });
      if (error || !Array.isArray(data)) throw Error("Receipt lookup unavailable");
      for (const match of data) {
        const row = targets.get(match.ref);
        if (!row || row.item_number !== match.item_number || !/^[\w-]+$/.test(match.event_id || "")
          || !["time","listing"].includes(match.basis)) continue;
        row.receiptShow = match;
      }
    } catch {
      console.warn("Show lookup unavailable. Original video receipt options are still available.");
    }
  }
}

function itemReplay(row, savedUrl) {
  const show = row.receiptShow;
  if (savedUrl || !show || show.item_number !== row.item_number) return {url:savedUrl || "", byTime:false};
  const byTime = show.basis === "time";
  const url = `https://www.ebay.com/ebaylive/events/${show.event_id}/stream?playback=true&selectedItemId=${row.item_number}&itemIds=${row.item_number}`;
  return {url:url + (byTime ? "#og-time-match" : ""), byTime};
}

function replayHint(replay) {
  return replay.byTime ? '<span class="receipt-match-hint">Matched by sale time. Check the item and winner.</span>' : "";
}

function rememberOrderVideoReceipt(order = {}, url = "") {
  const cleanUrl = String(url || "").trim();
  if (!cleanUrl) return;
  if (order.id) state.orderVideoReceipts.set(order.id, cleanUrl);
  if (order.order_id) state.orderVideoReceipts.set(order.order_id, cleanUrl);
  if (order.order_number) state.orderVideoReceipts.set(order.order_number, cleanUrl);
}

function buildEbayOrderDetailsUrl(orderNumber = "") {
  const cleanNumber = String(orderNumber || "").trim();
  if (!cleanNumber) return "";
  const url = new URL("https://www.ebay.com/mesh/ord/details");
  url.searchParams.set("orderid", cleanNumber);
  return url.toString();
}

function getOrderVideoReceiptLink(line = {}) {
  const order = line.order || {};
  const replay = itemReplay(line, getOrderVideoReceiptUrl(line) || capturedReceiptUrl(line));
  return {
    ...replay,
    orderId: line.order_id || order.id || "",
    onUploadScreenshot: line.id ? () => openManualVideoReceiptModal(line.id, { mode: "screenshot" }) : null,
    orderNumber: order.order_number || "",
    orderDetailsUrl: buildEbayOrderDetailsUrl(order.order_number),
    itemNumber: line.item_number || "",
    transactionId: line.transaction_id || "",
    itemTitle: line.item_title || "",
    itemUrl: line.item_number ? `https://www.ebay.com/itm/${encodeURIComponent(line.item_number)}` : "",
    direct: Boolean(replay.url),
    title: replay.byTime ? "Likely show based on nearby sales. Verify the item and winner on eBay."
      : replay.url ? "Open this item's eBay Live video receipt"
      : "View receipt options and open the order on eBay",
  };
}

function openVideoReceiptLink(event, receiptLink = {}) {
  return window.OGVideoReceipts.open(event, receiptLink);
}

function bindReceiptScreenshotButtons(root) {
  root.querySelectorAll("[data-upload-receipt-screenshot]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openManualVideoReceiptModal(button.dataset.uploadReceiptScreenshot, { mode: "screenshot" });
    });
  });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (quoted) {
      if (char === '"' && next === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
      continue;
    }

    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else if (char !== "\r") {
      value += char;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  return rows;
}

function rowsFromEbayCsv(text) {
  const parsed = parseCsv(String(text || "").replace(/^\uFEFF/, ""));
  const headerIndex = parsed.findIndex((row) =>
    row.some((cell) => normalizeCsvHeader(cell) === "ordernumber")
    && row.some((cell) => normalizeCsvHeader(cell) === "itemtitle")
  );

  if (headerIndex < 0) {
    throw new Error("Could not find the eBay orders header row. Make sure this is the Orders Report CSV.");
  }

  const headers = parsed[headerIndex].map((cell) => String(cell || "").trim());
  return parsed.slice(headerIndex + 1).map((row) => {
    const record = {};
    headers.forEach((header, index) => {
      if (header) record[header] = row[index] ?? "";
    });
    return record;
  });
}

function normalizeCsvHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function csvCell(row, ...names) {
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== null && String(row[name]).trim() !== "") {
      return String(row[name]).trim();
    }
  }
  const entries = Object.entries(row || {});
  for (const name of names) {
    const normalizedName = normalizeCsvHeader(name);
    const match = entries.find(([header, value]) =>
      normalizeCsvHeader(header) === normalizedName
      && value !== undefined
      && value !== null
      && String(value).trim() !== ""
    );
    if (match) return String(match[1]).trim();
  }
  return "";
}

function parseEbayDate(value) {
  const text = String(value || "").trim();
  if (!text) return null;

  const match = text.match(/^([A-Za-z]{3})-(\d{1,2})-(\d{2,4})$/);
  const isoDay = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const slashDay = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match || isoDay || slashDay) {
    const months = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
    };
    const month = match ? months[match[1].toLowerCase()] : Number(isoDay ? isoDay[2] : slashDay[1]) - 1;
    const day = Number(match ? match[2] : isoDay ? isoDay[3] : slashDay[2]);
    const rawYear = Number(match ? match[3] : isoDay ? isoDay[1] : slashDay[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (month !== undefined && day > 0) {
      const date = new Date(Date.UTC(year, month, day, 12, 0, 0));
      return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date.toISOString() : null;
    }
    return null;
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toNumber(value) {
  return Number(parseMoney(value).toFixed(2));
}

function estimateEbayPayoutFromRow(row) {
  const explicit = toNumber(csvCell(row, "Payout Amount", "Net Amount"));
  if (explicit > 0) return explicit;

  const total = toNumber(csvCell(row, "Total Price"));
  const ebayTax = toNumber(csvCell(row, "eBay Collected Tax"));
  const sellerTax = toNumber(csvCell(row, "Seller Collected Tax"));
  const ebayCharges = toNumber(csvCell(row, "eBay Collected Charges"));
  const estimate = total - ebayTax - sellerTax - ebayCharges;
  return Number(Math.max(0, estimate).toFixed(2));
}

function buildOrderImportPayload(rows) {
  const grouped = new Map();

  rows.forEach((row) => {
    const orderNumber = csvCell(row, "Order Number");
    const itemTitle = csvCell(row, "Item Title");
    if (!orderNumber || !itemTitle) return;

    if (!grouped.has(orderNumber)) {
      grouped.set(orderNumber, {
        source: row,
        lines: [],
        orderNumber,
      });
    }
    grouped.get(orderNumber).lines.push(row);
  });

  const orders = [...grouped.values()].map((group) => {
    const first = group.source;
    const orderTotals = group.lines.reduce((totals, line) => {
      totals.shipping += toNumber(csvCell(line, "Shipping And Handling"));
      totals.sellerTax += toNumber(csvCell(line, "Seller Collected Tax"));
      totals.ebayTax += toNumber(csvCell(line, "eBay Collected Tax"));
      totals.ebayCharges += toNumber(csvCell(line, "eBay Collected Charges"));
      totals.total += toNumber(csvCell(line, "Total Price"));
      totals.payout += estimateEbayPayoutFromRow(line);
      return totals;
    }, { shipping: 0, sellerTax: 0, ebayTax: 0, ebayCharges: 0, total: 0, payout: 0 });

    return {
      order: {
        order_number: group.orderNumber,
        sales_record_number: csvCell(first, "Sales Record Number"),
        buyer_username: csvCell(first, "Buyer Username"),
        buyer_name: csvCell(first, "Buyer Name"),
        buyer_email: csvCell(first, "Buyer Email"),
        item_location: csvCell(first, "Item Location"),
        item_zip_code: csvCell(first, "Item Zip Code"),
        item_country: csvCell(first, "Item Country"),
        payment_method: csvCell(first, "Payment Method"),
        sale_date: parseEbayDate(csvCell(first, "Sale Date")),
        paid_on_date: parseEbayDate(csvCell(first, "Paid On Date")),
        ship_by_date: parseEbayDate(csvCell(first, "Ship By Date")),
        shipped_on_date: parseEbayDate(csvCell(first, "Shipped On Date")),
        tracking_number: csvCell(first, "Tracking Number"),
        shipping_service: csvCell(first, "Shipping Service"),
        shipping_and_handling: orderTotals.shipping,
        seller_collected_tax: orderTotals.sellerTax,
        ebay_collected_tax: orderTotals.ebayTax,
        ebay_collected_charges: orderTotals.ebayCharges,
        total_price: orderTotals.total,
        net_payout: orderTotals.payout || null,
        status: "pending",
        imported_by: state.user?.id || null,
        raw_payload: { source: "ebay_orders_report_csv", first_row: first,
          date_precision: Object.fromEntries(Object.entries({sale_date: "Sale Date", paid_on_date: "Paid On Date",
            ship_by_date: "Ship By Date", shipped_on_date: "Shipped On Date"}).map(([field, column]) =>
            [field, isEbayDateOnly(csvCell(first, column)) ? "day" : "timestamp"])),
        },
      },
      lines: group.lines.map((line) => ({
        item_number: csvCell(line, "Item Number"),
        transaction_id: csvCell(line, "Transaction ID"),
        item_title: csvCell(line, "Item Title"),
        custom_label: csvCell(line, "Custom Label", "My Item Note"),
        quantity: Math.max(1, parseInt(csvCell(line, "Quantity") || "1", 10) || 1),
        sold_for: toNumber(csvCell(line, "Sold For")),
        shipping_and_handling: toNumber(csvCell(line, "Shipping And Handling")),
        total_price: toNumber(csvCell(line, "Total Price")),
        net_payout: estimateEbayPayoutFromRow(line) || null,
        line_status: "pending",
        raw_payload: line,
      })),
    };
  });

  return orders;
}

async function loadExistingOrdersByNumber(orderNumbers) {
  const existing = new Map();
  for (let index = 0; index < orderNumbers.length; index += 100) {
    const chunk = orderNumbers.slice(index, index + 100);
    const { data, error } = await supabase
      .from("ebay_orders")
      .select("id, order_number, status, buyer_username, buyer_name, total_price, net_payout, imported_at, updated_at")
      .in("order_number", chunk);

    if (error) throw error;
    (data || []).forEach((row) => existing.set(row.order_number, row));
  }
  return existing;
}

function isClosedEbayImportStatus(status) {
  return CLOSED_EBAY_IMPORT_STATUSES.has(String(status || "").toLowerCase());
}

function buildCompletedHistoryConflict(entry, existingOrder) {
  return {
    orderNumber: entry.order.order_number,
    buyerUsername: existingOrder?.buyer_username || entry.order.buyer_username || "",
    buyerName: existingOrder?.buyer_name || entry.order.buyer_name || "",
    status: existingOrder?.status || "",
    reportLineCount: entry.lines.length,
    totalPrice: Number(existingOrder?.total_price ?? entry.order.total_price ?? 0),
    shipByDate: entry.order.ship_by_date || "",
    appUpdatedAt: existingOrder?.updated_at || existingOrder?.imported_at || "",
  };
}

function normalizePendingLineTitle(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function getPendingLineQuantity(value) {
  return Math.max(1, Math.trunc(Number(value || 1)) || 1);
}

function getPendingLineExactKey(line) {
  return [
    line?.order_id || "",
    String(line?.item_number || "").trim(),
    String(line?.transaction_id || "").trim(),
  ].join("|");
}

function getPendingLineFallbackKey(line) {
  return [
    line?.order_id || "",
    String(line?.item_number || "").trim(),
    normalizePendingLineTitle(line?.item_title),
    getPendingLineQuantity(line?.quantity),
  ].join("|");
}

function rememberPendingLineIdentity(index, line) {
  if (!line?.order_id) return;
  const exactKey = getPendingLineExactKey(line);
  const fallbackKey = getPendingLineFallbackKey(line);
  if (!index.exact.has(exactKey)) index.exact.set(exactKey, line);
  if (!index.fallback.has(fallbackKey)) index.fallback.set(fallbackKey, line);
}

async function loadExistingPendingLineIdentityIndex(orderIds) {
  const index = { exact: new Map(), fallback: new Map() };
  const uniqueOrderIds = [...new Set(orderIds.filter(Boolean))];
  for (let cursor = 0; cursor < uniqueOrderIds.length; cursor += 100) {
    const chunk = uniqueOrderIds.slice(cursor, cursor + 100);
    const { data, error } = await supabase
      .from("ebay_order_lines")
      .select("id, order_id, item_number, transaction_id, item_title, quantity, line_status, created_at")
      .in("order_id", chunk)
      .order("created_at", { ascending: true });

    if (error) throw error;
    (data || []).forEach((line) => rememberPendingLineIdentity(index, line));
  }
  return index;
}

function normalizeEbayOrderNumber(value) {
  const text = String(value || "").trim();
  const match = text.match(/\b\d{2}-\d{5}-\d{5}\b/);
  return match ? match[0] : "";
}

function getRequestedEbayOrderNumbers() {
  const params = new URLSearchParams(window.location.search);
  const values = [
    params.get("orderId"),
    params.get("order"),
    params.get("ebayOrder"),
    ...(params.get("orderIds") || "").split(","),
  ];
  return [...new Set(values
    .map(normalizeEbayOrderNumber)
    .filter((value) => EBAY_ORDER_NUMBER_PATTERN.test(value)))];
}

function getRequestedEbayAllOrderNumbers() {
  const params = new URLSearchParams(window.location.search);
  return [...new Set(String(params.get("ebayAllOrderIds") || "")
    .split(",")
    .map(normalizeEbayOrderNumber)
    .filter((value) => EBAY_ORDER_NUMBER_PATTERN.test(value)))];
}

function normalizeEbayBuyerUsername(value) {
  return String(value || "").trim().replace(/^@+/, "");
}

function getRequestedEbayBuyerUsername() {
  const params = new URLSearchParams(window.location.search);
  return normalizeEbayBuyerUsername(
    params.get("buyerUsername")
    || params.get("buyer")
    || params.get("ebayBuyer")
    || ""
  );
}

function getRequestedPositiveIntegerParam(name) {
  const value = Number(new URLSearchParams(window.location.search).get(name) || 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function decodeBase64UrlJson(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  try {
    const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    console.warn("Could not decode eBay order snapshot:", error);
    return null;
  }
}

function getRequestedEbayOrderSnapshot() {
  const params = new URLSearchParams(window.location.search);
  const snapshot = decodeBase64UrlJson(params.get("ebayOrderSnapshot"));
  if (!snapshot || typeof snapshot !== "object") return null;

  const orderNumber = normalizeEbayOrderNumber(snapshot.orderNumber || params.get("orderId"));
  return {
    ...snapshot,
    orderNumber,
  };
}

function getRequestedOrderTaskId() {
  const value = String(new URLSearchParams(window.location.search).get("orderTaskId") || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : "";
}

function formatEbaySnapshotSummary(snapshot) {
  if (!snapshot) return "";
  const parts = [
    snapshot.buyerUsername ? `buyer ${snapshot.buyerUsername}` : "",
    snapshot.shipToName ? `ship to ${snapshot.shipToName}` : "",
    snapshot.orderValue ? `order value ${snapshot.orderValue}` : "",
    snapshot.selectedService?.name ? `label service ${snapshot.selectedService.name}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "";
}

function parseAwaitingSummaryTotal(value) {
  const match = String(value || "").match(/\bof\s+([\d,]+)/i);
  if (!match) return 0;
  const total = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(total) ? total : 0;
}

function isVerifiedAwaitingShipmentReportUrl(value) {
  try {
    const url = new URL(value);
    const filters = url.searchParams.getAll("filter");
    const statuses = (filters[0] || "").split(",").filter(part => part.startsWith("status:"));
    return url.protocol === "https:" && url.hostname === "www.ebay.com"
      && /^\/sh\/ord\/?$/.test(url.pathname) && filters.length === 1
      && statuses.length === 1 && statuses[0] === "status:AWAITING_SHIPMENT";
  } catch { return false; }
}

function validatePendingOrderReport(rows, metadata = {}) {
  const sourceUrl = String(metadata.pageUrl || metadata.sourcePageUrl || "").trim();
  if ((sourceUrl || metadata.source === "ebay-awaiting-shipment-report")
      && !isVerifiedAwaitingShipmentReportUrl(sourceUrl)) {
    throw new Error("Report not imported. Open eBay Orders, select Awaiting shipment, then send a new report. All orders and unverified report pages cannot be imported into Pending Orders.");
  }
  const historical = rows.filter(row => csvCell(row, "Order Number") && csvCell(row, "Item Title")
    && pendingReportRowIsNotAwaiting(row));
  if (historical.length) {
    throw new Error(`Report not imported: ${historical.length} row(s) already show shipment, cancellation, refund, or unpaid status. Download a fresh Awaiting shipment report. No orders were changed.`);
  }
}

function pendingReportRowIsNotAwaiting(row) {
  const shipped = csvCell(row, "Shipped On Date");
  // A malformed but nonempty date must not silently turn a shipped order pending.
  if (shipped && !/^(?:--?|-{3}|n\/a|none|null)$/i.test(shipped)) return true;
  return ["Order Status", "Payment Status", "Fulfillment Status"].some(header =>
    /^(?:shipped|delivered|fulfilled|completed|cancelled|canceled|refunded|fully refunded|fully_refunded|unpaid|awaiting payment)$/i.test(csvCell(row, header)));
}

async function importEbayPendingOrdersReport(text, metadata = {}) {
  const rows = rowsFromEbayCsv(text);
  // Validate the whole file before any reads or writes: never partially import a
  // historical report, including a transfer from an older extension.
  validatePendingOrderReport(rows, metadata);
  const payload = buildOrderImportPayload(rows).map((entry) => ({
    ...entry,
    order: {
      ...entry.order,
      raw_payload: {
        ...(entry.order.raw_payload || {}),
        import_metadata: {
          originalFilename: metadata.filename || metadata.originalFilename || "",
          reportGeneratedAt: metadata.reportGeneratedAt || metadata.capturedAt || "",
          importTimestamp: metadata.importTimestamp || new Date().toISOString(),
          sourcePageUrl: metadata.pageUrl || "",
          awaitingShipmentSummaryText: metadata.visibleSummaryText || "",
          source: metadata.source || "manual-ebay-orders-report",
        },
      },
    },
  }));
  if (!payload.length) throw new Error("No usable eBay order rows were found in that CSV.");
  const reportLineCount = payload.reduce((count, entry) => count + entry.lines.length, 0);
  const expectedAwaitingTotal = parseAwaitingSummaryTotal(metadata.visibleSummaryText);
  const warnings = [];
  if (expectedAwaitingTotal && payload.length < expectedAwaitingTotal) {
    warnings.push(`The eBay page summary said ${metadata.visibleSummaryText}, but the report contained ${payload.length} order(s).`);
  }

  const incomingNumbers = [...new Set(payload.map((entry) => entry.order.order_number))];
  const existingOrders = await loadExistingOrdersByNumber(incomingNumbers);
  const completedHistoryConflicts = payload
    .filter((entry) => isClosedEbayImportStatus(existingOrders.get(entry.order.order_number)?.status))
    .map((entry) => buildCompletedHistoryConflict(entry, existingOrders.get(entry.order.order_number)));
  const blockedHistoryOrderNumbers = new Set(completedHistoryConflicts.map((entry) => entry.orderNumber));
  if (completedHistoryConflicts.length) {
    warnings.push(`${completedHistoryConflicts.length} order(s) from the eBay report are already completed/canceled/archived in OG order history and were not re-imported.`);
  }

  const importablePayload = payload.filter((entry) => !blockedHistoryOrderNumbers.has(entry.order.order_number));
  const fresh = importablePayload.filter((entry) => !existingOrders.has(entry.order.order_number));
  const skipped = importablePayload.length - fresh.length;

  let insertedOrders = [];
  let insertedOrderIds = [];
  if (fresh.length) {
    const { data, error: orderError } = await supabase
      .from("ebay_orders")
      .insert(fresh.map((entry) => entry.order))
      .select("id, order_number");

    if (orderError) throw orderError;
    insertedOrders = data || [];
    insertedOrderIds = insertedOrders.map((order) => order.id).filter(Boolean);
  }

  const orderIdByNumber = new Map([
    ...[...existingOrders.entries()]
      .filter(([, order]) => !isClosedEbayImportStatus(order?.status))
      .map(([orderNumber, order]) => [orderNumber, order.id]),
    ...(insertedOrders || []).map((order) => [order.order_number, order.id]),
  ]);
  const lineRows = importablePayload.flatMap((entry) => {
    const orderId = orderIdByNumber.get(entry.order.order_number);
    return entry.lines.map((line) => ({ ...line, order_id: orderId }));
  }).filter((line) => line.order_id);

  let duplicateLinesSkipped = 0;
  const importableLineRows = [];
  if (lineRows.length) {
    const existingLineIdentity = await loadExistingPendingLineIdentityIndex(lineRows.map((line) => line.order_id));
    lineRows.forEach((line) => {
      const exactKey = getPendingLineExactKey(line);
      const fallbackKey = getPendingLineFallbackKey(line);
      if (existingLineIdentity.exact.has(exactKey) || existingLineIdentity.fallback.has(fallbackKey)) {
        duplicateLinesSkipped += 1;
        return;
      }
      importableLineRows.push(line);
      rememberPendingLineIdentity(existingLineIdentity, line);
    });
  }

  if (duplicateLinesSkipped) {
    warnings.push(`${duplicateLinesSkipped} report line(s) matched an existing pending eBay line by order, item, title, and quantity and were not re-imported.`);
  }

  let insertedLineCount = 0;
  if (importableLineRows.length) {
    const { data: insertedLines, error: lineError } = await supabase
      .from("ebay_order_lines")
      .upsert(importableLineRows, {
        onConflict: "order_id,item_number,transaction_id",
        ignoreDuplicates: true,
      })
      .select("id, order_id");

    if (lineError) {
      if (insertedOrderIds.length) {
        await supabase.from("ebay_orders").delete().in("id", insertedOrderIds);
      }
      throw lineError;
    }

    insertedLineCount = (insertedLines || []).length;
  }

  const statusUpdatedOrderCount = 0;

  return {
    originalFilename: metadata.filename || metadata.originalFilename || "",
    source: metadata.source || "manual-ebay-orders-report",
    capturedAt: metadata.capturedAt || "",
    importedAt: metadata.importTimestamp || new Date().toISOString(),
    sourcePageUrl: metadata.pageUrl || "",
    visibleSummaryText: metadata.visibleSummaryText || "",
    expectedAwaitingTotal,
    reportRowsRead: rows.length,
    ordersInReport: payload.length,
    linesInReport: reportLineCount,
    linesCheckedForImport: lineRows.length,
    duplicateLinesSkipped,
    completedHistoryConflicts,
    completedHistoryConflictCount: completedHistoryConflicts.length,
    newOrdersAdded: insertedOrders.length,
    existingOrdersChecked: skipped,
    newLinesAdded: insertedLineCount,
    ordersReopenedOrUpdated: statusUpdatedOrderCount,
    warnings,
  };
}

function closeCompletedHistoryConflictsModal() {
  closeModal("ebay-completed-conflicts-modal");
}

function showCompletedHistoryConflictsModal(conflicts = []) {
  const cleanConflicts = Array.isArray(conflicts) ? conflicts.filter(Boolean) : [];
  if (!cleanConflicts.length) return;

  const summary = $("ebay-completed-conflicts-summary");
  const list = $("ebay-completed-conflicts-list");
  if (summary) {
    summary.textContent =
      `${cleanConflicts.length} order${cleanConflicts.length === 1 ? "" : "s"} still appear in the eBay awaiting-shipment report, but OG already has them closed in order history. They were skipped and not re-imported.`;
  }

  if (list) {
    list.replaceChildren();
    cleanConflicts.forEach((conflict) => {
      const card = document.createElement("article");
      card.className = "completed-conflict-card";
      card.innerHTML = `
        <div>
          <strong>${escapeHtml(conflict.orderNumber || "Unknown order")}</strong>
          <span>${escapeHtml(conflict.buyerUsername || conflict.buyerName || "Unknown buyer")}</span>
        </div>
        <div>
          <span class="status-badge">${escapeHtml(conflict.status || "closed")}</span>
          <small>${Number(conflict.reportLineCount || 0).toLocaleString()} line${Number(conflict.reportLineCount || 0) === 1 ? "" : "s"} in eBay report</small>
        </div>
        <div>
          <small>Ship by ${escapeHtml(formatDate(conflict.shipByDate))}</small>
          <small>${formatMoney(conflict.totalPrice || 0)}</small>
        </div>
      `;
      list.appendChild(card);
    });
  }

  openModal("ebay-completed-conflicts-modal");
}

async function importEbayOrdersFromCsv() {
  if (!canImportOrders()) {
    setImportStatus("Your OG user is not allowed to import eBay order reports.", "error");
    return;
  }

  const file = $("ebay-orders-file")?.files?.[0];
  if (!file) {
    setImportStatus("Choose the eBay Orders Report CSV first.", "error");
    return;
  }

  const button = $("import-ebay-orders");
  if (button) button.disabled = true;
  setImportStatus("Reading eBay orders report...");

  try {
    const text = await file.text();
    const result = await importEbayPendingOrdersReport(text, {
      source: "manual-ebay-orders-report",
      filename: file.name,
      capturedAt: new Date(file.lastModified || Date.now()).toISOString(),
    });

    const historyConflictText = result.completedHistoryConflictCount
      ? ` Skipped ${result.completedHistoryConflictCount} order(s) already closed in OG order history.`
      : "";
    setImportStatus(`Imported ${result.newOrdersAdded} new order(s) and ${result.newLinesAdded} new line item(s). Checked ${result.existingOrdersChecked} existing order(s) for missing lines.${historyConflictText}`, "success");
    $("ebay-orders-file").value = "";
    await loadOrders();
    showCompletedHistoryConflictsModal(result.completedHistoryConflicts);
  } catch (error) {
    console.error("eBay order import failed:", error);
    setImportStatus(error.message || "Could not import eBay orders.", "error");
  } finally {
    if (button) button.disabled = false;
  }
}

function getEbayOrderSyncUrl() {
  const projectRef = String(window.SUPABASE_URL || "")
    .match(/^https:\/\/([^.]+)\.supabase\.co/i)?.[1] || "byhytmarmigalvawkedi";
  return `https://${projectRef}.functions.supabase.co/ebay-order-sync`;
}

function getEbayOAuthCallbackUrl() {
  const projectRef = String(window.SUPABASE_URL || "")
    .match(/^https:\/\/([^.]+)\.supabase\.co/i)?.[1] || "byhytmarmigalvawkedi";
  return `https://${projectRef}.functions.supabase.co/ebay-oauth-callback`;
}

async function postEbayOrderSyncPayload(payload) {
  const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
  if(sessionError || !sessionData?.session?.access_token) throw Error('Sign in to Invsto again to sync eBay.');
  const response = await fetch(getEbayOrderSyncUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${sessionData.session.access_token}` },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: text || `HTTP ${response.status}` };
  }
  if (!response.ok && !data.error) data.error = `HTTP ${response.status}`;
  return data;
}

function getEbayOrderSyncDaysBack() {
  const value = Number($("ebay-order-sync-days-back")?.value || 90);
  if (!Number.isFinite(value)) return 90;
  return Math.min(90, Math.max(1, Math.round(value)));
}

function getEbayOrderSyncLimit() {
  const value = Number($("ebay-order-sync-limit")?.value || 500);
  if (!Number.isFinite(value)) return 500;
  return Math.min(1000, Math.max(50, Math.round(value)));
}

function setEbayOrderSyncBusy(busy) {
  state.ebayOrderSyncBusy = busy;
  $("ebay-order-sync-check")?.toggleAttribute("disabled", busy);
  $("ebay-order-sync-run")?.toggleAttribute("disabled", busy);
  $("ebay-order-sync-limit")?.toggleAttribute("disabled", busy);
  $("ebay-order-sync-days-back")?.toggleAttribute("disabled", busy);
  $("import-ebay-orders")?.toggleAttribute("disabled", busy);
}

function setEbayReconciliationStatus(message = "", type = "info") {
  const el = $("ebay-reconciliation-status");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function hasActionableReconciliationRows(rows = state.ebayReconciliationPreview) {
  return rows.some((row) => ["fulfilled_no_inventory", "cancelled"].includes(row.recommended_action));
}

function setEbayReconciliationBusy(busy) {
  state.ebayReconciliationBusy = busy;
  $("preview-ebay-reconciliation")?.toggleAttribute("disabled", busy);
  $("apply-ebay-reconciliation")?.toggleAttribute("disabled", busy || !hasActionableReconciliationRows());
  $("ebay-reconciliation-password")?.toggleAttribute("disabled", busy);
  $("ebay-reconciliation-note")?.toggleAttribute("disabled", busy);
}

function getReconciliationActionLabel(action) {
  if (action === "fulfilled_no_inventory") return "Close as fulfilled";
  if (action === "cancelled") return "Close as cancelled";
  return "Manual review";
}

function getReconciliationActionTone(action) {
  if (action === "fulfilled_no_inventory") return "is-fulfilled";
  if (action === "cancelled") return "is-cancelled";
  return "is-review";
}

function summarizeReconciliationRows(rows = []) {
  const total = rows.length;
  const fulfilled = rows.filter((row) => row.recommended_action === "fulfilled_no_inventory").length;
  const cancelled = rows.filter((row) => row.recommended_action === "cancelled").length;
  const manual = rows.filter((row) => row.recommended_action === "manual_review").length;
  return `${total.toLocaleString()} order${total === 1 ? "" : "s"}: ${fulfilled.toLocaleString()} fulfill, ${cancelled.toLocaleString()} cancel${manual ? `, ${manual.toLocaleString()} manual review` : ""}.`;
}

function getReconciliationOrderDateLabel(row) {
  if (row.sale_date) return `Sale ${formatDate(row.sale_date)}`;
  if (row.paid_on_date) return `Paid ${formatDate(row.paid_on_date)}`;
  if (row.imported_at) return `Imported ${formatDate(row.imported_at)}`;
  return "No order date";
}

function renderEbayReconciliationResults(rows = [], { applied = false } = {}) {
  const list = $("ebay-reconciliation-results");
  if (!list) return;
  list.replaceChildren();

  if (!rows.length) {
    list.innerHTML = `<div class="empty-state">No pending eBay reconciliation items found.</div>`;
    $("apply-ebay-reconciliation")?.toggleAttribute("disabled", true);
    return;
  }

  rows.forEach((row) => {
    const card = document.createElement("article");
    const action = row.recommended_action || "manual_review";
    card.className = `reconciliation-result ${getReconciliationActionTone(action)}`;
    card.innerHTML = `
      <div>
        <strong>${escapeHtml(row.order_number || "Unknown order")}</strong>
        <span>${escapeHtml(row.buyer_username || "No buyer")}</span>
        <small>${escapeHtml(getReconciliationOrderDateLabel(row))}</small>
      </div>
      <div class="reconciliation-status-stack">
        <small>${escapeHtml(row.ebay_payment_status || "payment ?")} / ${escapeHtml(row.ebay_fulfillment_status || "fulfillment ?")}</small>
        <small>Cancel: ${escapeHtml(row.ebay_cancel_status || "unknown")}</small>
      </div>
      <div class="reconciliation-result-action">
        <b>${escapeHtml(getReconciliationActionLabel(action))}</b>
        <span>${Number(row.line_count || row.updated_lines || 0).toLocaleString()} line${Number(row.line_count || row.updated_lines || 0) === 1 ? "" : "s"}</span>
        ${applied ? `<em>${Number(row.updated_lines || 0).toLocaleString()} updated</em>` : ""}
        ${row.skipped_reason && row.skipped_reason !== "dry_run" ? `<em>${escapeHtml(row.skipped_reason)}</em>` : ""}
      </div>
    `;
    list.appendChild(card);
  });

  $("apply-ebay-reconciliation")?.toggleAttribute("disabled", applied || !hasActionableReconciliationRows(rows));
}

async function runEbayReconciliation({ dryRun = true } = {}) {
  if (!isAdminUser() || state.ebayReconciliationBusy) return;

  const password = String($("ebay-reconciliation-password")?.value || "").trim();
  const note = String($("ebay-reconciliation-note")?.value || "").trim();
  const apply = !dryRun;

  if (apply && !state.ebayReconciliationPreview.length) {
    setEbayReconciliationStatus("Run preview before applying reconciliation.", "error");
    return;
  }
  if (apply && !password) {
    setEbayReconciliationStatus("Password is required before applying reconciliation.", "error");
    $("ebay-reconciliation-password")?.focus();
    return;
  }

  try {
    setEbayReconciliationBusy(true);
    setEbayReconciliationStatus(apply ? "Verifying password and applying audited reconciliation..." : "Loading reconciliation preview...");

    if (apply) {
      const valid = await verifyCurrentUserPassword(password);
      if (!valid) throw new Error("Incorrect password. Please try again.");
    }

    const { data, error } = await supabase.rpc("admin_reconcile_ebay_pending_review_orders", {
      _order_numbers: null,
      _dry_run: dryRun,
      _signed_by_email: state.user?.email || "",
      _note: note || null,
    });
    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];
    if (dryRun) {
      state.ebayReconciliationPreview = rows;
      renderEbayReconciliationResults(rows);
      setEbayReconciliationStatus(rows.length ? `Preview ready. ${summarizeReconciliationRows(rows)}` : "No reconciliation items found.", rows.length ? "success" : "info");
      return;
    }

    state.ebayReconciliationPreview = [];
    $("ebay-reconciliation-password").value = "";
    renderEbayReconciliationResults(rows, { applied: true });
    const updatedLines = rows.reduce((sum, row) => sum + Number(row.updated_lines || 0), 0);
    setEbayReconciliationStatus(`Applied reconciliation. ${updatedLines.toLocaleString()} line${updatedLines === 1 ? "" : "s"} closed with audit.`, "success");
    await loadOrders();
    postEbayPendingQueueChanged({
      action: "admin_ebay_reconciliation",
      orderNumbers: rows.map((row) => row.order_number).filter(Boolean),
      lineCount: updatedLines,
    });
  } catch (error) {
    console.error("eBay reconciliation failed:", error);
    setEbayReconciliationStatus(error.message || "Could not run eBay reconciliation.", "error");
  } finally {
    setEbayReconciliationBusy(false);
  }
}

function summarizeEbayOrderSyncResult(result, dryRun) {
  if (!result?.ok) {
    return formatEbayOrderSyncError(result?.error || result) || "Could not sync eBay orders.";
  }

  const financeText = summarizeEbayFinanceSyncStatus(result);
  const cancellationCount = Number(result.ebayCancellationOrderCount || 0);
  const cancellationText = cancellationCount
    ? ` API found ${cancellationCount.toLocaleString()} cancellation order${cancellationCount === 1 ? "" : "s"}.`
    : "";
  if (dryRun) {
    const warnings = Array.isArray(result.warnings) && result.warnings.length
      ? ` ${result.warnings.length} warning(s).`
      : "";
    const mismatches = Number(result.localPendingMismatches?.length || 0);
    const mismatchText = mismatches
      ? ` ${mismatches.toLocaleString()} local pending order(s) need eBay review because eBay no longer reports them as paid awaiting shipment.`
      : "";
    const skippedMismatchCheck = result.localPendingMismatchCheckSkipped
      ? " Local missing-order check was skipped because the eBay fetch reached its limit."
      : "";
    const reconciliationText = result.localPendingMismatchChecked
      ? ` Complete reconciliation compared ${Number(result.localOpenOrderCount || 0).toLocaleString()} local open order(s).`
      : "";
    return `Found ${Number(result.ordersSeen || 0).toLocaleString()} eBay order(s); ${Number(result.ordersImportable || 0).toLocaleString()} can be imported or updated.${cancellationText}${financeText}${reconciliationText}${mismatchText}${skippedMismatchCheck}${warnings}`;
  }

  const warnings = Array.isArray(result.warnings) && result.warnings.length
    ? ` ${result.warnings.length} warning(s).`
    : "";
  const mismatches = Number(result.localPendingMismatches?.length || 0);
  const mismatchText = mismatches
    ? ` ${mismatches.toLocaleString()} local pending order(s) were flagged for eBay review because eBay no longer reports them as paid awaiting shipment.`
    : "";
  const skippedMismatchCheck = result.localPendingMismatchCheckSkipped
    ? " Local missing-order check was skipped because the eBay fetch reached its limit."
    : "";
  const reconciliationText = result.localPendingMismatchChecked
    ? ` Complete reconciliation compared ${Number(result.localOpenOrderCount || 0).toLocaleString()} local open order(s).`
    : "";
  return `Synced ${Number(result.ordersImported || 0).toLocaleString()} order(s), ${Number(result.linesImported || 0).toLocaleString()} line(s), and reserved ${Number(result.linesReserved || 0).toLocaleString()} line(s).${cancellationText}${financeText}${reconciliationText}${mismatchText}${skippedMismatchCheck}${warnings}`;
}

function summarizeEbayFinanceSyncStatus(result = {}) {
  const stats = result.financeStats || {};
  const queueFailure = result.warnings?.find(entry => entry?.reason === "ebay_finance_queue_failed");
  if (queueFailure) return ` ${queueFailure.message}`;
  if (stats.financeBackground) return result.dryRun
    ? " Payout details will update in the background when you sync."
    : " Payout details update separately in the background. You can continue packing.";
  const warnings = Array.isArray(result.warnings)
    ? result.warnings.filter((entry) => entry?.reason === "ebay_finance_lookup_failed")
    : [];
  if (stats.financeSyncEnabled === false) return " Finance sync was not requested.";
  if (!stats.financeOrdersChecked && !warnings.length) return "";
  const checked = Number(stats.financeOrdersChecked || 0);
  const withTransactions = Number(stats.financeOrdersWithTransactions || 0);
  const withoutTransactions = Number(stats.financeOrdersWithoutTransactions || 0);
  const warningText = warnings.length
    ? ` Finance warning: ${formatEbayOrderSyncError(warnings[0])}.`
    : "";
  return ` Finance checked ${checked.toLocaleString()} order${checked === 1 ? "" : "s"}: ${withTransactions.toLocaleString()} with transaction data, ${withoutTransactions.toLocaleString()} with none returned.${warningText}`;
}

let financeStatusTimer = null;
let financeStatusLoading = false;
function formatFinanceQueueStatus(data = {}) {
  const waiting = Number(data.queued || 0) + Number(data.working || 0);
  const retrying = Number(data.retrying || 0), failed = Number(data.failed || 0), checked = Number(data.checked || 0);
  const remaining = waiting + retrying;
  let message = remaining
    ? `Updating in the background · ${checked} checked · ${remaining} remaining. You can keep working or close this page.`
    : checked ? `${failed ? `${checked} payout checks completed` : "Payout checks finished"}${data.last_checked_at ? ` · ${formatDate(data.last_checked_at)}` : ""}. Hold reasons and estimated release dates update automatically on this page.` : "";
  if (retrying) message += ` ${retrying} will retry automatically.`;
  if (failed) message += ` ${failed} payout update${failed === 1 ? " needs" : "s need"} attention. Orders can still be processed.`;
  if (Number(data.without_transactions || 0)) message += ` eBay has no transaction data yet for ${Number(data.without_transactions)} order(s).`;
  return {message:message.trim(),remaining,failed};
}

async function refreshFinanceQueueStatus() {
  const panel = document.getElementById?.("finance-sync-panel");
  if (!panel || financeStatusLoading) return;
  clearTimeout(financeStatusTimer);
  if (document.hidden) { financeStatusTimer = setTimeout(refreshFinanceQueueStatus,60000); return; }
  financeStatusLoading = true;
  let delay = 60000;
  try {
    const {data,error} = await supabase.rpc("get_ebay_finance_sync_status");
    if (error) throw error;
    const status = formatFinanceQueueStatus(data || {});
    panel.hidden = !status.message;
    $("finance-sync-status").textContent = status.message;
    $("finance-sync-retry").hidden = !status.failed;
    if (status.remaining) delay = 15000;
    void refreshVisiblePendingHolds().catch(()=>{});
  } catch {
    panel.hidden = false;
    $("finance-sync-status").textContent = "Payout update status is temporarily unavailable. You can continue processing orders.";
    $("finance-sync-retry").hidden = true;
  } finally {
    financeStatusLoading = false;
    financeStatusTimer = setTimeout(refreshFinanceQueueStatus,delay);
  }
}

function startFinanceQueueStatus() {
  if (!document.getElementById?.("finance-sync-panel")) return;
  $("finance-sync-retry").addEventListener("click",async () => {
    const button = $("finance-sync-retry");button.disabled = true;
    try {
      const {error} = await supabase.rpc("retry_ebay_finance_sync");
      if (error) throw error;
      await refreshFinanceQueueStatus();
    } catch { $("finance-sync-status").textContent = "Could not retry payout updates. Please try again."; }
    finally { button.disabled = false; }
  });
  document.addEventListener("visibilitychange",() => { if (!document.hidden) refreshFinanceQueueStatus(); });
  window.addEventListener("pagehide",() => clearTimeout(financeStatusTimer));
  window.addEventListener("pageshow",event => { if (event.persisted) refreshFinanceQueueStatus(); });
  refreshFinanceQueueStatus();
}

function formatEbayOrderSyncError(error) {
  if (!error) return "";
  const rawMessage = typeof error === "string"
    ? error
    : error instanceof Error
    ? error.message
    : "";
  if (/invalid_grant|refresh token is invalid|authorization refresh token|revoked/i.test(rawMessage)) {
    return `eBay needs to be reconnected. The saved eBay authorization was revoked, which commonly happens after a seller password change. Open ${getEbayOAuthCallbackUrl()}, choose Connect eBay OAuth, then save the new refresh token as EBAY_REFRESH_TOKEN in Supabase.`;
  }
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object") {
    const parts = [
      error.message,
      error.details,
      error.hint,
      error.code ? `code: ${error.code}` : "",
    ].map((value) => String(value || "").trim()).filter(Boolean);
    const objectMessage = parts.join(" | ");
    if (/invalid_grant|refresh token is invalid|authorization refresh token|revoked/i.test(objectMessage)) {
      return `eBay needs to be reconnected. The saved eBay authorization was revoked, which commonly happens after a seller password change. Open ${getEbayOAuthCallbackUrl()}, choose Connect eBay OAuth, then save the new refresh token as EBAY_REFRESH_TOKEN in Supabase.`;
    }
    if (parts.length) return parts.join(" | ");
    try {
      return JSON.stringify(error);
    } catch {
      return "Unknown eBay order sync error.";
    }
  }
  return String(error);
}

async function runEbayOrderApiSync(dryRun = true) {
  if (!canImportOrders()) {
    setImportStatus("Your OG user is not allowed to sync eBay orders.", "error");
    return;
  }
  if (state.ebayOrderSyncBusy) return;

  const payload = {
    dryRun,
    reserve: !dryRun,
    syncFinance: true,
    syncCancellations: true,
    limit: getEbayOrderSyncLimit(),
    cancellationDetailLimit: Math.min(getEbayOrderSyncLimit(), 50),
    localMismatchLimit: Math.min(getEbayOrderSyncLimit(), 120),
    responseBudgetMs: 45000,
    daysBack: getEbayOrderSyncDaysBack(),
  };

  setEbayOrderSyncBusy(true);
  setImportStatus(dryRun ? "Checking eBay awaiting shipments and reconciling local orders..." : "Syncing eBay orders, reconciling local orders, and reserving stock...");

  try {
    const result = await postEbayOrderSyncPayload(payload);
    setImportStatus(summarizeEbayOrderSyncResult(result, dryRun), result?.ok ? "success" : "error");
    if (Array.isArray(result?.warnings) && result.warnings.length) {
      console.warn("eBay order sync warnings:", result.warnings);
    }
    if (!dryRun && result?.ok) {
      refreshFinanceQueueStatus();
      clearEbayLaunchFilter({ apply: false });
      clearOrderSearch({ apply: false });
      await loadOrders();
    }
  } catch (error) {
    console.error("eBay API order sync failed:", error);
    setImportStatus(formatEbayOrderSyncError(error) || "Could not sync eBay orders.", "error");
  } finally {
    setEbayOrderSyncBusy(false);
  }
}

function buildOrderLineQueueQuery(status, admin) {
  const queueStatus = getQueueLoadStatus(status);
  const moneyLineFields = `
      sold_for,
      shipping_and_handling,
      total_price,
      ${admin ? "net_payout," : ""}`;
  const moneyOrderFields = admin ? `
        payment_method,
        shipping_and_handling,
        ebay_collected_tax,
        total_price,
        net_payout,` : "";
  const lineAuditFields = "";
  const orderAuditFields = "";
  const orderLabelMetadataFields = ",label_metadata,tracking_number";

  let query = supabase
    .from("ebay_order_lines")
    .select(`
      id,
      order_id,
      item_number,
      transaction_id,
      item_title,
      custom_label,
      quantity,
      ${moneyLineFields}
      line_status,
      created_at,
      raw_payload,
      internal_item_id,
      fulfilled_quantity,
      fulfilled_at,
      assigned_seller_employee_id,
      assigned_seller_snapshot,
      notes,
      ${lineAuditFields}
      ebay_orders!inner(
        id,
        order_number,
        sales_record_number,
        buyer_username,
        buyer_name,
        sale_date,
        paid_on_date,
        imported_at,
        ship_by_date,
        ${moneyOrderFields}
        status,
        raw_payload,
        ${orderAuditFields}
        label_status,
        label_storage_bucket,
        label_file_path,
        label_uploaded_at${orderLabelMetadataFields}
      )
    `)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (queueStatus === "pending") {
    query = query.in("line_status", ["pending", "partially_fulfilled"]);
  } else if (queueStatus === "fulfilled") {
    query = query.eq("line_status", "fulfilled");
  } else {
    query = query.in("line_status", ["pending", "partially_fulfilled", "fulfilled"]);
  }

  return query;
}

function normalizePendingOrderQueueRpcRow(row = {}) {
  const ebayApiStatus = {
    payment_status: row.ebay_payment_status || "",
    fulfillment_status: row.ebay_fulfillment_status || "",
    cancel_status: row.ebay_cancel_status || "",
    review_reason: row.ebay_sync_review_reason || "",
    review_message: row.ebay_sync_review_message || "",
    review_detected_at: row.ebay_sync_review_detected_at || "",
    checked_at: row.ebay_status_checked_at || "",
  };
  const hasEbaySyncReview = Boolean(ebayApiStatus.review_reason || ebayApiStatus.review_message);
  const syncReviewPayload = hasEbaySyncReview
    ? {
        pending_order_sync_mismatch: {
          reason: ebayApiStatus.review_reason,
          message: ebayApiStatus.review_message,
          ebayPaymentStatus: ebayApiStatus.payment_status,
          ebayFulfillmentStatus: ebayApiStatus.fulfillment_status,
          ebayCancelStatus: ebayApiStatus.cancel_status,
          detectedAt: ebayApiStatus.review_detected_at || ebayApiStatus.checked_at,
        },
      }
    : {};
  const lineFinancePayload = (row.line_raw_payload?.ebayFinance || row.line_finance_payload)
    && typeof (row.line_raw_payload?.ebayFinance || row.line_finance_payload) === "object"
    ? (row.line_raw_payload?.ebayFinance || row.line_finance_payload)
    : {};
  const orderFinancePayload = (row.order_raw_payload?.ebayFinance || row.order_finance_payload)
    && typeof (row.order_raw_payload?.ebayFinance || row.order_finance_payload) === "object"
    ? (row.order_raw_payload?.ebayFinance || row.order_finance_payload)
    : {};
  const lineFinance = {
    ...lineFinancePayload,
    status: row.line_finance_status || lineFinancePayload.status || "",
    statusLabel: row.line_finance_label || lineFinancePayload.statusLabel || "",
    syncedAt: row.line_finance_synced_at || lineFinancePayload.syncedAt || "",
    payoutIds: row.line_finance_payout_id ? [row.line_finance_payout_id] : (lineFinancePayload.payoutIds || []),
    transactionIds: row.line_finance_transaction_id ? [row.line_finance_transaction_id] : (lineFinancePayload.transactionIds || []),
    memo: row.line_finance_memo || lineFinancePayload.memo || "",
  };
  const orderFinance = {
    ...orderFinancePayload,
    status: row.order_finance_status || orderFinancePayload.status || "",
    statusLabel: row.order_finance_label || orderFinancePayload.statusLabel || "",
    syncedAt: row.order_finance_synced_at || orderFinancePayload.syncedAt || "",
    payoutIds: row.order_finance_payout_id ? [row.order_finance_payout_id] : (orderFinancePayload.payoutIds || []),
    transactionIds: row.order_finance_transaction_id ? [row.order_finance_transaction_id] : (orderFinancePayload.transactionIds || []),
    memo: row.order_finance_memo || orderFinancePayload.memo || "",
  };
  const lineRawPayload = {
    ...row.line_raw_payload,
    ...syncReviewPayload,
    ...(lineFinance.status ? { ebayFinance: lineFinance } : {}),
  };
  const orderRawPayload = {
    ...row.order_raw_payload,
    ...syncReviewPayload,
    ...(orderFinance.status ? { ebayFinance: orderFinance } : {}),
  };
  const postOrderIssue = {
    count: Number(row.post_order_issue_count || 0),
    type: row.post_order_issue_type || "",
    label: row.post_order_issue_label || "",
    status: row.post_order_issue_status || "",
    reason: row.post_order_issue_reason || "",
    latest_at: row.post_order_issue_latest_at || "",
    scope: row.post_order_issue_scope || "",
    url: row.post_order_issue_url || "",
    payload: row.post_order_issue_payload || {},
  };
  return {
    id: row.id,
    order_id: row.order_id,
    item_number: row.item_number,
    transaction_id: row.transaction_id,
    item_title: row.item_title,
    custom_label: row.custom_label,
    quantity: row.quantity,
    sold_for: row.sold_for,
    shipping_and_handling: row.shipping_and_handling,
    total_price: row.total_price,
    net_payout: row.net_payout,
    line_status: row.line_status,
    item_search: row.item_search || null,
    created_at: row.created_at,
    internal_item_id: row.internal_item_id,
    fulfilled_quantity: row.fulfilled_quantity,
    fulfilled_at: row.fulfilled_at,
    assigned_seller_employee_id: row.assigned_seller_employee_id,
    assigned_seller_snapshot: row.assigned_seller_snapshot || {},
    notes: row.notes,
    ebay_api_status: ebayApiStatus,
    post_order_issue: postOrderIssue,
    raw_payload: lineRawPayload,
    video_receipt_photo_count: Number(row.video_receipt_photo_count || 0),
    line_note_count: Number(row.line_note_count || 0),
    latest_line_note: row.latest_line_note || "",
    ebay_orders: {
      id: row.order_record_id || row.order_id,
      order_number: row.order_number,
      sales_record_number: row.sales_record_number,
      buyer_username: row.buyer_username,
      buyer_name: row.buyer_name,
      sale_date: row.sale_date,
      paid_on_date: row.paid_on_date,
      imported_at: row.imported_at,
      ship_by_date: row.ship_by_date,
      payment_method: row.payment_method,
      shipping_and_handling: row.order_shipping_and_handling,
      ebay_collected_tax: row.ebay_collected_tax,
      total_price: row.order_total_price,
      net_payout: row.order_net_payout,
      status: row.order_status,
      label_status: row.label_status,
      label_storage_bucket: row.label_storage_bucket,
      label_file_path: row.label_file_path,
      label_uploaded_at: row.label_uploaded_at,
      label_metadata: row.order_label_metadata || {},
      tracking_number: row.order_tracking_number || "",
      ebay_api_status: ebayApiStatus,
      post_order_issue: postOrderIssue,
      raw_payload: orderRawPayload,
    },
  };
}

function isMissingPendingOrderQueueRpcError(error) {
  const text = [
    error?.code,
    error?.message,
    error?.details,
    error?.hint,
  ].filter(Boolean).join(" ").toLowerCase();
  return text.includes("pgrst202")
    || text.includes("list_pending_ebay_order_queue")
    && (text.includes("schema cache") || text.includes("does not exist") || text.includes("not found"));
}

let pendingQueueRpc = "list_pending_ebay_order_queue_v2";
async function fetchOrderLineQueueViaRpc(status, admin) {
  const startedAt = nowMs();
  const queueStatus = getQueueLoadStatus(status);
  const rows = [];
  for (let from = 0; ; from += ORDER_QUEUE_PAGE_SIZE) {
    const pageStartedAt = nowMs();
    const args = {
      _status: queueStatus,
      _include_admin_fields: Boolean(admin),
      _limit: ORDER_QUEUE_PAGE_SIZE,
      _offset: from,
    };
    let result = await supabase.rpc(pendingQueueRpc, args);
    if (result.error && pendingQueueRpc.endsWith("_v2") && isMissingPendingOrderQueueRpcError(result.error)) {
      pendingQueueRpc = "list_pending_ebay_order_queue";
      result = await supabase.rpc(pendingQueueRpc, args);
    }
    const {data, error} = result;
    if (error) throw error;
    const pageRows = (data || []).map(normalizePendingOrderQueueRpcRow);
    rows.push(...pageRows);
    logPendingOrderPerf("fetchOrderLineQueue rpc page", pageStartedAt, {
      admin,
      from,
      rows: pageRows.length,
      status: queueStatus,
    });
    if (!data || data.length < ORDER_QUEUE_PAGE_SIZE) break;
  }
  if (!pendingQueueRpc.endsWith("_v2")) await hydrateFinancePayloadsForLines(rows);
  logPendingOrderPerf("fetchOrderLineQueue rpc total", startedAt, { admin, rows: rows.length, status: queueStatus });
  return rows;
}

async function hydrateFinancePayloadsForLines(lines = []) {
  const ids = [...new Set(lines.map((line) => line.id).filter(Boolean))];
  if (!ids.length) return;
  const byId = new Map(lines.map((line) => [line.id, line]));
  for (let index = 0; index < ids.length; index += 500) {
    const chunk = ids.slice(index, index + 500);
    const { data, error } = await supabase
      .from("ebay_order_lines")
      .select("id, raw_payload, ebay_orders(id, raw_payload)")
      .in("id", chunk);
    if (error) {
      console.warn("Could not hydrate eBay finance status for pending order rows:", error);
      return;
    }
    (data || []).forEach((row) => {
      const line = byId.get(row.id);
      if (!line) return;
      const order = getOrderFromLine(line);
      if (row.raw_payload && typeof row.raw_payload === "object") {
        line.raw_payload = {
          ...(line.raw_payload || {}),
          ...row.raw_payload,
        };
      }
      const hydratedOrder = Array.isArray(row.ebay_orders) ? row.ebay_orders[0] : row.ebay_orders;
      if (hydratedOrder?.raw_payload && typeof hydratedOrder.raw_payload === "object") {
        order.raw_payload = {
          ...(order.raw_payload || {}),
          ...hydratedOrder.raw_payload,
        };
      }
    });
  }
}

async function fetchOrderLineQueueViaPostgrest(status, admin) {
  const startedAt = nowMs();
  const rows = [];
  for (let from = 0; ; from += ORDER_QUEUE_PAGE_SIZE) {
    const to = from + ORDER_QUEUE_PAGE_SIZE - 1;
    const pageStartedAt = nowMs();
    const { data, error } = await buildOrderLineQueueQuery(status, admin).range(from, to);
    if (error) throw error;
    rows.push(...(data || []));
    logPendingOrderPerf("fetchOrderLineQueue fallback page", pageStartedAt, {
      admin,
      from,
      rows: data?.length || 0,
      status,
      to,
    });
    if (!data || data.length < ORDER_QUEUE_PAGE_SIZE) break;
  }
  logPendingOrderPerf("fetchOrderLineQueue fallback total", startedAt, { admin, rows: rows.length, status });
  return rows;
}

async function fetchOrderLineQueue(status, admin) {
  try {
    return await fetchOrderLineQueueViaRpc(status, admin);
  } catch (error) {
    console.warn(
      isMissingPendingOrderQueueRpcError(error)
        ? "Fast pending eBay order queue RPC is not available yet; falling back to nested query."
        : "Fast pending eBay order queue RPC failed; falling back to nested query.",
      error
    );
    return fetchOrderLineQueueViaPostgrest(status, admin);
  }
}

async function hydrateOrderVideoReceipts(lines = []) {
  state.orderVideoReceipts.clear();
  lines.forEach((line) => {
    const order = getOrderFromLine(line);
    rememberOrderVideoReceipt(order, getMetadataVideoReceiptUrl(line.label_metadata) || getMetadataVideoReceiptUrl(order.label_metadata));
  });

  const orderIds = [...new Set(lines.map((line) => line.order_id || getOrderFromLine(line).id).filter(Boolean))];
  const orderNumbers = [...new Set(lines.map((line) => getOrderFromLine(line).order_number).filter(Boolean))];
  if (!orderIds.length && !orderNumbers.length) return;

  try {
    const returnRows = [];
    for (let index = 0; index < orderIds.length; index += 100) {
      const chunk = orderIds.slice(index, index + 100);
      const { data, error } = await supabase
        .from("ebay_return_cases")
        .select("order_id, order_number, raw_payload, opened_at")
        .in("order_id", chunk)
        .order("opened_at", { ascending: false });
      if (error) throw error;
      returnRows.push(...(data || []));
    }

    const idsCovered = new Set(returnRows.map((row) => row.order_id).filter(Boolean));
    const missingOrderNumbers = orderNumbers.filter((orderNumber) => {
      const matchingLine = lines.find((line) => getOrderFromLine(line).order_number === orderNumber);
      const orderId = matchingLine?.order_id || getOrderFromLine(matchingLine).id;
      return !orderId || !idsCovered.has(orderId);
    });
    for (let index = 0; index < missingOrderNumbers.length; index += 100) {
      const chunk = missingOrderNumbers.slice(index, index + 100);
      const { data, error } = await supabase
        .from("ebay_return_cases")
        .select("order_id, order_number, raw_payload, opened_at")
        .in("order_number", chunk)
        .order("opened_at", { ascending: false });
      if (error) throw error;
      returnRows.push(...(data || []));
    }

    returnRows.forEach((returnCase) => {
      rememberOrderVideoReceipt(returnCase, getMetadataVideoReceiptUrl(returnCase.raw_payload));
    });
  } catch (error) {
    console.warn("Could not load return video receipts for pending orders:", error);
  }
}

async function loadOrders() {
  const startedAt = nowMs();
  const status = $("order-status-filter")?.value || "pending";
  const list = $("orders-list");
  if (list) list.innerHTML = `<div class="empty-state">Loading pending orders...</div>`;
  updateDisputeJump($("order-dispute-jump"),list);
  renderPendingOrderSummaryLoading();
  const admin = isAdminUser();

  let data;
  try {
    const queryStartedAt = nowMs();
    data = await fetchOrderLineQueue(status, admin);
    logPendingOrderPerf("loadOrders query", queryStartedAt, { admin, rows: data.length, status });
  } catch (error) {
    console.error("Failed to load pending eBay orders:", error);
    if (list) list.innerHTML = `<div class="empty-state">Could not load pending orders. Click Refresh to try again.</div>`;
    renderPendingOrderSummaryError();
    return;
  }

  state.queueVideoReceiptTasks = [];
  state.sharedOrderNoteHistory = new Map();
  state.customerTaskNotes = new Map();
  state.queueVideoReceiptTaskEvents = new Map();
  state.queueVideoReceiptLoadedOrderIds.clear();
  state.orderVideoReceipts.clear();
  state.orderTaskAssignmentsByLineId.clear();
  const normalizeStartedAt = nowMs();
  // Never mix known unpaid imports into the packing queue, including All open.
  state.orders = data.map(normalizeLine).filter(line => !isUnpaidOrderLine(line));
  if (state.selectedLine && $("packing-dispute-alert")) {
    const selected = state.orders.find(l => l.id === state.selectedLine.id);
    $("packing-dispute-alert").innerHTML = selected ? renderOpenDisputes([selected]) : "";
  }
  await window.OGPartialRefunds?.load(state.orders);
  window.OGPendingWork?.reset();
  window.OGPendingBuyerRefunds?.queueChanged?.();
  logPendingOrderPerf("loadOrders normalize", normalizeStartedAt, { rows: state.orders.length });
  if (state.selectedLiveLot) {
    await state.liveBagConnectionsUI?.load();
  }
  const filterStartedAt = nowMs();
  applyOrderFilters();
  logPendingOrderPerf("loadOrders apply filters", filterStartedAt, { filteredRows: state.filteredOrders.length });
  hydratePendingOrderExtrasInBackground(state.orders);
  logPendingOrderPerf("loadOrders initial total", startedAt, {
    admin,
    filteredRows: state.filteredOrders.length,
    rows: state.orders.length,
    status,
  });
}

function hydratePendingOrderExtrasInBackground(lines = []) {
  const startedAt = nowMs();
  const snapshot = [...lines];
  Promise.allSettled([
    window.PendingInventory?.load(lines),
    window.OGOrderWatches?.load(lines),
    window.OGPendingWork?.load(lines),
    hydrateOrderVideoReceipts(snapshot),
    loadReceiptShows(supabase, snapshot.filter(isOpenOrderLine)),
    hydrateOrderTaskAssignments(snapshot),
    hydrateQueueVideoReceiptCoverage(snapshot),
  ]).then((results) => {
    results.forEach((result) => {
      if (result.status === "rejected") {
        console.warn("Could not hydrate pending order background data:", result.reason);
      }
    });
    if (state.orders !== lines) return;
    renderOrders();
    const selected = lines.find(l => l.id === state.selectedLine?.id);
    if (selected) renderSelectedVideoReceipt(selected);
    renderSelectedOrderTaskAssignment();
    logPendingOrderPerf("hydratePendingOrderExtrasInBackground", startedAt, { rows: lines.length });
  });
}

async function hydrateQueueVideoReceiptCoverage(lines = []) {
  const startedAt = nowMs();
  await ensureQueueVideoReceiptTasksLoaded(lines);
  logPendingOrderPerf("hydrateQueueVideoReceiptCoverage", startedAt, { rows: lines.length });
}

function clearOrderSearch({ apply = true } = {}) {
  const input = $("order-search");
  if (!input || !input.value) return;
  input.value = "";
  if (apply) applyOrderFilters();
}

function clearOrderCreatedDateFilter({ apply = true } = {}) {
  for (const id of ["order-created-date-filter", "order-sale-date-filter"]) {
    const input = $(id);
    if (input) input.value = "";
  }
  state.overnightSales = false;
  if (apply) applyOrderFilters();
}

function expandSearchMatchesToBuyerBundles(lines = [], term = "") {
  if (!term) return lines;
  const cglLines = window.OGPendingWork?.matchingCglLines?.(term);
  return filterBuyerBundles(lines, line => (line.searchText || "").includes(term)
    || cglLines?.has(line.id)
    || window.OGPendingShipments?.matchesTracking(line, term));
}

function filterBuyerBundles(lines, matches) {
  const matchingBuyerKeys = new Set(
    lines
      .filter(matches)
      .map(getBuyerKey)
      .filter(Boolean)
  );
  if (!matchingBuyerKeys.size) return [];
  return lines.filter((line) => matchingBuyerKeys.has(getBuyerKey(line)));
}

function filterBuyersByEarliestPendingPurchase(lines, purchaseDate) {
  const earliestDates = new Map();
  for (const line of lines) {
    if (!isOpenOrderLine(line)) continue;
    const order = line.order || getOrderFromLine(line);
    const field = ["sale_date", "paid_on_date"].find(key => order?.[key]);
    const date = field ? toOrderDateInputValue(order, field) : "";
    if (!date) continue;
    const buyerKey = getBuyerKey(line);
    if (!earliestDates.has(buyerKey) || date < earliestDates.get(buyerKey)) earliestDates.set(buyerKey, date);
  }
  return lines.filter(line => earliestDates.get(getBuyerKey(line)) === purchaseDate);
}

const saleTimeZone = "America/New_York";
const saleHour = new Intl.DateTimeFormat("en-US", {timeZone: saleTimeZone, hour: "2-digit", hourCycle: "h23"});
const saleDayLabel = new Intl.DateTimeFormat("en-US", {timeZone: "UTC", month: "short", day: "numeric"});

function readQueueDate(id) {
  const value = $(id)?.value || "";
  // Some browsers render a date field as ordinary text.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : "";
}

function getOvernightSaleWindow(saleDate, now = new Date()) {
  const endDay = saleDate || getEbayShippingDay(now, saleTimeZone);
  // Subtract a calendar day, not 24 hours from the current instant across DST.
  const previous = new Date(`${endDay}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const startDay = previous.toISOString().slice(0, 10);
  const label = `${saleDayLabel.format(previous)}, 6 PM – ${saleDayLabel.format(new Date(endDay))}, 8 AM ET`;
  return {startDay, endDay, now, label};
}

function matchesQueueDate(value, saleDate, overnight, dayOnly = false) {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  // A date-only CSV import has no reliable time for an overnight match.
  if (dayOnly) return !overnight && date.toISOString().slice(0, 10) === saleDate;
  const day = getEbayShippingDay(date, saleTimeZone);
  if (!overnight) return day === saleDate;
  if (date > overnight.now || (day !== overnight.startDay && day !== overnight.endDay)) return false;
  const hour = Number(saleHour.format(date));
  return day === overnight.startDay ? hour >= 18 : hour < 8;
}

function filterPendingSales(lines, saleDate, overnight, field = "sale_date") {
  return lines.filter(line => {
    if (!isOpenOrderLine(line)) return false;
    const order = line.order || getOrderFromLine(line);
    return order?.[field] && matchesQueueDate(order[field], saleDate, overnight, getOrderDatePrecision(order, field) === "day");
  });
}

function renderOrderDueFilters() {
  const fulfilled = $("order-status-filter")?.value === "fulfilled";
  if (fulfilled) {
    state.orderDueFilter = "all";
    clearOrderCreatedDateFilter({ apply: false });
  }
  const dateInput = $("order-created-date-filter");
  if (dateInput) {
    dateInput.disabled = fulfilled;
    dateInput.classList.toggle("is-active", Boolean(dateInput.value));
  }
  $("clear-order-created-date-filter")?.classList.toggle("hidden", !dateInput?.value);
  document.querySelectorAll("[data-order-due-filter]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.orderDueFilter === state.orderDueFilter));
    button.disabled = fulfilled && button.dataset.orderDueFilter !== "all";
  });
}

function renderSaleFilters(saleDate, overnight, createdDate, fulfilled) {
  const input = $("order-sale-date-filter");
  if (!input) return;
  const night = $("orders-since-last-night");
  const all = $("all-sale-dates");
  const basis = $("order-date-basis");
  const paid = basis.value === "paid_on_date";
  basis.disabled = input.disabled = night.disabled = all.disabled = fulfilled;
  input.classList.toggle("is-active", Boolean(saleDate));
  $("sale-date-label").textContent = overnight ? "Ending date" : paid ? "Payment date" : "Sale date";
  $("overnight-label").textContent = saleDate ? "Overnight" : "Since last night";
  night.title = saleDate ? "From 6 PM the previous evening to 8 AM on the selected date" : "From 6 PM yesterday to 8 AM today";
  night.setAttribute("aria-pressed", String(Boolean(overnight)));
  all.setAttribute("aria-pressed", String(!saleDate && !overnight && !createdDate));
  const period = overnight?.label || (saleDate ? `Full day · ${saleDayLabel.format(new Date(saleDate))}, ${saleDate.slice(0,4)} ET` : "");
  const range = paid && period ? `Paid · ${period}` : period;
  const label = range || (createdDate ? `Earliest pending purchase · ${createdDate}` : "");
  $("queue-sale-filter-summary").textContent = label ? `Active · ${label}` : "";
  $("sale-results").hidden = !range;
  if (range) {
    const count = state.filteredOrders.reduce((total, line) => total + getRemainingLineQuantity(line), 0);
    $("sale-results-count").textContent = `${range} · ${count.toLocaleString()} ${count === 1 ? "item" : "items"}`;
  }
}

function applyOrderFilters() {
  const term = String($("order-search")?.value || "").trim().toLowerCase();
  const statusMode = $("order-status-filter")?.value || "pending";
  renderOrderDueFilters();
  const createdDate = readQueueDate("order-created-date-filter");
  const saleDate = readQueueDate("order-sale-date-filter");
  const overnight = state.overnightSales ? getOvernightSaleWindow(saleDate) : null;
  const filterByDue = ["overdue", "today", "tomorrow"].includes(state.orderDueFilter);
  const keepBuyerGroups = Boolean(createdDate) || filterByDue;
  let filtered = [...state.orders];

  // Determine each customer's oldest pending purchase before other filters can narrow the group.
  if (createdDate) filtered = filterBuyersByEarliestPendingPurchase(filtered, createdDate);
  // Narrow the actual sales first so buyer searches and shipping filters cannot bring older items back.
  if (saleDate || overnight) filtered = filterPendingSales(filtered, saleDate, overnight, $("order-date-basis")?.value);

  if (isCancellationReviewMode(statusMode)) {
    filtered = keepBuyerGroups ? filterBuyerBundles(filtered, isActiveCancellationReviewLine) : filtered.filter(isActiveCancellationReviewLine);
  }

  if (filterByDue) {
    filtered = filterBuyerBundles(filtered, line => isOpenOrderLine(line)
      && getOrderUrgency(line.order?.ship_by_date, line.order)?.level === state.orderDueFilter);
  }

  if (state.selectedLiveLot) {
    const matchesBag = line => state.liveLotMatchedLineIds.has(line.id);
    filtered = keepBuyerGroups ? filterBuyerBundles(filtered, matchesBag) : filtered.filter(matchesBag);
  }

  if (state.ebayLaunchBuyerKeys.size) {
    filtered = filtered.filter((line) => state.ebayLaunchBuyerKeys.has(getBuyerKey(line)));
  } else if (state.ebayLaunchOrderNumbers.size) {
    const matchesLaunch = line => state.ebayLaunchOrderNumbers.has(normalizeEbayOrderNumber(getOrderFromLine(line).order_number));
    filtered = keepBuyerGroups ? filterBuyerBundles(filtered, matchesLaunch) : filtered.filter(matchesLaunch);
  }

  filtered = expandSearchMatchesToBuyerBundles(filtered, term);
  filtered = window.OGPendingBuyerRefunds?.filter?.(filtered) || filtered;
  filtered = filterOrderHoldReasons(filtered);
  renderQueueFinanceFilterCount();

  state.filteredOrders = window.OGPendingWork?.filter(filtered) || filtered;
  renderSaleFilters(saleDate, overnight, createdDate, statusMode === "fulfilled");
  renderSummaryStrip();
  renderCancellationReviewIndicator();
  renderAdminOrderActions();
  renderLiveLotOrderMatches();
  renderOrders();
  orderDeadlineSignature = getOrderDeadlineSignature();
}

function renderQueueFinanceFilterCount() {
  const badge = $("queue-finance-active");
  if (!badge) return;
  const count = ["pending-hold-reason", "pending-hold-release-date", "buyer-refund-filter", "buyer-refund-timing"]
    .map(id => $(id)?.value).filter(value => value && value !== "all").length;
  badge.hidden = count === 0;
  badge.textContent = count ? `${count} active` : "";
}

function clearEbayLaunchFilter({ apply = true } = {}) {
  if (!state.ebayLaunchOrderNumbers.size && !state.ebayLaunchBuyerKeys.size && !state.ebayLaunchSnapshot && !state.ebayLaunchAllOrderNumbers.size && !state.ebayLaunchTotalCount) return;
  state.ebayLaunchOrderNumbers.clear();
  state.ebayLaunchBuyerKeys.clear();
  state.ebayLaunchAllOrderNumbers.clear();
  state.ebayLaunchSelectedCount = 0;
  state.ebayLaunchTotalCount = 0;
  state.ebayLaunchSnapshot = null;
  if (apply) applyOrderFilters();
}

async function applyEbayLaunchOrderSelection() {
  const orderNumbers = getRequestedEbayOrderNumbers();
  if (!orderNumbers.length) return;
  state.orderDueFilter = "all";
  clearOrderCreatedDateFilter({ apply: false });

  state.ebayLaunchSnapshot = getRequestedEbayOrderSnapshot();
  state.ebayLaunchOrderNumbers = new Set(orderNumbers);
  state.ebayLaunchAllOrderNumbers = new Set(getRequestedEbayAllOrderNumbers());
  state.ebayLaunchSelectedCount = getRequestedPositiveIntegerParam("ebaySelectedCount") || orderNumbers.length;
  state.ebayLaunchTotalCount = getRequestedPositiveIntegerParam("ebayTotalCount") || state.ebayLaunchAllOrderNumbers.size || orderNumbers.length;
  state.ebayLaunchBuyerKeys.clear();
  clearLiveLotSelection({ render: false });
  let matches = state.orders.filter((line) => state.ebayLaunchOrderNumbers.has(normalizeEbayOrderNumber(getOrderFromLine(line).order_number)));
  let lookupError = null;
  if (!matches.length) {
    try {
      await ensureExtensionOrderLinesLoaded({ orderNumbers });
      matches = state.orders.filter((line) => state.ebayLaunchOrderNumbers.has(normalizeEbayOrderNumber(getOrderFromLine(line).order_number)));
    } catch (error) {
      lookupError = error;
      console.warn("Could not look up eBay launch order in pending/cancellation queue:", error);
    }
  }

  if (!matches.length) {
    applyOrderFilters();
    const joined = orderNumbers.join(", ");
    const snapshotSummary = formatEbaySnapshotSummary(state.ebayLaunchSnapshot);
    const pageDetails = snapshotSummary ? ` Page data: ${snapshotSummary}.` : "";
    const lookupDetails = lookupError?.message ? ` Lookup error: ${lookupError.message}` : "";
    setStatus(`No pending or cancellation order line matched eBay order ${joined}.${pageDetails}${lookupDetails} Make sure the latest eBay report was imported.`, "error");
    return;
  }

  state.ebayLaunchBuyerKeys.clear();
  applyOrderFilters();
  const openMatch = matches.find(isOpenOrderLine) || matches[0];
  if (openMatch) {
    selectOrderLine(openMatch.id);
  }
  const foundNumbers = new Set(matches.map((line) => normalizeEbayOrderNumber(getOrderFromLine(line).order_number)).filter(Boolean));
  const missing = orderNumbers.filter((orderNumber) => !foundNumbers.has(orderNumber));
  const visibleBuyerLines = state.filteredOrders.length;
  let message = missing.length
    ? `Opened ${matches.length.toLocaleString()} matching line(s). Missing from pending orders: ${missing.join(", ")}.`
    : `Opened ${matches.length.toLocaleString()} matching eBay label line(s). Showing ${visibleBuyerLines.toLocaleString()} pending line(s) for that buyer.`;
  const snapshotSummary = formatEbaySnapshotSummary(state.ebayLaunchSnapshot);
  if (snapshotSummary) message += ` eBay page data: ${snapshotSummary}.`;
  message += state.checkoutStoreId ? " Refresh returns to the full queue." : " Select the checkout store before packing.";
  setStatus(message, missing.length ? "error" : "info");
  if (state.checkoutStoreId && openMatch && isOpenOrderLine(openMatch)) {
    setTimeout(() => openWorkerNoInventoryModal({ autoRequestPhoto: true }), 250);
  }
}

function scrollPendingBuyerSearchResultIntoView(buyerKey = "") {
  window.setTimeout(() => {
    const cards = [...document.querySelectorAll(".buyer-order-card")];
    const card = cards.find((entry) => entry.dataset.buyerKey === buyerKey) || cards[0];
    const target = card || $("orders-list") || $("order-search");
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!card) return;
    card.classList.add("is-video-winner-focus");
    window.setTimeout(() => card.classList.remove("is-video-winner-focus"), 1600);
  }, 80);
}

function focusEbayBuyerFromVideoReceipt(payload = {}) {
  const buyerUsername = normalizeEbayBuyerUsername(payload.buyerUsername || payload.username || "");
  if (!buyerUsername) {
    return { ok: false, error: "No eBay buyer username was provided." };
  }

  const buyerKey = buyerUsername.toLowerCase();
  clearEbayLaunchFilter({ apply: false });
  clearOrderCreatedDateFilter({ apply: false });
  clearLiveLotSelection({ render: false });
  clearSelection();
  setBuyerGroupExpanded(buyerKey, true, { render: false });

  const exactMatches = state.orders.filter((line) => getBuyerKey(line) === buyerKey);
  const searchInput = $("order-search");
  if (searchInput) {
    searchInput.value = buyerUsername;
    searchInput.focus({ preventScroll: true });
    searchInput.select();
  }
  applyOrderFilters();
  scrollPendingBuyerSearchResultIntoView(buyerKey);

  if (exactMatches.length) {
    setStatus(`Filtered pending orders to eBay winner ${buyerUsername}.`, "info");
    return {
      ok: true,
      buyerUsername,
      matched: true,
      lineCount: exactMatches.length,
      orderNumbers: [...new Set(exactMatches.map((line) => line.order?.order_number).filter(Boolean))],
    };
  }

  setStatus(`No exact pending buyer match for ${buyerUsername}. Search was filled so you can review manually.`, "error");
  return {
    ok: true,
    buyerUsername,
    matched: false,
    lineCount: 0,
  };
}

function applyRequestedEbayBuyerSelection() {
  const buyerUsername = getRequestedEbayBuyerUsername();
  if (!buyerUsername) return false;
  focusEbayBuyerFromVideoReceipt({
    buyerUsername,
    source: "url",
    pageUrl: window.location.href,
  });
  return true;
}

function getEbayFocusBuyerRequestKey(payload = {}) {
  const buyerUsername = normalizeEbayBuyerUsername(payload.buyerUsername || payload.username || "");
  return [
    buyerUsername.toLowerCase(),
    payload.requestedAt || "",
    payload.capturedAt || "",
    payload.pageUrl || "",
  ].filter(Boolean).join("|");
}

function renderRemainingBuyerCount(message = "") {
  const counter = $("buyer-remaining-count");
  if (!counter) return;
  counter.hidden = $("order-status-filter")?.value === "fulfilled";
  const count = new Set(state.filteredOrders.filter(isOpenOrderLine).map(getBuyerKey)).size;
  counter.textContent = message || `${count.toLocaleString()} customer${count === 1 ? "" : "s"} remaining`;
}

function renderPendingOrderSummaryLoading() {
  renderRemainingBuyerCount("Loading...");
  resetPendingOrderMoneySummary("Loading value…");
  $("summary-pending").textContent = "Loading";
  $("summary-pending-lines").textContent = "Checking eBay queue...";
  $("summary-overdue-orders").textContent = "Loading";
  $("summary-overdue-lines").textContent = "Checking due dates...";
  $("summary-today-orders").textContent = "Loading";
  $("summary-today-lines").textContent = "Checking due dates...";
  $("summary-tomorrow-orders").textContent = "Loading";
  $("summary-tomorrow-lines").textContent = "Checking due dates...";
  for (const id of ["summary-not-found", "phone-summary-not-found", "summary-missing-boxes", "phone-summary-missing-boxes", "summary-cgl-remake", "phone-summary-cgl-remake"]) { const el = $(id); if (el) el.textContent = "…"; }
  $("order-count-pill").textContent = "Loading orders";
  const cancellationCount = $("cancellation-review-count");
  if (cancellationCount) cancellationCount.textContent = "0";
  $("cancellation-review-toggle")?.classList.remove("has-cancellations");
}

function renderPendingOrderSummaryError() {
  renderRemainingBuyerCount("Count unavailable");
  resetPendingOrderMoneySummary("Value unavailable");
  for (const id of ["summary-pending", "summary-overdue-orders", "summary-today-orders", "summary-tomorrow-orders"]) {
    $(id).textContent = "Unavailable";
  }
  for (const id of ["summary-pending-lines", "summary-overdue-lines", "summary-today-lines", "summary-tomorrow-lines"]) {
    $(id).textContent = "Refresh to try again";
  }
  $("order-count-pill").textContent = "Could not load orders";
  for (const id of ["summary-not-found", "phone-summary-not-found", "summary-missing-boxes", "phone-summary-missing-boxes", "summary-cgl-remake", "phone-summary-cgl-remake"]) { const el = $(id); if (el) el.textContent = "Unavailable"; }
}

function getPendingOrderLineAmounts(line) {
  const cents = value => value == null || String(value).trim() === "" || !Number.isFinite(Number(value)) || Number(value) < 0
    ? null : Math.round(Number(value) * 100);
  const order = getOrderFromLine(line);
  const rawLine = line.raw_payload?.line || {};
  const financials = order.raw_payload?.order || {};
  const currency = rawLine.total?.currency || rawLine.lineItemCost?.currency || financials.pricingSummary?.total?.currency;
  // Older net_payout fields can be estimates before marketplace fees. Prefer the
  // actual fee, or a labeled estimate, allocated over ALL original order lines.
  const orderLines = Array.isArray(financials.lineItems) ? financials.lineItems : [];
  const lineItemId = rawLine.lineItemId || line.transaction_id;
  const matches = orderLines.filter(item => lineItemId && item.lineItemId === lineItemId);
  const itemMatches = orderLines.filter(item => line.item_number && String(item.legacyItemId) === String(line.item_number));
  const matched = matches.length === 1 ? matches[0] : itemMatches.length === 1 ? itemMatches[0] : null;
  if (currency && currency !== "USD") return { gross: null, shipping: null, fee: null };
  const item = matched || rawLine;
  const usd = amount => amount?.currency === "USD" ? cents(amount.value) : null;
  const isApi = line.raw_payload?.source === "ebay_fulfillment_api" || Boolean(rawLine.lineItemId) || orderLines.length > 0;
  // API lineItemCost already covers the entire quantity and excludes shipping/tax.
  // Imported sold_for is a unit price; total_price can include shipping and tax.
  let gross = usd(item.discountedLineItemCost ?? item.lineItemCost);
  if (gross == null && !isApi) {
    const unit = cents(line.sold_for);
    const quantity = Number(line.quantity ?? 1);
    if (unit != null && Number.isInteger(quantity) && quantity > 0) gross = unit * quantity;
  }
  let shipping = isApi ? usd(item.deliveryCost?.shippingCost) : cents(line.shipping_and_handling);
  let fee = null, feeSource = "unavailable";
  if (matched && window.OGLiveReportFinances) {
    const result = window.OGLiveReportFinances.forItem({ amount: gross == null ? null : gross / 100 }, {
      line: { ...line, raw_payload: { line: matched } },
      order: { ...order, financials },
    });
    shipping = result.shipping;
    fee = result.fee;
    feeSource = result.source;
  }
  // Imported checkout totals include shipping/tax. They are only an estimation
  // basis, never evidence that marketplace fees have already been deducted.
  const estimateBasis = !isApi && gross != null && shipping != null
    ? Math.max(gross + shipping, cents(line.total_price) ?? 0) : null;
  return { gross, shipping, fee, feeSource, estimateBasis };
}

function getPendingOrderAmountMap(lines) {
  const amounts = new Map(lines.map(line => [line, getPendingOrderLineAmounts(line)]));
  const importedOrders = new Map();
  for (const line of lines) {
    if (amounts.get(line).estimateBasis == null) continue;
    const order = getOrderFromLine(line);
    const key = line.order_id || order.id || order.order_number || line;
    if (!importedOrders.has(key)) importedOrders.set(key, []);
    importedOrders.get(key).push(line);
  }
  for (const rows of importedOrders.values()) {
    if (!window.OGLiveReportFinances) continue;
    const weights = rows.map(line => amounts.get(line).estimateBasis);
    const knownBasis = weights.reduce((sum, value) => sum + value, 0);
    const orderTotal = Number(getOrderFromLine(rows[0]).total_price);
    const basis = Math.max(knownBasis, Number.isFinite(orderTotal) ? Math.round(orderTotal * 100) : 0);
    const keys = rows.map((line, index) => line.id || line.transaction_id || String(index));
    // Reserve the share belonging to closed/unloaded lines when the imported
    // order total is larger. Never charge the fixed estimate once per item line.
    if (basis > knownBasis) { weights.push(basis - knownBasis); keys.push("unloaded-lines"); }
    const estimate = window.OGLiveReportFinances.forItem({ amount: basis / 100 });
    const allocated = window.OGLiveReportFinances.allocate(estimate.fee, weights, keys);
    rows.forEach((line, index) => Object.assign(amounts.get(line), {
      fee: allocated[index], feeSource: "estimated",
    }));
  }
  return amounts;
}

function getPendingOrderMoneySummary(lines, amounts = getPendingOrderAmountMap(lines)) {
  let gross = 0, shipping = 0, fees = 0, estimatedFees = 0, estimatedFeeLines = 0, missingPrices = 0, missingShipping = 0, missingFees = 0;
  for (const line of lines) {
    const value = amounts.get(line) || getPendingOrderLineAmounts(line);
    if (value.gross == null) missingPrices += 1;
    else gross += value.gross;
    if (value.shipping == null) missingShipping += 1;
    else shipping += value.shipping;
    if (value.fee == null) missingFees += 1;
    else fees += value.fee;
    if (value.fee != null && value.feeSource === "estimated") {
      estimatedFees += value.fee;
      estimatedFeeLines += 1;
    }
  }
  return { gross, shipping, fees, estimatedFees, estimatedFeeLines, missingPrices, missingShipping, missingFees,
    afterFees: missingPrices || missingShipping || missingFees ? null : gross + shipping - fees };
}

// The phone filters show the same unfiltered buyer batches as the desktop summary.
function renderPhoneQueueRow(bucket, { buyers, lines, value, shipping = "", fees = "" }) {
  const cells = { buyers: buyers?.toLocaleString() ?? "—", lines: lines?.toLocaleString() ?? "—", value, shipping, fees };
  for (const [field, text] of Object.entries(cells)) {
    const cell = $(`phone-summary-${bucket}-${field}`);
    if (cell && cell.textContent !== text) cell.textContent = text;
  }
}

function resetPendingOrderMoneySummary(message) {
  for (const bucket of ["pending", "overdue", "today", "tomorrow"]) {
    const value = $(`summary-${bucket}-value`);
    const fees = $(`summary-${bucket}-fees`);
    const shipping = $(`summary-${bucket}-shipping`);
    renderPhoneQueueRow(bucket, { value: message });
    if (value) value.textContent = message;
    if (fees) fees.textContent = "";
    if (shipping) shipping.textContent = "";
  }
}

function renderPendingOrderMoneySummary(bucket, lines, amounts, buyers) {
  const value = $(`summary-${bucket}-value`);
  const fees = $(`summary-${bucket}-fees`);
  const shipping = $(`summary-${bucket}-shipping`);
  if (!value || !fees) return;
  const totals = getPendingOrderMoneySummary(lines, amounts);
  const gross = formatMoney(totals.gross / 100);
  value.textContent = `${gross} ${totals.missingPrices ? "known item sales" : "item sales"} · before fees`;
  if (shipping) shipping.textContent = `Shipping collected: ${formatMoney(totals.shipping / 100)}${totals.missingShipping ? ` known · ${totals.missingShipping} line${totals.missingShipping === 1 ? "" : "s"} unavailable` : ""}`;
  fees.textContent = totals.missingPrices
    ? `${totals.missingPrices} line price${totals.missingPrices === 1 ? "" : "s"} unavailable; after-fee total unavailable`
    : totals.missingShipping
      ? "After-fee total unavailable · shipping details incomplete"
      : totals.missingFees
      ? `After-fee total unavailable · fees missing for ${totals.missingFees} of ${lines.length} lines`
      : lines.length ? `${formatMoney(totals.afterFees / 100)} items + shipping after eBay fees` : "No open item lines";
  if (totals.estimatedFeeLines) fees.textContent += ` · ${formatMoney(totals.estimatedFees / 100)} of fees estimated`;
  renderPhoneQueueRow(bucket, {
    buyers, lines: lines.length,
    value: !totals.missingPrices ? gross : totals.missingPrices === lines.length ? "Unavailable" : `${gross} known`,
    shipping: shipping?.textContent, fees: fees.textContent,
  });
}

function renderSummaryStrip() {
  const openLines = state.orders.filter(isOpenOrderLine);
  const openGroups = groupLinesByBuyer(openLines);
  const openOrderCount = new Set(openLines
    .map((line) => normalizeEbayOrderNumber(line.order?.order_number) || line.order?.order_number)
    .filter(Boolean)).size;
  const urgencyCounts = {
    overdue: { groups: 0, lines: 0 },
    today: { groups: 0, lines: 0 },
    tomorrow: { groups: 0, lines: 0 },
  };
  const urgencyLines = { overdue: [], today: [], tomorrow: [] };
  const amounts = getPendingOrderAmountMap(state.orders);

  openGroups.forEach((group) => {
    const lines = group.lines.filter(isOpenOrderLine);
    const buckets = new Set(lines.map(line => getOrderUrgency(line.order?.ship_by_date, line.order)?.level));
    for (const bucket of buckets) {
      if (!urgencyCounts[bucket]) continue;
      urgencyCounts[bucket].groups += 1;
      urgencyCounts[bucket].lines += lines.length;
      urgencyLines[bucket].push(...lines);
    }
  });

  $("summary-pending").textContent = `${openOrderCount.toLocaleString()} order${openOrderCount === 1 ? "" : "s"}`;
  $("summary-pending-lines").textContent = `${openLines.length.toLocaleString()} item line${openLines.length === 1 ? "" : "s"} - ${openGroups.length.toLocaleString()} buyer group${openGroups.length === 1 ? "" : "s"}`;
  $("summary-overdue-orders").textContent = `${urgencyCounts.overdue.groups.toLocaleString()} group${urgencyCounts.overdue.groups === 1 ? "" : "s"}`;
  $("summary-overdue-lines").textContent = `${urgencyCounts.overdue.lines.toLocaleString()} item line${urgencyCounts.overdue.lines === 1 ? "" : "s"}`;
  $("summary-today-orders").textContent = `${urgencyCounts.today.groups.toLocaleString()} group${urgencyCounts.today.groups === 1 ? "" : "s"}`;
  $("summary-today-lines").textContent = `${urgencyCounts.today.lines.toLocaleString()} item line${urgencyCounts.today.lines === 1 ? "" : "s"}`;
  $("summary-tomorrow-orders").textContent = `${urgencyCounts.tomorrow.groups.toLocaleString()} group${urgencyCounts.tomorrow.groups === 1 ? "" : "s"}`;
  $("summary-tomorrow-lines").textContent = `${urgencyCounts.tomorrow.lines.toLocaleString()} item line${urgencyCounts.tomorrow.lines === 1 ? "" : "s"}`;
  renderPendingOrderMoneySummary("pending", openLines, amounts, openGroups.length);
  for (const bucket of Object.keys(urgencyLines)) {
    renderPendingOrderMoneySummary(bucket, urgencyLines[bucket], amounts, urgencyCounts[bucket].groups);
  }
  const buyerGroupCount = groupLinesByBuyer(state.filteredOrders).length;
  const visibleLineCount = state.filteredOrders.length;
  $("order-count-pill").textContent = `${visibleLineCount.toLocaleString()} line${visibleLineCount === 1 ? "" : "s"} / ${buyerGroupCount.toLocaleString()} buyer${buyerGroupCount === 1 ? "" : "s"}`;
  renderRemainingBuyerCount();
  window.OGPendingWork?.summaryCounts();
}

function renderCancellationReviewIndicator() {
  const button = $("cancellation-review-toggle");
  const countEl = $("cancellation-review-count");
  if (!button) return;
  const activeLines = getActiveCancellationReviewLines(state.orders);
  const activeGroups = groupLinesByBuyer(activeLines);
  const lineCount = activeLines.length;
  const groupCount = activeGroups.length;
  const isActive = isCancellationReviewMode();
  const label = lineCount.toLocaleString();
  if (countEl) countEl.textContent = label;
  button.classList.toggle("has-cancellations", lineCount > 0);
  button.classList.toggle("is-active", isActive);
  button.setAttribute("aria-pressed", isActive ? "true" : "false");
  button.title = lineCount
    ? `${lineCount.toLocaleString()} pending line${lineCount === 1 ? "" : "s"} in ${groupCount.toLocaleString()} buyer group${groupCount === 1 ? "" : "s"} have an active eBay cancellation state.`
    : "No active eBay cancellation states are showing in the current pending queue.";
}

function groupLinesByBuyer(lines) {
  const groups = new Map();
  lines.forEach((line) => {
    const key = getBuyerKey(line);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        buyer: getBuyerLabel(line),
        customerNames: new Set(),
        lines: [],
        orderNumbers: new Set(),
        pendingCount: 0,
        totalQuantity: 0,
        totalValue: 0,
        nextShipBy: null,
        earliestPendingOrderCreatedAt: null,
      });
    }

    const group = groups.get(key);
    group.lines.push(line);
    const customerName = getLineCustomerName(line);
    if (customerName) group.customerNames.add(customerName);
    if (line.order?.order_number) group.orderNumbers.add(line.order.order_number);
    if (isOpenOrderLine(line)) group.pendingCount += 1;
    group.totalQuantity += Number(line.quantity || 0);
    group.totalValue += Number(line.total_price || line.sold_for || 0);

    const shipBy = line.order?.ship_by_date ? new Date(line.order.ship_by_date) : null;
    if (shipBy && !Number.isNaN(shipBy.getTime())) {
      const current = group.nextShipBy ? new Date(group.nextShipBy) : null;
      if (!current || shipBy < current) group.nextShipBy = line.order.ship_by_date;
    }

    if (isOpenOrderLine(line)) {
      const createdAt = line.orderCreatedAt || getOrderCreatedAt(line);
      const createdTime = getOrderCreatedTimestamp(createdAt);
      const currentTime = getOrderCreatedTimestamp(group.earliestPendingOrderCreatedAt);
      if (createdTime < currentTime) group.earliestPendingOrderCreatedAt = createdAt;
    }
  });

  groups.forEach((group) => {
    if (!group.earliestPendingOrderCreatedAt && group.lines.length) {
      group.earliestPendingOrderCreatedAt = group.lines
        .map((line) => line.orderCreatedAt || getOrderCreatedAt(line))
        .filter(Boolean)
        .sort((a, b) => getOrderCreatedTimestamp(a) - getOrderCreatedTimestamp(b))[0] || null;
    }
    group.lines.sort((a, b) =>
      getOrderCreatedTimestamp(a.orderCreatedAt || getOrderCreatedAt(a))
      - getOrderCreatedTimestamp(b.orderCreatedAt || getOrderCreatedAt(b))
      || getShipTimestamp(a.order?.ship_by_date) - getShipTimestamp(b.order?.ship_by_date)
      || String(a.item_title || "").localeCompare(String(b.item_title || ""), undefined, { sensitivity: "base" })
    );
  });

  return sortBuyerGroups([...groups.values()]);
}

function getLineVideoReceiptPhotoCount(line = {}) {
  const savedCount = Number(line.video_receipt_photo_count || 0);
  if (!line?.id) return savedCount;
  const liveCount = getVideoReceiptEvidencePhotosForLine(line).length;
  return Math.max(savedCount, liveCount);
}

function getLineNoteCount(line = {}) {
  return Math.max(0, Number(line.line_note_count || 0));
}

const itemSearchBusy = new Set();
const itemSearchReadVersions = new Map();
function isItemFound(line) {
  return line.item_search?.is_missing === false;
}
// Use the signed account first. Older queue snapshots may have only the signer's email.
function foundByKey(search) {
  if (!search) return "";
  if (search.updated_by) return search.updated_by === state.user?.id ? "me" : "id:" + search.updated_by;
  const email = String(search.updated_by_email || "").trim().toLowerCase();
  if (!email.includes("@")) return "";
  if (email === String(state.user?.email || state.employee?.email || "").trim().toLowerCase()) return "me";
  const person = state.orderTaskAssignees?.find(p => p.email?.trim().toLowerCase() === email);
  return person?.user_id ? "id:" + person.user_id : "email:" + email;
}
function getLatestFoundItem(lines = state.filteredOrders, finder = "") {
  return lines.reduce((latest, line) => {
    if (!isOpenOrderLine(line) || !isItemFound(line) || (finder && foundByKey(line.item_search) !== finder)) return latest;
    return !latest || (Date.parse(line.item_search.updated_at) || 0) > (Date.parse(latest.item_search.updated_at) || 0) ? line : latest;
  }, null);
}
function foundItemLabel(line) {
  return `${line.order?.buyer_username || "Customer"} · ${line.item_title || "Item"}`;
}
function repaintLatestFoundButton() {
  const button = $("jump-latest-found");
  if (!button) return;
  const line = getLatestFoundItem(state.filteredOrders, "me");
  button.disabled = !line;
  const context = button.querySelector("small");
  if (context) context.textContent = line ? foundItemLabel(line) : "";
  button.title = line ? `Your latest find · ${foundItemLabel(line)}` : "You haven't marked any items found in this view";
  if ($("found-by-dialog")?.open) renderLatestFinders();
}
function renderLatestFinders() {
  const dialog = $("found-by-dialog");
  const focused = dialog.querySelector("button[data-finder]:focus")?.dataset.finder;
  const latest = new Map();
  for (const line of state.filteredOrders) {
    if (!isOpenOrderLine(line) || !isItemFound(line)) continue;
    const key = foundByKey(line.item_search);
    if (!key) continue;
    const time = Date.parse(line.item_search.updated_at) || 0;
    if (!latest.has(key) || time > latest.get(key).time) latest.set(key, {key, line, time});
  }
  function row({key, line}) {
    const search = line.item_search;
    const staff = state.orderTaskAssignees?.find(person => search.updated_by
      ? person.user_id === search.updated_by
      : person.email?.toLowerCase() === search.updated_by_email?.toLowerCase());
    const name = key === "me" ? "You" : staff?.display_name || search.updated_by_email || "Staff";
    return `<button type="button" class="finder-choice" data-finder="${escapeHtml(key)}">
      <strong>${escapeHtml(name)}</strong><time>${escapeHtml(formatDate(search.updated_at))}</time>
      <span>${escapeHtml(foundItemLabel(line))}</span>
    </button>`;
  }
  const mine = latest.get("me");
  latest.delete("me");
  const team = [...latest.values()].sort((a,b) => b.time - a.time);
  $("found-by-me").innerHTML = mine ? row(mine) : '<p class="pending-work-hint">No finds by you in this view.</p>';
  $("found-by-others").innerHTML = team.map(row).join("") || '<p class="pending-work-hint">No finds by other users in this view.</p>';
  if (focused) (dialog.querySelector(`[data-finder="${CSS.escape(focused)}"]`) || $("found-by-close")).focus({preventScroll:true});
}
function setupLatestFound() {
  $("jump-latest-found")?.addEventListener("click", () => jumpToLatestFoundItem());
  const dialog = $("found-by-dialog");
  if (!dialog) return;
  $("found-by-staff").onclick = () => {
    renderLatestFinders();
    dialog.showModal();
  };
  $("found-by-close").onclick = () => dialog.close();
  dialog.onkeydown = event => event.stopPropagation();
  dialog.onclick = event => {
    const person = event.target.closest("[data-finder]");
    if (!person || state.busy) return;
    dialog.close();
    jumpToLatestFoundItem("", person.dataset.finder);
  };
}
let itemFoundJumpVersion = 0;
function jumpToLatestFoundItem(buyerKey = "", finder = "me") {
  if (state.busy) return;
  const candidates = state.filteredOrders.filter(line => !buyerKey || getBuyerKey(line) === buyerKey);
  const line = getLatestFoundItem(candidates, buyerKey ? "" : finder);
  if (!line) { repaintLatestFoundButton(); return; }
  window.OGPendingBatches?.jump(getBuyerKey(line));
  window.PendingOrdersMobile?.closeTools({restoreFocus: false});
  $("fulfillment-workflow")?.classList.add("hidden");
  document.body.classList.remove("pending-order-detail-open", "pending-mobile-sheet-open");
  window.PendingOrdersMobile?.sync();
  window.OGTaskNotifications?.dismiss();
  const key = getBuyerKey(line);
  const version = ++itemFoundJumpVersion;
  setBuyerGroupExpanded(key, true, {render: false});
  const findTarget = () => [...document.querySelectorAll(".buyer-line-btn[data-line-id]")].find(row => row.dataset.lineId === line.id);
  // Existing rows can be reached immediately. Expand a collapsed customer without
  // opening checkout, changing selections, or rebuilding other customers.
  if (!findTarget()) renderOrders({buyerKey: key});
  let attempts = 0;
  const scrollToLine = () => {
    if (version !== itemFoundJumpVersion || !state.filteredOrders.some(row =>
      row.id === line.id && isOpenOrderLine(row) && isItemFound(row) && (buyerKey || foundByKey(row.item_search) === finder))) return;
    const target = findTarget();
    if (!target) {
      // Groups beyond the initial render chunk appear on subsequent frames.
      if (++attempts < 120) window.requestAnimationFrame(scrollToLine);
      return;
    }
    target.tabIndex = -1;
    target.scrollIntoView({block: "center", behavior: "instant"});
    target.focus({preventScroll: true});
    target.classList.add("is-found-jump-target");
    window.setTimeout(() => target.classList.remove("is-found-jump-target"), 1800);
  };
  scrollToLine();
}
function renderItemSearchStatus(line) {
  const search = line.item_search;
  if (!search) return "";
  const found = isItemFound(line);
  return `<span class="item-search-status ${found ? "is-found" : ""}"><strong>${found ? "✓ Item found" : "Item not found — needs locating"}</strong><small>${escapeHtml(search.updated_by_email || "Staff")} · ${escapeHtml(formatDate(search.updated_at))}</small></span>`;
}
function renderGroupItemSearch(lines) {
  const pending = lines.filter(isOpenOrderLine);
  const missing = pending.filter(line => line.item_search?.is_missing).length;
  const found = pending.filter(isItemFound).length;
  const latest = getLatestFoundItem(pending);
  return (found ? `<button type="button" class="buyer-card-meta-pill item-found-marker" data-jump-found-buyer="${escapeHtml(getBuyerKey(latest))}" title="Jump to this customer's latest found item">✓ ${found} / ${pending.length} items found · Jump to latest</button>` : "")
    + (missing ? `<span class="buyer-card-meta-pill item-search-marker">${missing} item${missing === 1 ? "" : "s"} not found</span>` : "");
}
function renderItemFoundActions(line) {
  const busy = itemSearchBusy.has(line.id), found = isItemFound(line), missing = line.item_search?.is_missing === true;
  const closed = !isOpenOrderLine(line);
  return `<button type="button" class="secondary-btn buyer-line-action-btn item-found-btn" data-item-found="${escapeHtml(line.id)}" aria-pressed="${found}" ${busy || found || closed ? "disabled" : ""}>${busy ? "Saving..." : found ? "✓ Item found" : "Item found"}</button>
    <button type="button" class="secondary-btn buyer-line-action-btn item-search-btn" data-item-search="${escapeHtml(line.id)}" aria-pressed="${missing}" ${busy || missing || closed ? "disabled" : ""}>Item not found</button>`;
}
function repaintItemSearch(lines) {
  const ids = new Set(lines.map(line => line.id));
  document.querySelectorAll("[data-item-search-status]").forEach(element => {
    if (!ids.has(element.dataset.itemSearchStatus)) return;
    const line = state.orders.find(row => row.id === element.dataset.itemSearchStatus);
    if (line) {
      element.innerHTML = renderItemSearchStatus(line);
      element.closest(".buyer-line-btn")?.classList.toggle("is-item-found", isItemFound(line));
    }
  });
  document.querySelectorAll("[data-item-search], [data-item-found]").forEach(button => {
    const id = button.dataset.itemSearch || button.dataset.itemFound;
    if (!ids.has(id)) return;
    const line = state.orders.find(row => row.id === id);
    if (!line) return;
    const foundButton = Boolean(button.dataset.itemFound);
    const pressed = foundButton ? isItemFound(line) : line.item_search?.is_missing === true;
    button.textContent = itemSearchBusy.has(id) ? "Saving..." : foundButton ? (pressed ? "✓ Item found" : "Item found") : "Item not found";
    button.setAttribute("aria-pressed", String(pressed));
    button.disabled = itemSearchBusy.has(id) || pressed || !isOpenOrderLine(line);
  });
  const keys = new Set(lines.map(getBuyerKey));
  document.querySelectorAll(".buyer-order-card").forEach(card => {
    if (keys.has(card.dataset.buyerKey)) {
      const host = card.querySelector("[data-group-item-search]");
      if (host) host.innerHTML = renderGroupItemSearch(state.orders.filter(line => getBuyerKey(line) === card.dataset.buyerKey));
    }
  });
  repaintLatestFoundButton();
  window.OGPendingBatches?.refreshDirectory();
}
async function setItemMissing(lineId, missing) {
  const line = state.orders.find(row => row.id === lineId);
  if (!line || itemSearchBusy.has(lineId)) return;
  itemSearchBusy.add(lineId);
  itemSearchReadVersions.set(lineId, (itemSearchReadVersions.get(lineId) || 0) + 1);
  repaintItemSearch([line]);
  try {
    let saved;
    if (!missing && await window.OGOrderWatches?.checkWatch?.(line)) {
      const result = await window.OGWatchDetails.run(line, "found");
      if (!result) return;
      saved = result.item_search;
    } else {
      const {data, error} = await supabase.rpc("set_pending_order_item_missing", {_order_line_id: lineId, _is_missing: missing});
      if (error) throw error;
      saved = Array.isArray(data) ? data[0] : data;
    }
    if (!saved || saved.order_line_id !== lineId) throw new Error("Could not confirm the item status. Please try again.");
    // A queue refresh may have replaced the object while this save was pending.
    for (const current of [line, ...state.orders.filter(row => row.id === lineId)]) current.item_search = saved;
    setStatus(missing ? "Item marked not found. The team can see which item needs locating." : "Item marked found.", "success");
  } catch (error) { setStatus(error.message || "Could not save the item status.", "error"); }
  finally { itemSearchBusy.delete(lineId); repaintItemSearch([line]); window.OGPendingWork?.itemSearchChanged(); }
}
async function refreshItemSearch(lineIds = state.orders.map(line => line.id)) {
  const ids = [...new Set(lineIds)].filter(id => !itemSearchBusy.has(id));
  for (let offset = 0; offset < ids.length; offset += 300) {
    const chunk = ids.slice(offset, offset + 300);
    const versions = new Map(chunk.map(id => {
      const version = (itemSearchReadVersions.get(id) || 0) + 1;
      itemSearchReadVersions.set(id, version); return [id, version];
    }));
    const {data, error} = await supabase.from("pending_order_item_search").select("*").in("order_line_id", chunk);
    if (error) throw error;
    const records = new Map((data || []).map(row => [row.order_line_id, row]));
    const changed = [];
    state.orders.forEach(line => {
      if (!versions.has(line.id) || itemSearchBusy.has(line.id) || versions.get(line.id) !== itemSearchReadVersions.get(line.id)) return;
      const next = records.get(line.id) || null;
      if (next && line.item_search && new Date(next.updated_at) < new Date(line.item_search.updated_at)) return;
      if (JSON.stringify(next) !== JSON.stringify(line.item_search || null)) { line.item_search = next; changed.push(line); }
    });
    if (changed.length) { repaintItemSearch(changed); window.OGPendingWork?.itemSearchChanged(); }
  }
}
function startItemSearchUpdates() {
  if (!state.user?.id) return;
  const refresh = ids => refreshItemSearch(ids).catch(error => console.warn("Could not refresh item search markers:", error));
  window.OGOrderLiveUpdates?.subscribe(supabase, change => {
    if (change.kind === "item_search" && state.orders.some(line => line.id === change.line_id)) void refresh([change.line_id]);
    else if (change.kind === "reconnected") void refresh();
  });
  const resume = () => { if (document.visibilityState !== "hidden") void refresh(); };
  window.setInterval(resume, 60000);
  window.addEventListener("online", resume);
  document.addEventListener("visibilitychange", resume);
  resume();
}

function getSharedLineNotes(line) {
  const history = state.sharedOrderNoteHistory.get(line.order_id)?.data;
  // Queue summaries mix written notes with media uploads, so only display
  // notes after their origin has been checked against the saved events.
  return history ? getLineNoteHistoryEvents(line, history.tasks, history.events) : [];
}

function renderLineNoteSummary(line) {
  const notes = getSharedLineNotes(line);
  if (!notes.length) return "";
  return `<button type="button" class="buyer-line-note-count" data-line-view-notes="${escapeHtml(line.id)}" title="Read notes from all users">View ${notes.length.toLocaleString()} note${notes.length === 1 ? "" : "s"}</button>
    <span class="buyer-line-note-preview">Note: ${escapeHtml(notes[0].notes)}</span>`;
}

function getQueueTaskAssigneeName(task) {
  const employee = state.orderTaskAssignees.find(person =>
    (person.user_id && person.user_id === task.assigned_to_user_id)
    || (person.id && person.id === task.assigned_to_employee_id));
  return employee?.display_name || task.assignee_name || employee?.email || task.assigned_to_email
    || (isPendingOrderApprovalTask(task) ? "Admin reviewer" : "Assignee not recorded");
}

function getQueueTaskNote(task = {}) {
  const original = String(task.question || task.description || task.title || "Customer task").trim();
  const latest = String(task.latest_note || "").trim();
  return { original, current: task.buyer_followup ? original : latest || original, hasUpdate: Boolean(latest && latest !== original) };
}

function getGroupSharedTasks(lines = []) {
  const entries = new Map();
  for (const orderId of new Set(lines.map(line => line.order_id))) {
    const history = state.sharedOrderNoteHistory.get(orderId)?.data;
    if (!history) continue;
    const eventsByTask = new Map();
    for (const event of history.events) {
      if (!eventsByTask.has(event.task_id)) eventsByTask.set(event.task_id, []);
      eventsByTask.get(event.task_id).push(event);
    }
    for (const task of history.tasks) {
      if (!task.id || entries.has(`order:${task.id}`) || task.order_id !== orderId) continue;
      const line = lines.find(line => line.order_id === orderId && orderTaskMatchesLine(task, line));
      if (!line) continue;
      const events = (eventsByTask.get(task.id) || [])
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      if (!isActiveOrderTask(task) || isHiddenOrderCoordinationTask(task, events) || isVideoReceiptCaptureOrderTask(task)
        || task.metadata?.source === "pending_order_line_note") continue;
      if (!(task.assigned_to_user_id || task.assigned_to_employee_id || task.assigned_to_email
        || isPendingOrderApprovalTask(task) || events.some(event => event.new_assigned_to_user_id))) continue;
      const attachments = new Map();
      for (const event of events) {
        for (const photo of Array.isArray(event.photo_attachments) ? event.photo_attachments : []) {
          if (!photo?.path) continue;
          const key = `${photo.bucket || NO_INVENTORY_EVIDENCE_BUCKET}:${photo.path}`;
          if (!attachments.has(key)) attachments.set(key, { ...photo,
            signed_by_email: photo.signed_by_email || event.signed_by_email,
            created_at: photo.created_at || event.created_at });
        }
      }
      const latestUpdate = events.find(event => String(event.notes || "").trim() === String(task.latest_note || "").trim());
      entries.set(`order:${task.id}`, { kind: "task", task: {...task, source: "order"}, line, created_at: task.created_at,
        notes: getQueueTaskNote(task).current,
        latestUpdate, photo_attachments: [...attachments.values()] });
    }
  }
  for (const buyer of getGroupCustomerTaskKeys(lines)) {
    for (const task of state.customerTaskNotes.get(buyer)?.data || []) {
      const key = `${task.source}:${task.id}`;
      if (entries.has(key) || !isActiveOrderTask(task)) continue;
      // An open task for another (even completed) item is still useful customer
      // context, without making it part of this line's packing assignment.
      const line = task.source === "order" && lines.find(line => line.order_id === task.order_id && orderTaskMatchesLine(task, line));
      entries.set(key, {kind: "task", task, line, created_at: task.created_at,
        notes: getQueueTaskNote(task).current, photo_attachments: []});
    }
  }
  return [...entries.values()];
}

function renderQueueTaskEntry(entry, lines) {
  const { task, line, latestUpdate, photo_attachments: photos } = entry;
  const note = getQueueTaskNote(task);
  const context = !line ? "Customer task" : (task.order_line_ids || []).length === 1
    ? line.item_title || line.item_number || "Order item"
    : (task.order_line_ids || []).length > 1 ? `${task.order_line_ids.length} items` : "Whole order";
  const fileCount = Math.max(photos.length, Number(task.attachment_count) || 0);
  return `<article class="buyer-card-note-preview-item buyer-card-task-preview-item ${task.buyer_followup ? 'buyer-promise-note' : ''}" data-queue-task="${escapeHtml(task.id)}">
    ${task.buyer_followup ? `<strong class="buyer-promise-label">Customer promise · signature required</strong><p class="buyer-promise-hint">Certify fulfillment below, or have an admin defer this promise for this order.</p>${window.OGBuyerPromiseCheckout?.button(lines) || ''}` : ''}
    <div class="buyer-card-note-body${note.hasUpdate ? " buyer-card-task-current" : ""}">
      ${note.hasUpdate && !task.buyer_followup ? `<small class="buyer-card-task-update-label">Latest update${latestUpdate?.created_at ? ` · ${escapeHtml(formatDate(latestUpdate.created_at))}` : ""}${latestUpdate?.signed_by_email ? ` · ${escapeHtml(latestUpdate.signed_by_email)}` : ""}</small>` : ""}
      <p>${escapeHtml(note.current)}</p>
    </div>
    <div class="buyer-card-note-author">
      <strong data-queue-task-assignee="${escapeHtml(task.id)}">Assigned to ${escapeHtml(getQueueTaskAssigneeName(task))}</strong>
      <small>Created ${escapeHtml(formatDate(task.created_at))}</small>
    </div>
    <details class="buyer-card-task-details">
      <summary><span>Task · ${escapeHtml(getOrderTaskStatusLabel(task.status))}${fileCount ? ` · ${fileCount} file${fileCount === 1 ? "" : "s"}` : ""}</span><span>Details</span></summary>
      <div class="buyer-card-note-body buyer-card-task-extra">
      <small>${escapeHtml(context)}${task.created_by_email ? ` · By ${escapeHtml(task.created_by_email)}` : ""}</small>
      ${note.hasUpdate ? `<div class="buyer-card-task-update"><small>${task.buyer_followup ? 'Latest update' : 'Original assignment'}</small><p>${escapeHtml(task.buyer_followup ? task.latest_note : note.original)}</p></div>` : ""}
      <div class="buyer-card-task-links">
        <a class="buyer-line-note-btn" href="team-tasks.html?taskId=${encodeURIComponent(task.id)}">Open task${fileCount && !photos.length ? ` · ${fileCount} file${fileCount === 1 ? "" : "s"}` : ""} ↗</a>
      </div>
      ${photos.length ? `<div class="buyer-card-task-files">${photos.map((photo, index) => `<button type="button" class="buyer-line-note-btn" data-queue-task-photo="${escapeHtml(task.id)}" data-order-id="${escapeHtml(line.order_id)}" data-photo-index="${index}">${escapeHtml(photo.label || `${getEvidenceMediaType(photo) === "video" ? "Video" : "Photo"} ${index + 1}`)}</button>`).join("")}</div>` : ""}
      </div>
    </details>
  </article>`;
}

function openQueueTaskPhoto(button, lines) {
  const entry = getGroupSharedTasks(lines).find(entry => entry.task.id === button.dataset.queueTaskPhoto
    && entry.task.order_id === button.dataset.orderId);
  const photo = entry?.photo_attachments[Number(button.dataset.photoIndex)];
  if (!photo) return;
  const preview = getEvidencePhotoVariantRef(photo, "preview") || {};
  const thumbnail = getEvidencePhotoVariantRef(photo, "thumbnail") || {};
  return openOrderTaskPhoto(photo.bucket, photo.path, {
    label: photo.label || "Task photo", signedBy: photo.signed_by_email, createdAt: photo.created_at,
    previewBucket: preview.bucket, previewPath: preview.path,
    thumbnailBucket: thumbnail.bucket, thumbnailPath: thumbnail.path,
    mediaType: getEvidenceMediaType(photo), returnFocusId: "orders-list",
  });
}

function renderGroupSharedNotes(lines = [], groupKey = "") {
  const createButton = `<div class="buyer-promise-tools">${window.OGBuyerTasks?.button(getGroupCustomerTaskKeys(lines)[0] || '') || ''}</div>`;
  const entries = [];
  const seen = new Set();
  lines.forEach((line) => {
    getSharedLineNotes(line).forEach((event) => {
      if (seen.has(event.id)) return;
      seen.add(event.id);
      entries.push({ ...event, line });
    });
  });
  const noteCount = entries.length;
  const tasks = getGroupSharedTasks(lines);
  entries.push(...tasks);
  if (!entries.length) {
    const loaded = lines.every(line => !line.order_id || state.sharedOrderNoteHistory.get(line.order_id)?.data);
    return createButton + `<p class="phone-only phone-notes-empty">${loaded ? "No notes or tasks yet" : "Loading notes & tasks…"}</p>`;
  }
  entries.sort((a, b) => Number(Boolean(b.task?.buyer_followup)) - Number(Boolean(a.task?.buyer_followup)) || new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const signature = tasks.filter(entry => entry.task.buyer_followup).map(entry => entry.task.id).sort().join(',');
  if (signature && signature !== state.buyerPromiseSignatures.get(groupKey)) state.expandedBuyerNoteKeys.add(groupKey);
  state.buyerPromiseSignatures.set(groupKey, signature);
  const expanded = state.expandedBuyerNoteKeys.has(groupKey);
  const detailsId = `buyer-notes-${encodeURIComponent(groupKey)}`;
  const counts = [noteCount ? `${noteCount} note${noteCount === 1 ? "" : "s"}` : "", tasks.length ? `${tasks.length} task${tasks.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
  const preview = entries[0].notes;
  return createButton + `<section class="buyer-card-note-preview ${expanded ? "is-expanded" : ""}" aria-label="Notes & tasks">
    <button type="button" class="buyer-card-notes-toggle" data-toggle-group-notes aria-expanded="${expanded}" aria-controls="${escapeHtml(detailsId)}">
      <strong>${counts}</strong>
      <span class="buyer-card-notes-summary">${escapeHtml(preview)}</span>
      <span class="buyer-card-notes-action">${expanded ? "Collapse" : "Expand"}</span>
    </button>
    <div id="${escapeHtml(detailsId)}" class="buyer-card-note-details">
      <strong class="buyer-card-notes-title">Notes & tasks · ${counts}</strong>
      ${entries.map((entry) => entry.kind === "task" ? renderQueueTaskEntry(entry, lines) : `<article class="buyer-card-note-preview-item">
      <div class="buyer-card-note-author">
        <strong>${escapeHtml(entry.signed_by_email || (entry.id ? "Author not recorded" : "Saved note"))}</strong>
        ${entry.created_at ? `<small>${escapeHtml(formatDate(entry.created_at))}</small>` : ""}
        ${lines.length > 1 ? `<small>${escapeHtml(getOrderFromLine(entry.line).order_number || "")} · ${escapeHtml(entry.line.item_title || entry.line.item_number || "Order item")}</small>` : ""}
      </div>
      <div class="buyer-card-note-body">
        ${entry.notes ? `<p>${escapeHtml(entry.notes)}</p>` : ""}
        ${entry.photo_attachments?.length ? `<button type="button" class="buyer-line-note-btn" data-group-note-line="${escapeHtml(entry.line.id)}">View ${entry.photo_attachments.length} attachment${entry.photo_attachments.length === 1 ? "" : "s"}</button>` : ""}
      </div>
      </article>`).join("")}
    </div>
  </section>`;
}

async function readSharedOrderNoteHistory(orderId) {
  const readRows = async (table) => {
    const rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from(table)
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) return rows;
    }
  };
  const [tasks, events] = await Promise.all([
    readRows("ebay_order_tasks"), readRows("ebay_order_task_events"),
  ]);
  return { tasks, events };
}

function loadSharedOrderNoteHistory(orderId) {
  let entry = state.sharedOrderNoteHistory.get(orderId);
  if (!entry) {
    entry = {};
    entry.promise = readSharedOrderNoteHistory(orderId).then((data) => {
      entry.data = data;
      return data;
    }).catch((error) => {
      if (state.sharedOrderNoteHistory.get(orderId) === entry) state.sharedOrderNoteHistory.delete(orderId);
      throw error;
    });
    state.sharedOrderNoteHistory.set(orderId, entry);
  }
  return entry.promise;
}

function getGroupCustomerTaskKeys(lines = []) {
  return [...new Set(lines.map(line => String(getOrderFromLine(line).buyer_username || "").trim().toLowerCase()).filter(Boolean))];
}

let customerTaskNotesTimer = null;
const pendingCustomerTaskNotes = [];
async function flushCustomerTaskNotes() {
  customerTaskNotesTimer = null;
  const pending = pendingCustomerTaskNotes.splice(0);
  pending.forEach(([, entry]) => { entry.started = true; });
  for (let start = 0; start < pending.length; start += 50) {
    const batch = pending.slice(start, start + 50);
    try {
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const {data, error} = await supabase.rpc("list_pending_customer_task_notes", {_buyers: batch.map(([buyer]) => buyer)})
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 500) break;
      }
      for (const [buyer, entry] of batch) {
        entry.data = rows.filter(task => task.buyer_username === buyer);
        entry.resolve(entry.data);
      }
    } catch (error) {
      for (const [buyer, entry] of batch) {
        if (entry.cache.get(buyer) === entry) entry.cache.delete(buyer);
        entry.reject(error);
      }
    }
  }
}

function loadCustomerTaskNotes(lines) {
  return Promise.all(getGroupCustomerTaskKeys(lines).map(buyer => {
    let entry = state.customerTaskNotes.get(buyer);
    if (!entry) {
      entry = {cache: state.customerTaskNotes};
      entry.promise = new Promise((resolve, reject) => { entry.resolve = resolve; entry.reject = reject; });
      state.customerTaskNotes.set(buyer, entry);
      pendingCustomerTaskNotes.push([buyer, entry]);
    }
    if (!entry.started && customerTaskNotesTimer === null) customerTaskNotesTimer = setTimeout(flushCustomerTaskNotes, 25);
    return entry.promise;
  }));
}

async function hydrateBuyerGroupNotes(card, group) {
  const container = card.querySelector("[data-buyer-shared-notes]");
  if (!container) return;
  const cache = state.sharedOrderNoteHistory;
  const customerCache = state.customerTaskNotes;
  try {
    await Promise.all([loadCustomerTaskNotes(group.lines), ...[...new Set(group.lines.map((line) => line.order_id).filter(Boolean))]
      .map(loadSharedOrderNoteHistory)]);
    if (!card.isConnected || cache !== state.sharedOrderNoteHistory || customerCache !== state.customerTaskNotes) return;
    container.innerHTML = renderGroupSharedNotes(group.lines, group.key);
    const linesById = new Map(group.lines.map((line) => [line.id, line]));
    card.querySelectorAll("[data-line-note-summary]").forEach((summary) => {
      const line = linesById.get(summary.dataset.lineNoteSummary);
      if (line) summary.innerHTML = renderLineNoteSummary(line);
    });
  } catch (error) {
    if (!card.isConnected || cache !== state.sharedOrderNoteHistory || customerCache !== state.customerTaskNotes) return;
    console.warn("Could not load notes for this order block:", error);
    container.innerHTML = renderGroupSharedNotes(group.lines, group.key)
      + `<button type="button" class="buyer-line-note-btn" data-retry-group-notes>Could not load all notes & tasks. Retry</button>`;
  }
}

function getGroupVideoReceiptCoverage(group = {}) {
  const lines = Array.isArray(group.lines) ? group.lines : [];
  const total = lines.length;
  const withScreenshots = lines.filter((line) => getLineVideoReceiptPhotoCount(line) > 0).length;
  const orderIds = [...new Set(lines.map((line) => line?.order_id).filter(Boolean))];
  const loaded = lines.every((line) => Number(line.video_receipt_photo_count || 0) > 0)
    || !orderIds.length
    || orderIds.every((orderId) => state.queueVideoReceiptLoadedOrderIds.has(orderId));
  return {
    total,
    withScreenshots,
    missing: Math.max(0, total - withScreenshots),
    loaded,
  };
}

function getCompactQueueDate(value) {
  if (!value) return "No date";
  return formatDate(value).replace(/^Sale date\s+/i, "").replace(/^Paid date\s+/i, "");
}

function buildBuyerInsightCurrentItems(lines = []) {
  return (lines || []).map((line) => ({
    title: line.item_title || "Untitled eBay item",
    itemNumber: line.item_number || "",
    orderNumber: line.order?.order_number || "",
    quantity: Number(line.quantity || 0),
    grossSales: Number(line.total_price || line.sold_for || 0),
    status: line.line_status || "",
    shipByDate: line.order?.ship_by_date || null,
  }));
}

function buyerInsightCurrentItemsAttribute(lines = []) {
  return escapeHtml(JSON.stringify(buildBuyerInsightCurrentItems(lines)));
}

function compareQueuePrices(a, b, sort) {
  // Keep missing prices last in both directions, while preserving genuine zeroes.
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : 0;
  if (!Number.isFinite(b)) return -1;
  return sort === "price_desc" ? b - a : a - b;
}

function queueItemPrice(line) {
  const quantity = Math.max(1, Number(line.quantity) || 1);
  const {gross} = getPendingOrderLineAmounts(line);
  if (gross != null) return Math.round(gross / quantity) / 100;
  // Some older imports and compact queue responses have only the saved prices.
  for (const [value, divisor] of [[line.sold_for, 1], [line.total_price, quantity]]) {
    if (value != null && String(value).trim() && Number.isFinite(Number(value)) && Number(value) >= 0) {
      return Math.round(Number(value) * 100 / divisor) / 100;
    }
  }
  return null;
}

function sortBuyerGroups(groups) {
  const sort = $("order-sort")?.value || state.orderSort || "created_asc";
  state.orderSort = sort;
  const byPrice = sort === "price_desc" || sort === "price_asc";
  if (byPrice) {
    for (const group of groups) {
      // Sort only the visible lines. The first priced item ranks the whole buyer.
      group.itemPrices = new Map(group.lines.map(line => [line, queueItemPrice(line)]));
      group.lines.sort((a,b) => compareQueuePrices(group.itemPrices.get(a), group.itemPrices.get(b), sort));
      group.firstPrice = group.itemPrices.get(group.lines[0]);
    }
  }

  const byBuyer = (a, b) => a.buyer.localeCompare(b.buyer, undefined, { sensitivity: "base" });
  const byDue = (a, b) => getShipTimestamp(a.nextShipBy) - getShipTimestamp(b.nextShipBy);
  const byCreated = (a, b) => getOrderCreatedTimestamp(a.earliestPendingOrderCreatedAt) - getOrderCreatedTimestamp(b.earliestPendingOrderCreatedAt);
  const byTotal = (a, b) => Number(a.totalValue || 0) - Number(b.totalValue || 0);
  const byUrgency = (a, b) => getEbayPriorityRank(a.nextShipBy, getGroupShipByOrder(a)) - getEbayPriorityRank(b.nextShipBy, getGroupShipByOrder(b));

  return groups.sort((a, b) => {
    if (byPrice) return compareQueuePrices(a.firstPrice, b.firstPrice, sort) || byCreated(a, b) || byBuyer(a, b);
    if (sort === "refund_history") return (window.OGPendingBuyerRefunds?.compare?.(a, b) || 0) || byDue(a, b) || byBuyer(a, b);
    if (sort === "created_asc") return byCreated(a, b) || byDue(a, b) || byBuyer(a, b);
    if (sort === "created_desc") return byCreated(b, a) || byDue(a, b) || byBuyer(a, b);
    if (sort === "urgency_asc") return byUrgency(a, b) || byDue(a, b) || byTotal(b, a) || byBuyer(a, b);
    if (sort === "urgency_desc") return byUrgency(b, a) || byDue(b, a) || byTotal(b, a) || byBuyer(a, b);
    if (sort === "due_asc") return byDue(a, b) || byCreated(a, b) || byBuyer(a, b);
    if (sort === "due_desc") return byDue(b, a) || byCreated(a, b) || byBuyer(a, b);
    if (sort === "buyer_asc") return byBuyer(a, b) || byDue(a, b);
    if (sort === "buyer_desc") return byBuyer(b, a) || byDue(a, b);
    if (sort === "total_desc") return byTotal(b, a) || byDue(a, b) || byBuyer(a, b);
    if (sort === "total_asc") return byTotal(a, b) || byDue(a, b) || byBuyer(a, b);
    return byDue(a, b) || byBuyer(a, b);
  });
}

function getBuyerLines(key = state.activeBuyerKey) {
  if (!key) return [];
  return state.orders.filter((line) => getBuyerKey(line) === key);
}

function getOrderLines(orderId = "") {
  if (!orderId) return [];
  return state.orders.filter((line) => line.order_id === orderId);
}

function getNextPackableLine(key = state.activeBuyerKey, excludeId = "") {
  return getBuyerLines(key).find((line) =>
    line.id !== excludeId
    && isOpenOrderLine(line)
    && !state.stagedFulfillments.has(line.id)
  );
}

function isOpenOrderLine(line) {
  return line && !["fulfilled", "cancelled", "skipped"].includes(String(line.line_status || "").toLowerCase());
}

function isNoInventoryCompletionLine(line) {
  return isOpenOrderLine(line)
    && !state.stagedFulfillments.get(line.id)?.pieces
    && !getLineFulfillmentBlock(line)
    && String(line.line_status || "pending").toLowerCase() === "pending"
    && Number(line.fulfilled_quantity || 0) === 0;
}

function getNoInventoryCandidateLines(line = state.selectedLine) {
  if (!line) return [];
  const buyerLines = getBuyerLines(getBuyerKey(line));
  if (buyerLines.some(entry => isOpenOrderLine(entry) && window.OGPendingShipments?.isVerified(entry))) {
    return buyerLines.filter(isNoInventoryCompletionLine);
  }
  const selectedLines = getSelectedAdminLines().filter(isNoInventoryCompletionLine);
  if (selectedLines.length) return selectedLines;
  return getBuyerLines(getBuyerKey(line)).filter(isNoInventoryCompletionLine);
}

function getCancelableOrderLines(line = state.selectedLine) {
  if (!line?.order_id) return [];
  return state.orders.filter((entry) => entry.order_id === line.order_id && isOpenOrderLine(entry));
}

function isAdminCloseoutSelectable(line) {
  return isAdminUser()
    && !getLineFulfillmentBlock(line)
    && isOpenOrderLine(line);
}

function getSelectedAdminLines() {
  return state.orders.filter((line) => state.adminSelectedLineIds.has(line.id) && isAdminCloseoutSelectable(line));
}

function getAllPendingAdminCloseoutLines() {
  return state.orders.filter((line) => {
    if (!isAdminCloseoutSelectable(line)) return false;
    const status = String(line.line_status || "pending").toLowerCase();
    return status === "pending" || status === "partially_fulfilled";
  });
}

function getAdminCloseoutLinesForActiveScope() {
  return getSelectedAdminLines();
}

function getUniqueOrderNumbersForLines(lines = []) {
  return [...new Set((lines || [])
    .map((line) => normalizeEbayOrderNumber(line?.order?.order_number))
    .filter(Boolean))];
}

function buildEbaySingleLabelUrl(orderNumber) {
  const normalized = normalizeEbayOrderNumber(orderNumber);
  return normalized ? `${EBAY_SINGLE_LABEL_BASE_URL}${encodeURIComponent(normalized)}` : "";
}

function buildEbayBulkLabelUrl(orderNumbers = []) {
  const unique = [...new Set((orderNumbers || []).map(normalizeEbayOrderNumber).filter(Boolean))];
  if (!unique.length) return "";
  return `${EBAY_BULK_LABEL_BASE_URL}?t=${unique.map(encodeURIComponent).join(",")}`;
}

function getBuyerShippingLabelLines(line) {
  if (!line) return [];
  // A buyer card uses its checked lines, including selections outside the current filter.
  return getBuyerLines(getBuyerKey(line)).filter(entry =>
    state.adminSelectedLineIds.has(entry.id) && isOpenOrderLine(entry)
      && !getLineFulfillmentBlock(entry) && getRemainingLineQuantity(entry) > 0
  );
}

function getShippingLabelAction(lines = []) {
  const combined = lines.length > 1;
  return {
    combined,
    label: combined ? "Create combined label" : "Create shipping label",
    help: !lines.length ? "Select the orders to ship. Use Select all lines to include all pending lines in this buyer card." : combined
      ? `${lines.length} selected item lines · selected orders only. On eBay, choose “Combine orders per buyer” before buying the label.`
      : "Create a shipping label for the selected order only.",
    disabled: !lines.length || lines.some(line => !normalizeEbayOrderNumber(line.order?.order_number)),
  };
}

async function openEbayLabelPagesForOrderNumbers(orderNumbers = [], { selectedLineCount = 0 } = {}) {
  const requested = [...new Set((orderNumbers || []).map(normalizeEbayOrderNumber).filter(Boolean))];
  if (!requested.length) {
    setStatus("Select at least one eBay order with an order number before opening labels.", "error");
    return;
  }

  const requestedLines = state.orders.filter(line => requested.includes(normalizeEbayOrderNumber(getOrderFromLine(line)?.order_number)));
  if (requested.some(number => !requestedLines.some(line => normalizeEbayOrderNumber(getOrderFromLine(line)?.order_number) === number))) {
    return setStatus("Refresh and select the saved order before opening labels.", "error");
  }
  const blocked = requestedLines.find(line => getLineFulfillmentBlock(line));
  if (blocked) return setStatus(getLineFulfillmentBlock(blocked), "error");
  const lines = requestedLines.filter(line => isOpenOrderLine(line) && !getLineFulfillmentBlock(line) && getRemainingLineQuantity(line) > 0);
  if (!lines.length) return setStatus("The selected orders have no eligible pending items to ship.", "error");
  if (lines.some(line => !normalizeEbayOrderNumber(line.order?.order_number))) {
    return setStatus("A pending item for this buyer is missing its eBay order number. Refresh before creating a combined label.", "error");
  }
  const unique = getUniqueOrderNumbersForLines(lines);
  const buyerCounts = new Map();
  lines.forEach(line => buyerCounts.set(getBuyerKey(line), (buyerCounts.get(getBuyerKey(line)) || 0) + 1));
  const combined = [...buyerCounts.values()].some(count => count > 1);
  const useBulk = selectedLineCount > 1 || lines.length > 1 || unique.length > 1;
  const url = useBulk ? buildEbayBulkLabelUrl(unique) : buildEbaySingleLabelUrl(unique[0]);
  // eBay labels cover whole orders. Preserve the refund/cancellation guard for
  // every item line inside each selected order, without adding other buyer orders.
  const orderLines = state.orders.filter(line => unique.includes(normalizeEbayOrderNumber(getOrderFromLine(line)?.order_number)));
  // Open from the user's click, then navigate only after the database approves.
  const popup = window.open("about:blank", "_blank");
  if (popup) popup.opener = null;
  try { await checkShippingLabelEligibility(orderLines); }
  catch (error) { popup?.close(); return setStatus(error.message || "Could not verify this order. Labels were not opened.", "error"); }
  if (url && popup) popup.location.replace(url);
  else if (!popup) return setStatus("Allow popups, then click the label button again.", "error");

  const orderWord = unique.length === 1 ? "order" : "orders";
  const instruction = combined ? " Choose “Combine orders per buyer” on eBay, then buy one label per buyer for these selected orders only." : " Only the selected orders are included.";
  setStatus(`Opened ${useBulk ? "eBay bulk shipping" : "the eBay shipping label page"} for ${lines.length} item line${lines.length === 1 ? "" : "s"} across ${unique.length} ${orderWord}: ${unique.join(", ")}.${instruction}`, "info");
}

function openEbayLabelPagesForLines(lines = []) {
  const selectedLines = [...new Map(lines.filter(Boolean).map(line => [line.id || line, line])).values()];
  if (selectedLines.some(line => !normalizeEbayOrderNumber(line.order?.order_number))) {
    setStatus("A selected item is missing its eBay order number. Refresh the orders before opening labels.", "error");
    return;
  }
  return openEbayLabelPagesForOrderNumbers(getUniqueOrderNumbersForLines(selectedLines), { selectedLineCount: selectedLines.length });
}

function openSelectedEbayLabelPage() {
  const orderNumber = normalizeEbayOrderNumber(state.selectedLine?.order?.order_number);
  return openEbayLabelPagesForOrderNumbers(orderNumber ? [orderNumber] : []);
}

function openAdminSelectedEbayLabelPages() {
  return openEbayLabelPagesForLines(getSelectedAdminLines());
}

function openBuyerGroupSelectedEbayLabelPages(group) {
  return openEbayLabelPagesForLines(getBuyerShippingLabelLines(group.lines[0]));
}

function getNoInventoryLineIdsForGroupAction(group) {
  const noInventoryLines = group.lines.filter(isNoInventoryCompletionLine);
  if (group.lines.some(line => isOpenOrderLine(line) && window.OGPendingShipments?.isVerified(line))) {
    return noInventoryLines.filter(line => window.OGPendingShipments.isVerified(line)).map(line => line.id);
  }
  const selectedNoInventoryLines = noInventoryLines.filter((line) => state.adminSelectedLineIds.has(line.id));
  return (selectedNoInventoryLines.length ? selectedNoInventoryLines : noInventoryLines).map((line) => line.id);
}

function openBuyerGroupNoInventoryModal(group) {
  const lineIds = getNoInventoryLineIdsForGroupAction(group);
  if (!lineIds.length) {
    setStatus("No pending untouched lines in this card can be completed without inventory.", "error");
    return;
  }

  const firstLine = group.lines.find((line) => line.id === lineIds[0]) || group.lines.find(isNoInventoryCompletionLine);
  if (!firstLine) {
    setStatus("No pending untouched lines in this card can be completed without inventory.", "error");
    return;
  }

  selectOrderLine(firstLine.id, { openDetail: false });
  setTimeout(() => openWorkerNoInventoryModal({ lineIds }), 80);
}

function openBuyerGroupInventoryCompletion(group) {
  if (state.busy) return;
  const selectedLines = group.lines.filter((line) => state.adminSelectedLineIds.has(line.id) && isOpenOrderLine(line));
  const nextLine = selectedLines[0]
    || group.lines.find((line) => isOpenOrderLine(line) && !state.stagedFulfillments.has(line.id))
    || group.lines.find(isOpenOrderLine);
  if (!nextLine) {
    setStatus("No open pending line in this card can be completed from inventory.", "error");
    return;
  }
  clearLiveLotSelection({ render: true });
  selectOrderLine(nextLine.id, { openDetail: true });
  focusItemCheckout();
}

function focusItemCheckout(options = {}) {
  if ($("optional-live-bag")) $("optional-live-bag").open = false;
  setStatus("Scan item barcodes to remove inventory. A bag label is optional.", "info");
  setTimeout(() => {
    if (!state.selectedLine || state.busy) return;
    if (!state.checkoutStoreId) { window.PendingOrdersMobile?.openTools(); $("checkout-store-select")?.focus(); return; }
    if (isMobilePendingOrderLayout() && !options.focusInput) return;
    $("checkout-item-scan")?.scrollIntoView({ block: "start" });
    $("item-scan")?.focus({ preventScroll: true });
  }, 100);
}

function useItemCheckout() {
  if (state.busy) return;
  clearLiveLotSelection({ render: true });
  focusItemCheckout({ focusInput: true });
}

function pruneAdminSelection() {
  const validIds = new Set(state.orders.filter(isAdminCloseoutSelectable).map((line) => line.id));
  [...state.adminSelectedLineIds].forEach((lineId) => {
    if (!validIds.has(lineId)) state.adminSelectedLineIds.delete(lineId);
  });
}

function renderAdminOrderActions() {
  const panel = $("admin-order-actions-panel");
  if (!panel) return;
  if (!isAdminUser()) {
    panel.classList.add("hidden");
    return;
  }

  pruneAdminSelection();
  const count = state.adminSelectedLineIds.size;
  const allPendingCount = getAllPendingAdminCloseoutLines().length;
  const visibleSelectableCount = (Array.isArray(state.filteredOrders) ? state.filteredOrders : [])
    .filter(isAdminCloseoutSelectable)
    .length;
  panel.classList.remove("hidden");
  panel.classList.toggle("has-selection", count > 0);
  const countEl = $("admin-order-selected-count");
  if (countEl) countEl.textContent = `${count} selected / ${allPendingCount} pending`;

  $("admin-clear-order-selection")?.toggleAttribute("disabled", count === 0);
  $("admin-open-ebay-labels")?.toggleAttribute("disabled", count === 0);
  const selectedLabelLines = getSelectedAdminLines();
  const selectedLabelBuyers = new Set(selectedLabelLines.map(getBuyerKey));
  const labelButton = $("admin-open-ebay-labels");
  if (labelButton) {
    labelButton.textContent = selectedLabelLines.length > selectedLabelBuyers.size ? "Create combined labels" : "Create shipping labels";
    labelButton.title = "Includes only the selected order numbers. Other orders for the same buyer stay pending. Combine the selected orders per buyer on eBay.";
  }
  $("admin-mark-packed-no-stock")?.toggleAttribute("disabled", count === 0);
  $("admin-mark-cancelled")?.toggleAttribute("disabled", count === 0);
  $("admin-select-visible-pending")?.toggleAttribute("disabled", visibleSelectableCount === 0);
  $("admin-bulk-cancel")?.toggleAttribute("disabled", !state.filteredOrders.some(isOpenOrderLine));
}

function setAdminLineSelection(lineId, checked) {
  if (checked) state.adminSelectedLineIds.add(lineId);
  else state.adminSelectedLineIds.delete(lineId);
  renderOrders();
  renderAdminOrderActions();
}

function setAdminGroupSelection(group, checked) {
  group.lines.filter(isAdminCloseoutSelectable).forEach((line) => {
    if (checked) state.adminSelectedLineIds.add(line.id);
    else state.adminSelectedLineIds.delete(line.id);
  });
  renderOrders({ buyerKey: group.key });
  renderAdminOrderActions();
}

function clearAdminOrderSelection() {
  state.adminSelectedLineIds.clear();
  renderOrders();
  renderAdminOrderActions();
}

function setVisibleAdminOrderSelection(checked = true) {
  (Array.isArray(state.filteredOrders) ? state.filteredOrders : []).filter(isAdminCloseoutSelectable).forEach((line) => {
    if (checked) state.adminSelectedLineIds.add(line.id);
    else state.adminSelectedLineIds.delete(line.id);
  });
  renderOrders();
  renderAdminOrderActions();
}

function renderBuyerBundlePanel() {
  const panel = $("buyer-bundle-panel");
  if (!panel || !state.selectedLine) return;
  const lines = getBuyerLines(getBuyerKey(state.selectedLine));
  const stagedCount = lines.filter((line) => state.stagedFulfillments.has(line.id)).length;
  const pendingCount = lines.filter((line) => line.line_status !== "fulfilled").length;

  panel.innerHTML = `
    <div class="bundle-head">
      <div>
        <span class="eyebrow">Packing Bundle</span>
        <strong>${escapeHtml(getBuyerLabel(state.selectedLine))}</strong>
      </div>
      <span>${stagedCount} staged / ${pendingCount} pending</span>
    </div>
    <div class="bundle-lines">
      ${lines.map((line) => {
        const staged = state.stagedFulfillments.get(line.id);
        const selected = state.selectedLine?.id === line.id;
        const status = line.line_status === "fulfilled" ? "Fulfilled" : staged?.pieces ? `${pieceCount(staged)} piece${pieceCount(staged) === 1 ? "" : "s"}` : staged ? "Staged" : selected ? "Scanning now" : "Waiting";
        return `
          <button type="button" class="bundle-line ${selected ? "is-selected" : ""} ${staged ? "is-staged" : ""}" data-line-id="${escapeHtml(line.id)}">
            <span>
              <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
              <small>${escapeHtml(line.order?.order_number || "No order")} - Qty ${Number(line.quantity || 1)}${staged?.pieces ? ` · ${staged.pieces.length} source${staged.pieces.length === 1 ? "" : "s"}` : staged ? ` - ${escapeHtml(staged.row.locationLabel)}` : ""}</small>
            </span>
            <b>${escapeHtml(status)}</b>
          </button>
        `;
      }).join("")}
    </div>
  `;

  panel.querySelectorAll(".bundle-line").forEach((button) => {
    button.addEventListener("click", () => selectOrderLine(button.dataset.lineId));
  });
}

function applyLocalCancellationReviewDecision(orderId, reviewPayload = {}) {
  state.orders.forEach((line) => {
    if (line.order_id !== orderId) return;
    const order = line.order || getOrderFromLine(line);
    order.raw_payload = {
      ...(order.raw_payload || {}),
      cancellation_review: reviewPayload,
    };
    line.order = order;
  });
}

async function markCancellationReviewKeepPending(lineId) {
  const line = state.orders.find((entry) => entry.id === lineId);
  if (!line) return setStatus("Could not find that pending order line. Refresh and try again.", "error");
  const signal = getLineCancellationSignal(line);
  if (!signal) return setStatus("eBay is not reporting an active cancellation state for this line.", "info");

  const note = "Reviewed from Pending Orders cancellation lane; keep this order pending.";
  setStatus("Saving cancellation review decision...", "info");
  try {
    const { data, error } = await supabase.rpc("mark_pending_order_cancellation_review", {
      _order_line_id: lineId,
      _decision: "keep_pending",
      _note: note,
      _signed_by_email: state.user?.email || "",
    });

    if (error) {
      const missingRpc = isRpcSchemaCacheMiss(error, "mark_pending_order_cancellation_review");
      const message = missingRpc
        ? "The cancellation review migration is not deployed yet. Deploy the new migration, then try Keep pending again."
        : error.message || "Could not save the cancellation review decision.";
      console.error("Could not save cancellation review decision:", error);
      setStatus(message, "error");
      return;
    }

    const row = Array.isArray(data) ? data[0] : data;
    const reviewPayload = row?.review_payload || {
      decision: "keep_pending",
      note,
      ebayCancelStatus: signal.cancelStatus,
      reviewedAt: new Date().toISOString(),
      reviewedByEmail: state.user?.email || "",
    };
    applyLocalCancellationReviewDecision(row?.order_id || line.order_id, reviewPayload);
    applyOrderFilters();
    setStatus("Cancellation reviewed. The order stays in Pending Orders and no longer appears in the active cancellation lane.", "success");
  } catch (error) {
    console.error("Could not save cancellation review decision:", error);
    setStatus(error?.message || "Could not save the cancellation review decision.", "error");
  }
}

// Keep tools open across receipt hydration, item status updates and card refreshes.
function bindCardToolDisclosures(container) {
  container.querySelectorAll("[data-card-tools]").forEach(details => {
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) state.expandedCardToolKeys.add(details.dataset.cardTools);
      else state.expandedCardToolKeys.delete(details.dataset.cardTools);
    });
    details.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !details.open) return;
      event.stopPropagation();
      details.open = false;
      details.querySelector("summary")?.focus({preventScroll: true});
    });
  });
}

function renderSalePreview(group, buyerLines, expanded) {
  const other = buyerLines.filter(isOpenOrderLine).length - group.pendingCount;
  const items = expanded ? "" : `<ul class="buyer-sale-preview" aria-label="Items to pull">${group.lines.map(line =>
    `<li><strong>${getRemainingLineQuantity(line)} ×</strong> ${escapeHtml(line.item_title || line.item_number || "Order item")}${group.itemPrices?.get(line) != null ? ` · ${formatMoney(group.itemPrices.get(line))} each` : ""}</li>`
  ).join("")}</ul>`;
  return items + (other > 0 ? `<small class="buyer-sale-other">${other} other pending ${other === 1 ? "line" : "lines"} outside this view</small>` : "");
}

function renderOrders(options = {}) {
  const startedAt = nowMs();
  const list = $("orders-list");
  if (!list) return;
  // A refresh can run before the browser delivers a disclosure's toggle event.
  list.querySelectorAll("[data-card-tools]").forEach(details => {
    if (details.open) state.expandedCardToolKeys.add(details.dataset.cardTools);
    else state.expandedCardToolKeys.delete(details.dataset.cardTools);
  });
  repaintLatestFoundButton();
  window.OGPendingBatches?.reconcile();
  const previousCard = options.buyerKey
    ? [...list.querySelectorAll(".buyer-order-card")].find(card => card.dataset.buyerKey === options.buyerKey) : null;
  const partial = Boolean(previousCard);
  // Keep the scanned item in place when background evidence refreshes rebuild
  // the queue. Otherwise clearing a long list clamps the scroll position.
  const scannedRow = !partial && state.bagScanLineId
    ? [...list.querySelectorAll('[data-line-id]')].find(row => row.dataset.lineId === state.bagScanLineId) : null;
  const scannedRect = scannedRow?.getBoundingClientRect();
  const scanAnchor = scannedRect && scannedRect.bottom > 70 && scannedRect.top < innerHeight
    ? {id: state.bagScanLineId, top: scannedRect.top} : null;
  if (!partial) state.orderNotesObserver?.disconnect();
  if (!partial && state.orderRenderFrame) {
    window.cancelAnimationFrame(state.orderRenderFrame);
    state.orderRenderFrame = 0;
  }
  const renderRunId = state.orderRenderRunId + (partial ? 0 : 1);
  if (!partial) state.orderRenderRunId = renderRunId;

  const groups = groupLinesByBuyer(state.filteredOrders);
  const previewSales = state.overnightSales || readQueueDate("order-sale-date-filter");
  const attachmentGroups = new Map(groups.map(group => [group.key, []]));
  state.orders.forEach(line => attachmentGroups.get(getBuyerKey(line))?.push(line));
  groups.forEach(group => {if (!attachmentGroups.get(group.key).length) attachmentGroups.set(group.key, group.lines);});
  const attachmentLines = [...attachmentGroups.values()].flat();
  if (!partial) {
    watchQueueCompletionPhotos(attachmentLines);
    watchQueueShippingLabels(attachmentLines);
  }
  const groupsByKey = new Map(groups.map((group) => [group.key, group]));
  if (!partial) state.orderNotesObserver = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries, observer) => {
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
        observer.unobserve(target);
        const group = groupsByKey.get(target.dataset.buyerKey);
        if (group) hydrateBuyerGroupNotes(target, group);
      });
    }, { rootMargin: "300px" })
    : null;
  if (!groups.length) {
    list.innerHTML = `<div class="empty-state">${escapeHtml(window.OGPendingBuyerRefunds?.emptyMessage?.() || window.OGPendingWork?.emptyMessage() || "No orders match this view.")}</div>`;
    updateDisputeJump($("order-dispute-jump"),list);
    logPendingOrderPerf("renderOrders empty", startedAt, { rows: state.filteredOrders.length });
    return;
  }

  if (!partial) list.innerHTML = "";
  const appendGroup = (group, groupIndex) => {
    if (!partial) {
      const heading = window.OGPendingBuyerRefunds?.heading?.(group, groupIndex, groups);
      if (heading) list.insertAdjacentHTML("beforeend", heading);
    }
    const shippingLabelAction = getShippingLabelAction(getBuyerShippingLabelLines(group.lines[0]));
    const urgency = group.pendingCount ? getOrderUrgency(group.nextShipBy, getGroupShipByOrder(group)) : null;
    const urgencyClass = urgency?.level === "today" ? "is-due-today" : urgency ? `is-${urgency.level}` : "";
    const isExpanded = isBuyerGroupExpanded(group);
    const assignedTasks = getAssignedOrderTasksForGroup(group);
    const approvalTask = getPendingOrderApprovalTaskForGroup(group);
    const assignedTask = approvalTask || getAssignedOrderTaskForGroup(group);
    const assignmentLabel = getGroupAssignmentLabel(group);
    const groupCustomerName = getGroupCustomerSummary(group);
    const orderCountLabel = `${group.orderNumbers.size.toLocaleString()} order${group.orderNumbers.size === 1 ? "" : "s"}`;
    const firstSale = group.lines.find(l => l.order?.sale_date && l.order.sale_date === group.earliestPendingOrderCreatedAt)?.order;
    const singleOrder = group.orderNumbers.size === 1 ? (firstSale || group.lines[0]?.order) : null;
    const lineCountLabel = `${group.lines.length.toLocaleString()} line${group.lines.length === 1 ? "" : "s"}`;
    const quantityLabel = `Qty ${Number(group.totalQuantity || 0).toLocaleString()}`;
    const taskCountLabel = assignedTasks.length
      ? `${assignedTasks.length.toLocaleString()} task${assignedTasks.length === 1 ? "" : "s"}`
      : "No task";
    const receiptCoverage = getGroupVideoReceiptCoverage(group);
    const receiptCoverageLabel = !receiptCoverage.loaded
      ? "Checking captures"
      : receiptCoverage.total
      ? `Captures ${receiptCoverage.withScreenshots}/${receiptCoverage.total}${receiptCoverage.missing ? ` · ${receiptCoverage.missing} missing` : ""}`
      : "Captures 0/0";
    const receiptCoverageClass = !receiptCoverage.loaded
      ? "is-checking"
      : receiptCoverage.missing
        ? "is-missing"
        : "is-complete";
    const receiptCoverageTitle = !receiptCoverage.loaded
      ? "Checking video receipt screenshot coverage"
      : receiptCoverage.missing
      ? `${receiptCoverage.missing} item line${receiptCoverage.missing === 1 ? "" : "s"} missing video receipt screenshots`
      : "All visible item lines have video receipt screenshots";
    const customerMarkup = groupCustomerName
      ? `<span class="buyer-card-customer"><span>Customer</span><strong>${escapeHtml(groupCustomerName)}</strong></span>`
      : `<span class="buyer-card-customer is-missing"><span>Customer</span><strong>Name not saved</strong></span>`;
    const urgencyMarkup = urgency ? `
      <span class="urgency-pill urgency-${urgency.level}">
        <i data-lucide="${urgency.icon}"></i>
        ${escapeHtml(urgency.label)}
      </span>
    ` : "";
    const taskControlMarkup = assignedTask
      ? `<button type="button" class="buyer-card-task-btn task-action-btn ${approvalTask ? "is-approval" : "is-assigned"} buyer-card-assigned-pill" data-view-order-task="${escapeHtml(assignedTask.id)}" title="View ${approvalTask ? "admin approval request" : `task assigned to ${escapeHtml(assignmentLabel)}`}"><span>${escapeHtml(approvalTask ? "Pending approval" : taskCountLabel)}</span><strong>${escapeHtml(approvalTask ? "Admin review" : assignmentLabel)}</strong></button>`
      : "";
    const approvalActionMarkup = approvalTask
      ? `<button type="button" class="buyer-card-approval-btn is-pending" data-buyer-approval-task-id="${escapeHtml(approvalTask.id)}">Pending Admin Approval</button>`
      : `<button type="button" class="buyer-card-approval-btn" data-buyer-approval-key="${escapeHtml(group.key)}" ${getPendingOrderApprovalLinesForGroup(group).length ? "" : "disabled"}>Send for Approval</button>`;
    const card = document.createElement("article");
    const selectableGroupLines = group.lines.filter(isAdminCloseoutSelectable);
    const selectedGroupLineCount = selectableGroupLines.filter((line) => state.adminSelectedLineIds.has(line.id)).length;
    const allGroupLinesSelected = selectableGroupLines.length > 0 && selectedGroupLineCount === selectableGroupLines.length;
    const groupSelectAllMarkup = isAdminUser()
      ? `<button type="button" class="secondary-btn buyer-card-select-all-btn" data-buyer-select-all="${escapeHtml(group.key)}" aria-pressed="${allGroupLinesSelected ? "true" : selectedGroupLineCount ? "mixed" : "false"}" title="${allGroupLinesSelected ? "Deselect" : "Select"} all eligible pending lines in this grouped order" ${selectableGroupLines.length ? "" : "disabled"}>${allGroupLinesSelected ? "Deselect all lines" : "Select all lines"}</button>`
      : "";
    const hasSelectedAdminLines = group.lines.some((line) => state.adminSelectedLineIds.has(line.id));
    const postOrderIssueStatus = getGroupPostOrderIssueStatus(group.lines);
    const ebayApiStatus = getGroupEbayApiStatus(group.lines);
    const financeStatus = getGroupFinanceStatus(group.lines);
    card.className = `buyer-order-card buyer-card-workflow ${urgencyClass} ${groupIndex % 2 ? "is-alt-group" : ""} ${hasSelectedAdminLines ? "has-admin-selected-lines" : ""} ${postOrderIssueStatus ? "has-post-order-issue" : ""} ${ebayApiStatus ? "has-sync-mismatch" : ""} ${state.selectedLine && getBuyerKey(state.selectedLine) === group.key ? "is-selected" : ""} ${isExpanded ? "is-expanded" : "is-collapsed"}`;
    card.dataset.buyerKey = group.key;
    card.dataset.buyerUsername = group.buyer;
    card.innerHTML = `
      ${renderOpenDisputes(group.lines)}
      <div class="buyer-card-head">
        <div class="buyer-card-primary">
          <span class="buyer-kicker">eBay buyer</span>
          <div class="batch-activity" data-batch-activity hidden></div>
          <div class="buyer-card-title-row">
            <button type="button" class="buyer-insight-link buyer-card-buyer-name"
              data-buyer-insights="${escapeHtml(group.buyer)}" data-buyer-context="pending-orders"
              data-current-order-total="${escapeHtml(group.totalValue)}"
              data-current-order-count="${escapeHtml(group.orderNumbers.size)}"
              data-current-line-count="${escapeHtml(group.lines.length)}"
              data-current-order-numbers="${escapeHtml([...group.orderNumbers].join(","))}"
              data-current-items="${buyerInsightCurrentItemsAttribute(group.lines)}"
            >${escapeHtml(group.buyer)}</button>
            <a class="buyer-purchase-report-link" href="ebay-buyer-report.html?buyer=${encodeURIComponent(group.buyer)}&scope=all" target="_blank" rel="noopener" title="Customer report with all saved purchases">Full history report</a>
            <a class="buyer-purchase-report-link" href="ebay-buyer-report.html?buyer=${encodeURIComponent(group.buyer)}&scope=pending" target="_blank" rel="noopener" title="Customer report with pending item lines and shipping deadlines">Pending items report</a>
            <a class="buyer-purchase-report-link" href="ebay-buyer-report.html?buyer=${encodeURIComponent(group.buyer)}&scope=map" target="_blank" rel="noopener">Generate order map</a>
            <span class="buyer-card-compact-count">${escapeHtml(orderCountLabel)} · ${escapeHtml(lineCountLabel)} · ${escapeHtml(quantityLabel)}</span>
          </div>
          ${customerMarkup}
        </div>
        <div class="buyer-card-overview">
          ${urgencyMarkup}
          <span class="buyer-card-value">${formatMoney(group.totalValue)}</span>
          <button type="button" class="buyer-card-expand-btn" data-buyer-expand-key="${escapeHtml(group.key)}" aria-expanded="${isExpanded ? "true" : "false"}">
            <span>${isExpanded ? "Hide items" : "View items"}</span>
            <i data-lucide="${isExpanded ? "chevron-up" : "chevron-down"}"></i>
          </button>
        </div>
      </div>
      ${previewSales ? renderSalePreview(group, attachmentGroups.get(group.key), isExpanded) : ""}
      <div class="buyer-card-alerts">
        ${window.OGPendingBuyerRefunds?.badge?.(group.buyer) || ""}
        ${renderIssueBadgeMarkup(postOrderIssueStatus, "post-order-issue-pill")}
        ${renderFinanceBadgeMarkup(financeStatus, "buyer-card-finance-pill")}
        ${ebayApiStatus ? `<span class="sync-mismatch-pill ${escapeHtml(ebayApiStatus.tone)}" title="${escapeHtml(ebayApiStatus.title)}"><i data-lucide="${escapeHtml(ebayApiStatus.icon)}"></i>${escapeHtml(ebayApiStatus.label)}</span>` : ""}
        ${assignedTask ? taskControlMarkup : ""}
        <span data-buyer-chat-marker></span>
      </div>
      <div class="buyer-card-meta">
        <span data-group-item-search>${renderGroupItemSearch(group.lines)}</span>
        <span data-watch-buyer="${escapeHtml(group.key)}">${window.OGOrderWatches?.summary(group.lines) || ""}</span>
        ${renderQueueCompletionPhotoMarker(attachmentGroups.get(group.key))}
        ${renderQueueShippingLabelMarker(attachmentGroups.get(group.key))}
        <span class="buyer-card-meta-pill buyer-card-receipt-pill ${receiptCoverageClass}" title="${escapeHtml(receiptCoverageTitle)}">${escapeHtml(receiptCoverageLabel)}</span>
        ${group.itemPrices ? `<span class="buyer-card-meta-pill buyer-item-price">${group.firstPrice == null
          ? "Item price unavailable" : `${state.orderSort === "price_desc" ? "Highest" : "Lowest"} item ${formatMoney(group.firstPrice)}`}</span>` : ""}
        <span class="buyer-card-meta-pill buyer-card-date">${firstSale ? `Placed ${escapeHtml(formatGroupOrderDate(group, "sale_date"))}` : "Sale time unavailable"}</span>
        ${singleOrder?.paid_on_date
          ? `<span class="buyer-card-meta-pill buyer-card-date">${escapeHtml(formatPaidTime(singleOrder))}</span>` : ""}
        <span class="buyer-card-meta-pill buyer-card-date">Ship by ${escapeHtml(formatGroupOrderDate(group, "ship_by_date"))}</span>
      </div>
      ${renderGroupHoldReasons(group.lines)}
      ${window.OGPendingWork?.summary(group) || ""}
      ${window.OGPendingShipments?.groupMarkup(group.lines) || ""}
      <div data-buyer-shared-notes>${renderGroupSharedNotes(group.lines, group.key)}</div>
      <div class="buyer-card-workflow-bar">
        <div class="buyer-card-action-group" role="group" aria-label="Tasks">
          <span class="card-action-label">Tasks</span>
          <div class="card-action-buttons"><button type="button" class="secondary-btn task-action-btn" data-buyer-task-key="${escapeHtml(group.key)}"><i data-lucide="clipboard-plus"></i>Create task</button></div>
        </div>
        <div class="buyer-card-action-group" role="group" aria-label="Shipping">
          <span class="card-action-label">Shipping</span>
          <div class="card-action-buttons">
            <button type="button" class="secondary-btn buyer-card-label-btn" data-buyer-label-key="${escapeHtml(group.key)}" title="${escapeHtml(shippingLabelAction.help)}" ${shippingLabelAction.disabled ? "disabled" : ""}><i data-lucide="truck"></i>${shippingLabelAction.label}</button>
            <button type="button" class="buyer-card-expand-btn" data-buyer-shipping-labels>Saved labels</button>
          </div>
          <small class="buyer-card-shipping-help">${escapeHtml(shippingLabelAction.help)}</small>
        </div>
        <div class="buyer-card-action-group buyer-card-packing-group" role="group" aria-label="Packing">
          <span class="card-action-label">Packing</span>
          <div class="card-action-buttons">
            <button type="button" class="buyer-card-complete-btn secondary-btn" data-buyer-complete-key="${escapeHtml(group.key)}" ${group.lines.some(isOpenOrderLine) ? "" : "disabled"}>Mixed checkout</button>
            <button type="button" class="buyer-card-no-inventory-btn primary-btn" data-buyer-no-inventory-key="${escapeHtml(group.key)}" ${getNoInventoryLineIdsForGroupAction(group).length ? "" : "disabled"}>Complete order<i data-lucide="arrow-right"></i></button>
          </div>
        </div>
      </div>
      <details class="card-tools buyer-order-tools" data-card-tools="buyer:${escapeHtml(group.key)}" ${state.expandedCardToolKeys.has(`buyer:${group.key}`) ? "open" : ""}>
        <summary><span>Order tools</span><small>Photos, videos &amp; tasks</small></summary>
        <div class="card-tools-content">
          <div class="card-tool-group" role="group" aria-label="Order photos and videos">
            <span class="card-action-label">Photos &amp; videos</span>
            <div class="card-action-buttons">
              <button type="button" class="buyer-card-expand-btn buyer-card-completion-photos" data-buyer-completion-photos>Completion photos</button>
              <button type="button" class="buyer-card-expand-btn" data-phone-camera="buyer">${phoneCameraDesktop?.paired ? "Send to phone" : "Use my phone"}</button>
              <button type="button" class="secondary-btn buyer-card-order-video-btn task-video-action-btn" data-buyer-order-video-key="${escapeHtml(group.key)}" ${group.lines.some((line) => line.order_id) ? "" : "disabled"}>Add order video</button>
              <button type="button" class="secondary-btn buyer-card-order-video-btn task-video-action-btn" data-buyer-view-order-videos-key="${escapeHtml(group.key)}" ${group.lines.some((line) => line.order_id) ? "" : "disabled"}>View order videos</button>
            </div>
          </div>
          <div class="card-tool-group" role="group" aria-label="Tasks and review">
            <span class="card-action-label">Tasks &amp; review</span>
            <div class="card-action-buttons">
              ${window.OGPendingWork?.control(group) || ""}
              ${approvalActionMarkup}
            </div>
          </div>
          ${isAdminUser() ? `<div class="card-tool-group buyer-card-admin-row"><span class="card-action-label">Bulk actions</span><label class="admin-group-select"><input type="checkbox" data-admin-group-select="${escapeHtml(group.key)}" />Select pending lines</label></div>` : ""}
        </div>
      </details>
      ${isExpanded ? `<div class="buyer-card-expanded"><div class="buyer-card-items-heading"><span>Order items</span><div class="buyer-card-items-selection"><small>${escapeHtml(lineCountLabel)} · ${group.pendingCount} pending</small>${groupSelectAllMarkup}</div></div><div class="buyer-line-list"></div></div>` : ""}
    `;
    bindCardToolDisclosures(card);

    const expandButton = card.querySelector("[data-buyer-expand-key]");
    card.querySelector("[data-buyer-completion-photos]")?.addEventListener("click", event => {
      event.stopPropagation();
      openCompletionPhotos(group.lines);
    });
    card.querySelector('[data-phone-camera="buyer"]')?.addEventListener("click", event => {
      event.stopPropagation(); sendOrderToPhone(group.lines);
    });
    card.querySelector("[data-buyer-shipping-labels]")?.addEventListener("click", event => {
      event.stopPropagation();
      openOrderShippingLabels(group.lines);
    });
    window.OGPendingBatches?.paintCard(card);
    const lineList = card.querySelector(".buyer-line-list");
    const buyerLabelButton = card.querySelector("[data-buyer-label-key]");
    buyerLabelButton?.addEventListener("click", event => {
      event.stopPropagation();
      openBuyerGroupSelectedEbayLabelPages(group);
    });
    const groupCheckboxes = [...card.querySelectorAll("[data-admin-group-select]")];
    card.querySelector("[data-buyer-select-all]")?.addEventListener("click", (event) => {
      event.stopPropagation();
      setAdminGroupSelection(group, !allGroupLinesSelected);
      [...list.querySelectorAll(".buyer-order-card")].find((entry) => entry.dataset.buyerKey === group.key)
        ?.querySelector("[data-buyer-select-all]")?.focus({ preventScroll: true });
    });
    const completeButton = card.querySelector("[data-buyer-complete-key]");
    const taskButton = card.querySelector("[data-buyer-task-key]");
    const viewTaskButton = card.querySelector("[data-view-order-task]");
    const approvalButton = card.querySelector("[data-buyer-approval-key]");
    const approvalTaskButton = card.querySelector("[data-buyer-approval-task-id]");
    const noInventoryButton = card.querySelector("[data-buyer-no-inventory-key]");
    const orderVideoButton = card.querySelector("[data-buyer-order-video-key]");
    const viewOrderVideosButton = card.querySelector("[data-buyer-view-order-videos-key]");
    expandButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleBuyerGroupExpanded(group.key);
    });
    card.querySelector("[data-buyer-shared-notes]")?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.target.closest("[data-toggle-group-notes]")) {
        if (state.expandedBuyerNoteKeys.has(group.key)) state.expandedBuyerNoteKeys.delete(group.key);
        else state.expandedBuyerNoteKeys.add(group.key);
        const container = event.currentTarget;
        container.innerHTML = renderGroupSharedNotes(group.lines, group.key);
        container.querySelector("[data-toggle-group-notes]")?.focus({ preventScroll: true });
      }
      const lineId = event.target.closest("[data-group-note-line]")?.dataset.groupNoteLine;
      if (lineId) openLineNoteModal(lineId, { focusInput: false });
      const taskPhoto = event.target.closest("[data-queue-task-photo]");
      if (taskPhoto) void openQueueTaskPhoto(taskPhoto, group.lines);
      if (event.target.closest("[data-retry-group-notes]")) hydrateBuyerGroupNotes(card, group);
    });
    card.addEventListener("click", (event) => {
      const foundJump = event.target.closest("[data-jump-found-buyer]");
      if (foundJump) {
        event.stopPropagation();
        jumpToLatestFoundItem(foundJump.dataset.jumpFoundBuyer);
        return;
      }
      if (event.target.closest("button,a,input,label,select,textarea,summary,details,.buyer-card-expanded,.buyer-line-list,.buyer-card-note-preview")) return;
      if (!event.target.closest(".buyer-card-head,.buyer-card-meta,.buyer-card-collapsed-hint")) return;
      toggleBuyerGroupExpanded(group.key);
    });
    if (groupCheckboxes.length) {
      groupCheckboxes.forEach((groupCheckbox) => {
        groupCheckbox.checked = allGroupLinesSelected;
        groupCheckbox.indeterminate = selectedGroupLineCount > 0 && !allGroupLinesSelected;
        groupCheckbox.disabled = selectableGroupLines.length === 0;
        groupCheckbox.addEventListener("click", (event) => event.stopPropagation());
        groupCheckbox.addEventListener("change", (event) => setAdminGroupSelection(group, event.target.checked));
      });
    }
    completeButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      openBuyerGroupInventoryCompletion(group);
    });
    orderVideoButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      const nextLine = group.lines.find((line) => isOpenOrderLine(line) && line.order_id) || group.lines.find((line) => line.order_id);
      if (!nextLine) return;
      selectOrderLine(nextLine.id, { openDetail: false });
      setTimeout(() => openManualVideoReceiptModal(nextLine.id, { scope: "order" }), 80);
    });
    viewOrderVideosButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      const nextLine = group.lines.find((line) => isOpenOrderLine(line) && line.order_id) || group.lines.find((line) => line.order_id);
      if (!nextLine) return;
      selectOrderLine(nextLine.id, { openDetail: false });
      setTimeout(() => openSavedEvidenceVideosModal(nextLine.id, { scope: "order" }), 80);
    });
    taskButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      const nextLine = group.lines.find((line) => isOpenOrderLine(line) && !state.stagedFulfillments.has(line.id)) || group.lines[0];
      if (!nextLine) return;
      selectOrderLine(nextLine.id, { openDetail: false });
      setTimeout(() => openOrderTaskModal({ scope: "order" }), 80);
    });
    viewTaskButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      const taskId = event.currentTarget.dataset.viewOrderTask;
      const line = group.lines.find((entry) => getVisibleOrderTaskForLine(entry)?.id === taskId) || group.lines[0];
      openAssignedOrderTaskDetailsModal(taskId, { lineId: line?.id || "" });
    });
    approvalButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      openPendingOrderApprovalModal(group);
    });
    approvalTaskButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      const taskId = event.currentTarget.dataset.buyerApprovalTaskId;
      const line = group.lines.find((entry) => getVisibleOrderTaskForLine(entry)?.id === taskId) || group.lines[0];
      openAssignedOrderTaskDetailsModal(taskId, { lineId: line?.id || "" });
    });
    noInventoryButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      openBuyerGroupNoInventoryModal(group);
    });

    if (!lineList) {
      if (partial) {
        state.orderNotesObserver?.unobserve(previousCard);
        previousCard.replaceWith(card);
      } else list.appendChild(card);
      if (state.orderNotesObserver) state.orderNotesObserver.observe(card);
      else hydrateBuyerGroupNotes(card, group);
      window.PendingOrderChats?.rendered(card);
      return;
    }

    const orderLineTotals = new Map();
    group.lines.forEach((line) => {
      const order = line.order || {};
      const key = normalizeEbayOrderNumber(order.order_number) || order.order_number || order.id || line.order_id || line.id;
      orderLineTotals.set(key, (orderLineTotals.get(key) || 0) + 1);
    });
    const orderLinePositions = new Map();

    group.lines.forEach((line) => {
      const order = line.order || {};
      const receiptLink = getOrderVideoReceiptLink(line);
      const canActOnLine = isOpenOrderLine(line);
      const linePostOrderIssueStatus = getPostOrderIssueBadge(line);
      const disputeScopes = openLineDisputes(line).map(d => disputeScope(d,line));
      const disputeLabel = disputeScopes.includes("item") ? "Disputed item" : disputeScopes.includes("order") ? "Order under dispute" : "";
      const lineEbayApiStatus = getEbayApiStatusBadge(line);
      const lineFinanceStatus = getFinanceStatusBadge(line);
      const lineCancellationDetailsUrl = getEbayCancellationDetailsUrl(line);
      const lineCancellationCaseId = getCancellationCaseId(getCancellationPageCase(line));
      const lineCancellationDetailsActionMarkup = lineCancellationDetailsUrl
        ? `<a class="secondary-btn buyer-line-action-btn cancellation-details-btn" href="${escapeHtml(lineCancellationDetailsUrl)}" target="_blank" rel="noopener" title="Open eBay cancellation details${lineCancellationCaseId ? ` for cancel ID ${escapeHtml(lineCancellationCaseId)}` : ""}">eBay cancel</a>`
        : "";
      const lineCancellationReviewActionMarkup = getLineFulfillmentBlock(line)
        ? `<span class="fulfillment-blocked" role="status">${escapeHtml(getLineFulfillmentBlock(line))}</span>` : "";
      const lineUrgency = canActOnLine ? getOrderUrgency(order.ship_by_date, order) : null;
      const lineDueTone = lineUrgency?.level || "neutral";
      const orderLineKey = normalizeEbayOrderNumber(order.order_number) || order.order_number || order.id || line.order_id || line.id;
      const orderLineTotal = orderLineTotals.get(orderLineKey) || 1;
      const orderLinePosition = (orderLinePositions.get(orderLineKey) || 0) + 1;
      orderLinePositions.set(orderLineKey, orderLinePosition);
      const orderLineSequence = orderLineTotal > 1 ? `Line ${orderLinePosition} of ${orderLineTotal} in this order` : "";
      const transactionLabel = line.transaction_id ? `Txn ${line.transaction_id}` : "No transaction ID";
      const lineSource = getLineSourceLabel(line);
      const lineDueLabel = lineUrgency
        ? `${lineUrgency.label} · ${formatOrderDate(order, "ship_by_date")}`
        : order.ship_by_date
          ? `Due ${formatOrderDate(order, "ship_by_date")}`
          : "No ship-by date";
      const lineCreatedLabel = orderTimeline(line);
      const itemPrice = group.itemPrices?.get(line);
      const linePrice = line.total_price || line.sold_for || 0;
      const showUnitPrice = itemPrice != null && (Number(line.quantity) > 1 || itemPrice !== Number(linePrice));
      const linePriceLabel = group.itemPrices && itemPrice == null ? "—" : formatMoney(linePrice);
      const lineCustomerName = getOrderCustomerName(order);
      const lineBuyerUsername = String(order.buyer_username || "").trim();
      const assignedLineTask = getVisibleOrderTaskForLine(line);
      const assignedLineTaskAssignee = assignedLineTask ? getOrderTaskAssigneeName(assignedLineTask) : "";
      const lineTaskActionMarkup = assignedLineTask
        ? `<button type="button" class="secondary-btn buyer-line-action-btn task-action-btn ${isPendingOrderApprovalTask(assignedLineTask) ? "is-approval" : "is-assigned"}" data-line-view-task="${escapeHtml(line.id)}" data-view-order-task="${escapeHtml(assignedLineTask.id)}" title="View ${isPendingOrderApprovalTask(assignedLineTask) ? "admin approval request" : `task assigned to ${escapeHtml(assignedLineTaskAssignee)}`}"><span>${isPendingOrderApprovalTask(assignedLineTask) ? "Pending approval" : "Task assigned"}</span><strong>${escapeHtml(assignedLineTaskAssignee)}</strong></button>`
        : "";
      const lineTaskVideoMarkup = `
        <button type="button" class="secondary-btn buyer-line-action-btn task-video-action-btn" data-line-add-video="${escapeHtml(line.id)}" ${line.order_id ? "" : "disabled"}>Add item video</button>
        <button type="button" class="secondary-btn buyer-line-action-btn task-video-action-btn" data-line-view-videos="${escapeHtml(line.id)}" ${line.order_id ? "" : "disabled"}>View saved videos</button>
      `;
      const orderNumber = String(order.order_number || "").trim();
      const orderNumberMarkup = orderNumber
        ? `<button type="button" class="buyer-line-order-copy" data-order-number-action data-order-number="${escapeHtml(orderNumber)}" title="Copy or open this eBay order"><span>Order number</span><strong>${escapeHtml(orderNumber)}</strong></button>`
        : `<span class="buyer-line-order-copy is-missing"><span>Order number</span><strong>Not available</strong></span>`;
      const isAdminSelected = state.adminSelectedLineIds.has(line.id);
      const visibleLineDueLabel = lineUrgency
        ? `${lineUrgency.label} - ${formatOrderDate(order, "ship_by_date")}`
        : lineDueLabel;
      const button = document.createElement("div");
      button.className = `buyer-line-btn ${isAdminUser() ? "has-admin-select" : ""} ${isAdminSelected ? "is-admin-selected" : ""} ${state.selectedLine?.id === line.id ? "is-selected" : ""} ${isItemFound(line) ? "is-item-found" : ""} ${state.bagScanLineId === line.id ? "is-bag-scan-target" : ""}`;
      button.dataset.lineId = line.id;
      const adminSelect = isAdminUser() ? `
        <label class="admin-order-select" title="Select pending line">
          <input type="checkbox" aria-label="Select pending item: ${escapeHtml(line.item_title || 'Untitled eBay item')}" data-admin-line-select="${escapeHtml(line.id)}" ${state.adminSelectedLineIds.has(line.id) ? "checked" : ""} ${isAdminCloseoutSelectable(line) ? "" : "disabled"} />
        </label>
      ` : "";
      button.innerHTML = `
        <div class="buyer-line-main">
          <div class="buyer-line-copy">
            ${disputeLabel ? `<span class="line-dispute-flag">${disputeLabel}</span>` : ""}
            <div class="buyer-line-heading">${adminSelect}${orderNumberMarkup}<span class="buyer-line-status">${escapeHtml(line.line_status || "pending")}</span></div>
            <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
            <span class="buyer-line-order-details"><small class="buyer-line-item-meta">Item ${escapeHtml(line.item_number || "No item #")} · Qty ${Number(line.quantity || 1)}${showUnitPrice ? ` · ${formatMoney(itemPrice)} each` : ""}</small><small class="buyer-line-price">${linePriceLabel}</small></span>
            <span class="buyer-line-customer">
              <span><small>Customer</small><strong>${escapeHtml(lineCustomerName || "Name not saved")}</strong></span>
              <span><small>eBay username</small><strong>${escapeHtml(lineBuyerUsername || "Username not saved")}</strong></span>
            </span>
            <div class="buyer-line-meta-row">
              <span class="buyer-line-created">${escapeHtml(lineCreatedLabel)}</span>
              <span class="buyer-line-due is-${escapeHtml(lineDueTone)}">${lineUrgency ? `<i data-lucide="${lineUrgency.icon}"></i>` : ""}${escapeHtml(visibleLineDueLabel)}</span>
              ${orderLineSequence ? `<span class="buyer-line-sequence">${escapeHtml(orderLineSequence)}</span>` : ""}
              ${renderIssueBadgeMarkup(linePostOrderIssueStatus, "buyer-line-post-order-warning")}
              ${renderFinanceBadgeMarkup(lineFinanceStatus, "buyer-line-finance-pill")}
              ${lineEbayApiStatus ? `<span class="buyer-line-sync-warning ${escapeHtml(lineEbayApiStatus.tone)}" title="${escapeHtml(lineEbayApiStatus.title)}"><i data-lucide="${escapeHtml(lineEbayApiStatus.icon)}"></i>${escapeHtml(lineEbayApiStatus.label)}</span>` : ""}
            </div>
            ${lineCancellationReviewActionMarkup}
            ${window.OGEbayHoldDetails?.render(getLineHoldExplanation(line), {compact: true}) || ""}
            ${window.OGPendingShipments?.lineMarkup(line) || ""}
            ${window.OGPartialRefunds?.markup(line) || ""}
            <div class="buyer-line-locate">
              <span data-item-search-status="${escapeHtml(line.id)}">${renderItemSearchStatus(line)}</span>
              <div class="buyer-line-actions" role="group" aria-label="Find this item">${renderItemFoundActions(line)}</div>
            </div>
            <div class="buyer-line-communication">
              <button type="button" class="secondary-btn buyer-line-action-btn task-action-btn" data-line-assign-task="${escapeHtml(line.id)}" ${line.order_id ? "" : "disabled"}><i data-lucide="clipboard-plus"></i>Create task</button>
              ${line.line_status === "fulfilled"
                ? `<button type="button" class="secondary-btn buyer-line-action-btn" data-xs-add="${escapeHtml(line.id)}">Add more items</button>`
                : `<button type="button" class="primary-btn buyer-line-action-btn" data-line-complete-order="${escapeHtml(line.id)}" ${getNoInventoryLineIdsForGroupAction(group).length ? "" : "disabled"}>Complete order</button>`}
              <button type="button" class="buyer-line-note-btn" data-line-add-note="${escapeHtml(line.id)}">Notes / Add note</button>
              <span data-line-chat-marker="${escapeHtml(line.id)}"><a class="buyer-line-note-btn order-chat-link" href="email-triage.html?orderLineId=${encodeURIComponent(line.id)}&from=pending" target="_blank" rel="noopener" aria-label="eBay chat for ${escapeHtml(line.item_title || 'this item')}">eBay chat ↗</a></span>
              ${assignedLineTask ? lineTaskActionMarkup : ""}
            </div>
            <div class="buyer-line-watch-actions" role="group" aria-label="Watch, box and certificate">
              <span class="line-watch-control" data-watch-line="${escapeHtml(line.id)}">${window.OGOrderWatches?.line(line) || ""}</span>
              <button type="button" class="certificate-trigger" data-certificate-line="${escapeHtml(line.id)}" data-certificate-title="${escapeHtml((getOrderFromLine(line).order_number || '') + ' · ' + (line.item_title || 'Order item'))}">CGL certificate</button>
            </div>
            <div class="buyer-line-note-summary" data-line-note-summary="${escapeHtml(line.id)}">${renderLineNoteSummary(line)}</div>
          </div>
          <div class="buyer-line-evidence">
            <span class="card-action-label">Receipt capture</span>
            <div class="queue-video-receipt-evidence" data-queue-video-evidence="${escapeHtml(line.id)}"><span class="queue-video-receipt-empty">Checking saved video receipt screenshot...</span></div>
            <div class="buyer-line-receipt-actions">
              ${replayHint(receiptLink)}
              ${receiptLink.url || receiptLink.orderNumber ? `<a class="buyer-line-receipt" href="${escapeHtml(receiptLink.url || "#")}" target="_blank" rel="noopener" title="${escapeHtml(receiptLink.title)}">${receiptLink.byTime ? "Try video replay ↗" : "Open video receipt"}</a>` : ""}
              <button type="button" class="receipt-screenshot-upload" data-upload-receipt-screenshot="${escapeHtml(line.id)}">Upload screenshot</button>
            </div>
          </div>
          <div class="buyer-line-inventory" data-line-inventory="${escapeHtml(line.id)}"></div>
          <details class="card-tools buyer-item-tools" data-card-tools="line:${escapeHtml(line.id)}" ${state.expandedCardToolKeys.has(`line:${line.id}`) ? "open" : ""}>
            <summary><span>Item tools</span><small>Packing, tasks &amp; corrections</small></summary>
            <div class="card-tools-content">
              <div class="card-tool-group" role="group" aria-label="Item packing and tasks">
                <span class="card-action-label">Packing &amp; tasks</span>
                <div class="card-action-buttons">
                  <button type="button" class="secondary-btn buyer-line-action-btn" data-line-pack="${escapeHtml(line.id)}" ${canActOnLine ? "" : "disabled"}>Pack item</button>
                  ${getBuyerLines(group.key).filter(isOpenOrderLine).length > 1 ? "" : `<button type="button" class="secondary-btn buyer-line-action-btn" data-line-open-label="${escapeHtml(line.id)}" ${normalizeEbayOrderNumber(order.order_number) && !getLineFulfillmentBlock(line) && canActOnLine ? "" : "disabled"}>Create shipping label</button>`}
                </div>
              </div>
              <div class="card-tool-group" role="group" aria-label="Item videos"><span class="card-action-label">Item videos</span><div class="card-action-buttons">${lineTaskVideoMarkup}</div></div>
              <div class="card-tool-group card-tool-corrections" role="group" aria-label="Item corrections">
                <span class="card-action-label">Corrections</span>
                <div class="card-action-buttons">
                  ${lineCancellationDetailsActionMarkup}
                  ${window.OGPendingWork?.line(line, {cancellationOnly: true}) || ""}
                  <button type="button" class="secondary-btn buyer-line-action-btn refund-btn" data-line-refund="${escapeHtml(line.id)}" ${canActOnLine ? "" : "disabled"}>Refunded</button>
                  <button type="button" class="secondary-btn buyer-line-action-btn danger-btn" data-line-cancel="${escapeHtml(line.id)}" ${canActOnLine ? "" : "disabled"}>Cancel</button>
                </div>
              </div>
              <small class="buyer-line-identity">${escapeHtml(transactionLabel)} · ${escapeHtml(lineSource)}</small>
            </div>
          </details>
        </div>
      `;
      bindCardToolDisclosures(button);
      button.querySelector("[data-line-pack]")?.addEventListener("click", event => {
        event.stopPropagation();
        selectOrderLine(line.id);
      });
      const lineCheckbox = button.querySelector("[data-admin-line-select]");
      button.querySelector("[data-item-search]")?.addEventListener("click", event => {
        event.stopPropagation();
        void setItemMissing(line.id, true);
      });
      button.querySelector("[data-item-found]")?.addEventListener("click", event => {
        event.stopPropagation();
        void setItemMissing(line.id, false);
      });
      bindReceiptScreenshotButtons(button);
      lineCheckbox?.addEventListener("click", (event) => event.stopPropagation());
      lineCheckbox?.addEventListener("change", (event) => setAdminLineSelection(line.id, event.target.checked));
      button.querySelectorAll(".buyer-line-receipt").forEach((link) => {
        link.addEventListener("click", async (event) => {
          const originalText = link.textContent;
          link.classList.add("is-opening");
          link.textContent = "Opening...";
          try {
            await openVideoReceiptLink(event, getOrderVideoReceiptLink(line));
          } finally {
            link.classList.remove("is-opening");
            link.textContent = originalText || "Open video receipt";
          }
        });
      });
      button.querySelector("[data-order-number-action]")?.addEventListener("click", handleOrderNumberActionClick);
      button.querySelectorAll(".buyer-line-action-btn").forEach((actionButton) => {
        actionButton.addEventListener("click", (event) => event.stopPropagation());
      });
      button.querySelector("[data-line-open-label]")?.addEventListener("click", () => {
        openEbayLabelPagesForOrderNumbers([order.order_number]);
      });
      button.querySelector("[data-line-complete-order]")?.addEventListener("click", event => {
        event.stopPropagation();
        openBuyerGroupNoInventoryModal(group);
      });
      button.querySelector("[data-review-partial-refund]")?.addEventListener("click", event => {
        event.stopPropagation();
        void window.OGPartialRefunds?.open(line);
      });
      button.querySelector("[data-line-assign-task]")?.addEventListener("click", () => {
        selectOrderLine(line.id, { openDetail: false });
        setTimeout(() => openOrderTaskModal({ scope: "line" }), 80);
      });
      button.querySelector("[data-line-add-video]")?.addEventListener("click", () => {
        selectOrderLine(line.id, { openDetail: false });
        setTimeout(() => openManualVideoReceiptModal(line.id, { scope: "line" }), 80);
      });
      button.querySelector("[data-line-view-videos]")?.addEventListener("click", () => {
        selectOrderLine(line.id, { openDetail: false });
        setTimeout(() => openSavedEvidenceVideosModal(line.id, { scope: "line" }), 80);
      });
      button.querySelector("[data-line-view-task]")?.addEventListener("click", (event) => {
        openAssignedOrderTaskDetailsModal(event.currentTarget.dataset.viewOrderTask, { lineId: line.id });
      });
      button.querySelector("[data-line-keep-pending]")?.addEventListener("click", () => {
        markCancellationReviewKeepPending(line.id);
      });
      button.querySelector("[data-line-cancel]")?.addEventListener("click", () => {
        selectOrderLine(line.id, { openDetail: false });
        openWorkerCancelOrderModal({ lineIds: [line.id], openEbayCancel: true });
      });
      button.querySelector("[data-line-refund]")?.addEventListener("click", () => {
        selectOrderLine(line.id, { openDetail: false });
        openWorkerCancelOrderModal({ lineIds: [line.id], mode: "refunded" });
      });
      button.querySelector("[data-line-add-note]")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openLineNoteModal(line.id);
      });
      button.querySelector("[data-line-note-summary]")?.addEventListener("click", (event) => {
        if (!event.target.closest("[data-line-view-notes]")) return;
        event.preventDefault();
        event.stopPropagation();
        openLineNoteModal(line.id, { focusInput: false });
      });
      lineList.appendChild(button);
    });

    if (partial) {
      state.orderNotesObserver?.unobserve(previousCard);
      previousCard.replaceWith(card);
    } else list.appendChild(card);
    if (state.orderNotesObserver) state.orderNotesObserver.observe(card);
    else hydrateBuyerGroupNotes(card, group);
    window.PendingOrderChats?.rendered(card);
  };

  if (partial) {
    const index = groups.findIndex(group => group.key === options.buyerKey);
    if (index < 0) { previousCard.remove(); updateDisputeJump($("order-dispute-jump"),list); return; }
    appendGroup(groups[index], index);
    updateDisputeJump($("order-dispute-jump"),list);
    void hydrateQueueVideoReceiptEvidenceThumbnails(groups[index].lines, {skipTaskLoad: true});
    if (window.lucide) window.lucide.createIcons();
    logPendingOrderPerf("renderOrders customer only", startedAt, {rows: groups[index].lines.length});
    return;
  }

  let renderedGroups = 0;
  const renderChunk = (chunkSize) => {
    if (renderRunId !== state.orderRenderRunId) return;
    const chunkStartedAt = nowMs();
    const startIndex = renderedGroups;
    const endIndex = Math.min(renderedGroups + chunkSize, groups.length);
    let renderedLineCount = 0;

    for (let index = startIndex; index < endIndex; index += 1) {
      renderedLineCount += isBuyerGroupExpanded(groups[index]) ? groups[index]?.lines?.length || 0 : 0;
      appendGroup(groups[index], index);
    }

    renderedGroups = endIndex;
    if (window.lucide) window.lucide.createIcons();
    logPendingOrderPerf(startIndex === 0 ? "renderOrders first chunk" : "renderOrders chunk", chunkStartedAt, {
      groupEnd: endIndex,
      groups: groups.length,
      lineCount: renderedLineCount,
      rows: state.filteredOrders.length,
    });

    if (renderedGroups < groups.length) {
      state.orderRenderFrame = window.requestAnimationFrame(() => renderChunk(ORDER_RENDER_CHUNK_GROUPS));
      return;
    }

    state.orderRenderFrame = 0;
    updateDisputeJump($("order-dispute-jump"),list);
    if (scanAnchor && state.bagScanLineId === scanAnchor.id) {
      window.requestAnimationFrame(() => {
        if (renderRunId !== state.orderRenderRunId || state.bagScanLineId !== scanAnchor.id) return;
        const row = [...list.querySelectorAll('[data-line-id]')].find(row => row.dataset.lineId === scanAnchor.id);
        if (row) window.scrollBy({top: row.getBoundingClientRect().top - scanAnchor.top, behavior: 'instant'});
      });
    }
    scheduleQueueVideoReceiptEvidenceHydration(state.filteredOrders);
    logPendingOrderPerf("renderOrders complete", startedAt, {
      groups: groups.length,
      rows: state.filteredOrders.length,
    });
  };

  renderChunk(ORDER_RENDER_INITIAL_GROUPS);
}

function selectOrderLine(lineId, options = {}) {
  if (state.busy && !options.allowBusy) return;
  invalidateInventoryLookup();
  const shouldOpenDetail = options.openDetail !== false;
  const line = state.orders.find((entry) => entry.id === lineId);
  if (!line) return;
  clearItemSearchTimer();
  clearLocationSearchTimer();
  clearQuantityAutoStage();

  const nextBuyerKey = getBuyerKey(line);
  if (state.activeBuyerKey && state.activeBuyerKey !== nextBuyerKey && state.stagedFulfillments.size) {
    state.stagedFulfillments.clear();
  }

  const staged = state.stagedFulfillments.get(line.id);
  state.pieceLineId = (staged?.pieces || options.multiple) ? line.id : "";
  state.selectedLine = line;
  state.activeBuyerKey = nextBuyerKey;
  if (isOpenOrderLine(line)) window.OGPendingBatches?.activate(nextBuyerKey);
  else window.OGPendingBatches?.release();
  setBuyerGroupExpanded(nextBuyerKey, true, { render: false });
  state.selectedItem = null;
  state.stockRows = [];
  state.selectedStockRow = null;

  if (shouldOpenDetail) {
    $("selected-order-empty")?.classList.add("hidden");
    $("fulfillment-workflow")?.classList.remove("hidden");
    openMobileOrderDetail();
  }
  renderOrders();
  renderLiveLotOrderMatches();
  renderSelectedOrder();
  renderBuyerBundlePanel();
  renderOrderTaskPanel();
  loadSelectedOrderTasks();
  hydrateSelectedOrderDetails(line.id).catch((error) => {
    console.warn("Could not hydrate selected pending order details:", error);
  });
  resetFulfillmentInputs();
  if (staged?.soldPrice != null) $("fulfill-sold-price").value = staged.soldPrice.toFixed(2);
  renderSelectionSummary();
  renderItemResults([]);
  renderLocationResults([]);
  renderSummaryStrip();

  $("item-scan").value = "";
  updateCheckoutStoreGate();
  if (!shouldOpenDetail) return;
  if (!state.checkoutStoreId) {
    setStatus("Select the checkout store before scanning this order.", "error");
    window.PendingOrdersMobile?.openTools();
    if (!isMobilePendingOrderLayout()) setTimeout(() => $("checkout-store-select")?.focus(), 80);
    return;
  }
  if (!isMobilePendingOrderLayout()) setTimeout(() => (state.selectedLiveLot ? $("fulfill-order") : $("item-scan"))?.focus(), 80);
}

function isMobilePendingOrderLayout() {
  return window.matchMedia?.("(max-width: 760px)")?.matches || false;
}

function openMobileOrderDetail() {
  document.body.classList.add("pending-order-detail-open");
  if (isMobilePendingOrderLayout()) {
    document.body.classList.add("pending-mobile-sheet-open");
  }
}

function closeMobileOrderDetail() {
  if (state.busy) return;
  window.OGPendingBatches?.release();
  if (isMobilePendingOrderLayout() && window.PendingOrdersMobile) {
    window.PendingOrdersMobile.dismissCheckout();
    return;
  }
  clearSelection();
}

function syncMobileOrderDetailMode() {
  if (isMobilePendingOrderLayout() && state.selectedLine && !$("fulfillment-workflow")?.classList.contains("hidden")) {
    document.body.classList.add("pending-order-detail-open");
    document.body.classList.add("pending-mobile-sheet-open");
  } else {
    const shouldKeepDesktopDetail = state.selectedLine && !$("fulfillment-workflow")?.classList.contains("hidden");
    document.body.classList.toggle("pending-order-detail-open", Boolean(shouldKeepDesktopDetail));
    document.body.classList.remove("pending-mobile-sheet-open");
  }
}

function returnToOrdersAfterMobileModalClose(options = {}) {
  if (!isMobilePendingOrderLayout() || options.suppressMobileReturn) return;
  window.setTimeout(() => {
    const modalIds = [
      "item-confirm-modal",
      "bundle-review-modal",
      "worker-no-inventory-modal",
      "worker-cancel-order-modal",
      "order-task-modal",
      "manual-video-receipt-modal",
      "line-note-modal",
      "admin-order-closeout-modal",
      "no-inventory-photo-viewer-modal",
    ];
    const anyModalOpen = modalIds.some((id) => !$(`${id}`)?.classList.contains("hidden"));
    if (!anyModalOpen) {
      if (state.stagedFulfillments.size && window.PendingOrdersMobile) window.PendingOrdersMobile.dismissCheckout();
      else clearSelection();
    }
  }, 0);
}

function resetFulfillmentInputs() {
  const line = state.selectedLine;
  const remaining = getRemainingLineQuantity(line) || Number(line?.quantity || 1) || 1;
  clearQuantityAutoStage();
  $("location-scan").value = "";
  $("fulfill-quantity").value = "1";
  $("fulfill-quantity").max = String(Math.max(1, remaining));
  $("fulfill-sold-price").value = Number(line?.sold_for || 0).toFixed(2);
  $("fulfill-notes").value = "";
  setStatus("");
}

function renderFulfillmentSellerSelect(line = state.selectedLine) {
  const select = $("fulfill-seller");
  const hint = $("fulfill-seller-hint");
  if (!select) return;

  const current = line?.assigned_seller_employee_id || select.value || "";
  const options = [
    `<option value="">Auto from shift/show</option>`,
    ...state.sellers.map((seller) => {
      const label = getSellerLabel(seller);
      const role = seller.role ? ` - ${seller.role}` : "";
      return `<option value="${escapeHtml(seller.id)}">${escapeHtml(label + role)}</option>`;
    }),
  ];

  select.innerHTML = options.join("");
  select.value = state.sellers.some((seller) => String(seller.id) === String(current)) ? current : "";

  if (hint) {
    const snapshot = line?.assigned_seller_snapshot || {};
    const assignedLabel = select.value
      ? getSellerLabel(state.sellers.find((seller) => String(seller.id) === String(select.value)) || snapshot)
      : "";
    hint.textContent = assignedLabel
      ? `Assigned to ${assignedLabel}.`
      : "Auto works when only one seller is booked for that show time; choose manually when two sellers overlap.";
  }
}

function getSelectedPackingSellerId() {
  return $("fulfill-seller")?.value || "";
}

async function assignSellerToOrderLines(lineIds = [], sellerId = getSelectedPackingSellerId()) {
  const cleanLineIds = [...new Set(lineIds.filter(Boolean))];
  if (!sellerId || !cleanLineIds.length) return;

  for (const lineId of cleanLineIds) {
    const { error } = await supabase.rpc("assign_seller_to_ebay_order_line", {
      _order_line_id: lineId,
      _seller_employee_id: sellerId,
      _seller_sale_shift_id: null,
      _notes: "Seller selected from pending order packing screen.",
    });
    if (error) throw error;
  }

  state.orders.forEach((line) => {
    if (!cleanLineIds.includes(line.id)) return;
    const seller = state.sellers.find((entry) => String(entry.id) === String(sellerId));
    line.assigned_seller_employee_id = sellerId;
    line.assigned_seller_snapshot = seller ? {
      id: seller.id,
      display_name: seller.display_name,
      email: seller.email,
      role: seller.role,
    } : line.assigned_seller_snapshot;
  });
}

async function persistSelectedLineSeller() {
  const line = state.selectedLine;
  const sellerId = getSelectedPackingSellerId();
  if (!line?.id || !sellerId || state.busy) return;
  if (String(line.assigned_seller_employee_id || "") === String(sellerId)) return;

  try {
    await assignSellerToOrderLines([line.id], sellerId);
    renderFulfillmentSellerSelect(line);
    setStatus("Seller assignment saved for this eBay line.", "success");
  } catch (error) {
    console.error("Seller assignment failed:", error);
    setStatus(error.message || "Could not assign seller to this eBay line.", "error");
  }
}

function renderSelectedOrder() {
  const line = state.selectedLine;
  if (!line) return;
  const order = line.order || {};
  const selectedOrderNumber = String(order.order_number || "").trim();
  const selectedOrderTitle = $("selected-order-title");
  if (selectedOrderTitle) {
    selectedOrderTitle.innerHTML = selectedOrderNumber
      ? `<button type="button" class="selected-order-copy" data-order-number-action data-order-number="${escapeHtml(selectedOrderNumber)}" title="Copy or open this eBay order"><span>Order number</span><strong>${escapeHtml(selectedOrderNumber)}</strong></button>`
      : "eBay order";
    selectedOrderTitle.querySelector("[data-order-number-action]")?.addEventListener("click", handleOrderNumberActionClick);
  }
  const customerName = getOrderCustomerName(order);
  const buyerClause = customerName
    ? `Buyer: ${order.buyer_username || "unknown"} - Customer: ${customerName}`
    : `Buyer: ${order.buyer_username || "unknown"}`;
  $("selected-order-subtitle").textContent = `${line.item_title || "Untitled item"} - ${buyerClause} - ${orderTimeline(line)} - Remaining: ${getRemainingLineQuantity(line)} of ${Number(line.quantity || 0)} - Ship by ${formatOrderDate(order, "ship_by_date")}`;
  $("selected-order-status").textContent = line.line_status || "pending";
  if ($("packing-dispute-alert")) $("packing-dispute-alert").innerHTML = renderOpenDisputes([line]);
  renderSelectedOrderTaskAssignment();
  $("cancel-pending-order")?.toggleAttribute("disabled", !isOpenOrderLine(line));
  $("complete-no-inventory")?.toggleAttribute("disabled", !isNoInventoryCompletionLine(line));
  $("money-grid")?.classList.toggle("hidden", !isAdminUser());
  $("detail-sold-for").textContent = formatMoney(line.sold_for);
  $("detail-shipping").textContent = formatMoney(line.shipping_and_handling || order.shipping_and_handling);
  $("detail-total").textContent = formatMoney(line.total_price || order.total_price || line.sold_for);
  $("detail-payout").textContent = line.net_payout || order.net_payout ? formatMoney(line.net_payout || order.net_payout) : "Not imported";
  renderFulfillmentSellerSelect(line);
  renderSelectedVideoReceipt(line);
  renderEbayLabelPanel();
}

function renderSelectedVideoReceipt(line = state.selectedLine) {
  const panel = $("selected-video-receipt");
  if (!panel) return;
  const receiptLink = getOrderVideoReceiptLink(line);
  panel.classList.toggle("hidden", !(receiptLink.url || receiptLink.orderNumber));
  panel.innerHTML = receiptLink.url || receiptLink.orderNumber
    ? `
      ${replayHint(receiptLink)}
      <a href="${escapeHtml(receiptLink.url || "#")}" target="_blank" rel="noopener" title="${escapeHtml(receiptLink.title)}">${receiptLink.byTime ? "Try video replay ↗" : "Video receipt"}</a>
      <button type="button" class="receipt-screenshot-upload" data-upload-receipt-screenshot="${escapeHtml(line.id)}">Upload receipt screenshot</button>
    `
    : "";
  bindReceiptScreenshotButtons(panel);
  panel.querySelector("a")?.addEventListener("click", async (event) => {
    const link = event.currentTarget;
    const originalText = link.textContent;
    link.classList.add("is-opening");
    link.textContent = "Opening...";
    try {
      await openVideoReceiptLink(event, getOrderVideoReceiptLink(line));
    } finally {
      link.classList.remove("is-opening");
      link.textContent = originalText || "Video receipt";
    }
  });
}

function isVideoReceiptEvidencePhoto(photo = {}) {
  const text = [
    photo.label,
    photo.path,
    photo.source_path,
    photo.metadata?.videoReceiptUrl,
    photo.metadata?.source,
  ].filter(Boolean).join(" ").toLowerCase();
  return /video[-_\s]?receipt|ebaylive\/events/.test(text);
}

function normalizeVideoReceiptItemNumber(value = "") {
  return String(value || "").replace(/\D/g, "");
}

function getVideoReceiptPhotoItemNumbers(photo = {}) {
  const values = [
    photo.itemNumber,
    photo.item_number,
    photo.selectedItemId,
    photo.metadata?.itemNumber,
    photo.metadata?.item_number,
    photo.metadata?.selectedItemId,
  ];
  const labelMatch = String(photo.label || "").match(/video[-_\s]?receipt\s*[-:]?\s*(\d{6,})/i);
  if (labelMatch?.[1]) values.push(labelMatch[1]);
  const pathMatch = String(photo.path || "").match(/(?:^|[-_/])(\d{6,})(?:\.png|[-_/]|$)/i);
  if (pathMatch?.[1]) values.push(pathMatch[1]);
  return [...new Set(values.map(normalizeVideoReceiptItemNumber).filter(Boolean))];
}

function videoReceiptPhotoMatchesLine(photo = {}, task = {}, line = {}) {
  const lineItemNumber = normalizeVideoReceiptItemNumber(line.item_number);
  const explicitItemNumbers = getVideoReceiptPhotoItemNumbers(photo);
  if (explicitItemNumbers.length) return Boolean(lineItemNumber && explicitItemNumbers.includes(lineItemNumber));

  const taskLineIds = Array.isArray(task.order_line_ids) ? task.order_line_ids : [];
  if (taskLineIds.length) return taskLineIds.includes(line.id);
  if (task.order_id && line.order_id && task.order_id === line.order_id) {
    return getOrderLines(line.order_id).length <= 1;
  }
  return false;
}

function getSelectedVideoReceiptEvidencePhotos() {
  const line = state.selectedLine;
  if (!line?.id) return [];
  return getVideoReceiptEvidencePhotosForLine(line);
}

function getVideoReceiptEvidencePhotosForLine(line = {}) {
  if (!line?.id) return [];
  const photos = [];
  const livePhoto = state.videoReceiptEvidenceByLineId.get(line.id);
  if (livePhoto) photos.push(livePhoto);

  const taskSources = [
    ...state.selectedOrderTasks.map((task) => ({ task, events: state.selectedOrderTaskEvents.get(task.id) || [] })),
    ...state.queueVideoReceiptTasks.map((task) => ({ task, events: state.queueVideoReceiptTaskEvents.get(task.id) || [] })),
  ];
  const seenTaskIds = new Set();
  taskSources.forEach(({ task, events }) => {
    if (!task?.id || seenTaskIds.has(task.id)) return;
    seenTaskIds.add(task.id);
    const taskLineIds = Array.isArray(task.order_line_ids) ? task.order_line_ids : [];
    const taskMatchesLine = taskLineIds.length ? taskLineIds.includes(line.id) : task.order_id === line.order_id;
    if (!taskMatchesLine) return;
    events.forEach((event) => {
      (Array.isArray(event.photo_attachments) ? event.photo_attachments : [])
        .filter(isVideoReceiptEvidencePhoto)
        .filter((photo) => videoReceiptPhotoMatchesLine(photo, task, line))
        .forEach((photo) => photos.push({
          ...photo,
          receiptEventId: event.id,
          receiptOrderId: event.order_id || task.order_id,
          signed_by_email: photo.signed_by_email || event.signed_by_email || task.created_by_email || "",
          created_at: photo.created_at || event.created_at || task.created_at || "",
        }));
    });
  });

  const unique = new Map();
  for (const photo of photos) {
    const key = photo.bucket && photo.path ? `${photo.bucket}:${photo.path}` : getNoInventoryEvidencePhotoKey(photo);
    if (!key || !(photo.path || photo.previewUrl)) continue;
    const previous = unique.get(key);
    unique.set(key, previous ? {...photo, ...previous,
      receiptEventId: photo.receiptEventId || previous.receiptEventId,
      receiptOrderId: photo.receiptOrderId || previous.receiptOrderId,
    } : photo);
  }
  return [...unique.values()];
}

function getSavedEvidenceVideoScopeLines(line = {}, scope = "line") {
  if (!line?.id) return [];
  if (scope === "order" && line.order_id) {
    return state.orders.filter((entry) => entry.order_id === line.order_id);
  }
  return [line];
}

function getAttachmentLineIds(photo = {}, event = {}, task = {}) {
  const ids = [
    ...(Array.isArray(photo.order_line_ids) ? photo.order_line_ids : []),
    ...(Array.isArray(photo.orderLineIds) ? photo.orderLineIds : []),
    ...(Array.isArray(photo.metadata?.order_line_ids) ? photo.metadata.order_line_ids : []),
    ...(Array.isArray(photo.metadata?.orderLineIds) ? photo.metadata.orderLineIds : []),
    ...(Array.isArray(event.payload?.order_line_ids) ? event.payload.order_line_ids : []),
    event.payload?.order_line_id,
    ...(Array.isArray(task.order_line_ids) ? task.order_line_ids : []),
  ].filter(Boolean);
  return [...new Set(ids.map(String))];
}

function getAttachmentItemNumbers(photo = {}, event = {}, task = {}) {
  const values = [
    photo.itemNumber,
    photo.item_number,
    photo.metadata?.itemNumber,
    photo.metadata?.item_number,
    event.payload?.itemNumber,
    event.payload?.item_number,
    task.metadata?.item_number,
  ].filter(Boolean);
  return [...new Set(values.map(normalizeVideoReceiptItemNumber).filter(Boolean))];
}

function getAttachmentScope(photo = {}) {
  return String(photo.attachment_scope || photo.attachmentScope || photo.metadata?.scope || "").trim().toLowerCase();
}

function getSavedEvidenceVideoKey(photo = {}) {
  return getNoInventoryEvidencePhotoKey(photo) || [
    photo.label,
    photo.created_at,
    photo.metadata?.capturedAt,
  ].filter(Boolean).join(":");
}

function savedEvidenceVideoMatchesLine(photo = {}, event = {}, task = {}, line = {}) {
  if (!line?.id) return false;
  const lineIds = getAttachmentLineIds(photo, event, task);
  if (lineIds.length) return lineIds.includes(String(line.id));
  const itemNumbers = getAttachmentItemNumbers(photo, event, task);
  if (itemNumbers.length) {
    const lineItemNumber = normalizeVideoReceiptItemNumber(line.item_number);
    return Boolean(lineItemNumber && itemNumbers.includes(lineItemNumber));
  }
  return Boolean(line.order_id && task.order_id === line.order_id);
}

function getSavedEvidenceVideosForLines(lines = [], scope = "line") {
  const targetLines = (lines || []).filter((line) => line?.id);
  if (!targetLines.length) return [];
  const targetOrderIds = new Set(targetLines.map((line) => line.order_id).filter(Boolean).map(String));
  const targetLineIds = new Set(targetLines.map((line) => line.id).filter(Boolean).map(String));
  const targetItemNumbers = new Set(targetLines.map((line) => normalizeVideoReceiptItemNumber(line.item_number)).filter(Boolean));
  const taskSources = [
    ...state.selectedOrderTasks.map((task) => ({ task, events: state.selectedOrderTaskEvents.get(task.id) || [] })),
    ...state.queueVideoReceiptTasks.map((task) => ({ task, events: state.queueVideoReceiptTaskEvents.get(task.id) || [] })),
  ];
  const seenAttachments = new Set();
  const videos = [];

  taskSources.forEach(({ task, events }) => {
    if (!task?.id || !targetOrderIds.has(String(task.order_id || ""))) return;
    events.forEach((event) => {
      (Array.isArray(event.photo_attachments) ? event.photo_attachments : []).forEach((photo) => {
        if (!isEvidenceVideo(photo)) return;
        const attachmentScope = getAttachmentScope(photo);
        const lineIds = getAttachmentLineIds(photo, event, task);
        const itemNumbers = getAttachmentItemNumbers(photo, event, task);
        const isOrderVideo = attachmentScope === "order";
        const matchesScope = scope === "order"
          ? isOrderVideo
          : !isOrderVideo && (
            lineIds.some((id) => targetLineIds.has(String(id)))
            || itemNumbers.some((itemNumber) => targetItemNumbers.has(itemNumber))
            || targetLines.some((line) => savedEvidenceVideoMatchesLine(photo, event, task, line))
          );
        if (!matchesScope) return;
        const enriched = {
          ...photo,
          signed_by_email: photo.signed_by_email || event.signed_by_email || task.created_by_email || "",
          created_at: photo.created_at || event.created_at || task.created_at || "",
          auditText: photo.auditText || event.notes || task.latest_note || "",
        };
        const key = getSavedEvidenceVideoKey(enriched);
        if (!key || seenAttachments.has(key)) return;
        seenAttachments.add(key);
        videos.push(enriched);
      });
    });
  });

  return videos.sort((a, b) => new Date(b.created_at || b.metadata?.capturedAt || 0) - new Date(a.created_at || a.metadata?.capturedAt || 0));
}

function getEvidenceFileExtension(value = "") {
  return (String(value || "").toLowerCase().match(/\.([a-z0-9]{2,5})(?:$|[?#\s])/i)?.[1] || "").toLowerCase();
}

function getEvidenceMediaType(photo = {}) {
  const explicitType = String(photo.media_type || photo.mediaType || "").trim().toLowerCase();
  if (explicitType === "video" || explicitType === "image") return explicitType;
  const mimeType = String(photo.mime_type || photo.mimeType || photo.type || photo.file?.type || "").trim().toLowerCase();
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("image/")) return "image";
  const extension = getEvidenceFileExtension([photo.path, photo.storage_path, photo.label, photo.name].filter(Boolean).join(" "));
  return EVIDENCE_VIDEO_EXTENSIONS.has(extension) ? "video" : "image";
}

function isEvidenceVideo(photo = {}) {
  return getEvidenceMediaType(photo) === "video";
}

function isAcceptedEvidenceFile(file = {}) {
  const mimeType = String(file.type || file.mime_type || "").toLowerCase();
  if (/^(image|video)\//.test(mimeType)) return true;
  const extension = getEvidenceFileExtension(file.name || file.path || "");
  return EVIDENCE_IMAGE_EXTENSIONS.has(extension) || EVIDENCE_VIDEO_EXTENSIONS.has(extension);
}

async function ensureEvidencePhotoPreviewUrls(photo = {}) {
  if (photo.previewUrl && photo.thumbnailUrl) return photo;
  const bucket = photo.bucket || photo.storage_bucket || NO_INVENTORY_EVIDENCE_BUCKET;
  const path = photo.path || photo.storage_path || "";
  if (!path && !photo.preview_path && !photo.thumbnail_path && !photo.variants) return photo;
  const isVideo = isEvidenceVideo(photo);
  const previewRef = getEvidencePhotoVariantRef(photo, "preview") || (path ? {
    bucket,
    path,
    transform: isVideo ? null : NO_INVENTORY_PREVIEW_TRANSFORM,
  } : null);
  const thumbnailRef = isVideo ? null : getEvidencePhotoVariantRef(photo, "thumbnail")
    || getEvidencePhotoVariantRef(photo, "thumb")
    || (path ? {
      bucket,
      path,
      transform: NO_INVENTORY_THUMBNAIL_TRANSFORM,
    } : null);
  const [previewUrl, thumbnailUrl] = await Promise.all([
    photo.previewUrl || (previewRef
      ? createNoInventorySignedImageUrl(previewRef.bucket, previewRef.path, previewRef.transform ? { transform: previewRef.transform } : {})
      : Promise.resolve("")),
    photo.thumbnailUrl || (thumbnailRef
      ? createNoInventorySignedImageUrl(thumbnailRef.bucket, thumbnailRef.path, thumbnailRef.transform ? { transform: thumbnailRef.transform } : {})
      : Promise.resolve("")),
  ]);
  return {
    ...photo,
    bucket,
    path,
    media_type: getEvidenceMediaType(photo),
    previewUrl,
    thumbnailUrl: thumbnailUrl || previewUrl,
  };
}

async function renderSelectedVideoReceiptEvidence() {
  const container = $("selected-video-receipt-evidence");
  if (!container) return;
  const line = state.selectedLine;
  const photos = getSelectedVideoReceiptEvidencePhotos();
  if (!photos.length) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = photos.map((photo, index) => `
    <button type="button" class="video-receipt-evidence-thumb is-loading" data-selected-video-receipt-photo="${index}">
      <span>Loading video receipt screenshot...</span>
    </button>
  `).join("");

  const hydrated = await Promise.all(photos.map((photo) => ensureEvidencePhotoPreviewUrls(photo).catch(() => photo)));
  if (!container.isConnected || state.selectedLine?.id !== line?.id) return;

  container.innerHTML = hydrated.map((photo, index) => {
    const actor = photo.signed_by_email || getVideoReceiptAuditActor();
    const capturedAt = photo.created_at || photo.metadata?.capturedAt || "";
    const auditText = photo.auditText || `Captured by ${actor}${capturedAt ? ` on ${formatDate(capturedAt)}` : ""}`;
    return `
      <div class="receipt-photo-with-actions">
      <button type="button" class="video-receipt-evidence-thumb" data-selected-video-receipt-photo="${index}" title="Open video receipt screenshot">
        ${photo.thumbnailUrl || photo.previewUrl ? `<img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl)}" alt="${escapeHtml(photo.label || "Video receipt screenshot")}" />` : ""}
        <span>${escapeHtml(auditText)}</span>
      </button>
      ${renderReceiptPhotoCorrectionActions(photo, index)}
      </div>
    `;
  }).join("");

  bindReceiptPhotoCorrectionActions(container, line, hydrated);
  container.querySelectorAll("[data-selected-video-receipt-photo]").forEach((button) => {
    button.addEventListener("click", () => {
      const photo = hydrated[Number(button.dataset.selectedVideoReceiptPhoto || 0)];
      if (photo?.previewUrl) openEvidencePhotoObjectViewer({
        ...photo,
        auditText: photo.auditText || `Captured by ${photo.signed_by_email || getVideoReceiptAuditActor()}${photo.created_at ? ` on ${formatDate(photo.created_at)}` : ""}`,
      }, "assign-order-task");
    });
  });
}

function renderReceiptPhotoCorrectionActions(photo, index) {
  return `<div class="receipt-photo-correction-actions">
    <button type="button" class="secondary-btn" data-recapture-receipt="${index}">Capture again</button>
    <button type="button" class="secondary-btn" data-remove-receipt="${index}"
      ${photo.receiptEventId ? "" : 'disabled title="The capture is still saving. Refresh to manage it."'}>Remove</button>
  </div>`;
}

function bindReceiptPhotoCorrectionActions(container, line, photos) {
  container.querySelectorAll("[data-recapture-receipt]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault(); event.stopPropagation();
      openVideoReceiptLink(event, getOrderVideoReceiptLink(line));
    });
  });
  container.querySelectorAll("[data-remove-receipt]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault(); event.stopPropagation();
      const photo = photos[Number(button.dataset.removeReceipt)];
      Object.assign(button.dataset, {eventId: photo.receiptEventId || "", orderId: photo.receiptOrderId || line.order_id,
        bucket: photo.bucket || NO_INVENTORY_EVIDENCE_BUCKET, path: photo.path || "", label: photo.label || "receipt screenshot"});
      deleteVideoReceiptCapture(button);
    });
  });
}

function forgetReceiptCapture(orderId, bucket, path) {
  const matches = photo => (photo.bucket || NO_INVENTORY_EVIDENCE_BUCKET) === bucket && photo.path === path;
  for (const [lineId, photo] of state.videoReceiptEvidenceByLineId) {
    if (state.orders.some(line => line.id === lineId && line.order_id === orderId) && matches(photo)) {
      state.videoReceiptEvidenceByLineId.delete(lineId);
    }
  }
  for (const [tasks, eventMap] of [[state.selectedOrderTasks, state.selectedOrderTaskEvents],
    [state.queueVideoReceiptTasks, state.queueVideoReceiptTaskEvents]]) {
    for (const task of tasks.filter(task => task.order_id === orderId)) {
      eventMap.set(task.id, (eventMap.get(task.id) || []).map(event => ({...event,
        photo_attachments: (event.photo_attachments || []).filter(photo => !matches(photo)),
      })));
    }
  }
  state.queueVideoReceiptLoadedOrderIds.delete(orderId);
  state.sharedOrderNoteHistory.delete(orderId);
  state.customerTaskNotes = new Map();
}

function getSelectedOrderLabelData() {
  const line = state.selectedLine || {};
  const order = line.order || {};
  return {
    status: line.label_status || order.label_status || "",
    bucket: line.label_storage_bucket || order.label_storage_bucket || EBAY_LABEL_BUCKET,
    path: line.label_file_path || order.label_file_path || "",
    uploadedAt: line.label_uploaded_at || order.label_uploaded_at || "",
    metadata: line.label_metadata || order.label_metadata || {},
  };
}

async function getEbayLabelPreviewUrl(bucket, path) {
  if (!bucket || !path) return "";
  const key = `${bucket}/${path}`;
  if (state.ebayLabelPreviewUrls.has(key)) return state.ebayLabelPreviewUrls.get(key);
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (error) {
    console.warn("Could not sign eBay label PDF:", error);
    return "";
  }
  const url = data?.signedUrl || "";
  if (url) state.ebayLabelPreviewUrls.set(key, url);
  return url;
}

function renderEbayLabelPanel() {
  const panel = $("ebay-label-panel");
  if (!state.selectedLine) return;
  const blockReason = getLineFulfillmentBlock(state.selectedLine);
  const label = getSelectedOrderLabelData();
  $("print-ebay-label")?.classList.toggle("hidden", !label.path);
  $("print-ebay-label")?.toggleAttribute("disabled", !label.path || Boolean(blockReason));
  document.querySelectorAll('[data-order-label-source="selected"][data-order-label-picker]').forEach(button => {
    button.disabled = Boolean(blockReason);
  });
  const metadata = label.metadata || {};
  const sizeText = formatFileSize(metadata.size);
  const trackingText = getLabelTrackingDisplay(metadata);
  const summaryText = blockReason || (label.path
    ? `Label attached${label.uploadedAt ? ` ${formatDate(label.uploadedAt)}` : ""}${sizeText ? ` - ${sizeText}` : ""}${trackingText ? ` - tracker ${trackingText}` : ""}. New labels are added separately; earlier labels remain available.`
    : "Upload a PDF, take a label photo, or send a label from eBay.");
  const detailsHtml = label.path
    ? `
      <div class="label-tracking-confirmation">
        <small>Extracted barcode / tracking number</small>
        <strong>${escapeHtml(trackingText || "Not captured yet")}</strong>
      </div>
      <div class="selection-grid">
        <span><small>Shipment</small><b>${escapeHtml(metadata.shipmentId || "-")}</b></span>
        <span><small>Carrier</small><b>${escapeHtml(metadata.carrier || "-")}</b></span>
        <span><small>Service</small><b>${escapeHtml(metadata.service || "-")}</b></span>
        <span><small>Cost</small><b>${escapeHtml(metadata.labelCost ? formatMoney(metadata.labelCost) : "-")}</b></span>
      </div>
    `
    : `<div class="empty-state">Upload a label PDF or photo below, or click Send Label to OG on the eBay label-ready page.</div>`;

  if (panel) {
    const summary = $("ebay-label-summary");
    const details = $("ebay-label-details");
    const previewButton = $("preview-ebay-label");
    const openLabelButton = $("open-ebay-label-page");
    const shippingAction = getShippingLabelAction(state.selectedLine ? [state.selectedLine] : []);
    summary.textContent = summaryText;
    details.innerHTML = detailsHtml;
    if (openLabelButton) {
      openLabelButton.textContent = shippingAction.label;
      openLabelButton.title = shippingAction.help;
      openLabelButton.disabled = Boolean(blockReason) || shippingAction.disabled;
    }
    previewButton?.classList.toggle("hidden", !label.path);
    previewButton?.toggleAttribute("disabled", !label.path);
  }

  const modalSummary = $("worker-no-inventory-label-summary");
  const modalDetails = $("worker-no-inventory-label-details");
  if (modalSummary && modalDetails) {
    modalSummary.textContent = summaryText;
    modalDetails.innerHTML = detailsHtml;
  }
}

function getOrderTaskStatusLabel(status = "") {
  const labels = {
    open: "Open",
    assigned: "Assigned",
    in_progress: "In progress",
    deferred: "Deferred",
    blocked: "Blocked",
    waiting_on_admin: "Waiting on admin",
    waiting_on_worker: "Waiting on worker",
    ready_for_admin_approval: "Pending admin approval",
    sent_back_for_rework: "Sent back for correction",
    approved_for_shipping: "Approved for shipping",
    assigned_for_shipping: "Shipping assigned",
    shipped_completed: "Shipped",
    completed_by_employee: "Completed by worker",
    approved_by_admin: "Approved by admin",
    resolved: "Resolved",
    cancelled: "Cancelled",
  };
  return labels[status] || String(status || "open").replace(/_/g, " ");
}

function getOrderTaskLineIdsForSelectedOrder() {
  const line = state.selectedLine;
  if (!line?.order_id) return [];
  const ids = state.orders
    .filter((entry) => entry.order_id === line.order_id)
    .map((entry) => entry.id)
    .filter(Boolean);
  return ids.length ? [...new Set(ids)] : [line.id].filter(Boolean);
}

function getOrderTaskLineIdsForSelectedItemLine() {
  return state.selectedLine?.id ? [state.selectedLine.id] : [];
}

function getOrderTaskScopeValue() {
  const value = String($("order-task-scope")?.value || "order").trim().toLowerCase();
  return value === "line" ? "line" : "order";
}

function getOrderTaskLineIdsForCurrentScope() {
  return getOrderTaskScopeValue() === "line"
    ? getOrderTaskLineIdsForSelectedItemLine()
    : getOrderTaskLineIdsForSelectedOrder();
}

function getOrderTaskLineIdsForActiveModal() {
  if (state.orderTaskMode === "approval") return getOrderTaskLineIdsForApproval();
  if ((state.orderTaskMode === "reply" || state.orderTaskMode === "progress") && state.activeOrderTaskId) {
    const task = findOrderTaskInMemory(state.activeOrderTaskId);
    const taskLineIds = Array.isArray(task?.order_line_ids) ? task.order_line_ids.filter(Boolean) : [];
    return taskLineIds.length ? [...new Set(taskLineIds)] : getOrderTaskLineIdsForSelectedOrder();
  }
  return getOrderTaskLineIdsForCurrentScope();
}

function isActiveOrderTask(task = {}) {
  if (task?.metadata?.history_removed_at) return false;
  return ![
    "resolved",
    "cancelled",
    "closed",
    "approved_by_admin",
    "approved_for_shipping",
    "shipped_completed",
  ].includes(String(task.status || "").toLowerCase());
}

function isPendingOrderApprovalTask(task = {}) {
  const status = String(task.status || "").toLowerCase();
  const taskType = String(task.task_type || "").toLowerCase();
  const workflowType = String(task.metadata?.workflow_type || "").toLowerCase();
  return status === "ready_for_admin_approval"
    && (taskType === "pending_admin_review" || workflowType === "pending_order_approval");
}

function isHiddenOrderCoordinationTask(task = {}, events = []) {
  const status = String(task.status || "").toLowerCase();
  if (task?.metadata?.hidden_from_task_board) return true;
  if (task?.metadata?.history_removed_at) return true;
  if (["cancelled", "canceled"].includes(status)) return true;
  return isClearedVideoReceiptCaptureTask(task, events);
}

function isVisibleActiveAssignedOrderCoordinationTask(task = {}, events = []) {
  if (isHiddenOrderCoordinationTask(task, events)) return false;
  if (isVideoReceiptCaptureOrderTask(task)) return true;
  if (!isActiveOrderTask(task)) return false;
  if (isPendingOrderApprovalTask(task)) return true;
  return Boolean(task.assigned_to_user_id || task.assigned_to_email);
}

function rememberOrderTaskAssignment(task = {}) {
  if (!isActiveOrderTask(task) || isVideoReceiptCaptureOrderTask(task)) return;
  if (!isPendingOrderApprovalTask(task) && !(task.assigned_to_user_id || task.assigned_to_email)) return;
  const lineIds = Array.isArray(task.order_line_ids) ? task.order_line_ids.filter(Boolean) : [];
  const targetMap = isPendingOrderApprovalTask(task)
    ? state.orderApprovalTasksByLineId
    : state.orderTaskAssignmentsByLineId;
  lineIds.forEach((lineId) => {
    const current = targetMap.get(lineId);
    const currentTime = new Date(current?.updated_at || current?.created_at || 0).getTime();
    const nextTime = new Date(task.updated_at || task.created_at || 0).getTime();
    if (!current || nextTime >= currentTime) targetMap.set(lineId, task);
  });
}

async function hydrateOrderTaskAssignments(lines = []) {
  state.orderTaskAssignmentsByLineId.clear();
  state.orderApprovalTasksByLineId.clear();
  const orderIds = [...new Set(lines.map((line) => line.order_id).filter(Boolean))];
  if (!orderIds.length) return;
  const lineIdsByOrderId = new Map();
  lines.forEach((line) => {
    if (!line.order_id || !line.id) return;
    const ids = lineIdsByOrderId.get(line.order_id) || [];
    ids.push(line.id);
    lineIdsByOrderId.set(line.order_id, ids);
  });

  try {
    const { data, error } = await supabase
      .from("ebay_order_tasks")
      .select("id, order_id, order_line_ids, parent_task_id, task_type, title, question, status, priority, assigned_to_email, assigned_to_user_id, assigned_by_email, due_at, latest_note, latest_photo_count, updated_at, created_at, metadata")
      .in("order_id", orderIds)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    (data || []).forEach((task) => {
      const taskLineIds = Array.isArray(task.order_line_ids) ? task.order_line_ids.filter(Boolean) : [];
      rememberOrderTaskAssignment(taskLineIds.length ? task : {
        ...task,
        order_line_ids: lineIdsByOrderId.get(task.order_id) || [],
      });
    });
  } catch (error) {
    console.warn("Could not load pending order assignment state:", error);
  }
}

function getAssignedOrderTaskForGroup(group = {}) {
  const tasks = (group.lines || [])
    .map((line) => state.orderTaskAssignmentsByLineId.get(line.id))
    .filter(Boolean);
  if (!tasks.length) return null;
  return tasks.sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))[0] || null;
}

function getAssignedOrderTasksForGroup(group = {}) {
  const tasksById = new Map();
  (group.lines || []).forEach((line) => {
    const task = state.orderTaskAssignmentsByLineId.get(line.id);
    if (task?.id) tasksById.set(task.id, task);
  });
  return [...tasksById.values()]
    .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
}

function getGroupAssignmentLabel(group = {}) {
  const tasks = (group.lines || [])
    .map((line) => state.orderTaskAssignmentsByLineId.get(line.id))
    .filter(Boolean);
  if (!tasks.length) return "";
  const names = [...new Set(tasks.map(getOrderTaskAssigneeName).filter(Boolean))];
  if (names.length === 1) return names[0];
  return `${names.length} people`;
}

function getPendingOrderApprovalTaskForGroup(group = {}) {
  const tasksById = new Map();
  (group.lines || []).forEach((line) => {
    const task = state.orderApprovalTasksByLineId.get(line.id);
    if (task?.id) tasksById.set(task.id, task);
  });
  return [...tasksById.values()]
    .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))[0] || null;
}

function getPendingOrderApprovalLinesForGroup(group = {}) {
  return (group.lines || []).filter((line) => isOpenOrderLine(line) && line.order_id);
}

function getVisibleOrderTaskForLine(line = {}) {
  return state.orderApprovalTasksByLineId.get(line.id) || state.orderTaskAssignmentsByLineId.get(line.id) || null;
}

function getOrderTaskLineIdsForApproval() {
  const ids = Array.isArray(state.pendingApprovalLineIds) ? state.pendingApprovalLineIds.filter(Boolean) : [];
  return ids.length ? [...new Set(ids)] : getOrderTaskLineIdsForSelectedOrder();
}

function getApprovalOrderGroupsFromLineIds(lineIds = []) {
  const wanted = new Set(lineIds.filter(Boolean));
  const groups = new Map();
  state.orders.forEach((line) => {
    if (!line?.id || !line.order_id || !wanted.has(line.id)) return;
    const entry = groups.get(line.order_id) || {
      orderId: line.order_id,
      order: line.order || {},
      lineIds: [],
    };
    entry.lineIds.push(line.id);
    groups.set(line.order_id, entry);
  });
  return [...groups.values()].map((entry) => ({
    ...entry,
    lineIds: [...new Set(entry.lineIds)],
  }));
}

function getEarliestShipByForLines(lines = []) {
  return lines
    .map((line) => line?.order?.ship_by_date)
    .filter(Boolean)
    .sort((a, b) => new Date(a) - new Date(b))[0] || "";
}

function getBuyerExpansionKey(groupOrKey = "") {
  return String(typeof groupOrKey === "string" ? groupOrKey : groupOrKey?.key || "").trim();
}

function isBuyerGroupExpanded(groupOrKey = "") {
  const key = getBuyerExpansionKey(groupOrKey);
  if (!key) return false;
  if (state.collapsedBuyerKeys.has(key)) return false;
  if (state.expandedBuyerKeys.has(key)) return true;
  return Boolean(state.selectedLine && getBuyerKey(state.selectedLine) === key);
}

function setBuyerGroupExpanded(groupOrKey = "", expanded = true, { render = true } = {}) {
  const key = getBuyerExpansionKey(groupOrKey);
  if (!key) return;
  if (expanded) {
    state.collapsedBuyerKeys.delete(key);
    state.expandedBuyerKeys.add(key);
  } else {
    state.expandedBuyerKeys.delete(key);
    state.collapsedBuyerKeys.add(key);
  }
  if (render) renderOrders();
}

function toggleBuyerGroupExpanded(groupOrKey = "") {
  const key = getBuyerExpansionKey(groupOrKey);
  if (!key) return;
  const opening = !isBuyerGroupExpanded(key);
  if (opening) window.OGPendingBatches?.activate(key);
  else window.OGPendingBatches?.release(key);
  setBuyerGroupExpanded(key, opening);
}

function isClearedVideoReceiptCaptureTask(task = {}, events = []) {
  const taskText = [
    task.title,
    task.question,
    task.latest_note,
    task.resolution_notes,
  ].filter(Boolean).join(" ");
  if (!/video receipt screenshot captured/i.test(taskText)) return false;
  const remainingPhotos = events.flatMap((event) => (
    Array.isArray(event.photo_attachments) ? event.photo_attachments : []
  ));
  return !remainingPhotos.length && !isActiveOrderTask(task);
}

function getOrderTaskAssigneeLabel(task = {}) {
  if (isPendingOrderApprovalTask(task)) return "Admin approval";
  return task.assigned_to_email || "Unassigned";
}

function getOrderTaskAssigneeName(task = {}) {
  if (isPendingOrderApprovalTask(task)) return "Admin approval";
  const assignee = state.orderTaskAssignees.find((employee) => (
    employee.user_id && employee.user_id === task.assigned_to_user_id
  ));
  return assignee?.display_name || assignee?.email || task.assigned_to_email || "Unassigned";
}

function isVideoReceiptCaptureOrderTask(task = {}) {
  const taskText = [
    task.title,
    task.question,
    task.latest_note,
    task.resolution_notes,
  ].filter(Boolean).join(" ");
  return /video receipt screenshot captured/i.test(taskText);
}

function orderTaskMatchesLine(task = {}, line = {}) {
  if (!line?.id && !line?.order_id) return false;
  const taskLineIds = Array.isArray(task.order_line_ids) ? task.order_line_ids : [];
  if (taskLineIds.length) return taskLineIds.includes(line.id);
  return Boolean(line.order_id && task.order_id === line.order_id);
}

function getAssignedOrderTaskForLine(line = state.selectedLine) {
  if (!line?.order_id) return null;
  return state.selectedOrderTasks
    .filter((task) => isActiveOrderTask(task))
    .filter((task) => !isVideoReceiptCaptureOrderTask(task))
    .filter((task) => orderTaskMatchesLine(task, line))
    .filter((task) => isPendingOrderApprovalTask(task) || task.assigned_to_user_id || task.assigned_to_email)
    .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))[0] || null;
}

function renderSelectedOrderTaskAssignment() {
  const button = $("assign-order-task");
  if (!button) return;
  const line = state.selectedLine;
  const assignedTask = getAssignedOrderTaskForLine(line);
  const isAssigned = Boolean(assignedTask);
  button.classList.toggle("is-assigned", isAssigned);
  button.toggleAttribute("disabled", !line?.order_id);
  if (isAssigned) button.dataset.viewOrderTask = assignedTask.id;
  else delete button.dataset.viewOrderTask;
  button.innerHTML = isAssigned
    ? `<span>Assigned:</span><strong>${escapeHtml(getOrderTaskAssigneeName(assignedTask))}</strong>`
    : "Assign Task";
  button.title = isAssigned
    ? `View task assigned to ${getOrderTaskAssigneeName(assignedTask)}`
    : "Assign task";
}

function handleSelectedOrderTaskButtonClick() {
  const assignedTask = getAssignedOrderTaskForLine(state.selectedLine);
  if (assignedTask?.id) {
    openAssignedOrderTaskDetailsModal(assignedTask.id, { lineId: state.selectedLine?.id || "" });
    return;
  }
  openOrderTaskModal({ scope: "line" });
}

function openPendingOrderApprovalModal(group = {}) {
  const lines = getPendingOrderApprovalLinesForGroup(group);
  if (!lines.length) {
    setStatus("No pending lines are available to send for admin approval.", "error");
    return;
  }

  const firstLine = lines[0];
  state.pendingApprovalLineIds = lines.map((line) => line.id).filter(Boolean);
  state.pendingApprovalOrderIds = [...new Set(lines.map((line) => line.order_id).filter(Boolean))];
  selectOrderLine(firstLine.id, { openDetail: false });
  setTimeout(() => openOrderTaskModal({
    approval: true,
    orderIds: state.pendingApprovalOrderIds,
    lineIds: state.pendingApprovalLineIds,
  }), 80);
}

function getOrderTaskPhotoKey(photo) {
  return getNoInventoryEvidencePhotoKey(photo);
}

function getSelectedOrderTaskPhotos() {
  return state.orderTaskPhotos.filter((photo) => (
    state.orderTaskPhotoUploadKeys.has(getOrderTaskPhotoKey(photo))
  ));
}

function setOrderTaskPhotoStatus(message = "", type = "info") {
  const el = $("order-task-photo-status");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", type === "error");
}

function setOrderTaskError(message = "") {
  const el = $("order-task-error");
  if (el) el.textContent = message || "";
}

function isAdminOrderTaskAssignee(employee = {}) {
  return String(employee.role || "").toLowerCase() === "admin";
}

function getOrderTaskAdminAssignees() {
  return state.orderTaskAssignees.filter(isAdminOrderTaskAssignee);
}

function setOrderTaskAssigneeLabel(text = "Assign To") {
  const label = $("order-task-assignee-label");
  if (label) label.textContent = text;
}

function renderOrderTaskAssigneeSelect(options = {}) {
  const select = $("order-task-assignee");
  if (!select) return;
  const adminOnly = Boolean(options.adminOnly);
  const employees = adminOnly ? getOrderTaskAdminAssignees() : state.orderTaskAssignees;
  const currentValue = select.value || "";
  select.replaceChildren(new Option(adminOnly ? "Choose admin reviewer..." : "Leave unassigned", ""));
  employees.forEach((employee) => {
    const label = `${employee.display_name || employee.email || "Team member"} - ${employee.role || "employee"}`;
    select.appendChild(new Option(label, employee.user_id || ""));
  });
  select.value = employees.some((employee) => employee.user_id === currentValue)
    ? currentValue
    : "";
}

function setOrderTaskFieldVisible(inputId, visible) {
  const input = $(inputId);
  input?.closest(".modal-field")?.classList.toggle("hidden", !visible);
}

function configureOrderTaskStatusOptionsForProgress(progressMode = false) {
  const select = $("order-task-status");
  if (!select) return;
  ["resolved", "cancelled"].forEach((value) => {
    const option = [...select.options].find((entry) => entry.value === value);
    if (!option) return;
    option.hidden = progressMode;
    option.disabled = progressMode;
  });
  if (progressMode && ["resolved", "cancelled"].includes(select.value)) {
    select.value = "deferred";
  }
}

async function loadOrderTaskAssignees(options = {}) {
  if (state.orderTaskAssignees.length) {
    renderOrderTaskAssigneeSelect(options);
    return state.orderTaskAssignees;
  }

  try {
    const { data, error } = await supabase.rpc("list_ebay_order_task_assignees");
    if (error) throw error;
    state.orderTaskAssignees = Array.isArray(data) ? data : [];
  } catch (rpcError) {
    console.warn("Could not load order task assignees through RPC:", rpcError);
    try {
      const { data, error } = await supabase
        .from("employees")
        .select("id, user_id, display_name, email, role")
        .eq("active", true)
        .order("display_name", { ascending: true });
      if (error) throw error;
      state.orderTaskAssignees = Array.isArray(data) ? data : [];
    } catch (fallbackError) {
      console.warn("Could not load employee assignee list:", fallbackError);
      state.orderTaskAssignees = state.employee
        ? [{
          id: state.employee.id,
          user_id: state.user?.id || "",
          display_name: state.employee.display_name || state.user?.email || "Current user",
          email: state.user?.email || "",
          role: state.employee.role || "employee",
        }]
        : [];
    }
  }

  renderOrderTaskAssigneeSelect(options);
  const cachedTasks = new Map([...state.sharedOrderNoteHistory.values()]
    .flatMap(entry => entry.data?.tasks || []).map(task => [task.id, task]));
  document.querySelectorAll("[data-queue-task-assignee]").forEach(label => {
    const task = cachedTasks.get(label.dataset.queueTaskAssignee);
    if (task) label.textContent = `Assigned to ${getQueueTaskAssigneeName(task)}`;
  });
  return state.orderTaskAssignees;
}

async function loadSelectedOrderTasks() {
  const line = state.selectedLine;
  if (!line?.order_id) {
    state.selectedOrderTasks = [];
    state.selectedOrderTaskEvents = new Map();
    renderOrderTaskPanel();
    return;
  }

  try {
    const { data: tasks, error } = await supabase
      .from("ebay_order_tasks")
      .select("*")
      .eq("order_id", line.order_id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    state.selectedOrderTasks = tasks || [];

    const taskIds = state.selectedOrderTasks.map((task) => task.id).filter(Boolean);
    if (!taskIds.length) {
      state.selectedOrderTaskEvents = new Map();
      renderOrderTaskPanel();
      renderSelectedOrderTaskAssignment();
      return;
    }

    const { data: events, error: eventError } = await supabase
      .from("ebay_order_task_events")
      .select("*")
      .in("task_id", taskIds)
      .order("created_at", { ascending: true });

    if (eventError) throw eventError;
    const byTask = new Map();
    (events || []).forEach((event) => {
      const list = byTask.get(event.task_id) || [];
      list.push(event);
      byTask.set(event.task_id, list);
    });
    state.selectedOrderTaskEvents = byTask;
    renderOrderTaskPanel();
    renderSelectedOrderTaskAssignment();
  } catch (error) {
    console.warn("Could not load order coordination tasks:", error);
    state.selectedOrderTasks = [];
    state.selectedOrderTaskEvents = new Map();
    renderOrderTaskPanel({ error: error?.message || "Could not load coordination tasks." });
    renderSelectedOrderTaskAssignment();
  }
}

async function ensureNoInventoryVideoReceiptTasksLoaded() {
  await ensureQueueVideoReceiptTasksLoaded(state.workerNoInventoryCandidates);
}

async function ensureQueueVideoReceiptTasksLoaded(lines = []) {
  const orderIds = [...new Set((lines || []).map((line) => line?.order_id).filter(Boolean))];
  const missingOrderIds = orderIds.filter((orderId) => !state.queueVideoReceiptLoadedOrderIds.has(orderId));
  if (!missingOrderIds.length) return;

  const incomingTasks = [];
  for (let index = 0; index < missingOrderIds.length; index += 100) {
    const chunk = missingOrderIds.slice(index, index + 100);
    const { data, error } = await supabase
      .from("ebay_order_tasks")
      .select("*")
      .in("order_id", chunk)
      .order("created_at", { ascending: false });
    if (error) throw error;
    incomingTasks.push(...(data || []));
  }

  missingOrderIds.forEach((orderId) => state.queueVideoReceiptLoadedOrderIds.add(orderId));

  if (!incomingTasks.length) return;

  const existingTaskIds = new Set(state.queueVideoReceiptTasks.map((task) => task.id));
  incomingTasks.forEach((task) => {
    if (!existingTaskIds.has(task.id)) {
      state.queueVideoReceiptTasks.push(task);
      existingTaskIds.add(task.id);
    }
  });

  const taskIds = incomingTasks.map((task) => task.id).filter(Boolean);
  if (!taskIds.length) return;

  for (let index = 0; index < taskIds.length; index += 100) {
    const chunk = taskIds.slice(index, index + 100);
    const { data: events, error } = await supabase
      .from("ebay_order_task_events")
      .select("*")
      .in("task_id", chunk)
      .order("created_at", { ascending: true });
    if (error) throw error;

    (events || []).forEach((event) => {
      const list = state.queueVideoReceiptTaskEvents.get(event.task_id) || [];
      if (!list.some((entry) => entry.id === event.id)) {
        list.push(event);
        list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      }
      state.queueVideoReceiptTaskEvents.set(event.task_id, list);
    });
  }
}

function scheduleQueueVideoReceiptEvidenceHydration(lines = []) {
  if (state.queueVideoReceiptHydrateTimer) {
    clearTimeout(state.queueVideoReceiptHydrateTimer);
    state.queueVideoReceiptHydrateTimer = null;
  }

  const containers = [...document.querySelectorAll("[data-queue-video-evidence]")];
  if (!containers.length) return;

  const runId = state.queueVideoReceiptHydrateRunId + 1;
  state.queueVideoReceiptHydrateRunId = runId;
  const lineById = new Map((lines || []).filter((line) => line?.id).map((line) => [line.id, line]));
  const visibleLineIds = new Set();

  containers.forEach((container, index) => {
    if (index < QUEUE_VIDEO_RECEIPT_PREVIEW_LIMIT) {
      visibleLineIds.add(container.dataset.queueVideoEvidence);
      container.innerHTML = `<span class="queue-video-receipt-empty">Loading saved video receipt screenshot...</span>`;
    } else {
      container.innerHTML = `<span class="queue-video-receipt-empty">Screenshot preview deferred. Filter this buyer to load it.</span>`;
    }
  });

  const linesToHydrate = [...visibleLineIds].map((lineId) => lineById.get(lineId)).filter(Boolean);
  if (!linesToHydrate.length) return;

  state.queueVideoReceiptHydrateTimer = window.setTimeout(() => {
    state.queueVideoReceiptHydrateTimer = null;
    hydrateQueueVideoReceiptEvidenceThumbnails(linesToHydrate, { runId }).catch((error) => {
      console.warn("Could not load video receipt screenshots for the queue:", error);
    });
  }, QUEUE_VIDEO_RECEIPT_PREVIEW_DELAY_MS);
}

async function hydrateQueueVideoReceiptEvidenceThumbnails(lines = [], options = {}) {
  const runId = options.runId || state.queueVideoReceiptHydrateRunId;
  const containers = [...document.querySelectorAll("[data-queue-video-evidence]")];
  if (!containers.length) return;

  if (!options.skipTaskLoad) {
    const cachedLines = lines.filter(line => state.videoReceiptEvidenceByLineId.get(line.id)?.previewUrl);
    if (cachedLines.length) await hydrateQueueVideoReceiptEvidenceThumbnails(cachedLines, {...options, skipTaskLoad: true, cachedOnly: true});
    try {
      await ensureQueueVideoReceiptTasksLoaded(lines);
    } catch (error) {
      console.warn("Could not load video receipt screenshots for the queue:", error);
      return;
    }
  }

  await Promise.all(containers.map(async (container) => {
    if (runId !== state.queueVideoReceiptHydrateRunId) return;
    const line = (lines || []).find((entry) => entry.id === container.dataset.queueVideoEvidence);
    if (!line?.id) return;
    const photos = getVideoReceiptEvidencePhotosForLine(line)
      .filter(photo => !options.cachedOnly || (photo.previewUrl && photo.thumbnailUrl));
    if (!photos.length) {
      container.innerHTML = `<span class="queue-video-receipt-empty">No saved video receipt screenshot yet.</span>`;
      return;
    }
    const hydrated = await Promise.all(photos.map((photo) => ensureEvidencePhotoPreviewUrls(photo).catch(() => photo)));
    if (runId !== state.queueVideoReceiptHydrateRunId) return;
    container.innerHTML = hydrated.map((photo, index) => {
      const actor = photo.signed_by_email || getVideoReceiptAuditActor();
      const capturedAt = photo.created_at || photo.metadata?.capturedAt || "";
      const auditText = photo.auditText || `Captured by ${actor}${capturedAt ? ` on ${formatDate(capturedAt)}` : ""}`;
      return `
        <div class="receipt-photo-with-actions">
        <button type="button" class="video-receipt-evidence-thumb queue-video-receipt-thumb" data-queue-video-photo="${index}" title="Open video receipt screenshot">
          ${photo.thumbnailUrl || photo.previewUrl ? `<img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl)}" alt="${escapeHtml(photo.label || "Video receipt screenshot")}" />` : ""}
          <span>${escapeHtml(auditText)}</span>
        </button>
        ${renderReceiptPhotoCorrectionActions(photo, index)}
        </div>
      `;
    }).join("");
    bindReceiptPhotoCorrectionActions(container, line, hydrated);
    container.querySelectorAll("[data-queue-video-photo]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const photo = hydrated[Number(button.dataset.queueVideoPhoto || 0)];
        if (!photo?.previewUrl) return;
        openEvidencePhotoObjectViewer({
          ...photo,
          auditText: photo.auditText || `Captured by ${photo.signed_by_email || getVideoReceiptAuditActor()}${photo.created_at ? ` on ${formatDate(photo.created_at)}` : ""}`,
        }, "orders-list");
      });
    });
  }));
}

function renderOrderTaskPanel(options = {}) {
  const list = $("order-task-list");
  const summary = $("order-task-summary");
  const button = $("open-order-task-modal");
  if (!list) return;

  button?.toggleAttribute("disabled", !state.selectedLine);
  if (button) {
    button.textContent = "Assign Task to This Order";
    button.title = "Create a coordination task for the selected order.";
  }

  if (!state.selectedLine) {
    list.innerHTML = `<div class="empty-state">Select an order to see coordination tasks.</div>`;
    if (summary) summary.textContent = "Assign questions or special handling notes to admins or workers.";
    return;
  }

  if (options.error) {
    list.innerHTML = `<div class="empty-state">${escapeHtml(options.error)}</div>`;
    if (summary) summary.textContent = "Coordination tasks could not be loaded.";
    return;
  }

  const visibleOrderTasks = state.selectedOrderTasks.filter((task) => {
    const events = state.selectedOrderTaskEvents.get(task.id) || [];
    return isVisibleActiveAssignedOrderCoordinationTask(task, events);
  });
  const activeCount = visibleOrderTasks.filter(isActiveOrderTask).length;
  if (button) {
    button.textContent = visibleOrderTasks.length ? "Add Another Task" : "Assign Task to This Order";
    button.title = visibleOrderTasks.length
      ? "Create a separate coordination task for this same order."
      : "Create a coordination task for the selected order.";
  }
  if (summary) {
    summary.textContent = activeCount
      ? `${activeCount} active coordination task${activeCount === 1 ? "" : "s"} for this order.`
      : "No active coordination task is waiting on this order.";
  }

  if (!visibleOrderTasks.length) {
    list.innerHTML = `<div class="empty-state">No coordination tasks for this order.</div>`;
    return;
  }

  list.innerHTML = visibleOrderTasks.map((task) => {
    const events = state.selectedOrderTaskEvents.get(task.id) || [];
    const isUrgent = ["urgent", "high"].includes(String(task.priority || "").toLowerCase());
    const isResolved = !isActiveOrderTask(task);
    const eventHtml = events.length
      ? `<div class="order-task-events">${events.map((event) => renderOrderTaskEvent(event)).join("")}</div>`
      : `<div class="empty-state">No task trail yet.</div>`;
    return `
      <article class="order-task-card ${isUrgent ? "is-urgent" : ""} ${isResolved ? "is-resolved" : ""}">
        <div class="order-task-card-head">
          <div>
            <strong>${escapeHtml(task.title || "Order task")}</strong>
            <span>${escapeHtml(task.question || task.latest_note || "No note")}</span>
          </div>
          <span class="order-task-chip">${escapeHtml(getOrderTaskStatusLabel(task.status))}</span>
        </div>
        <div class="order-task-meta">
          <span>${escapeHtml(task.priority || "normal")}</span>
          <span>Assigned: ${escapeHtml(getOrderTaskAssigneeLabel(task))}</span>
          <span>Next: ${escapeHtml(formatDate(task.due_at))}</span>
          <span>Created ${escapeHtml(formatDate(task.created_at))}</span>
        </div>
        ${eventHtml}
        <div class="fulfill-actions">
          ${isResolved ? "" : `<button type="button" class="secondary-btn" data-order-task-progress="${escapeHtml(task.id)}">Progress / Delay</button>`}
          <button type="button" class="secondary-btn" data-order-task-reply="${escapeHtml(task.id)}">${isResolved ? "Add Note" : "Reply / Reassign"}</button>
        </div>
      </article>
    `;
  }).join("");

  list.querySelectorAll("[data-order-task-reply]").forEach((buttonEl) => {
    buttonEl.addEventListener("click", () => openOrderTaskModal({ taskId: buttonEl.dataset.orderTaskReply }));
  });
  list.querySelectorAll("[data-order-task-progress]").forEach((buttonEl) => {
    buttonEl.addEventListener("click", () => openOrderTaskModal({ taskId: buttonEl.dataset.orderTaskProgress, progress: true }));
  });
  list.querySelectorAll("[data-order-task-photo]").forEach((buttonEl) => {
    buttonEl.addEventListener("click", () => {
      openOrderTaskPhoto(
        buttonEl.dataset.bucket,
        buttonEl.dataset.path,
        {
          label: buttonEl.dataset.label || "",
          signedBy: buttonEl.dataset.signedBy || "",
          createdAt: buttonEl.dataset.createdAt || "",
          previewBucket: buttonEl.dataset.previewBucket || "",
          previewPath: buttonEl.dataset.previewPath || "",
          thumbnailBucket: buttonEl.dataset.thumbnailBucket || "",
          thumbnailPath: buttonEl.dataset.thumbnailPath || "",
          mediaType: buttonEl.dataset.mediaType || "",
          returnFocusId: "open-order-task-modal",
        }
      );
    });
  });
  list.querySelectorAll("[data-delete-video-receipt-capture]").forEach((buttonEl) => {
    buttonEl.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      deleteVideoReceiptCapture(buttonEl);
    });
  });
  hydrateOrderTaskVideoReceiptThumbnails();
}

function renderOrderTaskEvent(event = {}) {
  const photos = Array.isArray(event.photo_attachments) ? event.photo_attachments : [];
  const photoHtml = photos.length
    ? `<div class="order-task-photo-strip">${photos.map((photo, index) => {
      const bucket = photo.bucket || NO_INVENTORY_EVIDENCE_BUCKET;
      const previewRef = getEvidencePhotoVariantRef(photo, "preview") || {};
      const thumbnailRef = getEvidencePhotoVariantRef(photo, "thumbnail") || {};
      return `
        <span class="order-task-photo-entry">
          <button
            type="button"
            class="${isVideoReceiptEvidencePhoto(photo) ? "order-task-video-receipt-thumb" : ""}"
            data-order-task-photo="1"
            data-bucket="${escapeHtml(bucket)}"
            data-path="${escapeHtml(photo.path || "")}"
            data-preview-bucket="${escapeHtml(previewRef.bucket || "")}"
            data-preview-path="${escapeHtml(previewRef.path || "")}"
            data-thumbnail-bucket="${escapeHtml(thumbnailRef.bucket || "")}"
            data-thumbnail-path="${escapeHtml(thumbnailRef.path || "")}"
            data-label="${escapeHtml(photo.label || `Photo ${index + 1}`)}"
            data-signed-by="${escapeHtml(photo.signed_by_email || event.signed_by_email || "")}"
            data-created-at="${escapeHtml(photo.created_at || event.created_at || "")}"
            data-media-type="${escapeHtml(getEvidenceMediaType(photo))}"
          >
            ${isVideoReceiptEvidencePhoto(photo)
              ? `<span class="order-task-video-receipt-thumb-image" data-order-task-thumb-image="${escapeHtml(thumbnailRef.bucket || bucket)}:${escapeHtml(thumbnailRef.path || photo.path || "")}"></span>
                 <span>${escapeHtml(photo.label || `Video receipt ${index + 1}`)}</span>
                 <small>${escapeHtml(`Captured by ${photo.signed_by_email || event.signed_by_email || "logged-in user"}${photo.created_at || event.created_at ? ` on ${formatDate(photo.created_at || event.created_at)}` : ""}`)}</small>`
              : escapeHtml(photo.label || `Photo ${index + 1}`)}
          </button>
          ${isVideoReceiptEvidencePhoto(photo) ? `
            <button
              type="button"
              class="order-task-photo-delete"
              data-delete-video-receipt-capture="1"
              data-event-id="${escapeHtml(event.id || "")}"
              data-bucket="${escapeHtml(bucket)}"
              data-path="${escapeHtml(photo.path || "")}"
              data-preview-path="${escapeHtml(previewRef.path || "")}"
              data-thumbnail-path="${escapeHtml(thumbnailRef.path || "")}"
              data-label="${escapeHtml(photo.label || `Video receipt ${index + 1}`)}"
            >Delete</button>
          ` : ""}
        </span>
      `;
    }).join("")}</div>`
    : "";

  return `
    <article class="order-task-event">
      <div class="order-task-event-head">
        <strong>${escapeHtml(String(event.action || "commented").replace(/_/g, " "))}</strong>
        <span>${escapeHtml(formatDate(event.created_at))}</span>
      </div>
      ${event.notes ? `<p>${escapeHtml(event.notes)}</p>` : ""}
      <small>Signed by ${escapeHtml(event.signed_by_email || "logged-in user")} - ${escapeHtml(getOrderTaskStatusLabel(event.new_status || event.old_status || ""))}</small>
      ${photoHtml}
    </article>
  `;
}

function closeOrderTaskDetailsModal() {
  state.activeOrderTaskDetailsId = "";
  ["add-order-task-update-from-details", "create-order-task-from-details"].forEach((id) => {
    const button = $(id);
    if (!button) return;
    button.classList.add("hidden");
    delete button.dataset.taskId;
    delete button.dataset.lineId;
  });
  closeModal("order-task-details-modal");
}

function findOrderTaskInMemory(taskId = "") {
  if (!taskId) return null;
  return [
    ...state.selectedOrderTasks,
    ...state.queueVideoReceiptTasks,
    ...state.orderTaskAssignmentsByLineId.values(),
    ...state.orderApprovalTasksByLineId.values(),
  ].find((task) => task?.id === taskId) || null;
}

function getOrderTaskEventsFromMemory(taskId = "") {
  if (!taskId) return [];
  return [
    ...(state.selectedOrderTaskEvents.get(taskId) || []),
    ...(state.queueVideoReceiptTaskEvents.get(taskId) || []),
  ].sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
}

function getOrderTaskDetailLines(task = {}, preferredLineId = "") {
  const taskLineIds = new Set(Array.isArray(task.order_line_ids) ? task.order_line_ids.filter(Boolean) : []);
  if (preferredLineId) taskLineIds.add(preferredLineId);
  return state.orders.filter((line) => (
    (line.id && taskLineIds.has(line.id))
    || (!taskLineIds.size && task.order_id && line.order_id === task.order_id)
  ));
}

function renderAssignedOrderTaskDetailEvent(event = {}) {
  const photos = Array.isArray(event.photo_attachments) ? event.photo_attachments : [];
  const photoHtml = photos.length
    ? `<div class="order-task-photo-strip">${photos.map((photo, index) => {
      const bucket = photo.bucket || NO_INVENTORY_EVIDENCE_BUCKET;
      const previewRef = getEvidencePhotoVariantRef(photo, "preview") || {};
      const thumbnailRef = getEvidencePhotoVariantRef(photo, "thumbnail") || {};
      return `
        <button
          type="button"
          class="assigned-task-photo-btn ${isVideoReceiptEvidencePhoto(photo) ? "order-task-video-receipt-thumb" : ""}"
          data-assigned-task-photo="1"
          data-bucket="${escapeHtml(bucket)}"
          data-path="${escapeHtml(photo.path || "")}"
          data-preview-bucket="${escapeHtml(previewRef.bucket || "")}"
          data-preview-path="${escapeHtml(previewRef.path || "")}"
          data-thumbnail-bucket="${escapeHtml(thumbnailRef.bucket || "")}"
          data-thumbnail-path="${escapeHtml(thumbnailRef.path || "")}"
          data-label="${escapeHtml(photo.label || `Task photo ${index + 1}`)}"
          data-signed-by="${escapeHtml(photo.signed_by_email || event.signed_by_email || "")}"
          data-created-at="${escapeHtml(photo.created_at || event.created_at || "")}"
          data-media-type="${escapeHtml(getEvidenceMediaType(photo))}"
        >
          ${isVideoReceiptEvidencePhoto(photo)
            ? `<span class="order-task-video-receipt-thumb-image" data-order-task-thumb-image="${escapeHtml(thumbnailRef.bucket || bucket)}:${escapeHtml(thumbnailRef.path || photo.path || "")}"></span>
               <span>${escapeHtml(photo.label || `Video receipt ${index + 1}`)}</span>
               <small>${escapeHtml(`Captured by ${photo.signed_by_email || event.signed_by_email || "logged-in user"}${photo.created_at || event.created_at ? ` on ${formatDate(photo.created_at || event.created_at)}` : ""}`)}</small>`
            : escapeHtml(photo.label || `Photo ${index + 1}`)}
        </button>
      `;
    }).join("")}</div>`
    : "";

  return `
    <article class="order-task-event">
      <div class="order-task-event-head">
        <strong>${escapeHtml(String(event.action || "commented").replace(/_/g, " "))}</strong>
        <span>${escapeHtml(formatDate(event.created_at))}</span>
      </div>
      ${event.notes ? `<p>${escapeHtml(event.notes)}</p>` : ""}
      <small>Signed by ${escapeHtml(event.signed_by_email || "logged-in user")} - ${escapeHtml(getOrderTaskStatusLabel(event.new_status || event.old_status || ""))}</small>
      ${photoHtml}
    </article>
  `;
}

function renderOrderTaskDetailsModal(task = {}, events = [], options = {}) {
  const body = $("order-task-details-body");
  if (!body) return;
  const lines = getOrderTaskDetailLines(task, options.lineId || "");
  const order = lines[0]?.order || {};
  const detailLineId = options.lineId || lines[0]?.id || "";
  const assignee = getOrderTaskAssigneeName(task);
  const isUrgent = ["urgent", "high"].includes(String(task.priority || "").toLowerCase());
  const isResolved = !isActiveOrderTask(task);
  const lineHtml = lines.length
    ? lines.slice(0, 8).map((line) => `
      <article class="assigned-task-line">
        <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
        <span>${escapeHtml(line.order?.order_number || order.order_number || "No order number")} - Item ${escapeHtml(line.item_number || "No item #")} - Qty ${Number(line.quantity || 1)}</span>
      </article>
    `).join("")
    : `<div class="empty-state">No matching order line is currently loaded for this task.</div>`;
  const extraLineCount = Math.max(0, lines.length - 8);
  const eventHtml = events.length
    ? events.map(renderAssignedOrderTaskDetailEvent).join("")
    : `<div class="empty-state">No task updates have been recorded yet.</div>`;

  body.innerHTML = `
    <section class="assigned-task-hero ${isUrgent ? "is-urgent" : ""} ${isResolved ? "is-resolved" : ""}">
      <div>
        <span class="eyebrow">Task Assignment</span>
        <h3>${escapeHtml(task.title || "Order task")}</h3>
        <p>${escapeHtml(task.question || task.latest_note || "No task note was saved.")}</p>
      </div>
      <span class="order-task-chip">${escapeHtml(getOrderTaskStatusLabel(task.status))}</span>
    </section>
    <div class="assigned-task-facts">
      <span><strong>Assigned to</strong>${escapeHtml(assignee)}</span>
      <span><strong>Priority</strong>${escapeHtml(task.priority || "normal")}</span>
      <span><strong>Due</strong>${escapeHtml(task.due_at ? formatDate(task.due_at) : "No due date")}</span>
      <span><strong>Created</strong>${escapeHtml(formatDate(task.created_at))}</span>
      <span><strong>Last update</strong>${escapeHtml(formatDate(task.updated_at || task.created_at))}</span>
      <span><strong>Order</strong>${escapeHtml(order.order_number || task.order_number || "Loaded task")}</span>
    </div>
    <section class="assigned-task-section">
      <h3>Order Lines</h3>
      <div class="assigned-task-lines">
        ${lineHtml}
        ${extraLineCount ? `<div class="assigned-task-line is-more">+ ${extraLineCount} more linked line${extraLineCount === 1 ? "" : "s"}</div>` : ""}
      </div>
    </section>
    <section class="assigned-task-section">
      <h3>Audit Trail</h3>
      <div class="order-task-events">${eventHtml}</div>
    </section>
  `;

  const updateButton = $("add-order-task-update-from-details");
  if (updateButton) {
    updateButton.classList.toggle("hidden", !task.id);
    updateButton.dataset.taskId = task.id || "";
    updateButton.dataset.lineId = detailLineId || "";
    updateButton.textContent = isResolved ? "Add Audit Note" : "Add Update";
    updateButton.title = "Add an audited update to this existing task.";
  }
  const createButton = $("create-order-task-from-details");
  if (createButton) {
    createButton.classList.toggle("hidden", !detailLineId);
    createButton.dataset.taskId = task.id || "";
    createButton.dataset.lineId = detailLineId || "";
    createButton.title = "Create a separate new task for this same order.";
  }

  body.querySelectorAll("[data-assigned-task-photo]").forEach((buttonEl) => {
    buttonEl.addEventListener("click", () => {
      openOrderTaskPhoto(
        buttonEl.dataset.bucket,
        buttonEl.dataset.path,
        {
          label: buttonEl.dataset.label || "",
          signedBy: buttonEl.dataset.signedBy || "",
          createdAt: buttonEl.dataset.createdAt || "",
          previewBucket: buttonEl.dataset.previewBucket || "",
          previewPath: buttonEl.dataset.previewPath || "",
          thumbnailBucket: buttonEl.dataset.thumbnailBucket || "",
          thumbnailPath: buttonEl.dataset.thumbnailPath || "",
          mediaType: buttonEl.dataset.mediaType || "",
          returnFocusId: "order-task-details-modal",
        }
      );
    });
  });
  hydrateOrderTaskVideoReceiptThumbnails();
}

async function openOrderTaskModalFromDetails({ taskId = "", lineId = "", createNew = false } = {}) {
  const task = taskId ? findOrderTaskInMemory(taskId) : null;
  const line = (lineId ? state.orders.find((entry) => entry.id === lineId) : null)
    || (task ? getOrderTaskDetailLines(task, lineId)[0] : null);
  if (!line?.id) {
    setStatus("Could not find the order line for this task. Refresh pending orders and try again.", "error");
    return;
  }

  if (state.selectedLine?.id !== line.id) {
    selectOrderLine(line.id, { openDetail: false });
  }
  await loadSelectedOrderTasks();
  closeOrderTaskDetailsModal();
  openOrderTaskModal(createNew ? {} : { taskId });
}

async function openAssignedOrderTaskDetailsModal(taskId, options = {}) {
  if (!taskId) {
    setStatus("That order does not have a task assignment attached.", "error");
    return;
  }

  state.activeOrderTaskDetailsId = taskId;
  const body = $("order-task-details-body");
  if (body) body.innerHTML = `<div class="empty-state">Loading task details...</div>`;
  openModal("order-task-details-modal");

  try {
    const cachedTask = findOrderTaskInMemory(taskId);
    const cachedEvents = getOrderTaskEventsFromMemory(taskId);
    if (cachedTask) renderOrderTaskDetailsModal(cachedTask, cachedEvents, options);

    const [{ data: task, error }, { data: events, error: eventError }] = await Promise.all([
      supabase
        .from("ebay_order_tasks")
        .select("*")
        .eq("id", taskId)
        .maybeSingle(),
      supabase
        .from("ebay_order_task_events")
        .select("*")
        .eq("task_id", taskId)
        .order("created_at", { ascending: true }),
    ]);
    if (error) throw error;
    if (eventError) throw eventError;
    if (state.activeOrderTaskDetailsId !== taskId) return;
    if (!task) throw new Error("This task could not be found.");

    renderOrderTaskDetailsModal(task, events || [], options);
  } catch (error) {
    console.error("Could not load task details:", error);
    if (state.activeOrderTaskDetailsId !== taskId) return;
    if (body) body.innerHTML = `<div class="empty-state">${escapeHtml(error?.message || "Could not load task details.")}</div>`;
  }
}

async function deleteVideoReceiptCapture(buttonEl) {
  if (buttonEl?.disabled) return;
  const eventId = buttonEl?.dataset?.eventId || "";
  const bucket = buttonEl?.dataset?.bucket || NO_INVENTORY_EVIDENCE_BUCKET;
  const path = buttonEl?.dataset?.path || "";
  const orderId = buttonEl?.dataset?.orderId || [...state.selectedOrderTasks, ...state.queueVideoReceiptTasks]
    .find(task => [...(state.selectedOrderTaskEvents.get(task.id) || []), ...(state.queueVideoReceiptTaskEvents.get(task.id) || [])]
      .some(event => event.id === eventId))?.order_id || state.selectedLine?.order_id;
  const label = buttonEl?.dataset?.label || "this video receipt capture";
  if (!eventId || !path) {
    setStatus("This video receipt capture is missing delete details.", "error");
    return;
  }
  const confirmed = window.confirm(`Delete ${label}? This removes the mistaken screenshot from OG and the video receipt audit thumbnails.`);
  if (!confirmed) return;

  const originalText = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = "Deleting...";
  setStatus("Deleting video receipt capture...", "info");

  try {
    const { data, error } = await supabase.rpc("delete_ebay_video_receipt_capture", {
      _event_id: eventId,
      _bucket: bucket,
      _path: path,
      _signed_by_email: state.user?.email || state.employee?.display_name || "",
    });
    if (error) throw error;
    if (!Number(data?.removed_count || 0)) {
      throw new Error("Supabase did not remove that capture. The stored path may not match the task photo.");
    }

    // Detach the mistaken capture. The file may still be referenced by another order.
    forgetReceiptCapture(orderId, bucket, path);
    try { await loadSelectedOrderTasks(); } catch (refreshError) { console.warn("Capture removed; refresh failed:", refreshError); }
    if (state.selectedLine?.id) await renderSelectedVideoReceiptEvidence();
    if (state.workerNoInventoryLineIds.size) renderWorkerNoInventoryList();
    renderOrders();
    setStatus(
      "Receipt capture removed. Use Capture again or Upload receipt screenshot to save the correct moment.",
      "success"
    );
  } catch (error) {
    console.error("Could not delete video receipt capture:", error);
    buttonEl.disabled = false;
    buttonEl.textContent = originalText;
    const message = error.message || "Could not delete that video receipt capture.";
    setStatus(message, "error");
    alert(message);
  }
}

async function openOrderTaskPhoto(bucket, path, options = {}) {
  if (!path) return setStatus("That task evidence is missing a storage path.", "error");
  const storageBucket = bucket || NO_INVENTORY_EVIDENCE_BUCKET;
  const photo = await ensureEvidencePhotoPreviewUrls({
    bucket: storageBucket,
    path,
    preview_bucket: options.previewBucket || storageBucket,
    preview_path: options.previewPath || "",
    thumbnail_bucket: options.thumbnailBucket || storageBucket,
    thumbnail_path: options.thumbnailPath || "",
    label: options.label || "Order task photo",
    media_type: options.mediaType || getEvidenceMediaType({ path, label: options.label }),
    signed_by_email: options.signedBy || "",
    created_at: options.createdAt || "",
    auditText: options.signedBy || options.createdAt
      ? `Captured by ${options.signedBy || "logged-in user"}${options.createdAt ? ` on ${formatDate(options.createdAt)}` : ""}`
      : "",
  });
  if (!photo?.previewUrl) return setStatus("Could not open that task evidence.", "error");
  openEvidencePhotoObjectViewer(photo, options.returnFocusId || "open-order-task-modal");
}

async function hydrateOrderTaskVideoReceiptThumbnails() {
  const placeholders = [...document.querySelectorAll("[data-order-task-thumb-image]")];
  await Promise.all(placeholders.map(async (placeholder) => {
    const [bucket, ...pathParts] = String(placeholder.dataset.orderTaskThumbImage || "").split(":");
    const path = pathParts.join(":");
    if (!bucket || !path || placeholder.dataset.loaded === "true") return;
    const isStoredDerivative = /\/derivatives\/.+-(thumb|preview)\.jpe?g$/i.test(path);
    const url = await createNoInventorySignedImageUrl(
      bucket,
      path,
      isStoredDerivative ? {} : { transform: NO_INVENTORY_THUMBNAIL_TRANSFORM }
    );
    if (!url) return;
    placeholder.innerHTML = `<img src="${escapeHtml(url)}" alt="Video receipt screenshot" />`;
    placeholder.dataset.loaded = "true";
  }));
}

function resetOrderTaskPhotos() {
  state.orderTaskPhotos.forEach((photo) => {
    if (photo.previewUrl && String(photo.previewUrl).startsWith("blob:")) {
      URL.revokeObjectURL(photo.previewUrl);
    }
  });
  state.orderTaskPhotos = [];
  state.orderTaskPhotoUploadKeys.clear();
  renderOrderTaskPhotos();
}

function renderOrderTaskPhotos() {
  const grid = $("order-task-photo-grid");
  if (!grid) return;
  const toolbar = document.querySelector(".order-task-photo-toolbar");
  toolbar?.classList.toggle("hidden", !state.orderTaskPhotos.length);

  if (!state.orderTaskPhotos.length) {
    grid.innerHTML = `<div class="empty-state">No task evidence added.</div>`;
    updateOrderTaskPhotoSelectionSummary();
    return;
  }

  grid.innerHTML = state.orderTaskPhotos.map((photo, index) => {
    const key = getOrderTaskPhotoKey(photo);
    const selected = state.orderTaskPhotoUploadKeys.has(key);
    return `
      <article class="no-inventory-photo-card ${selected ? "is-selected" : ""}">
        <label class="no-inventory-photo-select">
          <input
            type="checkbox"
            data-order-task-photo-select="${escapeHtml(key)}"
            ${selected ? "checked" : ""}
          />
          <span>Upload</span>
        </label>
        <button type="button" data-order-task-photo-index="${index}" title="Open task photo">
          ${isEvidenceVideo(photo)
            ? `<video src="${escapeHtml(photo.previewUrl || "")}" muted playsinline preload="metadata"></video>`
            : `<img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl || "")}" alt="${escapeHtml(photo.label || `Task photo ${index + 1}`)}" />`}
          <span>${escapeHtml(photo.label || `Task evidence ${index + 1}`)}</span>
        </button>
      </article>
    `;
  }).join("");

  grid.querySelectorAll("[data-order-task-photo-index]").forEach((buttonEl) => {
    buttonEl.addEventListener("click", () => {
      openOrderTaskLocalPhotoViewer(Number(buttonEl.dataset.orderTaskPhotoIndex || 0));
    });
  });
  grid.querySelectorAll("[data-order-task-photo-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.orderTaskPhotoUploadKeys.add(checkbox.dataset.orderTaskPhotoSelect);
      else state.orderTaskPhotoUploadKeys.delete(checkbox.dataset.orderTaskPhotoSelect);
      renderOrderTaskPhotos();
    });
  });
  updateOrderTaskPhotoSelectionSummary();
}

function updateOrderTaskPhotoSelectionSummary() {
  const summary = $("order-task-photo-selection-summary");
  if (!summary) return;
  const total = state.orderTaskPhotos.length;
  const selected = getSelectedOrderTaskPhotos().length;
  summary.textContent = total
    ? `${selected} of ${total} evidence file${total === 1 ? "" : "s"} selected for upload.`
    : "";
}

function setAllOrderTaskPhotosSelected(selected) {
  state.orderTaskPhotoUploadKeys.clear();
  if (selected) {
    state.orderTaskPhotos.forEach((photo) => {
      state.orderTaskPhotoUploadKeys.add(getOrderTaskPhotoKey(photo));
    });
  }
  renderOrderTaskPhotos();
}

function openOrderTaskLocalPhotoViewer(index) {
  const photo = state.orderTaskPhotos[index];
  if (!photo?.previewUrl) return;
  openEvidencePhotoObjectViewer({
    ...photo,
    previewUrl: photo.previewUrl,
    thumbnailUrl: photo.thumbnailUrl || photo.previewUrl,
    media_type: getEvidenceMediaType(photo),
    auditText: photo.bucket ? `${photo.bucket}/${photo.path}` : photo.path || "local file",
  }, "order-task-photo-file");
}

function handleOrderTaskPhotoFiles(event) {
  const files = [...(event.target?.files || [])].filter(isAcceptedEvidenceFile);
  if (!files.length) {
    setOrderTaskPhotoStatus("Choose image or video files to attach.", "error");
    return;
  }
  files.forEach((file, index) => {
    const localId = `local:${crypto.randomUUID()}`;
    const mediaType = getEvidenceMediaType(file);
    const photo = {
      localId,
      file,
      bucket: "",
      path: file.name || `task-${mediaType}-${index + 1}`,
      previewUrl: URL.createObjectURL(file),
      thumbnailUrl: "",
      label: file.name || `Task ${mediaType === "video" ? "video" : "photo"} ${index + 1}`,
      mime_type: file.type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
      media_type: mediaType,
      created_at: new Date().toISOString(),
    };
    photo.thumbnailUrl = photo.previewUrl;
    state.orderTaskPhotos.push(photo);
    state.orderTaskPhotoUploadKeys.add(localId);
  });
  renderOrderTaskPhotos();
  setOrderTaskPhotoStatus(`${files.length} task evidence file${files.length === 1 ? "" : "s"} added and selected.`, "info");
  if (event.target) event.target.value = "";
}

async function persistOrderTaskPhotos(lineIds = [], options = {}) {
  const selectedPhotos = getSelectedOrderTaskPhotos();
  if (!selectedPhotos.length) return [];

  const dateFolder = new Date().toISOString().slice(0, 10);
  const orderLabel = getNoInventoryEvidenceSourceLabel();
  const selectedSuffix = lineIds.length === 1
    ? safeNoInventoryEvidenceSegment(lineIds[0], "line")
    : `${lineIds.length || 1}-lines`;
  const savedPhotos = [];

  for (let index = 0; index < selectedPhotos.length; index += 1) {
    const photo = selectedPhotos[index];
    const blob = await getEvidencePhotoBlob(photo, index);
    const mediaType = getEvidenceMediaType({ ...photo, mime_type: blob.type || photo.mime_type });
    const extension = getNoInventoryEvidenceFileExtension(photo, blob);
    const originalName = safeNoInventoryEvidenceSegment(String(photo.path || photo.label || "").split("/").pop(), `task-${mediaType}-${index + 1}`);
    const destinationPath = [
      "pending-order-tasks",
      dateFolder,
      orderLabel,
      `${Date.now()}-${crypto.randomUUID()}-${selectedSuffix}-${originalName}.${extension}`,
    ].join("/");

    const { error } = await supabase.storage
      .from(NO_INVENTORY_EVIDENCE_BUCKET)
      .upload(destinationPath, blob, {
        contentType: blob.type || photo.mime_type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
        upsert: false,
      });

    if (error) throw new Error(error.message || `Could not save task evidence ${index + 1}.`);

    const derivativeData = mediaType === "video"
      ? {}
      : await createAndUploadEvidenceDerivatives(blob, NO_INVENTORY_EVIDENCE_BUCKET, destinationPath);
    savedPhotos.push({
      bucket: NO_INVENTORY_EVIDENCE_BUCKET,
      path: destinationPath,
      ...derivativeData,
      source_bucket: photo.bucket || null,
      source_path: photo.path || null,
      capture_job_id: photo.capture_job_id || null,
      sort_order: index,
      label: photo.label || `Task ${mediaType === "video" ? "video" : "photo"} ${index + 1}`,
      mime_type: blob.type || photo.mime_type || null,
      media_type: mediaType,
      size_bytes: blob.size || photo.size_bytes || 0,
      created_at: new Date().toISOString(),
      order_line_ids: [...new Set(lineIds.filter(Boolean))],
      attachment_scope: options.scope || (lineIds.length === 1 ? "line" : "order"),
    });
  }

  return savedPhotos;
}

async function requestOrderTaskPhoto() {
  if (state.orderTaskCaptureBusy) return;
  try {
    state.orderTaskCaptureBusy = true;
    $("request-order-task-photo")?.toggleAttribute("disabled", true);

    if (!state.noInventoryCaptureStations.length) {
      await loadNoInventoryCaptureStations({ silent: true });
    }

    const station = getSelectedNoInventoryCaptureStation();
    if (!station) {
      setOrderTaskPhotoStatus("Choose a camera station before taking task photos.", "error");
      $("order-task-capture-station")?.focus();
      return;
    }

    setOrderTaskPhotoStatus(`Sending camera request to ${station.name || "selected station"}...`, "info");
    const job = await createNoInventoryCaptureJob(station.id);

    window.dispatchEvent(new CustomEvent("assisted:iphone-capture-requested", {
      detail: {
        source: "pending-order-task",
        stationId: station.id,
        stationName: station.name || "",
        jobId: job.id,
        orderLineIds: getOrderTaskLineIdsForActiveModal(),
        taskId: state.orderTaskMode === "reply" ? state.activeOrderTaskId : "",
      },
    }));

    const completedJob = await pollNoInventoryCaptureJob(job, station, { statusSetter: setOrderTaskPhotoStatus });
    if (completedJob.status === "failed") {
      throw new Error(completedJob.failure_message || "Camera capture failed.");
    }

    let photoRows = await loadNoInventoryCaptureJobPhotos(completedJob.id);
    if (!photoRows.length && completedJob.storage_bucket && completedJob.storage_path) {
      photoRows = [{
        id: completedJob.id,
        capture_job_id: completedJob.id,
        storage_bucket: completedJob.storage_bucket,
        storage_path: completedJob.storage_path,
        mime_type: completedJob.mime_type || "image/jpeg",
        label: "Task photo",
        created_at: completedJob.capture_completed_at || completedJob.upload_completed_at || new Date().toISOString(),
      }];
    }
    if (!photoRows.length) throw new Error("Camera finished but no photos were attached.");

    const photos = await noInventoryCaptureRowsToEvidencePhotos(photoRows);
    const existing = new Set(state.orderTaskPhotos.map((photo) => `${photo.bucket}:${photo.path}`));
    photos.forEach((photo) => {
      const key = getOrderTaskPhotoKey(photo);
      if (!existing.has(`${photo.bucket}:${photo.path}`)) {
        state.orderTaskPhotos.push(photo);
        state.orderTaskPhotoUploadKeys.add(key);
      }
    });
    renderOrderTaskPhotos();
    setOrderTaskPhotoStatus(`${photos.length} task photo${photos.length === 1 ? "" : "s"} added and selected.`, "info");
  } catch (error) {
    console.error("Order task photo capture failed:", error);
    setOrderTaskPhotoStatus(error?.message || "Could not take task photo.", "error");
  } finally {
    state.orderTaskCaptureBusy = false;
    $("request-order-task-photo")?.toggleAttribute("disabled", false);
  }
}

function closeOrderTaskModal(options = {}) {
  resetOrderTaskPhotos();
  setOrderTaskError("");
  setOrderTaskPhotoStatus("");
  state.activeOrderTaskId = "";
  state.orderTaskMode = "create";
  state.pendingApprovalOrderIds = [];
  state.pendingApprovalLineIds = [];
  closeModal("order-task-modal");
  returnToOrdersAfterMobileModalClose(options);
  setTimeout(() => $("open-order-task-modal")?.focus(), 80);
}

async function openOrderTaskModal(options = {}) {
  const line = state.selectedLine;
  if (!line) {
    setStatus("Select an eBay order first.", "error");
    return;
  }

  const isApprovalMode = Boolean(options.approval);
  const taskId = options.taskId || "";
  const task = taskId ? state.selectedOrderTasks.find((entry) => entry.id === taskId) || findOrderTaskInMemory(taskId) : null;
  state.activeOrderTaskId = task?.id || "";
  $("order-task-request-kind")?.classList.toggle("hidden", isApprovalMode || Boolean(task));
  document.querySelector('[name="order-task-request-kind"][value="work"]').checked = true;
  state.orderTaskMode = isApprovalMode ? "approval" : task ? options.progress ? "progress" : "reply" : "create";
  state.pendingApprovalOrderIds = isApprovalMode ? [...new Set(options.orderIds || state.pendingApprovalOrderIds || [])] : [];
  state.pendingApprovalLineIds = isApprovalMode ? [...new Set(options.lineIds || state.pendingApprovalLineIds || [])] : [];
  resetOrderTaskPhotos();
  setOrderTaskError("");
  setOrderTaskPhotoStatus("");

  const approvalLines = isApprovalMode
    ? state.orders.filter((entry) => state.pendingApprovalLineIds.includes(entry.id))
    : [];
  const approvalOrderCount = new Set(approvalLines.map((entry) => entry.order_id).filter(Boolean)).size || state.pendingApprovalOrderIds.length || 1;
  const approvalLineCount = approvalLines.length || state.pendingApprovalLineIds.length || 1;

  $("order-task-modal-title").textContent = isApprovalMode
    ? "Send for admin approval"
    : task
    ? options.progress ? "Progress / delay update" : "Reply to order task"
    : "Create order task";
  $("order-task-modal-subtitle").textContent = isApprovalMode
    ? "Mark this pending order as ready for final verification before it leaves the facility."
    : task
    ? options.progress
      ? "Explain what happened, what is blocking completion, and when this should be checked again."
      : "Add an audited update. The current assignee will see it in their task queue; admins can reassign when needed."
    : options.mediaPrompt
    ? "Attach a video or photo, then describe what needs review for this order or item line."
    : "Send a question, instruction, or special handling request to an admin or worker.";
  $("submit-order-task").textContent = isApprovalMode ? "Send for Approval" : task ? options.progress ? "Save Progress" : "Send Update" : "Send Task";
  $("order-task-status-field")?.classList.toggle("hidden", !task || isApprovalMode);
  $("order-task-scope-field")?.classList.toggle("hidden", Boolean(task) || isApprovalMode);
  const scopeSelect = $("order-task-scope");
  if (scopeSelect) scopeSelect.value = options.scope === "line" ? "line" : "order";
  $("order-task-note").value = "";
  $("order-task-note").placeholder = isApprovalMode
    ? "What did you verify? Add anything the admin should inspect before approving shipment."
    : options.progress
    ? "Why could this not be completed today? What are we waiting for, and what should happen next?"
    : "Write exactly what needs review, a decision, or special coordination.";
  $("order-task-priority").value = task?.priority || (isApprovalMode ? "high" : "normal");
  $("order-task-status").value = task ? options.progress ? "deferred" : "" : "";
  configureOrderTaskStatusOptionsForProgress(Boolean(options.progress));
  $("order-task-due-at").value = toDateTimeLocalValue(task?.due_at || (isApprovalMode ? getEarliestShipByForLines(approvalLines) : ""));
  setOrderTaskFieldVisible("order-task-assignee", !options.progress && (isApprovalMode || !task || isRealAdminUser()));
  setOrderTaskFieldVisible("order-task-priority", !options.progress);
  setOrderTaskFieldVisible("order-task-due-at", true);
  setOrderTaskAssigneeLabel(isApprovalMode ? "Admin reviewer" : "Assign To");
  $("order-task-context").innerHTML = isApprovalMode
    ? `
      <strong>${approvalOrderCount.toLocaleString()} order${approvalOrderCount === 1 ? "" : "s"} - ${escapeHtml(line.order?.buyer_username || "unknown buyer")}</strong>
      <span>${approvalLineCount.toLocaleString()} pending line${approvalLineCount === 1 ? "" : "s"} will be queued for admin approval.</span>
      <span>Choose the admin responsible for approving or sending it back before shipment.</span>
    `
    : `
      <strong>${escapeHtml(line.order?.order_number || "eBay order")} - ${escapeHtml(line.order?.buyer_username || "unknown buyer")}</strong>
      <span>${escapeHtml(line.item_title || "Untitled item")}</span>
      ${task ? `<span>Current: ${escapeHtml(getOrderTaskStatusLabel(task.status))} / assigned to ${escapeHtml(getOrderTaskAssigneeLabel(task))}</span>` : ""}
    `;

  await loadOrderTaskAssignees({ adminOnly: isApprovalMode });
  const assignee = $("order-task-assignee");
  if (assignee) {
    const adminAssignees = getOrderTaskAdminAssignees();
    const currentAdmin = adminAssignees.find((employee) => employee.user_id === state.user?.id);
    const defaultAdmin = currentAdmin || adminAssignees[0];
    assignee.value = isApprovalMode ? defaultAdmin?.user_id || "" : task?.assigned_to_user_id || (!task && !isAdminUser() ? defaultAdmin?.user_id || "" : "");
  }

  openModal("order-task-modal");
  setTimeout(() => {
    if (options.mediaPrompt) {
      setOrderTaskPhotoStatus("Use Add Photos / Videos below to attach the recorded issue.", "info");
      $("order-task-photo-file")?.closest("label")?.focus?.();
    } else {
      $("order-task-note")?.focus();
    }
  }, 80);
  loadNoInventoryCaptureStations({ silent: true }).catch((error) => {
    console.warn("Could not load order task camera stations:", error);
    setOrderTaskPhotoStatus(error?.message || "Could not load capture stations.", "error");
  });
}

async function submitOrderTask() {
  const line = state.selectedLine;
  if (!line?.order_id) return setOrderTaskError("Select an eBay order first.");
  const note = String($("order-task-note")?.value || "").trim();
  if (!note) return setOrderTaskError("Write a note or question before sending this task.");

  const button = $("submit-order-task");
  button?.toggleAttribute("disabled", true);
  setOrderTaskError("");
  setOrderTaskPhotoStatus("Saving task...", "info");

  try {
    const isApprovalMode = state.orderTaskMode === "approval";
    const scope = getOrderTaskScopeValue();
    const lineIds = getOrderTaskLineIdsForActiveModal();
    const isProgressUpdate = state.orderTaskMode === "progress";
    const isExistingTaskUpdate = state.orderTaskMode === "reply" || state.orderTaskMode === "progress";
    const assigneeUserId = isProgressUpdate || (isExistingTaskUpdate && !isRealAdminUser())
      ? null
      : $("order-task-assignee")?.value || null;
    const assigneeLabel = $("order-task-assignee")?.selectedOptions?.[0]?.textContent || "";
    const priority = isProgressUpdate ? null : $("order-task-priority")?.value || (isApprovalMode ? "high" : "normal");
    const signedByEmail = state.user?.email || state.employee?.display_name || "";

    if (isApprovalMode || !isExistingTaskUpdate) {
      if (!assigneeUserId) {
        setOrderTaskPhotoStatus("");
        setOrderTaskError("Choose who needs to take the next step.");
        return;
      }
    }

    const photos = await persistOrderTaskPhotos(lineIds, { scope: isApprovalMode ? "approval" : scope });

    if (isApprovalMode) {
      const approvalGroups = getApprovalOrderGroupsFromLineIds(lineIds);
      if (!approvalGroups.length) throw new Error("No pending order lines were available for approval.");
      for (const approvalGroup of approvalGroups) {
        const { error } = await supabase.rpc("submit_pending_order_for_admin_approval", {
          _order_id: approvalGroup.orderId,
          _order_line_ids: approvalGroup.lineIds,
          _note: note,
          _priority: priority,
          _due_at: localDateTimeToIso($("order-task-due-at")?.value || "") || approvalGroup.order?.ship_by_date || null,
          _photo_attachments: photos,
          _signed_by_email: signedByEmail,
          _assigned_to_user_id: assigneeUserId,
        });
        if (error) throw error;
      }
      setStatus(`${approvalGroups.length.toLocaleString()} order${approvalGroups.length === 1 ? "" : "s"} sent to ${assigneeLabel || "admin"} for approval.`, "success");
    } else if ((state.orderTaskMode === "reply" || state.orderTaskMode === "progress") && state.activeOrderTaskId) {
      const { error } = await supabase.rpc("respond_ebay_order_coordination_task", {
        _task_id: state.activeOrderTaskId,
        _note: note,
        _assigned_to_user_id: assigneeUserId,
        _status: $("order-task-status")?.value || null,
        _priority: priority,
        _photo_attachments: photos,
        _signed_by_email: signedByEmail,
        _due_at: localDateTimeToIso($("order-task-due-at")?.value || ""),
      });
      if (error) throw error;
      setStatus("Order task update saved.", "success");
    } else {
      const { error } = await supabase.rpc("create_task_request", { _source: "order", _request_kind: document.querySelector('[name="order-task-request-kind"]:checked')?.value || "work", _details: {
        _order_id: line.order_id,
        _order_line_ids: lineIds,
        _assigned_to_user_id: assigneeUserId,
        _priority: priority,
        _question: note,
        _due_at: localDateTimeToIso($("order-task-due-at")?.value || "") || null,
        _photo_attachments: photos,
        _signed_by_email: signedByEmail,
      }});
      if (error) throw error;
      setStatus("Order task created and assigned.", "success");
    }

    state.sharedOrderNoteHistory.delete(line.order_id);
    state.customerTaskNotes = new Map();
    closeOrderTaskModal();
    await loadSelectedOrderTasks();
    await hydrateOrderTaskAssignments(state.orders);
    renderOrders();
    renderSelectedOrderTaskAssignment();
  } catch (error) {
    console.error("Could not save order task:", error);
    setOrderTaskError(error?.message || "Could not save this order task.");
    setOrderTaskPhotoStatus("", "info");
  } finally {
    button?.toggleAttribute("disabled", false);
  }
}

async function openRequestedOrderTask() {
  if (!state.launchOrderTaskId) return false;

  try {
    const { data: task, error } = await supabase
      .from("ebay_order_tasks")
      .select("id, order_id, order_line_ids, ebay_orders(order_number)")
      .eq("id", state.launchOrderTaskId)
      .maybeSingle();

    if (error) throw error;
    if (!task) {
      setStatus("That order coordination task could not be found.", "error");
      return false;
    }

    const matchesTask = (line) => (
      line.order_id === task.order_id
      || (Array.isArray(task.order_line_ids) && task.order_line_ids.includes(line.id))
    );
    const findPendingLine = () => state.orders.find(row => isOpenOrderLine(row) && task.order_line_ids?.includes(row.id))
      || state.orders.find(row => isOpenOrderLine(row) && matchesTask(row));
    let line = findPendingLine();
    if (!line) {
      const order = Array.isArray(task.ebay_orders) ? task.ebay_orders[0] : task.ebay_orders;
      if (order?.order_number) await ensureExtensionOrderLinesLoaded({orderNumbers: [order.order_number], deferRender: true});
      line = findPendingLine();
    }

    if (!line) {
      setStatus("This task has no matching pending order items. Check Order History if the order has already been closed.", "error");
      return false;
    }

    // Inspect the order in the queue without selecting it for packing or opening a sheet.
    const buyerKey = getBuyerKey(line);
    clearEbayLaunchFilter({apply: false});
    clearLiveLotSelection({render: false});
    clearOrderCreatedDateFilter({apply: false});
    state.orderDueFilter = "all";
    $("order-status-filter").value = "pending";
    $("order-search").value = getOrderFromLine(line).buyer_username || getOrderFromLine(line).order_number || "";
    setBuyerGroupExpanded(buyerKey, true, {render: false});
    state.expandedBuyerNoteKeys.add(buyerKey);
    applyOrderFilters();
    window.PendingOrdersMobile?.sync();
    await new Promise(resolve => {
      let attempts = 0;
      const focusOrder = () => {
        const card = [...document.querySelectorAll(".buyer-order-card")].find(node => node.dataset.buyerKey === buyerKey);
        const row = card?.querySelector(`[data-line-id="${CSS.escape(line.id)}"]`);
        if (!card && ++attempts < 120) return requestAnimationFrame(focusOrder);
        if (card) {
          card.style.scrollMarginTop = "90px";
          card.tabIndex = -1;
          card.scrollIntoView({behavior: "instant", block: "start"});
          card.focus({preventScroll: true});
          row?.classList.add("is-found-jump-target");
        }
        resolve();
      };
      focusOrder();
    });
    setStatus(`Opened order ${getOrderFromLine(line).order_number || ""}. Notes and items are expanded below.`, "info");
    return true;
  } catch (error) {
    console.warn("Could not open requested order task:", error);
    setStatus(error?.message || "Could not open that order task.", "error");
    return false;
  }
}

function renderSelectionSummary() {
  const summary = $("selection-summary");
  if (!summary) return;

  if (!state.selectedItem) {
    summary.textContent = "No item selected yet.";
    return;
  }

  const item = state.selectedItem;
  const row = state.selectedStockRow;
  const sourceLabel = row?.locationLabel || (state.checkoutStoreId ? `Choose source in ${getCheckoutStoreName()}` : "Select checkout store");
  summary.innerHTML = `
    <strong>${escapeHtml(item.title || "Untitled inventory item")}</strong>
    <div class="selection-grid">
      <span><small>Barcode</small><b>${escapeHtml(item.barcode || "-")}</b></span>
      <span><small>Retail</small><b>${formatMoney(item.sale_price)}</b></span>
      <span><small>Source</small><b>${escapeHtml(sourceLabel)}</b></span>
      <span><small>Available</small><b>${row ? Number(row.quantity || 0).toLocaleString() : "-"}</b></span>
    </div>
  `;
}

// Reuse signed URLs while the list repaints after each scan. Never replace a
// thumbnail in a different row when a previous image finishes loading late.
const checkoutPhotos = new Map();
async function showCheckoutPhoto(holder, item) {
  const paths = new Set([firstItemPhoto(item), item?.photo_url, ...(Array.isArray(item?.photos) ? item.photos : [])].filter(Boolean));
  if (!holder || !paths.size) return;
  holder.textContent = "Loading…";
  for (const path of paths) {
    try {
      if (!checkoutPhotos.has(path) || checkoutPhotos.get(path).expires < Date.now()) {
        if (checkoutPhotos.size >= 100) checkoutPhotos.delete(checkoutPhotos.keys().next().value);
        checkoutPhotos.set(path, {url: resolvePhotoUrl(path), expires: Date.now() + 50 * 60000});
      }
      const url = await checkoutPhotos.get(path).url;
      if (!holder.isConnected) return;
      if (!url) { checkoutPhotos.delete(path); continue; }
      const image = new Image();
      image.alt = item.title || "Inventory item";
      image.src = url;
      await image.decode();
      if (!holder.isConnected) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "piece-enlarge";
      button.setAttribute("aria-label", `Enlarge photo of ${image.alt}`);
      button.append(image);
      button.addEventListener("click", () => openEvidencePhotoObjectViewer({
        previewUrl: url, label: image.alt, auditText: item.barcode, inventory: true,
      }, "item-scan"));
      holder.replaceChildren(button);
      return;
    } catch {
      checkoutPhotos.delete(path);
    }
  }
  holder.textContent = "No photo";
}

function renderPieceMatch(item, container) {
  const card = document.createElement("div");
  card.className = "piece-match";
  card.innerHTML = `
    <div class="piece-photo">No photo</div>
    <div class="piece-info">
      <strong>${escapeHtml(item.title || "Inventory item")}</strong>
      <small>${escapeHtml(item.barcode || "No barcode")}${item.weight ? ` · ${Number(item.weight).toFixed(2)} g` : ""}</small>
      ${item.description ? `<small class="piece-description">${escapeHtml(item.description)}</small>` : ""}
    </div>
    ${state.selectedItem ? "" : `<button type="button" class="secondary-btn piece-add" aria-label="Add ${escapeHtml(item.title || "inventory item")}">+ Add</button>`}`;
  card.querySelector(".piece-add")?.addEventListener("click", () => {
    if (state.busy || !inPieceMode()) return;
    // Reserve the current scan slot while the operator chooses a source.
    if (!state.pieceScans.length) {
      state.pieceScans.push($("item-scan").value.trim() || item.id);
      $("item-scan").value = "";
    }
    void selectInventoryItem(item);
  });
  container.append(card);
  void showCheckoutPhoto(card.querySelector(".piece-photo"), item);
}

function renderItemResults(items, message = "No matching inventory items.") {
  const container = $("item-results");
  if (!container) return;
  container.replaceChildren();
  if (inPieceMode()) {
    items.forEach(item => renderPieceMatch(item, container));
    container.scrollTop = 0;
    return;
  }

  if (!items.length) {
    if (message) container.innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
    return;
  }

  items.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `result-btn ${state.selectedItem?.id === item.id ? "is-selected" : ""}`;
    button.innerHTML = `
      <strong>${escapeHtml(item.title || "Untitled item")}</strong>
      <span>${escapeHtml(item.barcode || "No barcode")} - ${formatMoney(item.sale_price)} - ${Number(item.weight || 0).toFixed(2)} g</span>
    `;
    button.addEventListener("click", () => openItemConfirmModal(item));
    container.appendChild(button);
  });
}

function renderLocationResults(rows, message = "No source locations loaded yet.") {
  const container = $("location-results");
  if (!container) return;
  container.replaceChildren();
  $("checkout-source")?.classList.toggle("has-choices", state.stockRows.length > 1);

  if (!rows.length) {
    if (message) container.innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
    return;
  }

  rows.forEach((row) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `result-btn ${state.selectedStockRow?.id === row.id ? "is-selected" : ""}`;
    button.innerHTML = `
      <strong>${escapeHtml(row.locationLabel)}</strong>
      <span>${Number(row.quantity || 0).toLocaleString()} available${Number(row.reserved_quantity || 0) > 0 ? ` - ${Number(row.reserved_quantity || 0).toLocaleString()} reserved total` : ""}${row.location_code ? ` - ${escapeHtml(row.location_code)}` : ""}</span>
    `;
    button.addEventListener("click", () => selectStockRow(row));
    container.appendChild(button);
  });
}

async function openItemConfirmModal(item) {
  state.pendingItemCandidate = item;
  $("item-confirm-name").textContent = item.title || "Untitled item";
  $("item-confirm-barcode").textContent = item.barcode ? `Barcode ${item.barcode}` : "No barcode recorded";
  $("item-confirm-description").textContent = item.description || "No description recorded.";
  const image = $("item-confirm-image");
  if (image) {
    image.removeAttribute("src");
    image.alt = item.title || "Inventory item";
  }
  openModal("item-confirm-modal");
  setTimeout(() => $("confirm-item-choice")?.focus(), 80);

  const url = await resolvePhotoUrl(firstItemPhoto(item));
  if (state.pendingItemCandidate?.id === item.id && image) {
    if (url) image.src = url;
    else image.removeAttribute("src");
  }
}

function closeItemConfirmModal(options = {}) {
  state.pendingItemCandidate = null;
  closeModal("item-confirm-modal");
  if (inPieceMode()) return clearPieceScan();
  returnToOrdersAfterMobileModalClose(options);
  setTimeout(() => $("item-scan")?.focus(), 80);
}

async function confirmItemCandidate() {
  const item = state.pendingItemCandidate;
  if (!item) return;
  state.pendingItemCandidate = null;
  closeModal("item-confirm-modal");
  await selectInventoryItem(item);
}

function sanitizeSearchTerm(term) {
  return String(term || "").trim().replace(/[%,]/g, " ");
}

async function searchInventoryItems(queuedTerm = "", { preview = false } = {}) {
  if (!requireCheckoutStore() || !state.selectedLine || state.busy) return;
  const term = queuedTerm || String($("item-scan")?.value || "").trim();
  if (inPieceMode() && !term && state.pieceScans.length) return;
  if (inPieceMode() && !preview && !queuedTerm && term) {
    $("item-scan").value = "";
    state.pieceScans.push(term);
    if (state.pieceScans.length > 1) {
      setStatus(`Finish ${state.pieceScans[0]} first. ${state.pieceScans.length - 1} scan(s) waiting.`);
      return;
    }
  }
  // An item scan explicitly chooses direct checkout; a previously loaded bag
  // must never become an implicit fallback if the scan cannot be staged.
  if (term && state.selectedLiveLot) clearLiveLotSelection({ render: true });
  invalidateInventoryLookup({ keepScans: true });
  const generation = state.inventoryLookupGeneration;
  const lineId = state.selectedLine.id;
  const storeId = state.checkoutStoreId;
  const current = () => generation === state.inventoryLookupGeneration
    && state.selectedLine?.id === lineId && state.checkoutStoreId === storeId;
  state.selectedItem = null;
  state.selectedStockRow = null;
  state.stockRows = [];
  renderItemResults([]);
  renderLocationResults([]);
  renderSelectionSummary();
  if (!term) return setStatus("Scan a barcode or search by item name / description.", "error");
  setStatus("Searching inventory...");
  let data, error;
  try {
    ({ data, error } = await supabase.rpc("lookup_pending_checkout_items", { _term: term }));
  } catch (failure) { error = failure; }
  if (!current()) return;
  if (inPieceMode()) {
    const items = data?.items || [];
    if (!error && data?.exact && items.length === 1) {
      // Some scanners type the code without a trailing Enter. Count that scan
      // once, with the same queue and availability checks as an explicit scan.
      if (preview) {
        state.pieceScans.push(term);
        $("item-scan").value = "";
      }
      return selectInventoryItem(items[0], { barcode: true });
    }
    // A keyword lookup is editable, even after Find or Enter. Keep a submitted
    // scan in front only if more scans arrived while we waited for its result.
    if (!preview && state.pieceScans.length === 1) {
      state.pieceScans.shift();
      if ($("item-scan").value.trim()) return scheduleItemSearch();
      $("item-scan").value = term;
      if (document.activeElement === $("item-scan")) $("item-scan").select();
    }
    if (error) return setStatus(error.message || "Could not search inventory. Try again.", "error");
    renderItemResults(items);
    if (!items.length) return setStatus(`No match for “${term}”. Try fewer words or check the barcode.`, "error");
    const label = items.length === 25 ? "First 25 matches" : `${items.length} match${items.length === 1 ? "" : "es"}`;
    setStatus(`${label} for “${term}”. ${items.length === 25 ? "Type more words to narrow the list." : "Choose an item to add."}`);
    return;
  }
  if (error) return setStatus(error.message || "Could not search inventory.", "error");
  const items = data?.items || [];
  if (items.length === 1 && data.exact) await selectInventoryItem(items[0]);
  else if (items.length === 1) await openItemConfirmModal(items[0]);
  else {
    renderItemResults(items, "No item found. Check the barcode or stage this line without inventory.");
    setStatus(items.length ? `${items.length} matches. Choose the exact item being shipped.` : "No item found. You can stage this line without inventory if the physical item is present.", items.length ? "info" : "error");
  }
}

async function selectInventoryItem(item, { barcode = false } = {}) {
  if (!requireCheckoutStore() || !state.selectedLine || state.busy) return;
  invalidateInventoryLookup({ keepScans: true });
  state.selectedItem = item;
  state.selectedStockRow = null;
  renderItemResults([item]);
  renderSelectionSummary();
  await loadStockRowsForItem(item.id, { barcode });
}

function normalizeStockRow(row) {
  const loc = row.location || {};
  const isTray = loc.is_tray || loc.location_role === "tray";
  const storeId = row.checkout_store_id || (isTray ? (loc.tray_current_store_id || loc.store_id || "") : (loc.store_id || ""));
  const storeName = getCheckoutStoreName(storeId);
  const trayLabel = isTray
    ? (loc.tray_status === "checked_out" ? "Checked out tray" : "Tray")
    : loc.parent_location_id || loc.location_role === "container" ? "Container" : "Location";
  return {
    ...row,
    isTray,
    store_id: storeId,
    tray_status: loc.tray_status || "",
    location_id: row.location_id || loc.id,
    location_name: loc.location_name || "",
    location_code: loc.location_code || "",
    locationLabel: `${loc.location_name || "Unnamed location"}${loc.location_code ? ` (${loc.location_code})` : ""} - ${trayLabel}${storeName ? ` - ${storeName}` : ""}${row.bag_barcode ? ` - Bag ${row.bag_barcode}` : row.batch_id ? " - Bulk bag" : " - Loose stock"}`,
  };
}

async function loadStockRowsForItem(itemId, { barcode = false } = {}) {
  if (!requireCheckoutStore() || !state.selectedLine) return;
  const generation = state.inventoryLookupGeneration;
  const lineId = state.selectedLine.id;
  const storeId = state.checkoutStoreId;
  const storeName = getCheckoutStore()?.name || "the selected store";
  setStatus(`Loading available stock in ${storeName}...`);
  let data, error;
  try {
    ({ data, error } = await supabase.rpc("get_pending_checkout_stock", {
      _item_id: itemId, _order_line_id: lineId, _checkout_store_id: storeId,
    }));
  } catch (failure) { error = failure; }
  if (generation !== state.inventoryLookupGeneration || state.selectedLine?.id !== lineId
    || state.checkoutStoreId !== storeId || state.selectedItem?.id !== itemId) return;
  if (error) {
    state.stockRows = [];
    renderLocationResults([], "Could not verify available stock. Try scanning again.");
    if (inPieceMode()) return reportPieceStockFailure(error.message || "Could not verify available stock.");
    return setStatus(error.message || "Could not load source locations.", "error");
  }
  state.stockRows = (data || [])
    .filter(row => !state.selectedItem.checkout_batch_ids?.length || state.selectedItem.checkout_batch_ids.includes(row.batch_id))
    .map(row => ({ ...row, server_quantity: Number(row.quantity), checkout_store_id: storeId }))
    .map(normalizeStockRow)
    .map(row => {
      const scanned = inPieceMode() && state.stagedFulfillments.get(lineId)?.pieces?.find(p => p.row.id === row.id);
      return { ...row, quantity: getSourceQuantityForStaging(row, lineId) - (scanned?.qty || 0) };
    })
    .filter(row => row.quantity > 0);
  const noStock = `No available stock at ${storeName}.`;
  if (!state.stockRows.length && inPieceMode()) {
    renderLocationResults([], "");
    return reportPieceStockFailure(noStock);
  }
  const stockMessage = `${noStock} Check the source or use Stage Without Inventory.`;
  renderLocationResults(state.stockRows, stockMessage);
  if (!state.stockRows.length) return setStatus(stockMessage, "error");
  if (state.stockRows.length === 1) return selectStockRow(state.stockRows[0], { automatic: true });
  if (inPieceMode() && barcode) {
    const packed = (state.stagedFulfillments.get(lineId)?.pieces || []).filter(piece => piece.item.id === itemId);
    const repeat = packed.length === 1 && state.stockRows.find(row => row.id === packed[0].row.id);
    if (repeat) return addScannedPiece(repeat);
  }
  setStatus(`${state.stockRows.length} sources in ${storeName}. Scan the location or bag label, or choose one.`, "info");
  setTimeout(() => { if (generation === state.inventoryLookupGeneration) $("location-scan")?.focus(); }, 80);
}

function reportPieceStockFailure(message) {
  // Keep the failed item visible and block review until it is cleared or
  // replaced. A later submitted barcode must wait for explicit acknowledgement.
  if (state.pieceScans.length > 1) return setStatus(`${message} Nothing added.`, "error");
  state.pieceScans.shift();
  if ($("item-scan").value.trim()) return scheduleItemSearch();
  setStatus(`${message} Nothing added. Scan or search again.`, "error");
  if (!isMobilePendingOrderLayout()) $("item-scan").focus({preventScroll:true});
}

function invalidateInventoryLookup({ keepScans = false } = {}) {
  if (!keepScans) state.pieceScans = [];
  ++state.inventoryLookupGeneration;
  clearQuantityAutoStage();
  clearItemSearchTimer();
  clearLocationSearchTimer();
  if (state.pendingItemCandidate) {
    state.pendingItemCandidate = null;
    closeModal("item-confirm-modal");
  }
}

// One entry per eBay line. Physical quantities live only on its source rows.
function inPieceMode() {
  return Boolean(state.pieceLineId && state.pieceLineId === state.selectedLine?.id);
}

function pieceCount(entry) {
  return entry?.pieces?.reduce((n, p) => n + p.qty, 0) ?? entry?.qty ?? 0;
}

function startPieceCheckout(id) {
  if (state.busy || !id) return;
  const line = state.orders.find(l => l.id === id);
  if (!line || !isOpenOrderLine(line)) return;
  if (window.PendingInventory?.active(id)?.kind === "bag" && !state.stagedFulfillments.get(id)?.pieces) return window.PendingInventory.open(id);
  if (inPieceMode() && state.pieceLineId === id && !$("fulfillment-workflow").classList.contains("hidden")) {
    $("item-scan").focus();
    return;
  }
  clearLiveLotSelection({ render: true });
  const selected = state.selectedLine?.id === id;
  const source = selected && state.selectedStockRow;
  if (!selected || $("fulfillment-workflow").classList.contains("hidden")) {
    selectOrderLine(id, { multiple: true });
  }
  if (getLineFulfillmentBlock(line)) return setStatus(getLineFulfillmentBlock(line), "error");
  clearQuantityAutoStage();
  state.pieceLineId = id;
  const entry = state.stagedFulfillments.get(id);
  if (entry?.mode === "without_inventory") state.stagedFulfillments.delete(id);
  else if (entry && !entry.pieces) {
    entry.mode = "pieces";
    entry.pieces = [{ item: entry.item, row: entry.row, qty: entry.qty }];
    entry.qty = getRemainingLineQuantity(line);
  }
  renderBuyerBundlePanel();
  renderPiecePanel();
  focusItemCheckout({ focusInput: true });
  setStatus("Search by keywords or scan a barcode. Scan again to add one more.");
  if (source && state.selectedItem && !entry) addScannedPiece(source);
  else if (entry && source) clearPieceScan();
  else if (!state.selectedItem && !$("item-scan").value) {
    renderItemResults([], "");
    renderLocationResults([], "");
  }
}

function leavePieceMode() {
  if (state.busy || !inPieceMode()) return;
  const entry = state.stagedFulfillments.get(state.pieceLineId);
  if (entry?.pieces) return setStatus("Remove the scanned pieces first or choose Done with line.", "error");
  clearPieceScan({ reset: true });
  state.pieceLineId = "";
  $("fulfill-quantity").value = "1";
  updateCheckoutStoreGate();
  setStatus("Single item mode. The next scan stages one inventory item.");
}

function clearPieceScan({ reset = false, added = false } = {}) {
  if (!inPieceMode()) return;
  if (reset) state.pieceScans = [];
  const hadScan = state.pieceScans.shift();
  invalidateInventoryLookup({ keepScans: true });
  state.selectedItem = state.selectedStockRow = null;
  state.stockRows = [];
  if (!hadScan) $("item-scan").value = "";
  $("location-scan").value = "";
  renderItemResults([], "");
  renderLocationResults([], "");
  renderSelectionSummary();
  if (!added) setStatus("");
  $("item-scan").focus();
  if (state.pieceScans.length) void searchInventoryItems(state.pieceScans[0]);
  else if ($("item-scan").value.trim()) scheduleItemSearch();
}

function renderPiecePanel() {
  if (!$("piece-panel")) return;
  const active = inPieceMode();
  $("piece-panel").hidden = !active;
  $("checkout-item-scan").classList.toggle("is-multiple", active);
  // Keep the real source picker and its scanner next to the pending match.
  const source = $("checkout-source");
  if (active && source.parentElement !== $("piece-source-slot")) $("piece-source-slot").append(source);
  if (!active && source.parentElement === $("piece-source-slot")) $("optional-live-bag").after(source);
  $("multi-item-mode").setAttribute("aria-pressed", String(active));
  $("single-item-mode").setAttribute("aria-pressed", String(!active));
  $("fulfill-quantity").readOnly = active;
  $("fulfill-quantity-label").textContent = active ? "eBay units on this line" : "Quantity";
  $("stage-current-line").textContent = active ? "Done with line" : "Stage Inventory Item";
  $("stage-without-inventory").classList.toggle("hidden", active);
  $("complete-no-inventory")?.toggleAttribute("disabled", active || !state.checkoutStoreId || !isNoInventoryCompletionLine(state.selectedLine));
  if (!active) return;
  const line = state.selectedLine;
  const entry = state.stagedFulfillments.get(line.id);
  const saved = window.PendingInventory?.active(line.id);
  const count = pieceCount(entry);
  const units = getRemainingLineQuantity(line);
  $("fulfill-quantity").value = String(units);
  $("piece-line").textContent = [line.order?.order_number, line.item_title].filter(Boolean).join(" · ");
  $("piece-count").textContent = `${count} piece${count === 1 ? "" : "s"}`;
  $("piece-guide").textContent = `${units} eBay unit${units === 1 ? "" : "s"}. Stock changes only after confirmation.`
    + (saved ? ` Include the reserved item from ${saved.location?.location_name || "the saved source"} (${saved.item?.barcode || saved.item?.title || "see attachment"}).` : "");
  $("piece-done").disabled = !count || state.busy || !!getLineFulfillmentBlock(line);
  $("piece-list").innerHTML = (entry?.pieces || []).map(({item, row, qty}, index) => `
    <div class="piece-row">
      <div class="piece-photo">No photo</div>
      <div class="piece-info"><strong>${escapeHtml(item.title || "Inventory item")}</strong>
        <small>${escapeHtml(item.barcode || "No barcode")}</small>
        <small>${escapeHtml(row.locationLabel)}</small></div>
      <div class="piece-actions" role="group" aria-label="${escapeHtml(item.title || "Item")} quantity">
        <button type="button" data-index="${index}" data-piece-change="-1" aria-label="Decrease quantity" ${qty === 1 ? "disabled" : ""}>−</button>
        <b aria-live="polite">${qty}</b>
        <button type="button" data-index="${index}" data-piece-change="1" aria-label="Increase quantity">+</button>
        <button type="button" data-index="${index}" data-piece-change="0">Remove</button>
      </div>
    </div>`).join("");
  $("piece-list").querySelectorAll(".piece-photo").forEach((holder, index) => {
    void showCheckoutPhoto(holder, entry.pieces[index].item);
  });
}

function savePieces(pieces) {
  const line = state.selectedLine;
  if (!pieces.length) state.stagedFulfillments.delete(line.id);
  else state.stagedFulfillments.set(line.id, {
    line, mode: "pieces", pieces, qty: getRemainingLineQuantity(line),
    expectedFulfilledQuantity: Number(line.fulfilled_quantity || 0),
    soldPrice: isAdminUser() ? parseMoney($("fulfill-sold-price").value) || null : null,
  });
  renderPiecePanel();
  renderBuyerBundlePanel();
}

function addScannedPiece(row) {
  const line = state.selectedLine, item = state.selectedItem;
  if (!item || !state.stockRows.includes(row) || !line || !inPieceMode()) return;
  if (getLineFulfillmentBlock(line)) return setStatus(getLineFulfillmentBlock(line), "error");
  if (!getRemainingLineQuantity(line) || row.item_id !== item.id || row.store_id !== state.checkoutStoreId
    || (row.isTray && row.tray_status === "checked_out")) return setStatus("Check the order and scan the source again.", "error");
  const pieces = state.stagedFulfillments.get(line.id)?.pieces || [];
  const previous = pieces.find(p => p.row.id === row.id);
  const qty = (previous?.qty || 0) + 1;
  const available = getSourceQuantityForStaging(row, line.id);
  if (qty > available) return setStatus(`Only ${available} available at that source. Clear this scan or choose another source.`, "error");
  const next = {item, row, qty};
  savePieces(previous ? pieces.map(p => p === previous ? next : p) : [...pieces, next]);
  setStatus(`✓ Added ${item.title || item.barcode || "item"} · Qty ${qty} at ${row.location_name || row.location_code || "selected source"}.`, "success");
  clearPieceScan({ added: true });
  const list = $("piece-list");
  const changed = list.children[previous ? pieces.indexOf(previous) : pieces.length];
  changed?.classList.add("is-updated");
  if (changed) list.scrollTop = changed.offsetTop;
}

function changePieceQuantity(index, delta) {
  if (!inPieceMode() || state.busy) return;
  const pieces = state.stagedFulfillments.get(state.pieceLineId)?.pieces || [];
  const piece = pieces[index];
  if (!piece) return;
  const qty = delta ? piece.qty + delta : 0;
  const available = getSourceQuantityForStaging(piece.row, state.pieceLineId);
  if (delta > 0 && qty > available) return setStatus(`Only ${available} available at that source.`, "error");
  savePieces(qty ? pieces.map(p => p === piece ? {...p, qty} : p) : pieces.filter(p => p !== piece));
  setStatus(qty ? `${piece.item.title} · Qty ${qty}` : `Removed ${piece.item.title} from this line.`);
  if (!isMobilePendingOrderLayout() && !state.pieceScans.length) $("item-scan").focus({preventScroll:true});
}

function checkPieces() {
  if (inPieceMode() && (state.pieceScans.length || $("item-scan").value.trim() || state.selectedItem || state.pendingItemCandidate)) {
    setStatus("Finish choosing the item and source, or clear this scan before reviewing.", "error");
    return false;
  }
  if (inPieceMode() && !state.stagedFulfillments.has(state.pieceLineId)) {
    setStatus("Scan a piece or switch to Single item before reviewing.", "error");
    return false;
  }
  for (const entry of getActiveStagedFulfillments()) {
    if (!entry.pieces) continue;
    const saved = window.PendingInventory?.active(entry.line.id);
    const issue = pieceCount(entry) < entry.qty ? `Scan at least ${entry.qty} pieces for this line.`
      : saved?.kind === "bag" ? "This line is linked to a bag. Review its bag inventory."
      : saved && !entry.pieces.some(p => p.item.id === saved.item_id && p.row.id === saved.stock_location_row_id && p.qty >= saved.remaining_quantity)
        ? "Include the saved inventory attachment and its reserved quantity." : "";
    if (issue) {
      if (state.selectedLine?.id !== entry.line.id) selectOrderLine(entry.line.id);
      setStatus(issue, "error");
      return false;
    }
  }
  return true;
}

function finishPieceLine() {
  if (state.busy || !inPieceMode() || !requireCheckoutStore() || !checkPieces()) return;
  const entry = state.stagedFulfillments.get(state.pieceLineId);
  if (!entry?.pieces) return setStatus("Scan an inventory item first.", "error");
  if (getLineFulfillmentBlock(entry.line)) return setStatus(getLineFulfillmentBlock(entry.line), "error");
  savePieces(entry.pieces);
  finishStagingLine(entry.line, { autoAdvance: true, autoReview: true });
}

function getSourceQuantityForStaging(row, lineId) {
  // Other staged lines spend only their unreserved portion of this shared source.
  const stagedFree = [...state.stagedFulfillments.values()].reduce((sum, entry) => {
    if (entry.mode === "without_inventory" || entry.line.id === lineId) return sum;
    const piece = (entry.pieces || [entry]).find(p => p.row.id === row.id);
    return sum + (piece ? Math.max(0, piece.qty - Number(piece.row.own_reserved_quantity || 0)) : 0);
  }, 0);
  return Math.max(0, Number(row.server_quantity ?? row.quantity) - stagedFree);
}

function selectStockRow(row, { automatic = false } = {}) {
  if (state.busy) return;
  if (inPieceMode()) return addScannedPiece(row);
  state.selectedStockRow = row;
  $("location-scan").value = row.location_code || row.location_name || "";
  const qtyInput = $("fulfill-quantity");
  if (qtyInput) {
    qtyInput.value = "1";
    qtyInput.max = String(Math.min(getRemainingLineQuantity(state.selectedLine), Number(row.quantity || 0)));
  }
  renderLocationResults(state.stockRows);
  renderSelectionSummary();
  setStatus(automatic
    ? "Only one available source was found in this store. It was selected automatically; staging in 1 second unless quantity changes."
    : "Source selected. Quantity is ready; staging automatically in 1 second.");
  setTimeout(() => {
    qtyInput?.focus();
    qtyInput?.select();
  }, 60);
  scheduleQuantityAutoStage();
}

function clearQuantityAutoStage() {
  if (state.quantityAutoTimer) {
    clearTimeout(state.quantityAutoTimer);
    state.quantityAutoTimer = null;
  }
}

function scheduleQuantityAutoStage() {
  clearQuantityAutoStage();
  if (inPieceMode()) return;
  state.quantityAutoTimer = setTimeout(() => {
    state.quantityAutoTimer = null;
    stageCurrentLine({ autoAdvance: true, autoReview: true });
  }, 1000);
}

function clearItemSearchTimer() {
  if (state.itemSearchTimer) {
    clearTimeout(state.itemSearchTimer);
    state.itemSearchTimer = null;
  }
}

function clearLocationSearchTimer() {
  if (state.locationSearchTimer) {
    clearTimeout(state.locationSearchTimer);
    state.locationSearchTimer = null;
  }
}

function clearLiveLotSearchTimer() {
  if (state.liveLotSearchTimer) {
    clearTimeout(state.liveLotSearchTimer);
    state.liveLotSearchTimer = null;
  }
}

function scheduleItemSearch() {
  clearItemSearchTimer();
  if (inPieceMode() && state.pieceScans.length) return;
  invalidateInventoryLookup();
  state.selectedItem = null;
  state.selectedStockRow = null;
  state.stockRows = [];
  renderItemResults([]);
  renderLocationResults([]);
  renderSelectionSummary();
  if (inPieceMode()) {
    const value = $("item-scan").value.trim();
    setStatus("");
    if (value) state.itemSearchTimer = setTimeout(() => searchInventoryItems("", {preview:true}), 500);
    return;
  }
  const term = sanitizeSearchTerm($("item-scan")?.value || "");
  if (!term || !$("item-confirm-modal")?.classList.contains("hidden")) return;

  state.itemSearchTimer = setTimeout(() => {
    state.itemSearchTimer = null;
    if (!$("item-confirm-modal")?.classList.contains("hidden")) return;
    const currentTerm = sanitizeSearchTerm($("item-scan")?.value || "");
    if (currentTerm) searchInventoryItems();
  }, 1500);
}

function scheduleSourceLocationSearch() {
  clearLocationSearchTimer();
  clearQuantityAutoStage();
  state.selectedStockRow = null;
  renderSelectionSummary();
  const term = String($("location-scan")?.value || "").trim();
  if (!term) return;

  state.locationSearchTimer = setTimeout(() => {
    state.locationSearchTimer = null;
    const currentTerm = String($("location-scan")?.value || "").trim();
    if (currentTerm) searchSourceLocation();
  }, 1000);
}

function syncLiveLotScanInputs(value = "") {
  const normalized = String(value || "").trim();
  if ($("live-lot-scan")) $("live-lot-scan").value = normalized;
  if ($("global-live-lot-scan")) $("global-live-lot-scan").value = normalized;
}

function scheduleLiveLotSearch(inputId = "live-lot-scan") {
  clearLiveLotSearchTimer();
  const term = String($(inputId)?.value || "").trim();
  if (!term) return;

  state.liveLotSearchTimer = setTimeout(() => {
    state.liveLotSearchTimer = null;
    const currentTerm = String($(inputId)?.value || "").trim();
    if (currentTerm) loadLiveLotByScan(currentTerm);
  }, 700);
}

function searchSourceLocation() {
  clearLocationSearchTimer();
  clearQuantityAutoStage();
  state.selectedStockRow = null;
  renderSelectionSummary();
  if (!requireCheckoutStore()) return;

  const term = String($("location-scan")?.value || "").trim().toLowerCase();
  if (!term) {
    if (state.stockRows.length === 1) {
      selectStockRow(state.stockRows[0], { automatic: true });
      return;
    }
    setStatus("Scan or type a location or bulk-bag barcode.", "error");
    return;
  }

  const matches = state.stockRows.filter((row) =>
    String(row.bag_barcode || "").toLowerCase() === term ||
    String(row.id || "").toLowerCase() === term ||
    String(row.location_id || "").toLowerCase() === term ||
    String(row.location_code || "").toLowerCase() === term ||
    String(row.location_name || "").toLowerCase().includes(term) ||
    String(row.locationLabel || "").toLowerCase().includes(term)
  );

  if (matches.length === 1) selectStockRow(matches[0]);
  else {
    renderLocationResults(matches, "That source does not currently hold available stock for this item in the selected store.");
    setStatus(matches.length ? `${matches.length} source matches. Choose one.` : "No matching source for this item in the selected store.", matches.length ? "info" : "error");
  }
}

function clearLiveLotSelection({ render = true } = {}) {
  clearLiveLotSearchTimer();
  ++state.liveBagLoadGeneration;
  state.liveBagConnectionsUI?.dispose();
  state.liveBagConnectionsUI = null;
  state.liveBagConnection = null;
  state.selectedLiveLot = null;
  state.selectedLiveLotItems = [];
  state.liveLotMatchedLineIds = new Set();
  state.liveLotOrderMatches = [];
  syncLiveLotScanInputs("");
  if (render) {
    renderLiveLotPanel();
    renderLiveLotOrderMatches();
    applyOrderFilters();
  }
}

async function loadLiveLotItems(lotId) {
  const { data, error } = await supabase
    .from("live_sale_lot_items")
    .select(`
      *,
      item:item_id(id,title,description,barcode,weight,sale_price,photos,photo_url),
      source_location:source_location_id(id,location_name,location_code,store_id,tray_current_store_id,is_tray,location_role,type,parent_location_id)
    `)
    .eq("lot_id", lotId)
    .order("scanned_at", { ascending: true });

  if (error) throw error;
  return data || [];
}

function getPackableLiveLotItems(items = state.selectedLiveLotItems) {
  return (items || []).filter((entry) => entry.status === "reserved");
}

function setLiveLotOrderMatches(matches = []) {
  state.liveLotOrderMatches = matches;
  state.liveLotMatchedLineIds = new Set(matches.map((match) => match.line.id));
}

function syncBagLookupPanelState() {
  const panel = document.querySelector(".bag-lookup-panel");
  if (!panel) return;
  const hasLiveLot = Boolean(state.selectedLiveLot);
  panel.classList.toggle("has-live-lot", hasLiveLot);
  panel.classList.toggle("has-live-lot-matches", hasLiveLot && Boolean(state.liveLotOrderMatches?.length));
}

function renderLiveLotOrderMatches() {
  syncBagLookupPanelState();
  if ($("bag-match-count")) $("bag-match-count").textContent = String(state.liveLotOrderMatches.length);
  if (!state.selectedLiveLot && $("live-lot-order-matches")) {
    $("live-lot-order-matches").innerHTML = '<div class="empty-state">Scan a bag to find or link its pending order.</div>';
  }
}

async function selectBagOrderLine(line) {
  if (isUnpaidOrderLine(line)) return setStatus("Payment not confirmed. Check Pending payment.", "error");
  if (window.PendingBagScan) return window.PendingBagScan.openLine(line);
  if (!window.bagOrderLinks.isOpen(line)) return;
  // Matches are read independently of queue filters, including the first 1,000 rows.
  if (!state.orders.some(entry => entry.id === line.id)) state.orders.push(normalizeLine(line));
  state.liveLotMatchedLineIds.add(line.id);
  applyOrderFilters();
  selectOrderLine(line.id);
  setStatus("Order selected. Review its details and use Link bag to save the connection.", "info");
}

async function openRequestedBagOrder(params) {
  const lineId = params.get("bagLine");
  const lotId = state.selectedLiveLot?.id;
  if (!lineId || !lotId) return;
  let line = state.liveBagConnection?.matches?.find(match => match.line.id === lineId)?.line;
  if (!line) {
    // A manual search result may not be among the default suggestions on this page.
    const {data, error} = await supabase.from("ebay_order_lines")
      .select("id,order_id,item_number,item_title,custom_label,quantity,fulfilled_quantity,line_status,sold_for,total_price,created_at,order:ebay_orders(id,order_number,buyer_username,buyer_name,sale_date,paid_on_date,ship_by_date,status)")
      .eq("id", lineId).maybeSingle();
    if (state.selectedLiveLot?.id !== lotId) return;
    if (error) { setStatus("Could not open the requested bag order. Search for it below.", "error"); return; }
    line = data;
  }
  if (line && window.bagOrderLinks.isOpen(line)) await selectBagOrderLine(line);
  else setStatus("That order is no longer pending. Review its status in Order History.", "info");
}

function clearOrderLineSelectionForBagLookup() {
  window.OGPendingBatches?.release();
  invalidateInventoryLookup();
  state.pieceLineId = "";
  state.selectedLine = null;
  state.selectedItem = null;
  state.selectedStockRow = null;
  state.stockRows = [];
  state.activeBuyerKey = "";
  state.stagedFulfillments.clear();
  document.body.classList.remove("pending-mobile-sheet-open");
  $("selected-order-empty")?.classList.remove("hidden");
  $("fulfillment-workflow")?.classList.add("hidden");
  if ($("item-scan")) $("item-scan").value = "";
  if ($("location-scan")) $("location-scan").value = "";
  renderBuyerBundlePanel();
  renderSelectionSummary();
  renderItemResults([]);
  renderLocationResults([]);
}

async function loadLiveLotByScan(rawTerm = "", {search = ""} = {}) {
  const term = String(rawTerm || $("global-live-lot-scan")?.value || $("live-lot-scan")?.value || "").trim();
  clearLiveLotSelection({ render: true });
  clearOrderLineSelectionForBagLookup();
  const generation = state.liveBagLoadGeneration;
  if (!term) { setStatus("Scan the unique LIVE bag ID first.", "error"); return; }
  syncLiveLotScanInputs(term);
  try {
    clearEbayLaunchFilter({ apply: false });
    setStatus("Loading live-sale bag...");
    let result = await supabase.from("live_sale_lots")
      .select("*, live_sale_sessions(id,session_code,title,store_id,started_at,status)")
      .eq("lot_code", term.toUpperCase()).maybeSingle();
    if (result.error) throw result.error;
    let lot = result.data;
    if (!lot) {
      result = await supabase.from("live_sale_lots")
        .select("*, live_sale_sessions(id,session_code,title,store_id,started_at,status)")
        .eq("auction_number", term).limit(2);
      if (result.error) throw result.error;
      if (result.data?.length > 1) throw new Error("That auction number appears on multiple bags. Scan the unique LIVE bag ID.");
      lot = result.data?.[0];
    }
    if (!lot) throw new Error("No live-sale bag matched that scan.");
    const session = Array.isArray(lot.live_sale_sessions) ? lot.live_sale_sessions[0] : lot.live_sale_sessions;
    if (session?.store_id && state.checkoutStoreId && session.store_id !== state.checkoutStoreId) {
      throw new Error("This bag belongs to a different live-sale store than the selected checkout store.");
    }
    const items = await loadLiveLotItems(lot.id);
    if (generation !== state.liveBagLoadGeneration) return;
    state.selectedLiveLot = { ...lot, session };
    state.selectedLiveLotItems = items;
    syncLiveLotScanInputs(lot.lot_code);
    renderLiveLotPanel();
    state.liveBagConnectionsUI = window.bagOrderLinks.mount({
      container: $("live-lot-order-matches"), client: supabase, lot,
      initialSearch: search,
      onSelect: selectBagOrderLine,
      onChange(data) {
        if (generation !== state.liveBagLoadGeneration) return;
        if (!data || (state.selectedLine && data.linked_line_id && state.selectedLine.id !== data.linked_line_id)) {
          clearOrderLineSelectionForBagLookup();
        }
        state.liveBagConnection = data;
        setLiveLotOrderMatches((data?.matches || []).filter(match => window.bagOrderLinks.isOpen(match.line)));
        renderLiveLotPanel();
        applyOrderFilters();
      },
    });
    const data = await state.liveBagConnectionsUI.load();
    if (generation !== state.liveBagLoadGeneration) return;
    // Only a saved/verified relationship opens automatically; suggestions require review.
    const linked = data?.matches?.find(match => match.linked && window.bagOrderLinks.isOpen(match.line));
    if (linked) await selectBagOrderLine(linked.line);
    setStatus(data ? "Bag loaded. Review or save its pending order connection below." : "Bag loaded, but order connections could not be retrieved. Try the search again.", data ? "info" : "error");
  } catch (error) {
    if (generation !== state.liveBagLoadGeneration) return;
    clearLiveLotSelection({ render: true });
    setStatus(error.message || "Could not load that live-sale bag.", "error");
  }
}

function renderLiveLotPanelInto(panel, { global = false } = {}) {
  if (!panel) return;

  if (!state.selectedLiveLot) {
    panel.className = `live-lot-panel${global ? " is-global" : ""}`;
    panel.textContent = "No live auction bag loaded.";
    if (global && $("bag-lookup-status")) $("bag-lookup-status").textContent = "No bag loaded";
    return;
  }

  const lot = state.selectedLiveLot;
  const packableItems = getPackableLiveLotItems();
  const totalQty = packableItems.reduce((sum, entry) => sum + Number(entry.quantity || 0), 0);
  const sessionStatus = lot.session?.status ? ` - ${lot.session.status}` : "";
  const sourceCount = new Set(packableItems.map((entry) => entry.source_location_id).filter(Boolean)).size;
  panel.className = `live-lot-panel is-loaded${global ? " is-global" : ""}`;
  if (global && $("bag-lookup-status")) {
    $("bag-lookup-status").textContent = `Auction ${lot.auction_number || "-"}`;
  }
  panel.innerHTML = `
    <div class="live-lot-head">
      <div>
        <strong>${escapeHtml(state.liveBagConnection?.title || `Auction ${lot.auction_number || "-"}`)}</strong>
        ${state.liveBagConnection?.buyer ? `<small>Winner: ${escapeHtml(state.liveBagConnection.buyer)} · ${formatMoney(state.liveBagConnection.amount)}</small>` : ""}
        <a href="bag-lookup.html?bag=${encodeURIComponent(lot.lot_code)}" target="_blank" rel="noopener">Winner, prices and full bag details</a>
        <small>Bag ${escapeHtml(lot.lot_code || "-")} - ${escapeHtml(lot.session?.session_code || "No session")}${escapeHtml(sessionStatus)} - Started ${escapeHtml(formatDate(lot.session?.started_at))}</small>
      </div>
      <span class="live-lot-badge">${packableItems.length} type(s) / ${totalQty} unit(s)${sourceCount ? ` / ${sourceCount} source(s)` : ""}</span>
    </div>
    <div class="live-lot-items">
      ${packableItems.length ? packableItems.map((entry) => {
        const item = entry.item || {};
        const loc = entry.source_location || {};
        const sourceKind = getSourceKindLabel(loc);
        return `
          <article class="live-lot-item" data-live-lot-item="${escapeHtml(entry.id)}">
            <div class="live-lot-thumb"><span>No photo</span></div>
            <div>
              <strong>${escapeHtml(item.title || "Untitled item")}</strong>
              <small><b class="source-kind-badge ${getSourceKindClass(loc)}">${escapeHtml(sourceKind)}</b> ${escapeHtml(item.barcode || "-")} - Qty ${Number(entry.quantity || 1).toLocaleString()} - ${escapeHtml(loc.location_name || "Unknown source")} - minute ${escapeHtml(formatElapsed(entry.show_elapsed_seconds))}</small>
            </div>
            <b>Ready</b>
          </article>
        `;
      }).join("") : `<div class="empty-state">This bag has no currently reserved items to pack. Released corrections are kept only in the audit trail.</div>`}
    </div>
  `;

  packableItems.forEach((entry) => {
    const card = panel.querySelector(`[data-live-lot-item="${CSS.escape(entry.id)}"]`);
    const item = entry.item || {};
    resolvePhotoUrl(firstItemPhoto(item)).then((url) => {
      if (!url || !card?.isConnected) return;
      const thumb = card.querySelector(".live-lot-thumb");
      if (thumb) thumb.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(item.title || "Live-sale item")}" />`;
    });
  });
}

function renderLiveLotPanel() {
  if ($("optional-live-bag")) $("optional-live-bag").open = Boolean(state.selectedLiveLot);
  renderLiveLotPanelInto($("live-lot-panel"));
  renderLiveLotPanelInto($("bag-lookup-live-lot-panel"), { global: true });
  syncBagLookupPanelState();
}

async function bumpInventoryVersion(changedIds = []) {
  const payload = {
    inventory_version: crypto.randomUUID(),
    changed_item_ids: Array.isArray(changedIds) && changedIds.length ? changedIds : null,
  };
  const { error } = await supabase.from("metadata").update(payload).eq("id", "inventory");
  if (error) console.warn("Failed to bump inventory version:", error);
}

function stageCurrentLine({ autoAdvance = false, autoReview = false } = {}) {
  if (state.busy) return;
  if (inPieceMode()) return finishPieceLine();
  clearQuantityAutoStage();
  const line = state.selectedLine;
  const item = state.selectedItem;
  const row = state.selectedStockRow;
  const qty = Number($("fulfill-quantity")?.value);
  const remainingLineQty = getRemainingLineQuantity(line);

  if (!line) return setStatus("Select an eBay order first.", "error");
  if (getLineFulfillmentBlock(line)) return setStatus(getLineFulfillmentBlock(line), "error");
  if (!state.checkoutStoreId) return setStatus("Select the checkout store first.", "error");
  if (!item) return setStatus("Scan or select the inventory item first.", "error");
  if (!row) return setStatus("Scan or select the source location.", "error");
  if (row.store_id !== state.checkoutStoreId || (row.isTray && row.tray_status === "checked_out")) {
    return setStatus("The selected source must be available in the checkout store.", "error");
  }
  if (!Number.isSafeInteger(qty) || qty < 1) return setStatus("Enter a positive whole quantity.", "error");
  row.quantity = getSourceQuantityForStaging(row, line.id);
  if (remainingLineQty <= 0) return setStatus("This eBay line is already fulfilled.", "error");
  if (qty > remainingLineQty) return setStatus(`Only ${remainingLineQty} unit(s) remain on that eBay line.`, "error");
  if (qty > Number(row.quantity || 0)) return setStatus(`Only ${row.quantity} available at that source.`, "error");

  state.stagedFulfillments.set(line.id, {
    mode: "inventory",
    expectedFulfilledQuantity: Number(line.fulfilled_quantity || 0),
    line,
    item,
    row,
    qty,
    soldPrice: isAdminUser() ? parseMoney($("fulfill-sold-price")?.value) || null : null,
    payout: null,
  });

  finishStagingLine(line, { autoAdvance, autoReview });
}

function stageLineWithoutInventory() {
  if (state.busy || !requireCheckoutStore()) return;
  if (inPieceMode()) return setStatus("Finish this line or remove its scanned pieces first.", "error");
  const line = state.selectedLine;
  if (getLineFulfillmentBlock(line)) return setStatus(getLineFulfillmentBlock(line), "error");
  if (!line || !isOpenOrderLine(line) || getRemainingLineQuantity(line) <= 0) {
    return setStatus("Select a pending order line first.", "error");
  }
  invalidateInventoryLookup();
  state.selectedItem = null;
  state.selectedStockRow = null;
  state.stockRows = [];
  renderItemResults([]);
  renderLocationResults([]);
  state.stagedFulfillments.set(line.id, {
    mode: "without_inventory", line, qty: getRemainingLineQuantity(line),
    expectedFulfilledQuantity: Number(line.fulfilled_quantity || 0),
    item: { title: line.item_title, barcode: line.custom_label },
    row: { locationLabel: window.PendingInventory?.summary(line.id) || "Without inventory — no stock removed" },
  });
  finishStagingLine(line, { autoAdvance: true, autoReview: true });
}

function finishStagingLine(line, { autoAdvance = false, autoReview = false } = {}) {
  renderOrders();
  renderBuyerBundlePanel();
  renderSelectionSummary();

  const nextLine = getNextPackableLine(getBuyerKey(line), line.id);
  if (autoAdvance && nextLine) {
    selectOrderLine(nextLine.id);
    setStatus("Line staged. Scan the next item or stage it without inventory.");
    return;
  }

  setStatus(nextLine ? "Item staged. Choose the next line or confirm the packed bundle." : "All available lines for this buyer are staged. Confirm the packed bundle.");
  if (autoReview && !nextLine) {
    setTimeout(() => openBundleReviewModal(), 120);
    return;
  }
  setTimeout(() => (nextLine ? $("item-scan") : $("fulfill-order"))?.focus(), 80);
}

function getActiveStagedFulfillments() {
  return [...state.stagedFulfillments.values()].filter((entry) =>
    !state.activeBuyerKey || getBuyerKey(entry.line) === state.activeBuyerKey
  );
}

function closeBundleReviewModal(options = {}) {
  stopCompletionPhotoWatch("bundle");
  stopOrderShippingLabelWatch("bundle");
  closeModal("bundle-review-modal");
  returnToOrdersAfterMobileModalClose(options);
  setTimeout(() => $("fulfill-order")?.focus(), 80);
}

function closeAdminOrderCloseoutModal(options = {}) {
  state.adminCloseoutAction = "";
  state.adminCloseoutScope = "selected";
  closeModal("admin-order-closeout-modal");
  returnToOrdersAfterMobileModalClose(options);
}

function describeGeolocationError(error) {
  if (!error) return "GPS failed";
  if (error.code === 1) return "GPS permission denied";
  if (error.code === 2) return "GPS unavailable";
  if (error.code === 3) return "GPS timed out";
  return error.message || "GPS failed";
}

function captureAuditLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ status: "unavailable", message: "GPS is not available in this browser." });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          status: "captured",
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_meters: position.coords.accuracy,
          captured_at: new Date(position.timestamp || Date.now()).toISOString(),
        });
      },
      (error) => {
        resolve({
          status: error?.code === 1 ? "denied" : error?.code === 3 ? "timeout" : "failed",
          message: describeGeolocationError(error),
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 0,
      }
    );
  });
}

function delayNoInventoryCapture(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPreferredNoInventoryCaptureStationHints() {
  try {
    return {
      stationId: String(window.OG_CAPTURE_STATION_ID || localStorage.getItem("og.captureStationId") || "").trim(),
      stationName: String(window.OG_CAPTURE_STATION_NAME || localStorage.getItem("og.captureStationName") || "").trim(),
    };
  } catch (_) {
    return { stationId: "", stationName: "" };
  }
}

function renderNoInventoryCaptureStations() {
  const selects = [
    $("no-inventory-capture-station"),
    $("worker-cancel-capture-station"),
    $("order-task-capture-station"),
  ].filter(Boolean);
  if (!selects.length) return;
  const stations = state.noInventoryCaptureStations;

  if (!stations.length) {
    selects.forEach((select) => {
      select.innerHTML = '<option value="">No active stations</option>';
      select.disabled = true;
    });
    return;
  }

  selects.forEach((select) => {
    select.replaceChildren(new Option("Choose station", ""));
    stations.forEach((station) => {
      select.appendChild(new Option(station.name || station.id, station.id));
    });
    select.value = stations.some((station) => station.id === state.selectedNoInventoryCaptureStationId)
      ? state.selectedNoInventoryCaptureStationId
      : "";
    select.disabled = false;
  });
}

function setSelectedNoInventoryCaptureStation(stationId = "") {
  const station = state.noInventoryCaptureStations.find((entry) => entry.id === stationId) || null;
  state.selectedNoInventoryCaptureStationId = station?.id || "";

  const select = $("no-inventory-capture-station");
  if (select && select.value !== state.selectedNoInventoryCaptureStationId) {
    select.value = state.selectedNoInventoryCaptureStationId;
  }
  const cancelSelect = $("worker-cancel-capture-station");
  if (cancelSelect && cancelSelect.value !== state.selectedNoInventoryCaptureStationId) {
    cancelSelect.value = state.selectedNoInventoryCaptureStationId;
  }
  const taskSelect = $("order-task-capture-station");
  if (taskSelect && taskSelect.value !== state.selectedNoInventoryCaptureStationId) {
    taskSelect.value = state.selectedNoInventoryCaptureStationId;
  }

  try {
    if (station) {
      localStorage.setItem("og.captureStationId", station.id);
      localStorage.setItem("og.captureStationName", station.name || "");
    }
  } catch (_) {}

  return station;
}

async function loadNoInventoryCaptureStations({ silent = false } = {}) {
  const select = $("no-inventory-capture-station");
  if (select) {
    select.disabled = true;
    select.innerHTML = '<option value="">Loading stations...</option>';
  }

  const { data, error } = await supabase
    .from(NO_INVENTORY_CAPTURE_STATION_TABLE)
    .select("id, name, active")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message || "Could not load capture stations.");

  state.noInventoryCaptureStations = Array.isArray(data) ? data : [];
  const { stationId, stationName } = getPreferredNoInventoryCaptureStationHints();
  const nextStation = state.noInventoryCaptureStations.find((station) => station.id === state.selectedNoInventoryCaptureStationId)
    || state.noInventoryCaptureStations.find((station) => station.id === stationId)
    || state.noInventoryCaptureStations.find((station) => String(station.name || "").trim().toLowerCase() === stationName.toLowerCase())
    || state.noInventoryCaptureStations[0]
    || null;

  setSelectedNoInventoryCaptureStation(nextStation?.id || "");
  renderNoInventoryCaptureStations();

  if (!silent) {
    setNoInventoryPhotoStatus(nextStation ? `Ready to take evidence photos on ${nextStation.name || "selected station"}.` : "No active capture stations are available.", nextStation ? "info" : "error");
  }

  return state.noInventoryCaptureStations;
}

function getSelectedNoInventoryCaptureStation() {
  return state.noInventoryCaptureStations.find((station) => station.id === state.selectedNoInventoryCaptureStationId) || null;
}

async function createNoInventoryCaptureJob(stationId) {
  const { data, error } = await supabase
    .from(NO_INVENTORY_CAPTURE_JOB_TABLE)
    .insert({
      station_id: stationId,
      status: "queued",
      requested_at: new Date().toISOString(),
      requested_by_email: state.user?.email || null,
    })
    .select("id, station_id, status, requested_at")
    .single();

  if (error || !data) throw new Error(error?.message || "Failed to create capture job.");
  return data;
}

function noInventoryCaptureJobHasUpload(job) {
  return Boolean(job?.storage_bucket && job?.storage_path)
    || Boolean(job?.upload_completed_at)
    || Boolean(job?.capture_completed_at && job?.storage_path);
}

async function getNoInventoryCaptureJobPhotoCount(jobId) {
  const { count, error } = await supabase
    .from(NO_INVENTORY_CAPTURE_PHOTO_TABLE)
    .select("id", { count: "exact", head: true })
    .eq("capture_job_id", jobId);

  if (error) {
    console.warn("Could not check capture photo count:", error);
    return 0;
  }
  return count || 0;
}

async function pollNoInventoryCaptureJob(job, station = {}, options = {}) {
  const jobId = job?.id || job;
  const stationName = station.name || "";
  const statusSetter = options.statusSetter || setNoInventoryPhotoStatus;
  const startedAt = Date.now();
  let lastPhotoCount = 0;
  let lastPhotoChangeAt = startedAt;

  while ((Date.now() - startedAt) < NO_INVENTORY_CAPTURE_POLL_TIMEOUT_MS) {
    const { data, error } = await supabase
      .from(NO_INVENTORY_CAPTURE_JOB_TABLE)
      .select("id, station_id, status, storage_bucket, storage_path, capture_completed_at, upload_completed_at, mime_type, file_size_bytes, failure_code, failure_message, requested_at")
      .eq("id", jobId)
      .single();

    if (error || !data) throw new Error(error?.message || "Failed to poll capture job.");
    if (data.status === "completed" || data.status === "failed") return data;

    const photoCount = await getNoInventoryCaptureJobPhotoCount(jobId);
    if (photoCount !== lastPhotoCount) {
      lastPhotoCount = photoCount;
      lastPhotoChangeAt = Date.now();
    }
    if (noInventoryCaptureJobHasUpload(data)) return { ...data, status: "completed" };
    if (photoCount > 0 && (Date.now() - lastPhotoChangeAt) >= NO_INVENTORY_CAPTURE_PHOTO_SETTLE_MS) {
      return { ...data, status: "completed" };
    }

    const label = data.status === "queued"
      ? `Capture queued${stationName ? ` on ${stationName}` : ""}. Waiting for camera...`
      : data.status === "capturing"
        ? `Camera is capturing${stationName ? ` on ${stationName}` : ""}...`
        : data.status === "uploading"
          ? `Camera is uploading${stationName ? ` on ${stationName}` : ""}...`
          : `Capture status: ${data.status || "waiting"}`;
    statusSetter(photoCount > 0 ? `${label} ${photoCount} photo${photoCount === 1 ? "" : "s"} received...` : label, "info");
    await delayNoInventoryCapture(NO_INVENTORY_CAPTURE_POLL_INTERVAL_MS);
  }

  throw new Error("Timed out waiting for camera capture.");
}

async function loadNoInventoryCaptureJobPhotos(jobId) {
  const { data, error } = await supabase
    .from(NO_INVENTORY_CAPTURE_PHOTO_TABLE)
    .select("id, capture_job_id, sort_order, is_primary, storage_bucket, storage_path, mime_type, label, created_at")
    .eq("capture_job_id", jobId)
    .order("sort_order", { ascending: true });

  if (error) throw new Error(error.message || "Failed to load capture photos.");
  return Array.isArray(data) ? data : [];
}

async function createNoInventorySignedImageUrl(bucket, path, options = {}) {
  if (!bucket || !path) return "";
  try {
    const { data, error } = options.transform
      ? await supabase.storage.from(bucket).createSignedUrl(path, NO_INVENTORY_EVIDENCE_SIGNED_URL_TTL_SECONDS, { transform: options.transform })
      : await supabase.storage.from(bucket).createSignedUrl(path, NO_INVENTORY_EVIDENCE_SIGNED_URL_TTL_SECONDS);
    if (!error && data?.signedUrl) return data.signedUrl;
    if (!options.transform) return "";
  } catch (_) {
    if (!options.transform) return "";
  }
  return createNoInventorySignedImageUrl(bucket, path);
}

function getEvidencePhotoVariantRef(photo = {}, variant = "preview") {
  const normalizedVariant = variant === "thumb" ? "thumbnail" : variant;
  const variants = photo.variants || photo.derivatives || {};
  const variantObject = variants?.[variant] || variants?.[normalizedVariant] || (normalizedVariant === "thumbnail" ? variants?.thumb : null);
  const directPath = variantObject?.path || variantObject?.storage_path || "";
  if (directPath) {
    return {
      bucket: variantObject.bucket || variantObject.storage_bucket || photo.bucket || photo.storage_bucket || NO_INVENTORY_EVIDENCE_BUCKET,
      path: directPath,
    };
  }

  const pathKeys = normalizedVariant === "preview"
    ? ["preview_path", "previewPath"]
    : ["thumbnail_path", "thumbnailPath", "thumb_path", "thumbPath"];
  const bucketKeys = normalizedVariant === "preview"
    ? ["preview_bucket", "previewBucket"]
    : ["thumbnail_bucket", "thumbnailBucket", "thumb_bucket", "thumbBucket"];
  const path = pathKeys.map((key) => photo[key]).find(Boolean);
  if (!path) return null;
  const variantBucket = bucketKeys.map((key) => photo[key]).find(Boolean);
  return {
    bucket: variantBucket || photo.bucket || photo.storage_bucket || NO_INVENTORY_EVIDENCE_BUCKET,
    path,
  };
}

function getEvidenceDerivativeBasePath(originalPath = "") {
  const path = String(originalPath || "").trim();
  if (!path) return "";
  const slashIndex = path.lastIndexOf("/");
  const folder = slashIndex >= 0 ? path.slice(0, slashIndex) : "";
  const filename = slashIndex >= 0 ? path.slice(slashIndex + 1) : path;
  const baseName = safeNoInventoryEvidenceSegment(filename.replace(/\.[a-z0-9]{2,5}$/i, ""), "evidence");
  return folder ? `${folder}/derivatives/${baseName}` : `derivatives/${baseName}`;
}

async function loadImageResourceForDerivative(blob) {
  if (typeof window !== "undefined" && typeof window.createImageBitmap === "function") {
    const bitmap = await window.createImageBitmap(blob);
    return {
      image: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close?.(),
    };
  }

  if (typeof Image === "undefined" || typeof URL === "undefined") {
    throw new Error("This browser cannot resize evidence photos.");
  }

  const objectUrl = URL.createObjectURL(blob);
  const image = await new Promise((resolve, reject) => {
    const nextImage = new Image();
    nextImage.onload = () => resolve(nextImage);
    nextImage.onerror = () => reject(new Error("Could not load evidence photo for resizing."));
    nextImage.src = objectUrl;
  });
  return {
    image,
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

async function createEvidenceDerivativeBlob(blob, maxDimension, quality) {
  if (!blob || !/^image\//i.test(blob.type || "")) return null;
  const resource = await loadImageResourceForDerivative(blob);
  try {
    const longestSide = Math.max(resource.width || 0, resource.height || 0);
    if (!longestSide) return null;
    const scale = Math.min(1, Number(maxDimension || longestSide) / longestSide);
    const width = Math.max(1, Math.round((resource.width || 1) * scale));
    const height = Math.max(1, Math.round((resource.height || 1) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.fillStyle = "#111";
    context.fillRect(0, 0, width, height);
    context.drawImage(resource.image, 0, 0, width, height);
    const derivativeBlob = await new Promise((resolve) => {
      canvas.toBlob(resolve, EVIDENCE_DERIVATIVE_MIME_TYPE, quality);
    });
    if (!derivativeBlob) return null;
    return {
      blob: derivativeBlob,
      width,
      height,
      mime_type: derivativeBlob.type || EVIDENCE_DERIVATIVE_MIME_TYPE,
      size_bytes: derivativeBlob.size || 0,
    };
  } finally {
    resource.cleanup?.();
  }
}

async function uploadEvidenceDerivative(bucket, originalPath, sourceBlob, variant, options = {}) {
  try {
    const derivative = await createEvidenceDerivativeBlob(sourceBlob, options.maxDimension, options.quality);
    if (!derivative?.blob) return null;
    const basePath = getEvidenceDerivativeBasePath(originalPath);
    if (!basePath) return null;
    const suffix = variant === "thumbnail" ? "thumb" : "preview";
    const derivativePath = `${basePath}-${suffix}.jpg`;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(derivativePath, derivative.blob, {
        contentType: derivative.mime_type || EVIDENCE_DERIVATIVE_MIME_TYPE,
        upsert: false,
      });
    if (error && !(options.reuseExisting && (String(error.statusCode || error.status) === "409" || error.error === "Duplicate"))) {
      console.warn(`Could not upload ${variant} evidence derivative:`, error);
      return null;
    }
    return {
      bucket,
      path: derivativePath,
      mime_type: derivative.mime_type || EVIDENCE_DERIVATIVE_MIME_TYPE,
      size_bytes: derivative.size_bytes || derivative.blob.size || 0,
      width: derivative.width,
      height: derivative.height,
      generated_at: new Date().toISOString(),
    };
  } catch (error) {
    console.warn(`Could not create ${variant} evidence derivative:`, error);
    return null;
  }
}

async function createAndUploadEvidenceDerivatives(sourceBlob, bucket, originalPath, options = {}) {
  if (!sourceBlob || !bucket || !originalPath || !/^image\//i.test(sourceBlob.type || "")) return {};
  const variants = {
    original: {
      bucket,
      path: originalPath,
      mime_type: sourceBlob.type || null,
      size_bytes: sourceBlob.size || 0,
    },
  };

  const [preview, thumbnail] = await Promise.all([
    uploadEvidenceDerivative(bucket, originalPath, sourceBlob, "preview", {
      ...options,
      maxDimension: EVIDENCE_PREVIEW_MAX_DIMENSION, quality: EVIDENCE_PREVIEW_QUALITY,
    }),
    uploadEvidenceDerivative(bucket, originalPath, sourceBlob, "thumbnail", {
      ...options,
      maxDimension: EVIDENCE_THUMBNAIL_MAX_DIMENSION, quality: EVIDENCE_THUMBNAIL_QUALITY,
    }),
  ]);

  const derivativeData = { variants };
  if (preview?.path) {
    variants.preview = preview;
    derivativeData.preview_bucket = preview.bucket;
    derivativeData.preview_path = preview.path;
  }
  if (thumbnail?.path) {
    variants.thumbnail = thumbnail;
    derivativeData.thumbnail_bucket = thumbnail.bucket;
    derivativeData.thumbnail_path = thumbnail.path;
  }
  return derivativeData;
}

async function noInventoryCaptureRowsToEvidencePhotos(rows) {
  const photos = [];
  for (let index = 0; index < (rows || []).length; index += 1) {
    const row = rows[index];
    const bucket = String(row?.storage_bucket || "").trim();
    const path = String(row?.storage_path || "").trim();
    if (!bucket || !path) continue;
    const [previewUrl, thumbnailUrl] = await Promise.all([
      createNoInventorySignedImageUrl(bucket, path, { transform: NO_INVENTORY_PREVIEW_TRANSFORM }),
      createNoInventorySignedImageUrl(bucket, path, { transform: NO_INVENTORY_THUMBNAIL_TRANSFORM }),
    ]);
    if (!previewUrl) continue;
    photos.push({
      id: row.id || `${bucket}:${path}`,
      bucket,
      path,
      previewUrl,
      thumbnailUrl: thumbnailUrl || previewUrl,
      capture_job_id: row.capture_job_id || "",
      sort_order: row.sort_order ?? index,
      label: row.label || `Evidence photo ${index + 1}`,
      mime_type: row.mime_type || "image/jpeg",
      created_at: row.created_at || new Date().toISOString(),
    });
  }
  return photos;
}

function getNoInventoryEvidencePhotoKey(photo) {
  return photo?.localId || `${photo?.bucket || ""}:${photo?.path || ""}`;
}

function getSelectedNoInventoryEvidencePhotos() {
  return state.noInventoryEvidencePhotos.filter((photo) => (
    state.noInventoryEvidencePhotoUploadKeys.has(getNoInventoryEvidencePhotoKey(photo))
  ));
}

function setNoInventoryEvidencePhotoSelected(photoKey, selected) {
  if (!photoKey) return;
  if (selected) state.noInventoryEvidencePhotoUploadKeys.add(photoKey);
  else state.noInventoryEvidencePhotoUploadKeys.delete(photoKey);
  renderNoInventoryEvidencePhotos();
}

function setAllNoInventoryEvidencePhotosSelected(selected) {
  state.noInventoryEvidencePhotoUploadKeys.clear();
  if (selected) {
    state.noInventoryEvidencePhotos.forEach((photo) => {
      state.noInventoryEvidencePhotoUploadKeys.add(getNoInventoryEvidencePhotoKey(photo));
    });
  }
  renderNoInventoryEvidencePhotos();
}

function setNoInventoryPhotoStatus(message = "", type = "info") {
  const el = $("no-inventory-photo-status");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", type === "error");
}

function setWorkerCancelPhotoStatus(message = "", type = "info") {
  const el = $("worker-cancel-photo-status");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", type === "error");
}

function safeNoInventoryEvidenceSegment(value, fallback = "evidence") {
  const cleaned = String(value || "")
    .trim()
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 72);
  return cleaned || fallback;
}

function getNoInventoryEvidenceFileExtension(photo, blob) {
  const source = `${photo?.path || ""} ${photo?.mime_type || ""} ${blob?.type || ""}`.toLowerCase();
  const explicitExtension = getEvidenceFileExtension(photo?.path || photo?.label || "");
  if (EVIDENCE_VIDEO_EXTENSIONS.has(explicitExtension)) return explicitExtension;
  if (source.includes("quicktime") || source.includes("mov")) return "mov";
  if (source.includes("mp4") || source.includes("mpeg-4")) return "mp4";
  if (source.includes("webm")) return "webm";
  if (source.includes("ogg")) return "ogg";
  if (source.includes("png")) return "png";
  if (source.includes("webp")) return "webp";
  if (source.includes("heic")) return "heic";
  if (source.includes("heif")) return "heif";
  return "jpg";
}

function getNoInventoryEvidenceSourceLabel() {
  const line = state.selectedLine || {};
  const order = line.order || {};
  return safeNoInventoryEvidenceSegment(
    order.order_number || order.buyer_username || getBuyerLabel(line) || line.id,
    "pending-order"
  );
}

let completionPhotoController = null;
const completionPhotoWatches = new Map();
let queueCompletionPhotoWatch = null, queueCompletionPhotoScope = "";
let queueCompletionPhotoCoverage = new Map();
let phoneCameraDesktop = null;
let phoneCameraReceiver = null;

function getQueueCompletionPhotoStatus(ids) {
  const values = ids.map(id => queueCompletionPhotoCoverage.get(id));
  if (values.includes("error")) return {tone: "unknown", label: "Completion photos unavailable", title: "Could not check saved completion photos. Retrying automatically."};
  if (!values.length || values.includes(undefined)) return {tone: "checking", label: "Checking completion photos…", title: "Checking saved completion photos for this group."};
  return values.some(value => value === true)
    ? {tone: "added", label: "✓ Completion photo added", title: "This group has saved completion photos."}
    : {tone: "empty", label: "No completion photos", title: "This group has no saved completion photos."};
}

function renderQueueCompletionPhotoMarker(lines) {
  const ids = [...new Set(lines.map(line => line.id).filter(Boolean))];
  const status = getQueueCompletionPhotoStatus(ids);
  return `<span class="queue-completion-photo-marker is-${status.tone}" data-completion-photo-lines="${escapeHtml(JSON.stringify(ids))}" title="${escapeHtml(status.title)}">${escapeHtml(status.label)}</span>`;
}

function updateQueueCompletionPhotoMarkers() {
  document.querySelectorAll("[data-completion-photo-lines]").forEach(marker => {
    const status = getQueueCompletionPhotoStatus(JSON.parse(marker.dataset.completionPhotoLines));
    marker.className = `queue-completion-photo-marker is-${status.tone}`;
    marker.textContent = status.label;
    marker.title = status.title;
  });
}

function watchQueueCompletionPhotos(lines) {
  const scope = lines.filter(line => line?.id && line.order_id).map(line => ({id: line.id, order_id: line.order_id}));
  const signature = JSON.stringify(scope.map(line => `${line.order_id}:${line.id}`).sort());
  if (signature === queueCompletionPhotoScope) return;
  queueCompletionPhotoWatch?.(); queueCompletionPhotoWatch = null;
  queueCompletionPhotoScope = signature;
  queueCompletionPhotoCoverage = new Map();
  if (!scope.length) return;
  queueCompletionPhotoWatch = getCompletionPhotoController()?.watchCoverage(scope, coverage => {
    queueCompletionPhotoCoverage = coverage;
    updateQueueCompletionPhotoMarkers();
  }, () => {
    queueCompletionPhotoCoverage = new Map(scope.map(line => [line.id, "error"]));
    updateQueueCompletionPhotoMarkers();
  });
}

function sendOrderToPhone(lines) {
  if (state.busy || !lines.length || !window.OGPhoneCamera) return;
  phoneCameraDesktop ||= window.OGPhoneCamera.createDesktop({
    getClient: () => supabase, getUserId: () => state.user?.id,
    getCustomerName: getOrderCustomerName,
    onOpen: () => openModal("phone-camera-pair-modal"),
    onClose: () => closeModal("phone-camera-pair-modal"),
    watchPhotos: (scope, grid) => {
      grid.dataset.photos = ""; grid.textContent = "Loading saved photos…";
      const controller = getCompletionPhotoController();
      return controller.watch(scope, photos => controller.renderGrid(grid, photos),
        error => {grid.textContent = `Could not refresh photos: ${error.message || "Try again."}`;});
    },
  });
  phoneCameraDesktop.send(lines);
}

let orderShippingLabelController = null;
const orderShippingLabelWatches = new Map();
let queueShippingLabelWatch = null, queueShippingLabelScope = "";

function hasSavedShippingLabel(line) {
  return Boolean(String(line.label_file_path || getOrderFromLine(line).label_file_path || "").trim());
}

function renderQueueShippingLabelMarker(lines) {
  const ids = [...new Set(lines.map(line => line.order_id).filter(Boolean))];
  return `<span class="queue-shipping-label-marker is-added" data-shipping-label-orders="${escapeHtml(JSON.stringify(ids))}" title="This group has a saved shipping label." ${lines.some(hasSavedShippingLabel) ? "" : "hidden"}>✓ Shipping label added</span>`;
}

function updateQueueShippingLabelMarkers() {
  const labeledOrders = new Set(state.orders.filter(hasSavedShippingLabel).map(line => line.order_id));
  document.querySelectorAll("[data-shipping-label-orders]").forEach(marker => {
    marker.hidden = !JSON.parse(marker.dataset.shippingLabelOrders).some(id => labeledOrders.has(id));
  });
}

function watchQueueShippingLabels(lines) {
  const signature = JSON.stringify([...new Set(lines.map(line => line.order_id).filter(Boolean))].sort());
  if (signature === queueShippingLabelScope) return;
  queueShippingLabelWatch?.(); queueShippingLabelWatch = null;
  queueShippingLabelScope = signature;
  if (lines.length) queueShippingLabelWatch = getOrderShippingLabelController()?.watchOrderStatus(lines);
}

function getOrderShippingLabelController() {
  if (!orderShippingLabelController && window.OGOrderShippingLabels) {
    orderShippingLabelController = window.OGOrderShippingLabels.create({
      getClient: () => supabase, escapeHtml, trackingDisplay: getLabelTrackingDisplay,
      reportError: message => setStatus(message, "error"),
      onOpen: () => openModal("order-shipping-labels-modal"),
      onClose: () => closeModal("order-shipping-labels-modal"),
      onOrdersLoaded: orders => {
        const byId = new Map(orders.map(order => [order.id, order]));
        const lines = new Set([...state.orders, state.selectedLine,
          ...state.workerNoInventoryCandidates, ...getActiveStagedFulfillments().map(entry => entry.line)]);
        for (const line of lines) {
          const order = byId.get(line?.order_id);
          if (!order) continue;
          for (const key of ["label_status", "label_storage_bucket", "label_file_path", "label_uploaded_at", "label_metadata"]) {
            if (!(key in order)) continue;
            line[key] = order[key];
            getOrderFromLine(line)[key] = order[key];
          }
          line.searchText = normalizeLine(line).searchText;
        }
        updateQueueShippingLabelMarkers();
        renderEbayLabelPanel();
      },
    });
  }
  return orderShippingLabelController;
}

async function openOrderShippingLabels(lines, picker = "") {
  if (state.busy) return;
  if (!lines.length) return setStatus("Select an order for the shipping labels.", "error");
  try { await checkShippingLabelEligibility(lines); }
  catch (error) { return setStatus(error.message || "Could not verify the order. Please retry.", "error"); }
  getOrderShippingLabelController()?.open(lines, picker);
}

function stopOrderShippingLabelWatch(source) {
  orderShippingLabelWatches.get(source)?.();
  orderShippingLabelWatches.delete(source);
}

function watchOrderShippingLabels(source) {
  stopOrderShippingLabelWatch(source);
  const controller = getOrderShippingLabelController();
  if (!controller) return;
  orderShippingLabelWatches.set(source, controller.watch(getCompletionPhotoLines(source),
    $(`${source}-shipping-labels`), $(`${source}-shipping-label-status`)));
}

function getCompletionPhotoController() {
  if (!completionPhotoController && window.OGCompletionPhotos) {
    completionPhotoController = window.OGCompletionPhotos.create({
      getClient: () => supabase,
      getCustomerName: getOrderCustomerName,
      getActor: () => state.user?.email || getVideoReceiptAuditActor(),
      escapeHtml,
      formatDate: value => new Date(value).toLocaleString(),
      hydratePhoto: ensureEvidencePhotoPreviewUrls,
      openPhoto: (photo, returnFocusId = "done-completion-photos") => openEvidencePhotoObjectViewer(photo, returnFocusId),
      uploadFile: uploadCompletionPhoto,
      onOpen: () => openModal("completion-photos-modal"),
      onClose: () => closeModal("completion-photos-modal"),
      onSaved: () => phoneCameraReceiver?.saved(),
      keepOpen: () => Boolean(phoneCameraReceiver),
    });
  }
  return completionPhotoController;
}

async function uploadCompletionPhoto(file) {
  const extension = getNoInventoryEvidenceFileExtension({path: file.name, mime_type: file.type}, file);
  const path = `completion-photos/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${extension}`;
  const [{error}, derivatives] = await Promise.all([
    supabase.storage.from(NO_INVENTORY_EVIDENCE_BUCKET)
      .upload(path, file, {contentType: file.type || `image/${extension}`, upsert: false}),
    createAndUploadEvidenceDerivatives(file, NO_INVENTORY_EVIDENCE_BUCKET, path),
  ]);
  if (error) throw new Error(error.message || "Could not upload completion photo.");
  return {
    bucket: NO_INVENTORY_EVIDENCE_BUCKET, path, ...derivatives,
    label: file.name || "Completion photo", mime_type: file.type || `image/${extension}`,
    size_bytes: file.size, created_at: new Date().toISOString(),
    signed_by_email: state.user?.email || getVideoReceiptAuditActor(),
    metadata: {source: "pending_order_completion_photo"},
  };
}

function getCompletionPhotoLines(source) {
  if (source === "no-inventory") {
    return state.workerNoInventoryCandidates.filter(line => state.workerNoInventoryLineIds.has(line.id));
  }
  const staged = getActiveStagedFulfillments();
  return staged.length ? staged.map(entry => entry.line) : [state.selectedLine].filter(Boolean);
}

function openCompletionPhotos(lines, picker = "") {
  if (state.busy) return;
  if (!lines.length) return setStatus("Select at least one order item for the completion photos.", "error");
  getCompletionPhotoController()?.open(lines, picker);
}

function stopCompletionPhotoWatch(source) {
  completionPhotoWatches.get(source)?.();
  completionPhotoWatches.delete(source);
}

function watchCompletionPhotos(source) {
  stopCompletionPhotoWatch(source);
  const controller = getCompletionPhotoController();
  if (!controller) return;
  const grid = $(`${source}-completion-photo-grid`);
  const status = $(`${source}-completion-photo-status`);
  if (grid) { grid.dataset.photos = ""; grid.textContent = "Loading saved completion photos…"; }
  if (status) status.textContent = "";
  completionPhotoWatches.set(source, controller.watch(getCompletionPhotoLines(source), photos => {
    controller.renderGrid(grid, photos);
    if (status) status.textContent = photos.length ? `${photos.length} completion photo${photos.length === 1 ? "" : "s"} already saved to this order.` : "";
  }, error => {
    if (status) status.textContent = `Could not refresh saved completion photos: ${error.message || "Trying again…"}`;
  }));
}

async function getEvidencePhotoBlob(photo, index = 0) {
  if ((typeof File !== "undefined" && photo?.file instanceof File) || (typeof Blob !== "undefined" && photo?.file instanceof Blob)) return photo.file;
  const response = await fetch(photo.previewUrl);
  if (!response.ok) {
    throw new Error(`Could not download evidence photo ${index + 1} before saving.`);
  }
  return response.blob();
}

async function persistNoInventoryEvidencePhotos(selectedLineIds = []) {
  const selectedPhotos = getSelectedNoInventoryEvidencePhotos();
  if (!selectedPhotos.length) return [];

  const dateFolder = new Date().toISOString().slice(0, 10);
  const orderLabel = getNoInventoryEvidenceSourceLabel();
  const selectedSuffix = selectedLineIds.length === 1
    ? safeNoInventoryEvidenceSegment(selectedLineIds[0], "line")
    : `${selectedLineIds.length}-lines`;
  const savedPhotos = [];

  for (let index = 0; index < selectedPhotos.length; index += 1) {
    const photo = selectedPhotos[index];
    const blob = await getEvidencePhotoBlob(photo, index);
    const extension = getNoInventoryEvidenceFileExtension(photo, blob);
    const originalName = safeNoInventoryEvidenceSegment(photo.path.split("/").pop(), `photo-${index + 1}`);
    const destinationPath = [
      "pending-orders",
      dateFolder,
      orderLabel,
      `${Date.now()}-${crypto.randomUUID()}-${selectedSuffix}-${originalName}.${extension}`,
    ].join("/");

    const { error } = await supabase.storage
      .from(NO_INVENTORY_EVIDENCE_BUCKET)
      .upload(destinationPath, blob, {
        contentType: blob.type || photo.mime_type || "image/jpeg",
        upsert: false,
      });

    if (error) {
      throw new Error(error.message || `Could not save evidence photo ${index + 1}.`);
    }

    const derivativeData = await createAndUploadEvidenceDerivatives(blob, NO_INVENTORY_EVIDENCE_BUCKET, destinationPath);
    savedPhotos.push({
      bucket: NO_INVENTORY_EVIDENCE_BUCKET,
      path: destinationPath,
      ...derivativeData,
      source_bucket: photo.bucket,
      source_path: photo.path,
      capture_job_id: photo.capture_job_id || null,
      sort_order: index,
      label: photo.label || `Evidence photo ${index + 1}`,
      mime_type: blob.type || photo.mime_type || null,
      created_at: new Date().toISOString(),
    });
  }

  return savedPhotos;
}

function renderNoInventoryEvidencePhotos() {
  const grid = $("no-inventory-photo-grid");
  if (!grid) return;
  grid.classList.toggle("hidden", !state.noInventoryEvidencePhotos.length);
  const toolbar = document.querySelector(".no-inventory-photo-toolbar");
  toolbar?.classList.toggle("hidden", !state.noInventoryEvidencePhotos.length);
  if (!state.noInventoryEvidencePhotos.length) {
    grid.innerHTML = `<div class="empty-state">No evidence photos added.</div>`;
    updateNoInventoryEvidencePhotoSelectionSummary();
    return;
  }

  grid.innerHTML = state.noInventoryEvidencePhotos.map((photo, index) => `
    <article class="no-inventory-photo-card ${state.noInventoryEvidencePhotoUploadKeys.has(getNoInventoryEvidencePhotoKey(photo)) ? "is-selected" : ""}">
      <label class="no-inventory-photo-select">
        <input
          type="checkbox"
          data-no-inventory-photo-select="${escapeHtml(getNoInventoryEvidencePhotoKey(photo))}"
          ${state.noInventoryEvidencePhotoUploadKeys.has(getNoInventoryEvidencePhotoKey(photo)) ? "checked" : ""}
        />
        <span>Upload</span>
      </label>
      <button type="button" data-no-inventory-photo-index="${index}" title="Open evidence photo">
        <img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl || "")}" alt="${escapeHtml(photo.label || `Evidence photo ${index + 1}`)}" />
        <span>${escapeHtml(photo.label || `Evidence photo ${index + 1}`)}</span>
        ${photo.auditText ? `<small>${escapeHtml(photo.auditText)}</small>` : ""}
      </button>
    </article>
  `).join("");

  grid.querySelectorAll("[data-no-inventory-photo-index]").forEach((button) => {
    button.addEventListener("click", () => {
      openNoInventoryEvidencePhotoViewer(Number(button.dataset.noInventoryPhotoIndex || 0));
    });
  });
  grid.querySelectorAll("[data-no-inventory-photo-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      setNoInventoryEvidencePhotoSelected(checkbox.dataset.noInventoryPhotoSelect, checkbox.checked);
    });
  });
  updateNoInventoryEvidencePhotoSelectionSummary();
}

function updateNoInventoryEvidencePhotoSelectionSummary() {
  const summary = $("no-inventory-photo-selection-summary");
  if (!summary) return;
  const total = state.noInventoryEvidencePhotos.length;
  const selected = getSelectedNoInventoryEvidencePhotos().length;
  summary.textContent = total
    ? `${selected} of ${total} photo${total === 1 ? "" : "s"} selected for upload.`
    : "";
}

function scrollNoInventoryConfirmIntoView() {
  const modal = $("worker-no-inventory-modal");
  const actions = $("worker-no-inventory-actions");
  if (!modal || !actions || modal.classList.contains("hidden")) return;
  actions.scrollIntoView({ behavior: "smooth", block: "end" });
  setTimeout(() => $("confirm-worker-no-inventory")?.focus(), 350);
}

function openNoInventoryEvidencePhotoViewer(index) {
  const photo = state.noInventoryEvidencePhotos[index];
  openEvidencePhotoObjectViewer(photo, "request-no-inventory-photo");
}

function openEvidencePhotoObjectViewer(photo, returnFocusId = "request-no-inventory-photo") {
  if (!photo?.previewUrl) return;
  clearEvidencePhotoViewerPointers();

  const image = $("no-inventory-photo-viewer-image");
  const video = $("no-inventory-photo-viewer-video");
  const tools = document.querySelector("#no-inventory-photo-viewer-modal .evidence-photo-viewer-tools");
  const caption = $("no-inventory-photo-viewer-caption");
  const eyebrow = document.querySelector("#no-inventory-photo-viewer-modal .eyebrow");
  const title = $("no-inventory-photo-viewer-title");
  const openLink = $("no-inventory-photo-viewer-open-link");
  const loadToken = state.evidencePhotoViewerLoadToken + 1;
  state.evidencePhotoViewerLoadToken = loadToken;
  const isVideo = isEvidenceVideo(photo);
  const quickUrl = photo.thumbnailUrl || photo.previewUrl;
  const fullUrl = photo.previewUrl;
  if (eyebrow) eyebrow.textContent = photo.inventory ? "Inventory photo" : isVideo ? "Evidence Video" : "Evidence Photo";
  if (title) title.textContent = isVideo ? "Verify video" : "Inspect photo";
  if (openLink) {
    openLink.href = fullUrl || "#";
    openLink.download = photo.original_name || photo.label || (isVideo ? "evidence-video" : "evidence-photo");
    openLink.textContent = isVideo ? "Open / Download Video" : "Open / Download Photo";
    openLink.classList.toggle("hidden", !fullUrl);
  }
  state.evidencePhotoViewerZoom = 1;
  state.evidencePhotoViewerPanX = 0;
  state.evidencePhotoViewerPanY = 0;
  state.evidencePhotoViewerPanning = false;
  state.evidencePhotoViewerPanStart = null;
  if (video) {
    if (isVideo) {
      video.src = fullUrl;
      video.classList.remove("hidden");
      video.setAttribute("aria-label", photo.label || "Evidence video");
      video.onerror = () => {
        if (caption) {
          caption.textContent = `${photo.label || "Evidence video"} - This browser may not play this video inline. Use Open / Download Video to verify it.`;
        }
      };
    } else {
      video.pause?.();
      video.removeAttribute("src");
      video.load?.();
      video.classList.add("hidden");
    }
  }
  tools?.classList.toggle("hidden", isVideo);
  if (image) {
    image.classList.toggle("hidden", isVideo);
    image.style.transform = "";
    if (isVideo) {
      image.removeAttribute("src");
      image.classList.remove("is-loading-full");
    } else {
    image.classList.toggle("is-loading-full", Boolean(photo.thumbnailUrl && photo.thumbnailUrl !== photo.previewUrl));
    image.src = quickUrl;
    image.alt = photo.label || "Evidence photo";
    applyEvidencePhotoViewerTransform();
    if (photo.thumbnailUrl && fullUrl && fullUrl !== quickUrl) {
      const fullImage = new Image();
      fullImage.onload = () => {
        if (state.evidencePhotoViewerLoadToken !== loadToken) return;
        image.src = fullUrl;
        image.classList.remove("is-loading-full");
      };
      fullImage.onerror = () => {
        if (state.evidencePhotoViewerLoadToken !== loadToken) return;
        image.classList.remove("is-loading-full");
      };
      fullImage.src = fullUrl;
    }
    }
  }
  if (caption) {
    caption.textContent = [
      photo.label || (isVideo ? "Evidence video" : "Evidence photo"),
      photo.auditText || "",
      photo.bucket && photo.path ? `${photo.bucket}/${photo.path}` : "",
    ].filter(Boolean).join(" - ");
  }
  openModal("no-inventory-photo-viewer-modal");
  $("no-inventory-photo-viewer-modal")?.setAttribute("data-return-focus-id", returnFocusId || "");
  setTimeout(() => $("dismiss-no-inventory-photo-viewer")?.focus(), 80);
}

function closeNoInventoryEvidencePhotoViewer() {
  clearEvidencePhotoViewerPointers();
  const image = $("no-inventory-photo-viewer-image");
  const video = $("no-inventory-photo-viewer-video");
  state.evidencePhotoViewerLoadToken += 1;
  if (image) {
    image.removeAttribute("src");
    image.classList.remove("is-loading-full");
    image.classList.remove("hidden");
    image.style.transform = "";
  }
  if (video) {
    video.pause?.();
    video.onerror = null;
    video.removeAttribute("src");
    video.load?.();
    video.classList.add("hidden");
  }
  document.querySelector("#no-inventory-photo-viewer-modal .evidence-photo-viewer-tools")?.classList.remove("hidden");
  const openLink = $("no-inventory-photo-viewer-open-link");
  if (openLink) {
    openLink.href = "#";
    openLink.removeAttribute("download");
    openLink.classList.add("hidden");
  }
  state.evidencePhotoViewerZoom = 1;
  state.evidencePhotoViewerPanX = 0;
  state.evidencePhotoViewerPanY = 0;
  state.evidencePhotoViewerPanning = false;
  state.evidencePhotoViewerPanStart = null;
  const returnFocusId = $("no-inventory-photo-viewer-modal")?.getAttribute("data-return-focus-id") || "request-no-inventory-photo";
  $("no-inventory-photo-viewer-modal")?.removeAttribute("data-return-focus-id");
  closeModal("no-inventory-photo-viewer-modal");
  setTimeout(() => $(returnFocusId)?.focus(), 80);
}

function setEvidencePhotoViewerZoom(nextZoom, anchor) {
  const image = $("no-inventory-photo-viewer-image");
  if (!image?.src || image.classList.contains("hidden")) return;
  const zoom = Math.min(4, Math.max(0.5, Number(nextZoom) || 1));
  const ratio = zoom / (state.evidencePhotoViewerZoom || 1);
  const rect = image.getBoundingClientRect();
  const frame = $("no-inventory-photo-viewer-frame").getBoundingClientRect();
  const point = anchor || {x: frame.left + frame.width / 2, y: frame.top + frame.height / 2};
  const panX = state.evidencePhotoViewerPanX || 0, panY = state.evidencePhotoViewerPanY || 0;
  const originX = rect.left + rect.width / 2 - panX, originY = rect.top + rect.height / 2 - panY;
  // Keep the image detail under the cursor (or the frame center for buttons) in place.
  state.evidencePhotoViewerPanX = point.x - originX - (point.x - originX - panX) * ratio;
  state.evidencePhotoViewerPanY = point.y - originY - (point.y - originY - panY) * ratio;
  state.evidencePhotoViewerZoom = zoom;
  applyEvidencePhotoViewerTransform();
  if (evidencePhotoViewerPointers.size) rebaseEvidencePhotoGesture();
}

function zoomEvidencePhotoWithWheel(event) {
  const image = $("no-inventory-photo-viewer-image");
  if (!image?.src || image.classList.contains("hidden") || !event.deltaY) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? event.currentTarget.clientHeight : 1;
  const delta = Math.max(-800, Math.min(800, event.deltaY * unit));
  setEvidencePhotoViewerZoom((state.evidencePhotoViewerZoom || 1) * Math.exp(-delta * 0.002),
    {x: event.clientX, y: event.clientY});
}

function adjustEvidencePhotoViewerZoom(delta) {
  setEvidencePhotoViewerZoom((state.evidencePhotoViewerZoom || 1) + delta);
}

function applyEvidencePhotoViewerTransform() {
  const image = $("no-inventory-photo-viewer-image");
  if (!image || image.classList.contains("hidden")) return;
  image.style.transform = `translate(${state.evidencePhotoViewerPanX || 0}px, ${state.evidencePhotoViewerPanY || 0}px) scale(${state.evidencePhotoViewerZoom || 1})`;
}

function resetEvidencePhotoViewerTransform() {
  clearEvidencePhotoViewerPointers();
  state.evidencePhotoViewerZoom = 1;
  state.evidencePhotoViewerPanX = 0;
  state.evidencePhotoViewerPanY = 0;
  state.evidencePhotoViewerPanning = false;
  state.evidencePhotoViewerPanStart = null;
  applyEvidencePhotoViewerTransform();
}

const evidencePhotoViewerPointers = new Map();

function clearEvidencePhotoViewerPointers() {
  const frame = $("no-inventory-photo-viewer-frame");
  const pointerIds = [...evidencePhotoViewerPointers.keys()];
  evidencePhotoViewerPointers.clear();
  for (const id of pointerIds) {
    if (frame?.hasPointerCapture?.(id)) frame.releasePointerCapture(id);
  }
  state.evidencePhotoViewerPanning = false;
  state.evidencePhotoViewerPanStart = null;
  frame?.classList.remove("is-gesturing");
}

function rebaseEvidencePhotoGesture() {
  const image = $("no-inventory-photo-viewer-image");
  const points = [...evidencePhotoViewerPointers.values()];
  $("no-inventory-photo-viewer-frame")?.classList.toggle("is-gesturing", points.length > 0);
  state.evidencePhotoViewerPanning = points.length > 0;
  if (!points.length) {state.evidencePhotoViewerPanStart = null; return;}
  const [a, b] = points, rect = image.getBoundingClientRect();
  const panX = state.evidencePhotoViewerPanX || 0, panY = state.evidencePhotoViewerPanY || 0;
  state.evidencePhotoViewerPanStart = {
    x: b ? (a.x + b.x) / 2 : a.x, y: b ? (a.y + b.y) / 2 : a.y,
    distance: b ? Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) : 0,
    zoom: state.evidencePhotoViewerZoom || 1, panX, panY,
    originX: rect.left + rect.width / 2 - panX, originY: rect.top + rect.height / 2 - panY,
  };
}

function startEvidencePhotoPan(event) {
  const image = $("no-inventory-photo-viewer-image");
  if (!image?.src || image.classList.contains("hidden") || (event.pointerType === "mouse" && event.button !== 0)) return;
  evidencePhotoViewerPointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
  rebaseEvidencePhotoGesture();
  try {event.currentTarget.setPointerCapture?.(event.pointerId);} catch (_) { /* Pointer may already have been cancelled. */ }
  event.preventDefault();
}

function moveEvidencePhotoPan(event) {
  if (!evidencePhotoViewerPointers.has(event.pointerId)) return;
  evidencePhotoViewerPointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
  const start = state.evidencePhotoViewerPanStart;
  if (!start) return;
  const [a, b] = [...evidencePhotoViewerPointers.values()];
  if (b && start.distance) {
    const zoom = Math.min(4, Math.max(0.5, start.zoom * Math.hypot(b.x - a.x, b.y - a.y) / start.distance));
    state.evidencePhotoViewerZoom = zoom;
    // Keep the part of the image between the fingers anchored during the pinch.
    state.evidencePhotoViewerPanX = (a.x + b.x) / 2 - start.originX - (start.x - start.originX - start.panX) * zoom / start.zoom;
    state.evidencePhotoViewerPanY = (a.y + b.y) / 2 - start.originY - (start.y - start.originY - start.panY) * zoom / start.zoom;
  } else {
    state.evidencePhotoViewerPanX = start.panX + a.x - start.x;
    state.evidencePhotoViewerPanY = start.panY + a.y - start.y;
  }
  applyEvidencePhotoViewerTransform();
  event.preventDefault();
}

function endEvidencePhotoPan(event) {
  if (!evidencePhotoViewerPointers.delete(event.pointerId)) return;
  const frame = $("no-inventory-photo-viewer-frame");
  if (frame?.hasPointerCapture?.(event.pointerId)) frame.releasePointerCapture(event.pointerId);
  rebaseEvidencePhotoGesture();
}

function getSelectedWorkerCancelEvidencePhotos() {
  return state.workerCancelEvidencePhotos.filter((photo) => (
    state.workerCancelEvidencePhotoUploadKeys.has(getNoInventoryEvidencePhotoKey(photo))
  ));
}

function updateWorkerCancelEvidencePhotoSelectionSummary() {
  const summary = $("worker-cancel-photo-selection-summary");
  if (!summary) return;
  const total = state.workerCancelEvidencePhotos.length;
  const selected = getSelectedWorkerCancelEvidencePhotos().length;
  summary.textContent = total
    ? `${selected} of ${total} photo${total === 1 ? "" : "s"} selected for upload.`
    : "";
}

function renderWorkerCancelEvidencePhotos() {
  const grid = $("worker-cancel-photo-grid");
  if (!grid) return;
  const isRefund = state.workerCancelMode === "refunded";
  const toolbar = document.querySelector(".worker-cancel-photo-toolbar");
  toolbar?.classList.toggle("hidden", !state.workerCancelEvidencePhotos.length);
  if (!state.workerCancelEvidencePhotos.length) {
    grid.innerHTML = `<div class="empty-state">No ${isRefund ? "refund" : "cancellation"} photos added.</div>`;
    updateWorkerCancelEvidencePhotoSelectionSummary();
    return;
  }

  grid.innerHTML = state.workerCancelEvidencePhotos.map((photo, index) => {
    const key = getNoInventoryEvidencePhotoKey(photo);
    const selected = state.workerCancelEvidencePhotoUploadKeys.has(key);
    return `
      <article class="no-inventory-photo-card ${selected ? "is-selected" : ""}">
        <label class="no-inventory-photo-select">
          <input
            type="checkbox"
            data-worker-cancel-photo-select="${escapeHtml(key)}"
            ${selected ? "checked" : ""}
          />
          <span>Upload</span>
        </label>
        <button type="button" data-worker-cancel-photo-index="${index}" title="Open ${isRefund ? "refund" : "cancellation"} photo">
          <img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl || "")}" alt="${escapeHtml(photo.label || `${isRefund ? "Refund" : "Cancellation"} photo ${index + 1}`)}" />
          <span>${escapeHtml(photo.label || `${isRefund ? "Refund" : "Cancellation"} photo ${index + 1}`)}</span>
        </button>
      </article>
    `;
  }).join("");

  grid.querySelectorAll("[data-worker-cancel-photo-index]").forEach((button) => {
    button.addEventListener("click", () => {
      openWorkerCancelEvidencePhotoViewer(Number(button.dataset.workerCancelPhotoIndex || 0));
    });
  });
  grid.querySelectorAll("[data-worker-cancel-photo-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.workerCancelEvidencePhotoUploadKeys.add(checkbox.dataset.workerCancelPhotoSelect);
      else state.workerCancelEvidencePhotoUploadKeys.delete(checkbox.dataset.workerCancelPhotoSelect);
      renderWorkerCancelEvidencePhotos();
    });
  });
  updateWorkerCancelEvidencePhotoSelectionSummary();
}

function setAllWorkerCancelEvidencePhotosSelected(selected) {
  state.workerCancelEvidencePhotoUploadKeys.clear();
  if (selected) {
    state.workerCancelEvidencePhotos.forEach((photo) => {
      state.workerCancelEvidencePhotoUploadKeys.add(getNoInventoryEvidencePhotoKey(photo));
    });
  }
  renderWorkerCancelEvidencePhotos();
}

function openWorkerCancelEvidencePhotoViewer(index) {
  const photo = state.workerCancelEvidencePhotos[index];
  if (!photo?.previewUrl) return;
  const isRefund = state.workerCancelMode === "refunded";
  const image = $("no-inventory-photo-viewer-image");
  const caption = $("no-inventory-photo-viewer-caption");
  state.evidencePhotoViewerZoom = 1;
  if (image) {
    image.src = photo.previewUrl;
    image.alt = photo.label || `${isRefund ? "Refund" : "Cancellation"} photo ${index + 1}`;
    image.style.transform = "scale(1)";
  }
  if (caption) {
    caption.textContent = `${photo.label || `${isRefund ? "Refund" : "Cancellation"} photo ${index + 1}`} - ${photo.bucket ? `${photo.bucket}/${photo.path}` : photo.path || "local file"}`;
  }
  openModal("no-inventory-photo-viewer-modal");
  setTimeout(() => $("dismiss-no-inventory-photo-viewer")?.focus(), 80);
}

function handleWorkerCancelEvidenceFiles(event) {
  const isRefund = state.workerCancelMode === "refunded";
  const files = [...(event.target?.files || [])].filter((file) => /^image\//i.test(file.type || ""));
  if (!files.length) {
    setWorkerCancelPhotoStatus("Choose image files to attach.", "error");
    return;
  }
  files.forEach((file, index) => {
    const localId = `local:${crypto.randomUUID()}`;
    const photo = {
      localId,
      file,
      bucket: "",
      path: file.name || `folder-photo-${index + 1}`,
      previewUrl: URL.createObjectURL(file),
      thumbnailUrl: "",
      label: file.name || `Folder photo ${index + 1}`,
      mime_type: file.type || "image/jpeg",
      created_at: new Date().toISOString(),
    };
    photo.thumbnailUrl = photo.previewUrl;
    state.workerCancelEvidencePhotos.push(photo);
    state.workerCancelEvidencePhotoUploadKeys.add(localId);
  });
  renderWorkerCancelEvidencePhotos();
  setWorkerCancelPhotoStatus(`${files.length} ${isRefund ? "refund" : "cancellation"} photo${files.length === 1 ? "" : "s"} added and selected.`, "info");
  if (event.target) event.target.value = "";
}

async function persistWorkerCancelEvidencePhotos(selectedLineIds = []) {
  const selectedPhotos = getSelectedWorkerCancelEvidencePhotos();
  if (!selectedPhotos.length) return [];

  const dateFolder = new Date().toISOString().slice(0, 10);
  const orderLabel = getNoInventoryEvidenceSourceLabel();
  const isRefund = state.workerCancelMode === "refunded";
  const evidenceFolder = isRefund ? "pending-order-refunds" : "pending-order-cancellations";
  const evidenceLabel = isRefund ? "refund" : "cancel";
  const selectedSuffix = selectedLineIds.length === 1
    ? safeNoInventoryEvidenceSegment(selectedLineIds[0], "line")
    : `${selectedLineIds.length}-lines`;
  const savedPhotos = [];

  for (let index = 0; index < selectedPhotos.length; index += 1) {
    const photo = selectedPhotos[index];
    if (photo.savedCancellationEvidence) {
      savedPhotos.push({ ...photo.savedCancellationEvidence, sort_order: index });
      continue;
    }
    const blob = await getEvidencePhotoBlob(photo, index);
    const extension = getNoInventoryEvidenceFileExtension(photo, blob);
    const originalName = safeNoInventoryEvidenceSegment(String(photo.path || photo.label || "").split("/").pop(), `${evidenceLabel}-photo-${index + 1}`);
    const destinationPath = [
      evidenceFolder,
      dateFolder,
      orderLabel,
      `${Date.now()}-${crypto.randomUUID()}-${selectedSuffix}-${originalName}.${extension}`,
    ].join("/");

    const { error } = await supabase.storage
      .from(NO_INVENTORY_EVIDENCE_BUCKET)
      .upload(destinationPath, blob, {
        contentType: blob.type || photo.mime_type || "image/jpeg",
        upsert: false,
      });

    if (error) throw new Error(error.message || `Could not save ${isRefund ? "refund" : "cancellation"} photo ${index + 1}.`);

    const derivativeData = await createAndUploadEvidenceDerivatives(blob, NO_INVENTORY_EVIDENCE_BUCKET, destinationPath);
    const savedPhoto = {
      bucket: NO_INVENTORY_EVIDENCE_BUCKET,
      path: destinationPath,
      ...derivativeData,
      source_bucket: photo.bucket || null,
      source_path: photo.path || null,
      capture_job_id: photo.capture_job_id || null,
      sort_order: index,
      label: photo.label || `${isRefund ? "Refund" : "Cancellation"} photo ${index + 1}`,
      metadata: { ...photo.metadata, transferId: photo.transferId || null },
      mime_type: blob.type || photo.mime_type || null,
      size_bytes: blob.size || photo.size_bytes || 0,
      created_at: new Date().toISOString(),
    };
    photo.savedCancellationEvidence = savedPhoto;
    savedPhotos.push(savedPhoto);
  }

  return savedPhotos;
}

async function requestWorkerCancelEvidencePhoto() {
  if (state.workerCancelCaptureBusy) return;
  const isRefund = state.workerCancelMode === "refunded";
  try {
    state.workerCancelCaptureBusy = true;
    $("request-worker-cancel-photo")?.toggleAttribute("disabled", true);

    if (!state.noInventoryCaptureStations.length) {
      await loadNoInventoryCaptureStations({ silent: true });
    }

    const station = getSelectedNoInventoryCaptureStation();
    if (!station) {
      setWorkerCancelPhotoStatus(`Choose a camera station before taking ${isRefund ? "refund" : "cancellation"} photos.`, "error");
      $("worker-cancel-capture-station")?.focus();
      return;
    }

    setWorkerCancelPhotoStatus(`Sending camera request to ${station.name || "selected station"}...`, "info");
    const job = await createNoInventoryCaptureJob(station.id);

    window.dispatchEvent(new CustomEvent("assisted:iphone-capture-requested", {
      detail: {
        source: isRefund ? "pending-order-refunded" : "pending-order-cancelled",
        stationId: station.id,
        stationName: station.name || "",
        jobId: job.id,
        orderLineIds: [...state.workerCancelLineIds],
      },
    }));

    const completedJob = await pollNoInventoryCaptureJob(job, station, { statusSetter: setWorkerCancelPhotoStatus });
    if (completedJob.status === "failed") {
      throw new Error(completedJob.failure_message || "Camera capture failed.");
    }

    let photoRows = await loadNoInventoryCaptureJobPhotos(completedJob.id);
    if (!photoRows.length && completedJob.storage_bucket && completedJob.storage_path) {
      photoRows = [{
        id: completedJob.id,
        capture_job_id: completedJob.id,
        storage_bucket: completedJob.storage_bucket,
        storage_path: completedJob.storage_path,
        mime_type: completedJob.mime_type || "image/jpeg",
        label: `${isRefund ? "Refund" : "Cancellation"} photo`,
        created_at: completedJob.capture_completed_at || completedJob.upload_completed_at || new Date().toISOString(),
      }];
    }
    if (!photoRows.length) throw new Error("Camera finished but no photos were attached.");

    const photos = await noInventoryCaptureRowsToEvidencePhotos(photoRows);
    const existing = new Set(state.workerCancelEvidencePhotos.map((photo) => `${photo.bucket}:${photo.path}`));
    photos.forEach((photo) => {
      const key = getNoInventoryEvidencePhotoKey(photo);
      if (!existing.has(`${photo.bucket}:${photo.path}`)) {
        state.workerCancelEvidencePhotos.push(photo);
        state.workerCancelEvidencePhotoUploadKeys.add(key);
      }
    });
    renderWorkerCancelEvidencePhotos();
    setWorkerCancelPhotoStatus(`${photos.length} ${isRefund ? "refund" : "cancellation"} photo${photos.length === 1 ? "" : "s"} added and selected.`, "info");
  } catch (error) {
    console.error(`${isRefund ? "Refund" : "Cancellation"} evidence photo capture failed:`, error);
    setWorkerCancelPhotoStatus(error?.message || `Could not take ${isRefund ? "refund" : "cancellation"} photo.`, "error");
  } finally {
    state.workerCancelCaptureBusy = false;
    $("request-worker-cancel-photo")?.toggleAttribute("disabled", false);
  }
}

async function requestNoInventoryEvidencePhoto() {
  if (state.noInventoryCaptureBusy) return;
  try {
    state.noInventoryCaptureBusy = true;
    $("request-no-inventory-photo")?.toggleAttribute("disabled", true);

    if (!state.noInventoryCaptureStations.length) {
      await loadNoInventoryCaptureStations({ silent: true });
    }

    const station = getSelectedNoInventoryCaptureStation();
    if (!station) {
      setNoInventoryPhotoStatus("Choose a camera station before taking evidence photos.", "error");
      $("no-inventory-capture-station")?.focus();
      return;
    }

    setNoInventoryPhotoStatus(`Sending camera request to ${station.name || "selected station"}...`, "info");
    const job = await createNoInventoryCaptureJob(station.id);

    window.dispatchEvent(new CustomEvent("assisted:iphone-capture-requested", {
      detail: {
        source: "pending-order-no-inventory",
        stationId: station.id,
        stationName: station.name || "",
        jobId: job.id,
        orderLineIds: [...state.workerNoInventoryLineIds],
      },
    }));

    const completedJob = await pollNoInventoryCaptureJob(job, station);
    if (completedJob.status === "failed") {
      throw new Error(completedJob.failure_message || completedJob.failure_code || "Capture failed.");
    }

    let photoRows = await loadNoInventoryCaptureJobPhotos(completedJob.id);
    if (!photoRows.length && completedJob.storage_bucket && completedJob.storage_path) {
      photoRows = [{
        capture_job_id: completedJob.id,
        storage_bucket: completedJob.storage_bucket,
        storage_path: completedJob.storage_path,
        label: "Evidence photo",
      }];
    }
    if (!photoRows.length) throw new Error("Camera completed, but no uploaded photos were returned.");

    const photos = await noInventoryCaptureRowsToEvidencePhotos(photoRows);
    const existing = new Set(state.noInventoryEvidencePhotos.map((photo) => `${photo.bucket}:${photo.path}`));
    photos.forEach((photo) => {
      const key = getNoInventoryEvidencePhotoKey(photo);
      if (!existing.has(key)) {
        state.noInventoryEvidencePhotos.push(photo);
        state.noInventoryEvidencePhotoUploadKeys.add(key);
      }
    });
    renderNoInventoryEvidencePhotos();
    setNoInventoryPhotoStatus(`${photos.length} evidence photo${photos.length === 1 ? "" : "s"} added and selected for upload.`, "info");
    scrollNoInventoryConfirmIntoView();
  } catch (error) {
    console.error("No-inventory evidence capture failed:", error);
    setNoInventoryPhotoStatus(error?.message || "Could not take evidence photo.", "error");
  } finally {
    state.noInventoryCaptureBusy = false;
    $("request-no-inventory-photo")?.toggleAttribute("disabled", false);
  }
}

function setWorkerNoInventoryGpsStatus(message, tone = "warn") {
  const el = $("worker-no-inventory-gps");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-good", tone === "good");
  el.classList.toggle("is-warn", tone !== "good");
}

function closeWorkerNoInventoryModal(options = {}) {
  stopCompletionPhotoWatch("no-inventory");
  stopOrderShippingLabelWatch("no-inventory");
  if (!options.suppressEbayReturn) {
    postEbayLabelExitReturnToQueue();
  }
  state.workerNoInventoryGps = null;
  state.workerNoInventoryCandidates = [];
  state.workerNoInventoryLineIds.clear();
  state.workerNoInventoryVerifiedOnly = false;
  state.noInventoryEvidencePhotos = [];
  state.noInventoryEvidencePhotoUploadKeys.clear();
  closeModal("worker-no-inventory-modal");
  returnToOrdersAfterMobileModalClose(options);
  setTimeout(() => $("complete-no-inventory")?.focus(), 80);
}

function updateWorkerNoInventorySelectionSummary() {
  const selected = state.workerNoInventoryLineIds.size;
  const selectedQueueTotal = getBuyerLines(getBuyerKey(state.selectedLine)).filter(isNoInventoryCompletionLine).length;
  const total = Math.max(state.workerNoInventoryCandidates.length, selectedQueueTotal, state.ebayLaunchTotalCount || 0);
  const count = $("worker-no-inventory-count");
  if (count) count.textContent = `${selected} of ${total} selected${total > selected ? ` · ${total-selected} remain pending` : ''}`;
  $("confirm-worker-no-inventory")?.toggleAttribute("disabled", selected === 0);
}

function setWorkerNoInventoryLineSelection(lineId, checked) {
  if (checked) state.workerNoInventoryLineIds.add(lineId);
  else state.workerNoInventoryLineIds.delete(lineId);
  renderWorkerNoInventoryList();
  watchCompletionPhotos("no-inventory");
  watchOrderShippingLabels("no-inventory");
}

function setAllWorkerNoInventoryLines(checked) {
  state.workerNoInventoryLineIds.clear();
  if (checked) {
    state.workerNoInventoryCandidates.filter(isWorkerNoInventoryDefaultSelectedLine)
      .forEach((line) => state.workerNoInventoryLineIds.add(line.id));
  }
  renderWorkerNoInventoryList();
  watchCompletionPhotos("no-inventory");
  watchOrderShippingLabels("no-inventory");
}

function isWorkerNoInventoryDefaultSelectedLine(line) {
  return !window.OGPendingWork?.missingWatch?.(line.id)
    && !window.OGPendingWork?.missingBox?.(line.id)
    && !window.OGPendingWork?.missingCgl?.(line.id)
    && !window.OGPendingWork?.cglRemake?.(line.id)
    && (state.workerNoInventoryVerifiedOnly
      ? Boolean(window.OGPendingShipments?.isVerified(line))
      : getLineVideoReceiptPhotoCount(line) > 0);
}

function setWorkerNoInventoryVerificationScope(lines) {
  state.workerNoInventoryVerifiedOnly = lines.some(line => isOpenOrderLine(line) && window.OGPendingShipments?.isVerified(line));
  $("select-all-worker-no-inventory").textContent = state.workerNoInventoryVerifiedOnly ? "Select verified lines" : "Select with screenshots";
  $("worker-no-inventory-shipment-scope")?.classList.toggle("hidden", !state.workerNoInventoryVerifiedOnly);
}

function renderWorkerNoInventoryCustomerIdentity() {
  const selectedLines = state.workerNoInventoryCandidates.filter(line => state.workerNoInventoryLineIds.has(line.id));
  const identityLines = selectedLines.length ? selectedLines : state.workerNoInventoryCandidates;
  const names = [...new Set(identityLines.map(getLineCustomerName).filter(Boolean))];
  const usernames = [...new Set(identityLines.map(line => String(getOrderFromLine(line).buyer_username || "").trim()).filter(Boolean))];
  $("worker-no-inventory-customer-name").textContent = names.join(" / ") || "Name not saved";
  $("worker-no-inventory-buyer-username").textContent = usernames.join(" / ") || "No buyer username";
}

function renderWorkerNoInventoryList() {
  const list = $("worker-no-inventory-list");
  if (!list) return;
  renderWorkerNoInventoryCustomerIdentity();
  const storeName = getCheckoutStoreName() || "No checkout store selected";
  if (!state.workerNoInventoryCandidates.length) {
    list.innerHTML = `<div class="empty-state">No untouched pending lines are available for this buyer.</div>`;
    updateWorkerNoInventorySelectionSummary();
    return;
  }

  list.innerHTML = state.workerNoInventoryCandidates.map((line) => {
    const order = line?.order || {};
    const selected = state.workerNoInventoryLineIds.has(line.id);
    const receiptLink = getOrderVideoReceiptLink(line);
    const receiptEvidence = state.videoReceiptEvidenceByLineId.get(line.id);
    return `
      <article class="bundle-review-item no-inventory-line ${selected ? "is-selected" : ""}" data-no-inventory-card="${escapeHtml(line.id)}">
        <label class="no-inventory-check" aria-label="Select this order line">
          <input type="checkbox" data-no-inventory-line="${escapeHtml(line.id)}" ${selected ? "checked" : ""} />
        </label>
        <div class="bundle-review-copy">
          <div class="no-inventory-line-head">
            <strong>${escapeHtml(line?.item_title || "Untitled eBay item")}</strong>
            <span>${escapeHtml(order.order_number || "No order")} - ${escapeHtml(order.buyer_username || "No buyer")}</span>
          </div>
          ${window.OGPendingShipments?.lineMarkup(line) || ""}
          ${window.OGPendingWork?.missingWatch?.(line.id) ? '<p class="missing-watch-badge">Watch missing · leave unchecked to ship the other items</p>' : ''}
          ${window.OGPendingWork?.missingBox?.(line.id) ? '<p class="missing-watch-badge">Missing box · leave unchecked to ship the other items</p>' : ''}
          ${window.OGPendingWork?.missingCgl?.(line.id) ? '<p class="missing-watch-badge">Pending CGL · leave unchecked to ship the other items</p>' : ''}
          ${window.OGPendingWork?.cglRemake?.(line.id) ? '<p class="missing-watch-badge">CGL remake needed · leave unchecked to ship the other items</p>' : ''}
          <small>Qty ${Number(getRemainingLineQuantity(line) || line?.quantity || 1).toLocaleString()} - ${escapeHtml(storeName)} - ${escapeHtml(window.PendingInventory?.summary(line.id) || "No saved inventory attachment")}</small>
          ${replayHint(receiptLink)}
          ${receiptLink.url || receiptLink.orderNumber ? `<button type="button" class="buyer-line-receipt no-inventory-video-receipt" title="${escapeHtml(receiptLink.title)}">${receiptLink.byTime ? "Try video replay ↗" : "View video receipt"}</button>` : ""}
          <button type="button" class="receipt-screenshot-upload" data-upload-receipt-screenshot="${escapeHtml(line.id)}">Upload receipt screenshot</button>
          <div class="no-inventory-video-receipt-evidence" data-no-inventory-video-evidence="${escapeHtml(line.id)}">
          ${receiptEvidence?.thumbnailUrl || receiptEvidence?.previewUrl ? `
            <button type="button" class="video-receipt-evidence-thumb" data-video-receipt-evidence-line="${escapeHtml(line.id)}" title="Open video receipt screenshot">
              <img src="${escapeHtml(receiptEvidence.thumbnailUrl || receiptEvidence.previewUrl)}" alt="${escapeHtml(receiptEvidence.label || "Video receipt screenshot")}" />
              <span>${escapeHtml(receiptEvidence.auditText || "Video receipt screenshot")}</span>
            </button>
          ` : `<span class="queue-video-receipt-empty">Checking saved video receipt screenshot...</span>`}
          </div>
        </div>
      </article>
    `;
  }).join("");

  list.querySelectorAll("[data-no-inventory-line]").forEach((checkbox) => {
    checkbox.addEventListener("click", (event) => event.stopPropagation());
    checkbox.addEventListener("change", (event) => {
      setWorkerNoInventoryLineSelection(event.currentTarget.dataset.noInventoryLine, event.currentTarget.checked);
    });
  });
  list.querySelectorAll("[data-no-inventory-card]").forEach((card) => {
    card.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      const lineId = card.dataset.noInventoryCard;
      setWorkerNoInventoryLineSelection(lineId, !state.workerNoInventoryLineIds.has(lineId));
    });
  });
  bindReceiptScreenshotButtons(list);
  list.querySelectorAll(".no-inventory-video-receipt").forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      const card = event.currentTarget.closest("[data-no-inventory-card]");
      const line = state.workerNoInventoryCandidates.find((entry) => entry.id === card?.dataset.noInventoryCard);
      button.disabled = true;
      const originalText = button.textContent;
      button.textContent = "Opening...";
      try {
        await openVideoReceiptLink(event, getOrderVideoReceiptLink(line || {}));
      } finally {
        button.disabled = false;
        button.textContent = originalText || "View video receipt";
      }
    });
  });
  list.querySelectorAll("[data-video-receipt-evidence-line]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const photo = state.videoReceiptEvidenceByLineId.get(button.dataset.videoReceiptEvidenceLine);
      if (photo) openEvidencePhotoObjectViewer(photo, "confirm-worker-no-inventory");
    });
  });
  hydrateNoInventoryVideoReceiptEvidenceThumbnails();
  updateWorkerNoInventorySelectionSummary();
}

async function hydrateNoInventoryVideoReceiptEvidenceThumbnails() {
  const containers = [...document.querySelectorAll("[data-no-inventory-video-evidence]")];
  await ensureNoInventoryVideoReceiptTasksLoaded().catch((error) => {
    console.warn("Could not load all no-inventory video receipt task photos:", error);
  });
  await Promise.all(containers.map(async (container) => {
    const line = state.workerNoInventoryCandidates.find((entry) => entry.id === container.dataset.noInventoryVideoEvidence);
    if (!line?.id) return;
    const photos = getVideoReceiptEvidencePhotosForLine(line);
    if (!photos.length) {
      container.innerHTML = `<span class="queue-video-receipt-empty">No saved video receipt screenshot yet.</span>`;
      return;
    }
    const hydrated = await Promise.all(photos.map((photo) => ensureEvidencePhotoPreviewUrls(photo).catch(() => photo)));
    container.innerHTML = hydrated.map((photo, index) => {
      const actor = photo.signed_by_email || getVideoReceiptAuditActor();
      const capturedAt = photo.created_at || photo.metadata?.capturedAt || "";
      const auditText = photo.auditText || `Captured by ${actor}${capturedAt ? ` on ${formatDate(capturedAt)}` : ""}`;
      return `
        <button type="button" class="video-receipt-evidence-thumb" data-no-inventory-video-photo="${index}" title="Open video receipt screenshot">
          ${photo.thumbnailUrl || photo.previewUrl ? `<img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl)}" alt="${escapeHtml(photo.label || "Video receipt screenshot")}" />` : ""}
          <span>${escapeHtml(auditText)}</span>
        </button>
      `;
    }).join("");
    container.querySelectorAll("[data-no-inventory-video-photo]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const photo = hydrated[Number(button.dataset.noInventoryVideoPhoto || 0)];
        if (!photo?.previewUrl) return;
        openEvidencePhotoObjectViewer({
          ...photo,
          auditText: photo.auditText || `Captured by ${photo.signed_by_email || getVideoReceiptAuditActor()}${photo.created_at ? ` on ${formatDate(photo.created_at)}` : ""}`,
        }, "confirm-worker-no-inventory");
      });
    });
  }));
}

async function openWorkerNoInventoryModal(options = {}) {
  const autoRequestPhoto = Boolean(options.autoRequestPhoto);
  const line = state.selectedLine;
  if (!line) {
    setStatus("Select an eBay order first.", "error");
    return;
  }
  if (getLineFulfillmentBlock(line)) return setStatus(getLineFulfillmentBlock(line), "error");
  if (!requireCheckoutStore()) return;
  if (getRemainingLineQuantity(line) <= 0 || !isOpenOrderLine(line)) {
    setStatus("This eBay line is already closed.", "error");
    return;
  }
  const requestedLineIds = Array.isArray(options.lineIds)
    ? options.lineIds.filter(Boolean)
    : [];
  const batchCandidateIds = Array.isArray(options.batchCandidateIds)
    ? new Set(options.batchCandidateIds)
    : null;
  const candidates = batchCandidateIds
    ? state.orders.filter((entry) => batchCandidateIds.has(entry.id) && isNoInventoryCompletionLine(entry))
    : requestedLineIds.length
    ? getBuyerLines(getBuyerKey(line)).filter(isNoInventoryCompletionLine)
    : getNoInventoryCandidateLines(line);
  if (!candidates.length) {
    setStatus("No untouched pending lines for this buyer can be completed without inventory removal.", "error");
    return;
  }

  state.workerNoInventoryGps = null;
  state.workerNoInventoryCandidates = candidates;
  // Use line-level shipment evidence, never a shared buyer/order tracking number.
  // Explicit label handoffs keep their own candidate scope.
  setWorkerNoInventoryVerificationScope(batchCandidateIds ? candidates : getBuyerLines(getBuyerKey(line)));
  const validRequestedLineIds = requestedLineIds.filter((lineId) => candidates.some((entry) => entry.id === lineId));
  state.workerNoInventoryLineIds = state.workerNoInventoryVerifiedOnly
    ? new Set(candidates.filter(entry => window.OGPendingShipments?.isVerified(entry)).map(entry => entry.id))
    : validRequestedLineIds.length
    ? new Set(validRequestedLineIds)
    : state.ebayLaunchOrderNumbers.size
    ? new Set(candidates
      .filter((entry) => state.ebayLaunchOrderNumbers.has(String(entry.order?.order_number || "")))
      .map((entry) => entry.id))
    : new Set(candidates.map((entry) => entry.id));
  // Verified shipments already have line-specific shipping evidence. Other
  // groups still default to saved item receipts, not group completion photos.
  // Individual checkboxes remain available for an intentional manual selection.
  state.workerNoInventoryLineIds = new Set(candidates
    .filter((entry) => state.workerNoInventoryLineIds.has(entry.id) && isWorkerNoInventoryDefaultSelectedLine(entry))
    .map((entry) => entry.id));
  state.noInventoryEvidencePhotos = [];
  state.noInventoryEvidencePhotoUploadKeys.clear();
  $("worker-no-inventory-note").value = "";
  $("worker-no-inventory-error").textContent = "";
  setNoInventoryPhotoStatus("");
  $("worker-no-inventory-subtitle").textContent =
    `Complete only the checked items for ${getBuyerLabel(line)}. Unchecked items stay pending. Leave items awaiting a watch, box, CGL certificate or remake unchecked to ship the rest. Selected items move to Packaging. Saved inventory attachments are deducted automatically. Items without an attachment do not remove stock. ${state.workerNoInventoryVerifiedOnly ? "Verified shipment lines start selected even without a receipt screenshot." : "Items without a saved receipt screenshot start unchecked."} Signed by your account at ${getCheckoutStoreName() || "the selected store"}.`;
  renderWorkerNoInventoryList();
  renderEbayLabelPanel();
  renderNoInventoryEvidencePhotos();
  setWorkerNoInventoryGpsStatus("Requesting GPS for the audit trail...", "warn");
  openModal("worker-no-inventory-modal");
  window.PendingOrderChats?.review($("no-inventory-chat-review"), state.workerNoInventoryCandidates);
  watchCompletionPhotos("no-inventory");
  watchOrderShippingLabels("no-inventory");
  setTimeout(() => (autoRequestPhoto ? $("request-no-inventory-photo") : $("confirm-worker-no-inventory"))?.focus(), 80);

  const stationPromise = loadNoInventoryCaptureStations({ silent: true }).catch((error) => {
    console.warn("Could not load no-inventory capture stations:", error);
    setNoInventoryPhotoStatus(error?.message || "Could not load capture stations.", "error");
  });

  if (autoRequestPhoto) {
    stationPromise.then(() => {
      if (!$("worker-no-inventory-modal")?.classList.contains("hidden")) {
        requestNoInventoryEvidencePhoto();
      }
    });
  }

  const gps = await captureAuditLocation();
  state.workerNoInventoryGps = gps;
  if ($("worker-no-inventory-modal")?.classList.contains("hidden")) return;

  if (gps.status === "captured") {
    setWorkerNoInventoryGpsStatus(
      `GPS captured for audit (${Number(gps.accuracy_meters || 0).toFixed(0)} m accuracy).`,
      "good"
    );
  } else {
    setWorkerNoInventoryGpsStatus(
      `${gps.message || "GPS was not captured."} The completion will still be audited with this GPS status.`,
      "warn"
    );
  }
}

async function confirmWorkerNoInventoryCompletion() {
  if (state.busy || !isWorkerNoInventoryModalOpen()) return;
  if (orderShippingLabelController?.hasPending) {
    openModal("order-shipping-labels-modal");
    return;
  }
  if (completionPhotoController?.hasPending) {
    openModal("completion-photos-modal");
    return;
  }
  const errorEl = $("worker-no-inventory-error");
  const confirmButton = $("confirm-worker-no-inventory");
  const note = String($("worker-no-inventory-note")?.value || "").trim();
  const gps = state.workerNoInventoryGps || { status: "not_finished" };
  // The reviewed modal batch owns this save; the page's focused line can change during a handoff.
  const selectedLines = state.workerNoInventoryCandidates.filter((entry) => state.workerNoInventoryLineIds.has(entry.id));
  const selectedLineIds = [...new Set(selectedLines.map((entry) => entry.id).filter(Boolean))];
  if (selectedLineIds.some(id => state.stagedFulfillments.get(id)?.pieces)) {
    if (errorEl) errorEl.textContent = "Use Confirm Packed Bundle for lines with scanned pieces.";
    return;
  }
  if (!requireCheckoutStore()) return;
  if (!selectedLineIds.length) {
    if (errorEl) errorEl.textContent = "Select at least one pending line to complete.";
    return;
  }

  try {
    state.busy = true;
    if (errorEl) errorEl.textContent = "";
    if (confirmButton) confirmButton.disabled = true;
    const blocked = selectedLines.find(getLineFulfillmentBlock);
    if (blocked) throw new Error(getLineFulfillmentBlock(blocked));
    await window.OGPendingWork?.assertReady(selectedLines);
    const currentBuyerKey = getBuyerKey(selectedLines[0]);
    const selectedPhotoCount = getSelectedNoInventoryEvidencePhotos().length;
    setNoInventoryPhotoStatus(
      selectedPhotoCount
        ? "Saving selected evidence photos into the order evidence repository..."
        : state.noInventoryEvidencePhotos.length
          ? "No evidence photos selected for upload; completing without photo proof."
        : "",
      "info"
    );
    const savedEvidencePhotos = await persistNoInventoryEvidencePhotos(selectedLineIds);

    await window.ShippingLabelScan.ensure({db: supabase, platform: "ebay", lineIds: selectedLineIds});

    const { data, error } = await supabase.rpc("complete_ebay_order_lines_without_inventory_evidence", {
      _order_line_ids: selectedLineIds,
      _notes: note || null,
      _signed_by_email: state.user.email,
      _checkout_store_id: state.checkoutStoreId || null,
      _gps_latitude: gps.latitude ?? null,
      _gps_longitude: gps.longitude ?? null,
      _gps_accuracy_meters: gps.accuracy_meters ?? null,
      _gps_captured_at: gps.captured_at ?? null,
      _gps_status: gps.status || "not_finished",
      _evidence_photos: savedEvidencePhotos,
    });
    if (error) throw error;

    selectedLineIds.forEach((lineId) => state.stagedFulfillments.delete(lineId));
    void window.OGExtraShipments?.completed(selectedLineIds);
    state.ebayLabelReturnContext = null;
    closeWorkerNoInventoryModal({ suppressEbayReturn: true, suppressMobileReturn: true });
    setStatus(`${data?.[0]?.updated_lines || selectedLineIds.length} line(s) completed. Saved inventory attachments were deducted and the audit trail was recorded. Completed orders move to Packaging.`, "info");
    await loadOrders();
    // The extension's queue-changed message activates eBay; stay in the refreshed OG queue.
    const nextBuyerLine = getNextPackableLine(currentBuyerKey);
    if (nextBuyerLine) {
      selectOrderLine(nextBuyerLine.id, { allowBusy: true });
      return;
    }
    clearEbayLaunchFilter();
    clearSelection();
  } catch (error) {
    console.error("Worker no-inventory completion failed:", error);
    if (errorEl) errorEl.textContent = error.code === "57014"
      ? "The database took too long and canceled this completion. The selected items were not closed. Your saved photos are still attached. Please try again."
      : error.message || "Could not complete this order without inventory.";
  } finally {
    state.busy = false;
    if (confirmButton) confirmButton.disabled = false;
  }
}

function updateWorkerCancelOrderSelectionSummary() {
  const count = [...state.workerCancelLineIds].filter((lineId) =>
    state.workerCancelCandidates.some((line) => line.id === lineId)
  ).length;
  const countEl = $("worker-cancel-order-count");
  const orderCount = new Set(getWorkerCancelSelectedLines().map((line) => line.order_id)).size;
  if (countEl) countEl.textContent = `${count} line(s) / ${orderCount} order(s) selected`;
  $("confirm-worker-cancel-order")?.toggleAttribute("disabled", state.busy || count === 0);
}

function setWorkerCancelOrderLineSelection(lineId, checked) {
  if (state.busy) return;
  if (checked) state.workerCancelLineIds.add(lineId);
  else state.workerCancelLineIds.delete(lineId);
  renderWorkerCancelOrderList();
}

function setAllWorkerCancelOrderLines(checked) {
  if (state.busy) return;
  state.workerCancelLineIds = new Set(checked ? state.workerCancelCandidates.map((line) => line.id) : []);
  renderWorkerCancelOrderList();
}

function renderWorkerCancelOrderList() {
  const list = $("worker-cancel-order-list");
  if (!list) return;
  const isRefund = state.workerCancelMode === "refunded";
  if (!state.workerCancelCandidates.length) {
    list.innerHTML = `<div class="empty-state">No open lines are available to mark ${isRefund ? "refunded" : "canceled"} for this order.</div>`;
    updateWorkerCancelOrderSelectionSummary();
    return;
  }

  list.innerHTML = state.workerCancelCandidates.map((line) => {
    const order = line.order || {};
    const selected = state.workerCancelLineIds.has(line.id);
    return `
      <article class="bundle-review-item no-inventory-line ${selected ? "is-selected" : ""}" data-worker-cancel-card="${escapeHtml(line.id)}">
        <label class="no-inventory-check" aria-label="Select ${isRefund ? "refunded" : "canceled"} line">
          <input type="checkbox" data-worker-cancel-line="${escapeHtml(line.id)}" ${selected ? "checked" : ""} />
        </label>
        <div class="bundle-review-copy">
          <div class="no-inventory-line-head">
            <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
            <span>${escapeHtml(order.order_number || "No order")}</span>
          </div>
          <span>${escapeHtml(order.buyer_username || "No buyer")} - ${escapeHtml(line.item_number || "No item #")}</span>
          <small>Qty ${Number(getRemainingLineQuantity(line) || line.quantity || 1).toLocaleString()} - ${escapeHtml(line.line_status || "pending")}</small>
        </div>
      </article>
    `;
  }).join("");

  list.querySelectorAll("[data-worker-cancel-line]").forEach((checkbox) => {
    checkbox.addEventListener("click", (event) => event.stopPropagation());
    checkbox.addEventListener("change", (event) => {
      setWorkerCancelOrderLineSelection(event.currentTarget.dataset.workerCancelLine, event.currentTarget.checked);
    });
  });
  list.querySelectorAll("[data-worker-cancel-card]").forEach((card) => {
    card.addEventListener("click", () => {
      const lineId = card.dataset.workerCancelCard;
      setWorkerCancelOrderLineSelection(lineId, !state.workerCancelLineIds.has(lineId));
    });
  });
  updateWorkerCancelOrderSelectionSummary();
}

function getWorkerCancelSelectedLines() {
  const validCandidateIds = new Set(state.workerCancelCandidates.map((line) => line.id));
  return [...state.workerCancelLineIds]
    .filter((lineId) => validCandidateIds.has(lineId))
    .map((lineId) => state.workerCancelCandidates.find((line) => line.id === lineId))
    .filter(Boolean);
}

function getWorkerCancelPrimaryOrderNumber() {
  const selectedLines = getWorkerCancelSelectedLines();
  const candidateLines = selectedLines.length ? selectedLines : state.workerCancelCandidates;
  return normalizeEbayOrderNumber(candidateLines[0]?.order?.order_number || state.selectedLine?.order?.order_number || "");
}

function buildEbayCancelStartUrl(orderNumber = "") {
  const cleanOrderNumber = normalizeEbayOrderNumber(orderNumber);
  if (!cleanOrderNumber) return "";
  const url = new URL("https://www.ebay.com/cmr/Start");
  url.searchParams.set("omsOrderId", cleanOrderNumber);
  url.searchParams.set("userIntent", "Cancel");
  return url.toString();
}

function openEbayCancelFlowForWorkerModal(options = {}) {
  const orderNumber = getWorkerCancelPrimaryOrderNumber();
  const line = state.workerCancelCandidates.find((candidate) => normalizeEbayOrderNumber(candidate.order?.order_number) === orderNumber);
  const detailsUrl = line ? getEbayCancellationDetailsUrl(line) : "";
  const existingCancellation = Boolean(line && getLineCancellationSignal(line));
  const url = detailsUrl || (existingCancellation && orderNumber
    ? `https://www.ebay.com/mesh/ord/details?orderid=${encodeURIComponent(orderNumber)}`
    : buildEbayCancelStartUrl(orderNumber));
  if (!url) {
    setWorkerCancelPhotoStatus("Could not find a valid eBay order number for this cancellation.", "error");
    return false;
  }
  window.open(url, "_blank", "noopener,noreferrer");
  if (!options.silent) {
    setWorkerCancelPhotoStatus("eBay cancellation opened. Finish eBay's cancel flow, then capture the confirmation proof back into OG.", "info");
  }
  return true;
}

function closeWorkerCancelOrderModal(options = {}) {
  if (state.busy && !options.force) return;
  state.workerCancelEvidencePhotos.forEach((photo) => {
    if (photo.transferId && !options.saved) state.handledEbayCancelProofTransferIds.delete(photo.transferId);
    if (photo?.localId && photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
  });
  state.workerCancelCandidates = [];
  state.workerCancelLineIds = new Set();
  state.workerCancelMode = "cancelled";
  state.workerCancelBulk = false;
  state.workerCancelEvidencePhotos = [];
  state.workerCancelEvidencePhotoUploadKeys.clear();
  $("worker-cancel-order-note").value = "";
  $("worker-cancel-order-password").value = "";
  $("worker-cancel-order-error").textContent = "";
  $("worker-cancel-order-progress").textContent = "";
  $("open-ebay-cancel-flow")?.classList.remove("hidden");
  setWorkerCancelPhotoStatus("");
  renderWorkerCancelEvidencePhotos();
  $("worker-cancel-order-modal")?.classList.remove("is-proof-attached");
  closeModal("worker-cancel-order-modal");
  returnToOrdersAfterMobileModalClose(options);
}

function openWorkerCancelOrderModal(options = {}) {
  if (state.busy) return;
  const line = state.selectedLine;
  const isRefund = options.mode === "refunded";
  const isBulk = options.bulk === true && !isRefund;
  if (isBulk && !isAdminUser()) return;
  if (!isBulk && !line) {
    setStatus("Select an eBay order first.", "error");
    return;
  }
  if (!isBulk && !isOpenOrderLine(line)) {
    setStatus("This eBay line is already closed.", "error");
    return;
  }

  const candidates = isBulk
    ? state.filteredOrders.filter(isOpenOrderLine)
    : getCancelableOrderLines(line);
  if (!candidates.length) {
    setStatus(`No open lines are available to mark ${isRefund ? "refunded" : "canceled"} for this order.`, "error");
    return;
  }

  const order = line?.order || {};
  const requestedLineIds = Array.isArray(options.lineIds)
    ? options.lineIds.filter((lineId) => candidates.some((candidate) => candidate.id === lineId))
    : [];
  const initialLineIds = isBulk ? requestedLineIds : requestedLineIds.length ? requestedLineIds : candidates.map((entry) => entry.id);
  state.workerCancelCandidates = candidates;
  state.workerCancelLineIds = new Set(initialLineIds);
  state.workerCancelMode = isRefund ? "refunded" : "cancelled";
  state.workerCancelBulk = isBulk;
  state.workerCancelEvidencePhotos.forEach((photo) => {
    if (photo?.localId && photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
  });
  state.workerCancelEvidencePhotos = [];
  state.workerCancelEvidencePhotoUploadKeys.clear();
  $("worker-cancel-order-eyebrow").textContent = isRefund ? "Refund verified" : "Canceled on eBay";
  $("worker-cancel-order-title").textContent = isRefund
    ? `Mark ${order.order_number || "this order"} refunded?`
    : `Mark ${order.order_number || "this order"} canceled?`;
  $("worker-cancel-order-subtitle").textContent =
    isRefund
      ? `This closes ${initialLineIds.length} selected open line(s) for ${order.buyer_username || "this buyer"} as refunded. No inventory will be removed, and the signed audit trail will stay in Order History.`
      : `This closes ${initialLineIds.length} selected open line(s) for ${order.buyer_username || "this buyer"} as canceled. It will be signed by your logged-in account and recorded in Order History.`;
  if (isBulk) {
    $("worker-cancel-order-eyebrow").textContent = "Bulk cancellation";
    $("worker-cancel-order-title").textContent = "Select orders to mark canceled";
    $("worker-cancel-order-subtitle").textContent = `${candidates.length} open line(s) match your current filters. Select the orders below, enter one note, and sign once. This records cancellations in Invsto and Order History. It does not issue eBay refunds or change inventory.`;
  }
  $("worker-cancel-order-note").value = "";
  $("worker-cancel-order-note").placeholder = isRefund
    ? "Example: Refund verified in eBay; do not ship."
    : "Example: Buyer canceled on eBay / order refunded.";
  $("worker-cancel-order-password").value = "";
  $("worker-cancel-order-password").placeholder = isRefund ? "Sign this refund verification" : "Sign this cancellation";
  $("worker-cancel-order-error").textContent = "";
  $("worker-cancel-order-progress").textContent = "";
  $("worker-cancel-evidence-title").textContent = isRefund ? "Refund Evidence" : "Cancellation Evidence";
  $("worker-cancel-evidence-copy").textContent = isRefund
    ? "Attach proof when the refund needs extra context. These photos are saved with the signed audit trail."
    : "Attach photos when the cancellation needs proof or extra context. These photos are saved with the signed audit trail.";
  $("confirm-worker-cancel-order").textContent = isRefund ? "Sign and Mark Refunded" : "Sign and Mark Canceled";
  $("open-ebay-cancel-flow")?.classList.toggle("hidden", isRefund || isBulk);
  setWorkerCancelPhotoStatus("");
  renderWorkerCancelOrderList();
  renderWorkerCancelEvidencePhotos();
  openModal("worker-cancel-order-modal");
  if (!isRefund && !isBulk) window.postMessage({ type: "OG_EBAY_REQUEST_CANCEL_PROOFS", orderNumber: normalizeEbayOrderNumber(order.order_number) }, window.location.origin);
  setTimeout(() => $("worker-cancel-order-note")?.focus(), 80);
  if (options.openEbayCancel && !isRefund && !isBulk) {
    openEbayCancelFlowForWorkerModal({ silent: true });
    setWorkerCancelPhotoStatus('On eBay, click “Export cancellation + screenshot to OG” on the canceled order or its cancellation details. The screenshot will appear here; review and sign to save it.', "info");
  }

  loadNoInventoryCaptureStations({ silent: true }).catch((error) => {
    console.warn("Could not load cancellation capture stations:", error);
    setWorkerCancelPhotoStatus(error?.message || "Could not load capture stations.", "error");
  });
}

function isRpcSchemaCacheMiss(error, functionName) {
  const text = [
    error?.message,
    error?.details,
    error?.hint,
    error?.code,
  ].filter(Boolean).join(" ");
  return Boolean(error)
    && new RegExp(functionName, "i").test(text)
    && /schema cache|could not find|not found|PGRST202/i.test(text);
}

function buildCancellationEvidenceFallbackNote(note, savedEvidencePhotos = []) {
  if (!savedEvidencePhotos.length) return note;
  const isRefund = state.workerCancelMode === "refunded";
  const evidenceLines = savedEvidencePhotos
    .map((photo, index) => {
      const bucket = photo.bucket || NO_INVENTORY_EVIDENCE_BUCKET;
      const path = photo.path || "";
      return path ? `${index + 1}. ${bucket}/${path}` : "";
    })
    .filter(Boolean);
  if (!evidenceLines.length) return note;
  return [
    note,
    "",
    `${isRefund ? "Refund" : "Cancellation"} proof saved in OG evidence storage:`,
    ...evidenceLines,
  ].join("\n");
}

async function saveSignedWorkerCancellation(rpcName, cancellationPayload, savedEvidencePhotos) {
  const isRefund = rpcName === "refund_ebay_order_lines";
  let { data, error } = await supabase.rpc(rpcName, cancellationPayload);
  if (isRefund && isRpcSchemaCacheMiss(error, rpcName)) {
    throw new Error("Refund closeout is not deployed yet. Push the new Supabase migration, then try again.");
  }
  if (!isRefund && isRpcSchemaCacheMiss(error, rpcName)) {
    const legacyPayload = { ...cancellationPayload };
    delete legacyPayload._evidence_photos;
    legacyPayload._notes = buildCancellationEvidenceFallbackNote(cancellationPayload._notes, savedEvidencePhotos);
    ({ data, error } = await supabase.rpc(rpcName, legacyPayload));
    if (isRpcSchemaCacheMiss(error, rpcName)) {
      delete legacyPayload._checkout_store_id;
      ({ data, error } = await supabase.rpc(rpcName, legacyPayload));
    }
  }
  if (error) throw error;
  return data;
}

async function confirmWorkerCancelOrder() {
  if (state.busy) return;
  const errorEl = $("worker-cancel-order-error");
  const confirmButton = $("confirm-worker-cancel-order");
  const isRefund = state.workerCancelMode === "refunded";
  const note = String($("worker-cancel-order-note")?.value || "").trim();
  const password = String($("worker-cancel-order-password")?.value || "").trim();
  const validCandidateIds = new Set(state.workerCancelCandidates.map((line) => line.id));
  const selectedLineIds = [...state.workerCancelLineIds].filter((lineId) => validCandidateIds.has(lineId));
  let completedLineIds = [];

  if (!selectedLineIds.length) {
    if (errorEl) errorEl.textContent = `Select at least one pending order line to mark ${isRefund ? "refunded" : "canceled"}.`;
    return;
  }
  if (!note) {
    if (errorEl) errorEl.textContent = "A note is required.";
    $("worker-cancel-order-note")?.focus();
    return;
  }
  if (!password) {
    if (errorEl) errorEl.textContent = "Password signature is required.";
    $("worker-cancel-order-password")?.focus();
    return;
  }

  try {
    state.busy = true;
    if (errorEl) errorEl.textContent = "";
    if (confirmButton) confirmButton.disabled = true;
    $("worker-cancel-order-list")?.setAttribute("aria-busy", "true");
    $("worker-cancel-order-list")?.querySelectorAll("input").forEach((input) => { input.disabled = true; });
    const currentBuyerKey = state.activeBuyerKey;
    const cancelledOrderNumbers = [...new Set(selectedLineIds
      .map((lineId) => state.orders.find((entry) => entry.id === lineId)?.order?.order_number)
      .map(normalizeEbayOrderNumber)
      .filter(Boolean))];

    const valid = await verifyCurrentUserPassword(password);
    if (!valid) throw new Error("Incorrect password. Please try again.");

    const selectedPhotos = getSelectedWorkerCancelEvidencePhotos();
    const selectedPhotoCount = selectedPhotos.length;
    setWorkerCancelPhotoStatus(
      selectedPhotoCount
        ? `Saving selected ${isRefund ? "refund" : "cancellation"} photos into the order evidence repository...`
        : state.workerCancelEvidencePhotos.length
          ? `No ${isRefund ? "refund" : "cancellation"} photos selected for upload; signing ${isRefund ? "refund verification" : "cancellation"} without photo proof.`
          : "",
      "info"
    );
    const savedEvidencePhotos = await persistWorkerCancelEvidencePhotos(selectedLineIds);

    const cancellationPayload = {
      _order_line_ids: selectedLineIds,
      _notes: note,
      _signed_by_email: state.user.email,
      _checkout_store_id: state.checkoutStoreId || null,
      _evidence_photos: savedEvidencePhotos,
    };
    const rpcName = isRefund ? "refund_ebay_order_lines" : "cancel_ebay_order_lines";
    let data;
    if (isRefund) {
      data = await saveSignedWorkerCancellation(rpcName, cancellationPayload, savedEvidencePhotos);
    } else {
      const result = await window.BulkOrderCancellation.run({
        lineIds: selectedLineIds,
        readLines: async (ids) => {
          const { data: rows, error } = await supabase.from("ebay_order_lines")
            .select("id,line_status").in("id", ids);
          if (error) throw error;
          return rows || [];
        },
        saveBatch: (ids) => saveSignedWorkerCancellation(rpcName, {
          ...cancellationPayload, _order_line_ids: ids,
        }, savedEvidencePhotos),
        onProgress: ({ completedIds, total }) => {
          completedLineIds = completedIds;
          $("worker-cancel-order-progress").textContent = `${completedIds.length} of ${total} selected line(s) confirmed canceled. Keep this window open until finished.`;
        },
      });
      data = [{ updated_lines: result.completedIds.length }];
    }

    selectedPhotos.filter((photo) => photo.transferId).forEach((photo) => {
      postEbayCancelProofTransferStatus({ transferId: photo.transferId, ok: true, phase: "saved" });
    });
    selectedLineIds.forEach((lineId) => state.stagedFulfillments.delete(lineId));
    closeWorkerCancelOrderModal({ suppressMobileReturn: true, force: true, saved: true });
    setStatus(`${data?.[0]?.updated_lines || selectedLineIds.length} line(s) marked ${isRefund ? "refunded" : "canceled"}. The signed audit trail was recorded.`, "info");
    await loadOrders();
    postEbayPendingQueueChanged({
      action: isRefund ? "worker_refunded_order" : "worker_cancelled_order",
      orderNumbers: cancelledOrderNumbers,
      lineCount: selectedLineIds.length,
      updatedLines: data?.[0]?.updated_lines || selectedLineIds.length,
    });

    const nextBuyerLine = getNextPackableLine(currentBuyerKey);
    if (nextBuyerLine) {
      selectOrderLine(nextBuyerLine.id);
      return;
    }
    clearSelection();
  } catch (error) {
    console.error(`Worker order ${isRefund ? "refund" : "cancellation"} closeout failed:`, error);
    const done = new Set(completedLineIds);
    if (done.size) {
      state.workerCancelCandidates = state.workerCancelCandidates.filter((line) => !done.has(line.id));
      done.forEach((id) => {
        state.workerCancelLineIds.delete(id);
        state.stagedFulfillments.delete(id);
        const line = state.orders.find((entry) => entry.id === id);
        if (line) line.line_status = "cancelled";
      });
      renderOrders();
      renderAdminOrderActions();
    }
    const detail = error.message || `Could not mark this order ${isRefund ? "refunded" : "canceled"}.`;
    if (errorEl) errorEl.textContent = done.size
      ? `${done.size} of ${selectedLineIds.length} selected line(s) are canceled. ${selectedLineIds.length - done.size} remain to verify or cancel; only those remain selected. ${detail}`
      : detail;
  } finally {
    state.busy = false;
    $("worker-cancel-order-password").value = "";
    $("worker-cancel-order-list")?.removeAttribute("aria-busy");
    renderWorkerCancelOrderList();
  }
}

function getAdminCloseoutActionCopy(action) {
  if (action === "cancelled") {
    return {
      title: "Close selected pending orders",
      subtitle: "These lines will be removed from the pending queue as canceled. No stock will be removed.",
      notePlaceholder: "Example: Buyer canceled on eBay / order refunded.",
      button: "Sign and Close Selected",
    };
  }

  return {
    title: "Confirm packed without stock removal",
    subtitle: "Use this only when the order was shipped but the sold item was not represented in inventory.",
    notePlaceholder: "Example: Item sold and shipped outside inventory records.",
    button: "Sign and Confirm Packed",
  };
}

function renderAdminCloseoutList(lines, options = {}) {
  const list = $("admin-order-closeout-list");
  if (!list) return;
  list.replaceChildren();

  const limit = Number(options.limit || lines.length);
  const visibleLines = lines.slice(0, limit);
  const orderCount = getUniqueOrderNumbersForLines(lines).length;
  if (options.bulk) {
    const summary = document.createElement("article");
    summary.className = "admin-closeout-bulk-summary";
    summary.innerHTML = `
      <strong>${lines.length.toLocaleString()} pending line${lines.length === 1 ? "" : "s"}</strong>
      <span>${orderCount.toLocaleString()} distinct eBay order${orderCount === 1 ? "" : "s"} will be closed with the same note.</span>
    `;
    list.appendChild(summary);
  }

  visibleLines.forEach((line) => {
    const order = line.order || {};
    const card = document.createElement("article");
    card.className = "bundle-review-item";
    card.innerHTML = `
      <div class="bundle-review-thumb"><span>eBay</span></div>
      <div class="bundle-review-copy">
        <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
        <span>${escapeHtml(order.order_number || "No order number")} - ${escapeHtml(order.buyer_username || "No buyer")}</span>
        <small>Qty ${Number(getRemainingLineQuantity(line) || line.quantity || 1).toLocaleString()} - ${escapeHtml(line.line_status || "pending")}</small>
      </div>
    `;
    list.appendChild(card);
  });

  const hiddenCount = lines.length - visibleLines.length;
  if (hiddenCount > 0) {
    const more = document.createElement("div");
    more.className = "admin-closeout-more";
    more.textContent = `And ${hiddenCount.toLocaleString()} more pending line${hiddenCount === 1 ? "" : "s"}.`;
    list.appendChild(more);
  }
}

function openAdminOrderCloseoutModal(action) {
  if (!isAdminUser()) return;
  state.adminCloseoutScope = "selected";
  const lines = getAdminCloseoutLinesForActiveScope();
  if (!lines.length) {
    setImportStatus("Select at least one pending order line first.", "error");
    state.adminCloseoutScope = "selected";
    return;
  }

  state.adminCloseoutAction = action;
  const copy = getAdminCloseoutActionCopy(action);
  $("admin-order-closeout-title").textContent = copy.title;
  $("admin-order-closeout-subtitle").textContent = `${copy.subtitle} ${lines.length.toLocaleString()} line(s) will be affected.`;
  $("admin-order-closeout-note").value = "";
  $("admin-order-closeout-note").placeholder = copy.notePlaceholder;
  $("admin-order-closeout-password").value = "";
  $("admin-order-closeout-error").textContent = "";
  $("confirm-admin-order-closeout").textContent = copy.button;
  renderAdminCloseoutList(lines, { bulk: false, limit: lines.length });
  openModal("admin-order-closeout-modal");
  window.PendingOrderChats?.review($("admin-chat-review"), lines);
  setTimeout(() => $("admin-order-closeout-note")?.focus(), 80);
}

async function verifyCurrentUserPassword(password) {
  if (!state.user?.email || !password) return false;
  const { error } = await supabase.auth.signInWithPassword({
    email: state.user.email,
    password,
  });
  return !error;
}

async function confirmAdminOrderCloseout() {
  if (!isAdminUser() || state.busy) return;
  const lines = getAdminCloseoutLinesForActiveScope();
  const note = String($("admin-order-closeout-note")?.value || "").trim();
  const password = String($("admin-order-closeout-password")?.value || "").trim();
  const errorEl = $("admin-order-closeout-error");
  const action = state.adminCloseoutAction || "cancelled";

  if (!lines.length) {
    if (errorEl) errorEl.textContent = "Select at least one pending order line.";
    return;
  }
  if (!note) {
    if (errorEl) errorEl.textContent = "A note is required.";
    $("admin-order-closeout-note")?.focus();
    return;
  }
  if (!password) {
    if (errorEl) errorEl.textContent = "Password is required.";
    $("admin-order-closeout-password")?.focus();
    return;
  }

  try {
    state.busy = true;
    if (errorEl) errorEl.textContent = "";
    $("confirm-admin-order-closeout").disabled = true;
    const closedOrderNumbers = [...new Set(lines
      .map((line) => line.order?.order_number)
      .map(normalizeEbayOrderNumber)
      .filter(Boolean))];

    const valid = await verifyCurrentUserPassword(password);
    if (!valid) throw new Error("Incorrect password. Please try again.");

    if (action === "fulfilled_no_inventory") {
      if (lines.some(line => state.stagedFulfillments.get(line.id)?.pieces)) throw new Error("Use Confirm Packed Bundle for lines with scanned pieces.");
      await window.OGBuyerPromiseCheckout?.assertReady(lines);
      await window.OGPendingWork?.assertReady(lines);
      await window.ShippingLabelScan.ensure({db: supabase, platform: "ebay", lineIds: lines.map(line => line.id)});
    }
    const { data, error } = await supabase.rpc("admin_close_ebay_order_lines", {
      _order_line_ids: lines.map((line) => line.id),
      _action: action,
      _notes: note,
      _signed_by_email: state.user.email,
    });
    if (error) throw error;

    closeAdminOrderCloseoutModal({ suppressMobileReturn: true });
    if (action === "fulfilled_no_inventory") void window.OGExtraShipments?.completed(lines.map(line => line.id));
    clearAdminOrderSelection();
    const updatedLines = data?.[0]?.updated_lines || lines.length;
    setImportStatus(
      `Closed ${updatedLines.toLocaleString()} selected order line(s).`,
      "success"
    );
    await loadOrders();
    postEbayPendingQueueChanged({
      action: `admin_${action}`,
      orderNumbers: closedOrderNumbers,
      lineCount: lines.length,
      updatedLines,
    });
  } catch (error) {
    console.error("Admin order closeout failed:", error);
    if (errorEl) errorEl.textContent = error.message || "Could not close selected orders.";
  } finally {
    state.busy = false;
    const confirmButton = $("confirm-admin-order-closeout");
    if (confirmButton) confirmButton.disabled = false;
  }
}

async function renderBundleReviewList(staged) {
  const list = $("bundle-review-list");
  if (!list) return;

  list.replaceChildren();
  staged.flatMap(entry => entry.pieces
    ? entry.pieces.map(piece => ({...entry, ...piece}))
    : [entry]).forEach((entry) => {
    const card = document.createElement("article");
    card.className = `bundle-review-item ${entry.mode === "without_inventory" ? "is-without-inventory" : ""}`;
    card.innerHTML = `
      ${entry.mode === "without_inventory" ? "" : '<div class="bundle-review-thumb"><span>No photo</span></div>'}
      <div class="bundle-review-copy">
        ${entry.pieces ? `<small>${escapeHtml(entry.line.order?.order_number || "")} · ${escapeHtml(entry.line.item_title || "eBay line")}</small>` : ""}
        <strong>${escapeHtml(entry.item.title || entry.line.item_title || "Untitled item")}</strong>
        <b>${entry.mode === "without_inventory" ? escapeHtml(window.PendingInventory?.summary(entry.line.id) || "Without inventory — no stock removed") : "Inventory — remove scanned stock"}</b>
        <span>${escapeHtml(entry.item.barcode || entry.line.custom_label || entry.line.item_number || "No barcode")}</span>
        <small>${entry.mode === "without_inventory" ? "" : `${escapeHtml(entry.row.locationLabel)} — `}Qty ${Number(entry.qty || 1).toLocaleString()}</small>
      </div>
    `;
    list.appendChild(card);

    resolvePhotoUrl(firstItemPhoto(entry.item)).then((url) => {
      if (!url || !card.isConnected) return;
      const thumb = card.querySelector(".bundle-review-thumb");
      if (thumb) {
        thumb.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(entry.item.title || "Packed item")}" />`;
      }
    });
  });
}

function getActiveLiveLotReservedItems() {
  if (!state.selectedLiveLot) return [];
  return getPackableLiveLotItems();
}

async function renderLiveLotBundleReviewList(items) {
  const list = $("bundle-review-list");
  if (!list) return;
  list.replaceChildren();

  items.forEach((entry) => {
    const item = entry.item || {};
    const loc = entry.source_location || {};
    const sourceKind = getSourceKindLabel(loc);
    const card = document.createElement("article");
    card.className = "bundle-review-item";
    card.innerHTML = `
      <div class="bundle-review-thumb"><span>No photo</span></div>
      <div class="bundle-review-copy">
        <strong>${escapeHtml(item.title || "Untitled live-sale item")}</strong>
        <span>${escapeHtml(item.barcode || "-")} - Qty ${Number(entry.quantity || 1).toLocaleString()}</span>
        <small><b class="source-kind-badge ${getSourceKindClass(loc)}">${escapeHtml(sourceKind)}</b> ${escapeHtml(loc.location_name || "Unknown source")} ${loc.location_code ? `- ${escapeHtml(loc.location_code)}` : ""} - live minute ${escapeHtml(formatElapsed(entry.show_elapsed_seconds))}</small>
      </div>
    `;
    list.appendChild(card);

    resolvePhotoUrl(firstItemPhoto(item)).then((url) => {
      if (!url || !card.isConnected) return;
      const thumb = card.querySelector(".bundle-review-thumb");
      if (thumb) {
        thumb.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(item.title || "Packed live-sale item")}" />`;
      }
    });
  });
}

function openBundleReviewModal() {
  if (state.busy || !checkPieces()) return;
  const staged = getActiveStagedFulfillments();
  const liveItems = getActiveLiveLotReservedItems();
  if (!staged.length && !liveItems.length) {
    setStatus("Stage at least one packed item first.", "error");
    return;
  }

  const buyer = state.selectedLine ? getBuyerLabel(state.selectedLine) : "selected buyer";
  if (liveItems.length && !staged.length) {
    const totalQty = liveItems.reduce((sum, entry) => sum + Number(entry.quantity || 0), 0);
    $("bundle-review-subtitle").textContent = `${buyer} - live-sale bag ${state.selectedLiveLot.lot_code}, auction ${state.selectedLiveLot.auction_number}. ${liveItems.length} item type(s), ${totalQty} unit(s).`;
    renderLiveLotBundleReviewList(liveItems);
  } else {
    const totalQty = staged.reduce((sum, entry) => sum + Number(entry.qty || 0), 0);
    const inventoryQty = staged.reduce((sum, entry) => {
      const saved = window.PendingInventory?.active(entry.line.id);
      return sum + (saved?.kind === 'bag' ? saved.remaining_quantity : entry.mode !== 'without_inventory' ? pieceCount(entry) : Math.min(entry.qty, saved?.remaining_quantity || 0));
    }, 0);
    const noStockQty = staged.reduce((n, entry) => {
      const saved = window.PendingInventory?.active(entry.line.id);
      return n + (entry.mode !== "without_inventory" || saved?.kind === "bag" ? 0 : Math.max(0, entry.qty - (saved?.remaining_quantity || 0)));
    }, 0);
    $("bundle-review-subtitle").textContent = staged.some(entry => entry.pieces) || inventoryQty > totalQty
      ? `${buyer} · ${staged.length} eBay line${staged.length === 1 ? "" : "s"} · ${inventoryQty} inventory piece${inventoryQty === 1 ? "" : "s"} to deduct${noStockQty ? ` · ${noStockQty} without inventory` : ""}. Review before confirming.`
      : `${buyer} — ${totalQty} units: ${inventoryQty} from inventory, ${noStockQty} without inventory. Review each line before confirming.`;
    renderBundleReviewList(staged);
  }
  openModal("bundle-review-modal");
  window.PendingOrderChats?.review($("bundle-chat-review"), staged.length ? staged.map(entry => entry.line) : getBuyerLines());
  watchCompletionPhotos("bundle");
  watchOrderShippingLabels("bundle");
  setTimeout(() => $("confirm-bundle-review")?.focus(), 80);
}

function getPendingCheckoutRequestId(payload) {
  const key = JSON.stringify(payload);
  const storageKey = `pending-checkout-requests:${state.user?.id || ""}`;
  if (!state.checkoutRequests.size) {
    try { state.checkoutRequests = new Map(JSON.parse(sessionStorage.getItem(storageKey) || "[]")); } catch (_) { /* Storage may be unavailable. */ }
  }
  if (!state.checkoutRequests.has(key)) state.checkoutRequests.set(key, crypto.randomUUID());
  const requestId = state.checkoutRequests.get(key);
  while (state.checkoutRequests.size > 20) state.checkoutRequests.delete(state.checkoutRequests.keys().next().value);
  try { sessionStorage.setItem(storageKey, JSON.stringify([...state.checkoutRequests])); } catch (_) { /* Expected quantities still guard stale retries. */ }
  return requestId;
}

function forgetPendingCheckoutRequest(payload) {
  state.checkoutRequests.delete(JSON.stringify(payload));
  try {
    sessionStorage.setItem(`pending-checkout-requests:${state.user?.id || ""}`, JSON.stringify([...state.checkoutRequests]));
  } catch (_) { /* Stale order quantities still guard a lost storage update. */ }
}

async function fulfillSelectedOrder({ skipReview = false } = {}) {
  if (state.busy || !requireCheckoutStore()) return;
  if (!checkPieces()) return;
  if (orderShippingLabelController?.hasPending) {
    openModal("order-shipping-labels-modal");
    return;
  }
  if (completionPhotoController?.hasPending) {
    openModal("completion-photos-modal");
    return;
  }
  let committed = false;
  clearQuantityAutoStage();
  const notes = String($("fulfill-notes")?.value || "").trim();
  const staged = getActiveStagedFulfillments();
  const liveItems = getActiveLiveLotReservedItems();

  if (!staged.length && !liveItems.length) return setStatus("Stage at least one packed item first.", "error");
  if (!skipReview) {
    openBundleReviewModal();
    return;
  }

  state.busy = true;
  stopCompletionPhotoWatch("bundle");
  stopOrderShippingLabelWatch("bundle");
  closeModal("bundle-review-modal");
  $("fulfill-order").disabled = true;
  $("stage-current-line").disabled = true;
  setStatus(liveItems.length && !staged.length
    ? `Confirming live-sale bag and removing ${liveItems.length} reserved item type(s)...`
    : `Confirming ${staged.length} packed line(s)...`);

  try {
    const completedLineIds = [...new Set((liveItems.length && !staged.length
      ? [state.selectedLine?.id]
      : staged.map((entry) => entry.line?.id))
      .filter(Boolean))];
    const completedOrderIds = [...new Set((liveItems.length && !staged.length
      ? [state.selectedLine?.order_id]
      : staged.map((entry) => entry.line?.order_id))
      .filter(Boolean))];
    const blocked = (staged.length ? staged.map(entry => entry.line) : [state.selectedLine]).find(getLineFulfillmentBlock);
    if (blocked) throw new Error(getLineFulfillmentBlock(blocked));
    await window.OGBuyerPromiseCheckout?.assertReady(staged.length ? staged.map(entry => entry.line) : [state.selectedLine]);
    await window.OGPendingWork?.assertReady(staged.length ? staged.map(entry => entry.line) : [state.selectedLine]);
    await window.ShippingLabelScan.ensure({db: supabase, platform: "ebay", lineIds: completedLineIds});
    const changedItemIds = [];
    if (liveItems.length && !staged.length) {
      if (!state.selectedLine) throw new Error("Select the eBay order line before confirming the live-sale bag.");
      const { error } = await supabase.rpc("fulfill_ebay_order_line_with_live_lot_for_store", {
        _order_line_id: state.selectedLine.id,
        _lot_id: state.selectedLiveLot.id,
        _notes: notes || null,
        _signed_by_email: state.user.email,
        _checkout_store_id: state.checkoutStoreId,
      });
      if (error) throw error;
      liveItems.forEach((entry) => {
        if (entry.item_id) changedItemIds.push(entry.item_id);
      });
      clearLiveLotSelection({ render: true });
    } else {
      const payload = {
        _checkout_store_id: state.checkoutStoreId,
        _notes: notes || null,
        _seller_employee_id: getSelectedPackingSellerId() || null,
        _lines: staged.map(entry => ({
          mode: entry.mode || "inventory",
          order_line_id: entry.line.id,
          ...(entry.pieces ? {pieces: entry.pieces.map(p => ({
            item_id: p.item.id, stock_location_row_id: p.row.id, quantity: p.qty,
            location_id: p.row.location_id, batch_id: p.row.batch_id || null,
          }))} : {
            item_id: entry.mode === "without_inventory" ? null : entry.item.id,
            stock_location_row_id: entry.mode === "without_inventory" ? null : entry.row.id,
          }),
          quantity: entry.qty,
          expected_fulfilled_quantity: entry.expectedFulfilledQuantity ?? Number(entry.line.fulfilled_quantity || 0),
          sold_price: entry.soldPrice ?? null,
        })).sort((a, b) => a.order_line_id.localeCompare(b.order_line_id)),
      };
      const requestId = getPendingCheckoutRequestId(payload);
      const rpc = staged.some(entry => entry.pieces) ? "fulfill_pending_checkout_pieces" : "fulfill_pending_checkout_bundle";
      const { error } = await supabase.rpc(rpc, { ...payload, _request_id: requestId });
      if (error) throw error;
      forgetPendingCheckoutRequest(payload);
    }

    // The server has committed. Clear staging before any optional refresh can fail.
    committed = true;
    void window.OGExtraShipments?.completed(completedLineIds);
    state.pieceLineId = "";
    state.ebayLabelReturnContext = null;
    state.stagedFulfillments.clear();
    invalidateInventoryLookup();
    state.selectedItem = null;
    state.selectedStockRow = null;
    state.stockRows = [];
    if (liveItems.length && !staged.length) await bumpInventoryVersion([...new Set(changedItemIds)]);

    state.stagedFulfillments.clear();
    setStatus("Checkout saved. Completed orders move to Packaging for the final check and dispatch.", "info");
    await loadOrders();
    // Completing an order should not activate the extension's eBay awaiting-shipment tab.
    const nextBuyerLine = getNextPackableLine(state.activeBuyerKey);
    if (nextBuyerLine) {
      selectOrderLine(nextBuyerLine.id, { allowBusy: true });
      setStatus("Bundle partially done. Next pending item for this buyer is ready.");
      return;
    }

    clearEbayLaunchFilter();
    clearSelection();
  } catch (error) {
    console.error("Pending order fulfillment failed:", error);
    setStatus(committed
      ? "Checkout was saved. Refresh the queue to see the updated orders."
      : `${error.message || "Could not confirm checkout."} Retry the same bundle safely or refresh to review current quantities.`, "error");
  } finally {
    state.busy = false;
    updateCheckoutStoreGate();
  }
}

// Compatibility for older callers: shipping tasks finish only after Packaging dispatch.
async function completeFulfilledShippingTasksForLines() { return 0; }

function clearSelection() {
  window.OGPendingBatches?.release();
  state.pieceLineId = "";
  invalidateInventoryLookup();
  clearItemSearchTimer();
  clearLocationSearchTimer();
  clearQuantityAutoStage();
  state.selectedLine = null;
  state.selectedItem = null;
  state.selectedStockRow = null;
  state.stockRows = [];
  state.activeBuyerKey = "";
  state.stagedFulfillments.clear();
  state.workerNoInventoryGps = null;
  state.workerNoInventoryCandidates = [];
  state.workerNoInventoryLineIds.clear();
  state.workerNoInventoryVerifiedOnly = false;
  state.noInventoryEvidencePhotos = [];
  state.noInventoryEvidencePhotoUploadKeys.clear();
  renderEbayLabelPanel();
  clearLiveLotSelection({ render: true });
  closeModal("item-confirm-modal");
  closeModal("bundle-review-modal");
  closeModal("worker-no-inventory-modal");
  closeModal("worker-cancel-order-modal");
  closeModal("order-task-modal");
  closeOrderTaskDetailsModal();
  closeManualVideoReceiptModal();
  closeModal("admin-order-closeout-modal");
  document.body.classList.remove("pending-order-detail-open");
  document.body.classList.remove("pending-mobile-sheet-open");
  $("selected-order-empty")?.classList.remove("hidden");
  $("fulfillment-workflow")?.classList.add("hidden");
  renderOrders();
  renderSummaryStrip();
}

function base64ToBlob(base64, mimeType = "application/pdf") {
  const binary = atob(String(base64 || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType || "application/pdf" });
}

function base64ToText(base64) {
  const binary = atob(String(base64 || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function safeStorageSegment(value, fallback = "value") {
  const cleaned = String(value || "")
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
  return cleaned || fallback;
}

function setEbayLabelTransferStatus(message = "", type = "info") {
  const text = message || "Upload a PDF, take a label photo, or send a label from eBay.";
  const modalSummary = $("worker-no-inventory-label-summary");
  const pageSummary = $("ebay-label-summary");
  const modalError = $("worker-no-inventory-error");
  if (modalSummary) modalSummary.textContent = text;
  if (pageSummary) pageSummary.textContent = text;
  modalError?.classList.toggle("is-error", type === "error");
  if (modalError) {
    modalError.textContent = type === "error" ? text : "";
  }
  setStatus(text, type);
}

function postEbayLabelTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_LABEL_TRANSFER_STATUS",
    payload,
  }, window.location.origin);
}

function setEbayReportTransferStatus(message = "", type = "info") {
  const text = message || "Waiting for an eBay orders report.";
  setImportStatus(text, type);
  setStatus(text, type);
}

function postEbayReportTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_AWAITING_REPORT_TRANSFER_STATUS",
    payload,
  }, window.location.origin);
}

function setVideoReceiptPhotoTransferStatus(message = "", type = "info") {
  const text = message || "Waiting for a video receipt photo.";
  setStatus(text, type);
}

function postVideoReceiptPhotoTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_VIDEO_RECEIPT_PHOTO_TRANSFER_STATUS",
    payload,
  }, window.location.origin);
}

function setEbayCancelProofTransferStatus(message = "", type = "info") {
  const text = message || "Waiting for eBay cancellation proof.";
  setWorkerCancelPhotoStatus(text, type);
  setStatus(text, type);
}

function postEbayCancelProofTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_CANCEL_PROOF_TRANSFER_STATUS",
    payload,
  }, window.location.origin);
}

function setEbayCancellationTransferStatus(message = "", type = "info") {
  const text = message || "Waiting for eBay cancellation page import.";
  setImportStatus(text, type);
  setStatus(text, type);
}

function postEbayCancellationTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_CANCELLATION_PAGE_TRANSFER_STATUS",
    payload,
  }, window.location.origin);
}

function postEbayPendingQueueChanged(payload = {}) {
  const orderNumbers = [...new Set((payload.orderNumbers || [])
    .map(normalizeEbayOrderNumber)
    .filter(Boolean))];
  window.postMessage({
    // Older extensions interpret QUEUE_CHANGED as a request to leave Invsto.
    type: ["worker_cancelled_order", "worker_refunded_order", "admin_cancelled", "admin_refunded"].includes(payload.action)
      ? "OG_EBAY_PENDING_QUEUE_UPDATED" : "OG_EBAY_PENDING_QUEUE_CHANGED",
    payload: {
      source: "og-pending-orders",
      pageUrl: window.location.href,
      changedAt: new Date().toISOString(),
      ...payload,
      orderNumbers,
    },
  }, window.location.origin);
}

function queueEbayTransfer(queueName, payload) {
  const queue = state[queueName];
  if (!Array.isArray(queue)) return;
  const transferId = payload?.transferId || "";
  if (transferId && queue.some((entry) => entry?.transferId === transferId)) return;
  queue.push(payload);
}

function drainQueuedEbayTransfers(queueName, handler) {
  const queue = state[queueName];
  if (!Array.isArray(queue) || !queue.length) return;
  const queued = [...queue];
  state[queueName] = [];
  queued.forEach((payload) => handler(payload));
}

function markEbayTransferReceiverReady() {
  state.ebayTransferReceiverReady = true;
  drainQueuedEbayTransfers("queuedEbayLabelTransfers", handleEbayLabelTransfer);
  drainQueuedEbayTransfers("queuedEbayReportTransfers", handleEbayAwaitingReportTransfer);
  drainQueuedEbayTransfers("queuedVideoReceiptPhotoTransfers", handleVideoReceiptPhotoTransfer);
  drainQueuedEbayTransfers("queuedEbayCancelProofTransfers", handleEbayCancelProofTransfer);
  drainQueuedEbayTransfers("queuedEbayCancellationTransfers", handleEbayCancellationPageTransfer);
}

function postEbayLabelExitReturnToQueue(reason = "pending-label-session-exit") {
  const context = state.ebayLabelReturnContext;
  if (!context) return false;
  const orderNumbers = [...new Set([
    context.orderNumber,
    ...(Array.isArray(context.orderNumbers) ? context.orderNumbers : []),
  ].map(normalizeEbayOrderNumber).filter(Boolean))];
  if (context.transferId) {
    postEbayLabelTransferStatus({
      transferId: context.transferId,
      ok: true,
      canceled: true,
      returnToAwaiting: true,
      reason,
      orderNumber: orderNumbers[0] || "",
      orderNumbers,
      message: "OG label session was closed. Returning to eBay awaiting shipments.",
    });
  } else {
    postEbayPendingQueueChanged({
      action: reason,
      orderNumbers,
    });
  }
  state.ebayLabelReturnContext = null;
  return true;
}

function createLabelRouteError(route, message) {
  const error = new Error(message);
  error.route = route;
  return error;
}

function isWorkerNoInventoryModalOpen() {
  return !$("worker-no-inventory-modal")?.classList.contains("hidden");
}

function getMatchingOrderLines(orderNumber) {
  const normalized = normalizeEbayOrderNumber(orderNumber);
  if (!normalized) return [];
  return state.orders.filter((line) => normalizeEbayOrderNumber(getOrderFromLine(line).order_number) === normalized);
}

function mergePendingOrderLinesIntoState(lines = []) {
  const normalizedLines = lines.map(normalizeLine).filter(line => !isUnpaidOrderLine(line));
  if (!normalizedLines.length) return [];
  const byId = new Map(state.orders.map((line) => [line.id, line]));
  normalizedLines.forEach((line) => {
    if (line?.id) byId.set(line.id, line);
  });
  state.orders = [...byId.values()];
  return normalizedLines;
}

async function loadPendingOrderLinesForExtensionMatch(options = {}) {
  const orderNumbers = [...new Set((options.orderNumbers || [])
    .map(normalizeEbayOrderNumber)
    .filter(Boolean))];
  const itemNumber = String(options.itemNumber || options.itemId || "").trim();
  const transactionId = String(options.transactionId || options.txnId || "").trim();
  const buyerUsernames = [...new Set((options.buyerUsernames || []).map(String).filter(Boolean))];
  if (!orderNumbers.length && !buyerUsernames.length && !itemNumber && !transactionId) return [];

  const rows = [];
  const values = orderNumbers.length ? orderNumbers : buyerUsernames;
  // Resolve order IDs in the database first, without a nested REST filter that
  // scans unrelated pending lines. Publish nothing until every page succeeds.
  for (let index = 0; index < Math.max(values.length, 1); index += 50) {
    const chunk = values.slice(index, index + 50);
    for (let from = 0; ; from += ORDER_QUEUE_PAGE_SIZE) {
      const { data, error } = await supabase.rpc("list_pending_ebay_order_matches", {
        _order_numbers: orderNumbers.length ? chunk : [],
        _buyer_usernames: orderNumbers.length ? [] : chunk,
        _item_number: itemNumber || null,
        _transaction_id: transactionId || null,
        _include_admin_fields: isAdminUser(),
        _limit: ORDER_QUEUE_PAGE_SIZE,
        _offset: from,
      });
      if (error) throw new Error(`Could not load the complete pending order batch: ${error.message || "Database lookup failed."}`);
      rows.push(...(data || []));
      if (!data || data.length < ORDER_QUEUE_PAGE_SIZE) break;
    }
  }

  const merged = mergePendingOrderLinesIntoState(rows);
  if (merged.length && !options.deferRender) {
    applyOrderFilters();
    hydratePendingOrderExtrasInBackground(state.orders);
  }
  return merged;
}

async function ensureExtensionOrderLinesLoaded(options = {}) {
  const orderNumbers = [...new Set((options.orderNumbers || [])
    .map(normalizeEbayOrderNumber)
    .filter(Boolean))];
  const itemNumber = String(options.itemNumber || options.itemId || "").trim();
  const transactionId = String(options.transactionId || options.txnId || "").trim();
  let matches = state.orders.filter((line) => {
    const order = getOrderFromLine(line);
    if (orderNumbers.length && !orderNumbers.includes(normalizeEbayOrderNumber(order.order_number))) return false;
    if (itemNumber && String(line.item_number || "").trim() !== itemNumber) return false;
    if (transactionId && String(line.transaction_id || "").trim() !== transactionId) return false;
    return orderNumbers.length || itemNumber || transactionId;
  });
  const foundOrderNumbers = new Set(matches.map((line) => normalizeEbayOrderNumber(getOrderFromLine(line).order_number)).filter(Boolean));
  const missingOrderNumbers = orderNumbers.filter((orderNumber) => !foundOrderNumbers.has(orderNumber));
  if (options.refresh || missingOrderNumbers.length || (!matches.length && (itemNumber || transactionId))) {
    const loaded = await loadPendingOrderLinesForExtensionMatch({
      orderNumbers: options.refresh ? orderNumbers : missingOrderNumbers.length ? missingOrderNumbers : orderNumbers,
      itemNumber,
      transactionId,
      deferRender: options.deferRender,
    });
    if (options.refresh) return loaded;
    matches = state.orders.filter((line) => {
      const order = getOrderFromLine(line);
      if (orderNumbers.length && !orderNumbers.includes(normalizeEbayOrderNumber(order.order_number))) return false;
      if (itemNumber && String(line.item_number || "").trim() !== itemNumber) return false;
      if (transactionId && String(line.transaction_id || "").trim() !== transactionId) return false;
      return orderNumbers.length || itemNumber || transactionId;
    });
  }
  return matches;
}

async function getPendingLabelOrderBatch(matchingLines, options = {}) {
  // The label's confirmed order numbers are the shipping scope. Same buyer is
  // not evidence that another order is in this package.
  return matchingLines.filter(isOpenOrderLine);
}

async function openPendingNoInventorySessionForLabel(orderNumbers, options = {}) {
  const numbers = (Array.isArray(orderNumbers) ? orderNumbers : [orderNumbers]).map(normalizeEbayOrderNumber).filter(Boolean);
  const batchLines = (options.batchLines || await getPendingLabelOrderBatch(
    await ensureExtensionOrderLinesLoaded({ orderNumbers: numbers, refresh: true })
  )).filter(line => numbers.includes(normalizeEbayOrderNumber(getOrderFromLine(line).order_number)));
  const candidates = batchLines.filter(isNoInventoryCompletionLine);
  const openMatch = candidates.find((line) => line.id === state.selectedLine?.id) || candidates[0];
  if (!openMatch) return false;

  state.orderDueFilter = "all";
  clearOrderCreatedDateFilter({ apply: false });
  state.ebayLaunchOrderNumbers = new Set(getUniqueOrderNumbersForLines(batchLines));
  state.ebayLaunchBuyerKeys = new Set(batchLines.map(getBuyerKey).filter(Boolean));
  state.ebayLaunchAllOrderNumbers = new Set(state.ebayLaunchOrderNumbers);
  state.ebayLaunchSelectedCount = state.ebayLaunchTotalCount = candidates.length;
  state.adminSelectedLineIds = new Set(candidates.map((line) => line.id));
  clearLiveLotSelection({ render: false });
  applyOrderFilters();

  if (state.selectedLine?.id !== openMatch.id) {
    selectOrderLine(openMatch.id);
  } else {
    state.selectedLine = openMatch;
    renderSelectedOrder();
  }

  if (!isWorkerNoInventoryModalOpen()) {
    const lineIds = candidates.map((line) => line.id);
    await openWorkerNoInventoryModal({ autoRequestPhoto: true, lineIds, batchCandidateIds: lineIds });
  } else {
    // Only the orders on this label may enter the completion selection.
    state.workerNoInventoryCandidates = candidates;
    setWorkerNoInventoryVerificationScope(candidates);
    setAllWorkerNoInventoryLines(true);
    renderEbayLabelPanel();
  }
  return true;
}

async function loadEbayOrderForLabel(orderNumber) {
  const { data, error } = await supabase
    .from("ebay_orders")
    .select(`
      id,
      order_number,
      buyer_username,
      buyer_name,
      status,
      label_status,
      label_storage_bucket,
      label_file_path,
      label_uploaded_at,
      label_metadata
    `)
    .eq("order_number", orderNumber)
    .maybeSingle();

  if (error) throw new Error(error.message || `Could not look up eBay order ${orderNumber}.`);
  return data || null;
}

async function loadEbayOrdersForLabels(orderNumbers = []) {
  const unique = [...new Set(orderNumbers.map(normalizeEbayOrderNumber).filter(Boolean))];
  if (!unique.length) return [];

  const { data, error } = await supabase
    .from("ebay_orders")
    .select(`
      id,
      order_number,
      buyer_username,
      buyer_name,
      status,
      label_status,
      label_storage_bucket,
      label_file_path,
      label_uploaded_at,
      label_metadata
    `)
    .in("order_number", unique);

  if (error) throw new Error(error.message || "Could not look up the eBay orders for this label.");
  return data || [];
}

async function hydrateSelectedOrderDetails(lineId) {
  const line = state.orders.find((entry) => entry.id === lineId);
  if (!line?.order?.id || line.orderDetailsHydrated) return;
  if (line.raw_payload && line.order?.label_metadata && line.order?.raw_payload) {
    line.orderDetailsHydrated = true;
    return;
  }

  const [orderResult, lineResult] = await Promise.all([
    supabase
      .from("ebay_orders")
      .select(`
        id,
        raw_payload,
        label_status,
        label_storage_bucket,
        label_file_path,
        label_uploaded_at,
        label_metadata
      `)
      .eq("id", line.order.id)
      .maybeSingle(),
    supabase
      .from("ebay_order_lines")
      .select("id, raw_payload")
      .eq("id", line.id)
      .maybeSingle(),
  ]);

  if (orderResult.error) throw orderResult.error;
  if (lineResult.error) throw lineResult.error;
  if (state.selectedLine?.id !== lineId) return;

  if (lineResult.data?.raw_payload) {
    line.raw_payload = lineResult.data.raw_payload;
  }
  if (orderResult.data) {
    line.order = {
      ...line.order,
      ...orderResult.data,
    };
  }
  line.orderDetailsHydrated = true;
  const normalized = normalizeLine(line);
  Object.assign(line, normalized);
  state.selectedLine = line;
  renderSelectedOrder();
  if (isWorkerNoInventoryModalOpen()) renderWorkerNoInventoryCustomerIdentity();
}

// eBay's confirmation page can omit tracking even when the downloaded label has it.
// Only copy a PDF number across orders explicitly sharing one buyer and one label.
async function getEbayPdfTrackingPatch(metadata, orders, readPdf) {
  const rows = Array.isArray(metadata.labelRows) ? metadata.labelRows : [];
  const row = rows[0];
  const explicit = normalizeLabelMetadata(metadata).trackingNumbers;
  if (rows.length > 1 || Number(metadata.labelCount) > 1 ||
      (explicit.length && (!row || getLabelTrackingDisplay(row)))) return null;
  const numbers = orders.map(order => order.order_number);
  const buyers = new Set(orders.map(order => String(order.buyer_username || "").trim().toLowerCase()));
  if (!numbers.length || (numbers.length > 1 && (buyers.size !== 1 || buyers.has("")))) return null;
  const shipments = new Set([
    metadata.shipmentId, row?.shipmentId, ...(metadata.shipmentIds || []), ...(row?.shipmentIds || []),
  ].filter(Boolean));
  if (shipments.size > 1) return null;
  if (row) {
    const declared = new Set([row.orderNumber, row.orderId, ...(row.orderNumbers || []), ...(row.orderIds || [])]
      .map(normalizeEbayOrderNumber).filter(Boolean));
    if (declared.size !== numbers.length || numbers.some(number => !declared.has(number))) return null;
  }
  const pdf = await readPdf();
  if (!pdf || pdf.pageCount !== 1 || pdf.trackingNumbers.length !== 1) return null;
  const [trackingNumber] = pdf.trackingNumbers;
  if (explicit.some(value => value !== trackingNumber)) return null;
  const fields = {
    trackingNumber, trackingNumbers: [trackingNumber],
    shippingBarcodeNumber: trackingNumber, shippingBarcodeNumbers: [trackingNumber],
    trackingSource: "label-pdf",
  };
  return {
    ...fields,
    ...(row ? { labelRows: [{ ...row, ...fields }] } : {}),
    barcodeValues: [...new Set([...(metadata.barcodeValues || []), ...pdf.barcodeValues])],
    lookupKeys: [...new Set([...(metadata.lookupKeys || []), trackingNumber, ...pdf.barcodeValues])],
  };
}

async function attachEbayLabelToOrder(transferPayload) {
  const metadata = transferPayload?.metadata || {};
  const label = transferPayload?.label || {};
  const metadataOrderNumbers = [...new Set([
    ...(Array.isArray(metadata.orderIds) ? metadata.orderIds : []),
    ...(Array.isArray(metadata.orderNumbers) ? metadata.orderNumbers : []),
  ].map(normalizeEbayOrderNumber).filter(Boolean))];
  const selectedOrderNumber = normalizeEbayOrderNumber(state.selectedLine?.order?.order_number);
  const metadataOrderNumber = normalizeEbayOrderNumber(metadata.orderId);
  let targetOrderNumbers = metadataOrderNumber ? [metadataOrderNumber] : [];
  if (metadata.source === "ebay-bulk-label-confirmation") {
    targetOrderNumbers = [...targetOrderNumbers, ...metadataOrderNumbers];
  }
  targetOrderNumbers = [...new Set(targetOrderNumbers.map(normalizeEbayOrderNumber).filter(Boolean))];
  if (!targetOrderNumbers.length) throw new Error("The label transfer did not include a usable eBay order number.");
  if (!label.base64) throw new Error("The extension did not send a readable PDF payload.");

  if (selectedOrderNumber && !targetOrderNumbers.includes(selectedOrderNumber)) {
    throw new Error(`This eBay label is for ${targetOrderNumbers.join(", ")}, but the open OG session is ${selectedOrderNumber}. Open the matching OG order/session before sending this label.`);
  }

  const blob = base64ToBlob(label.base64, label.mimeType || "application/pdf");
  const [matchingLines, digest] = await Promise.all([
    ensureExtensionOrderLinesLoaded({ orderNumbers: targetOrderNumbers, refresh: true, deferRender: true }),
    (async () => {
      await window.shippingLabelPrint.assertComplete(blob);
      return crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    })(),
  ]);
  const foundNumbers = new Set(matchingLines.map(line => line.order?.order_number));
  const missingNumbers = targetOrderNumbers.filter(number => !foundNumbers.has(number));
  const directOrders = missingNumbers.length ? await loadEbayOrdersForLabels(missingNumbers) : [];
  const directOrderByNumber = new Map(directOrders.map((order) => [order.order_number, order]));
  matchingLines.forEach((line) => {
    if (line.order?.order_number && !directOrderByNumber.has(line.order.order_number)) {
      directOrderByNumber.set(line.order.order_number, line.order);
    }
  });

  const missingOrderNumbers = targetOrderNumbers.filter((orderNumber) => !directOrderByNumber.get(orderNumber)?.id);
  if (missingOrderNumbers.length) {
    throw new Error(`Order ${missingOrderNumbers.join(", ")} ${missingOrderNumbers.length === 1 ? "is" : "are"} not in OG yet. Import the latest eBay order report first, then open the matching order/session and send the label again.`);
  }
  if (!matchingLines.length) {
    throw createLabelRouteError("history", `Order ${targetOrderNumbers.join(", ")} ${targetOrderNumbers.length === 1 ? "is not" : "are not"} in the pending or cancellation queue. Opening order history to attach the label.`);
  }

  const closedOrderNumbers = targetOrderNumbers.filter((orderNumber) => {
    const lines = matchingLines.filter((line) => line.order?.order_number === orderNumber);
    return lines.length && !lines.some(isOpenOrderLine);
  });
  if (closedOrderNumbers.length) {
    throw createLabelRouteError("history", `Order ${closedOrderNumbers.join(", ")} ${closedOrderNumbers.length === 1 ? "is" : "are"} already closed in the pending queue. Opening order history to attach the label.`);
  }

  // All pages for the declared order numbers were loaded above. Never expand by buyer.
  const batchLines = await getPendingLabelOrderBatch(matchingLines, {deferRender: true});
  // Immutable paths preserve different PDFs even when eBay reuses the shipment ID.
  const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const destinationPath = [targetOrderNumbers.length > 1 ? "bulk-labels" : safeStorageSegment(targetOrderNumbers[0], "order"),
    `label-${hash}.pdf`].join("/");

  const targets = targetOrderNumbers.map(number => directOrderByNumber.get(number));
  let pdfRead;
  const readPdf = () => pdfRead ||= window.shippingLabelReader.read(blob).catch(() => null);
  const pdfPatch = await getEbayPdfTrackingPatch(metadata, targets, readPdf);

  const { error: uploadError } = await supabase.storage
    .from(EBAY_LABEL_BUCKET)
    .upload(destinationPath, blob, {
      contentType: "application/pdf",
      upsert: false,
    });
  // An identical PDF already stored at its content hash is safe to attach/retry.
  if (uploadError && String(uploadError.statusCode || uploadError.status) !== "409"
      && !/^(Duplicate|ResourceAlreadyExists)$/.test(uploadError.error || uploadError.code || "")) {
    throw new Error(uploadError.message || "Could not upload the eBay label PDF.");
  }

  const orderIds = [...new Set([
    ...matchingLines.map((line) => line.order_id).filter(Boolean),
    ...targetOrderNumbers.map((orderNumber) => directOrderByNumber.get(orderNumber)?.id).filter(Boolean),
  ].filter(Boolean))];
  const labelMetadata = {
    ...normalizeLabelMetadata({ ...metadata, ...pdfPatch }, { orderNumbers: targetOrderNumbers }),
    transferId: transferPayload.transferId || null,
    captureSource: label.source || null,
    labelUrl: label.url || null,
    mimeType: label.mimeType || "application/pdf",
    size: label.size || blob.size,
    capturedAt: label.capturedAt || metadata.capturedAt || new Date().toISOString(),
  };
  const now = new Date().toISOString();

  const { data: savedLabel, error: orderError } = await supabase.rpc("append_ebay_shipping_label", {
    _order_ids: orderIds,
    _shipment_id: metadata.shipmentId || null,
    _label_file_path: destinationPath,
    _label_metadata: labelMetadata,
  });
  if (orderError) throw new Error(`Could not save the shipping label to the order batch: ${orderError.message || "Database save failed."} You can send the label again safely.`);

  const savedOrders = new Map((savedLabel?.order_labels || []).map(order => [order.id, order]));
  // The append operation is idempotent. On a retry it returns the original
  // metadata, so repair a blank primary label only at the identical PDF hash.
  for (const order of savedOrders.values()) {
    if (order.label_file_path !== destinationPath || getLabelTrackingDisplay(order.label_metadata || {})) continue;
    const patch = await getEbayPdfTrackingPatch(order.label_metadata || {}, targets, readPdf);
    if (!patch) continue;
    const { data: changed, error } = await supabase.rpc("backfill_ebay_label_tracking_metadata", {
      _order_ids: [order.id], _label_file_path: destinationPath, _label_metadata_patch: patch,
    });
    if (error || changed !== 1) throw new Error("The PDF was saved but tracking could not be updated. Refresh and retry this label.");
    order.label_metadata = { ...order.label_metadata, ...patch };
  }
  state.orders.filter((line) => orderIds.includes(line.order_id)).forEach((line) => {
    const order = savedOrders.get(line.order_id);
    if (!order) return;
    for (const key of ["ebay_shipment_id", "label_status", "label_storage_bucket", "label_file_path", "label_uploaded_at", "label_metadata"]) {
      line[key] = order[key];
      getOrderFromLine(line)[key] = order[key];
    }
    line.searchText = normalizeLine(line).searchText;
  });
  updateQueueShippingLabelMarkers();
  getOrderShippingLabelController()?.refresh();

  if (transferPayload.transferId && window.chrome?.runtime?.sendMessage) {
    chrome.runtime.sendMessage({
      type: "OG_EBAY_CLEAR_PENDING_LABEL",
      transferId: transferPayload.transferId,
    }).catch(() => null);
  }

  const primaryOrderNumber = selectedOrderNumber && targetOrderNumbers.includes(selectedOrderNumber)
    ? selectedOrderNumber
    : targetOrderNumbers[0];
  state.ebayLabelReturnContext = {
    transferId: transferPayload.transferId || "",
    orderNumber: primaryOrderNumber,
    orderNumbers: targetOrderNumbers,
  };
  await openPendingNoInventorySessionForLabel(targetOrderNumbers, { batchLines });
  hydratePendingOrderExtrasInBackground(state.orders);
  const primaryCopies = [...savedOrders.values()].filter(order => order.label_file_path === destinationPath);
  const savedMetadata = primaryCopies[0]?.label_metadata || labelMetadata;
  const trackingText = getLabelTrackingDisplay(savedMetadata);
  const incomplete = !trackingText || primaryCopies.some(order => !getLabelTrackingDisplay(order.label_metadata || {}))
    || savedMetadata.labelRows?.some(row => !getLabelTrackingDisplay(row));
  const trackingClause = incomplete
    ? " Tracking needs review. Check the PDF in Shipping labels and confirm each tracking number before packing."
    : ` Tracking: ${trackingText}.`;
  const attachedMessage = matchingLines.length
    ? `Shipping label attached to eBay order${targetOrderNumbers.length === 1 ? "" : "s"} ${targetOrderNumbers.join(", ")}.${trackingClause} Preview it before final confirmation.`
    : `Shipping label attached to eBay order${targetOrderNumbers.length === 1 ? "" : "s"} ${targetOrderNumbers.join(", ")}.${trackingClause} Refresh or open that order to preview it.`;
  if (incomplete) setEbayLabelTransferStatus(attachedMessage, "error");
  else setStatus(attachedMessage, "info");
  return {
    trackingClause,
    orderNumber: primaryOrderNumber,
    orderNumbers: targetOrderNumbers,
    storagePath: destinationPath,
    uploadedAt: now,
    visibleInCurrentQueue: Boolean(matchingLines.length),
  };
}

async function handleEbayLabelTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (!state.ebayTransferReceiverReady) {
    queueEbayTransfer("queuedEbayLabelTransfers", payload);
    return;
  }
  if (transferId && state.handledEbayLabelTransferIds.has(transferId)) return;
  if (state.ebayLabelBusy) {
    queueEbayTransfer("queuedEbayLabelTransfers", payload);
    return;
  }
  if (transferId) state.handledEbayLabelTransferIds.add(transferId);
  state.ebayLabelBusy = true;
  setEbayLabelTransferStatus("Uploading eBay shipping label to OG...");
  postEbayLabelTransferStatus({
    transferId,
    phase: "started",
    message: "Pending order label receiver accepted the eBay label transfer.",
  });
  try {
    const attached = await attachEbayLabelToOrder(payload);
    const attachedOrders = attached.orderNumbers?.length
      ? attached.orderNumbers.join(", ")
      : attached.orderNumber;
    postEbayLabelTransferStatus({
      transferId,
      ok: true,
      message: `Shipping label attached to eBay order${attached.orderNumbers?.length > 1 ? "s" : ""} ${attachedOrders}.${attached.trackingClause || ""}`,
      ...attached,
    });
  } catch (error) {
    console.error("eBay label transfer failed:", error);
    // Failed deliveries must remain retryable with the same durable transfer ID.
    if (transferId) state.handledEbayLabelTransferIds.delete(transferId);
    const message = error.message || "Could not attach the eBay label.";
    setEbayLabelTransferStatus(message, "error");
    postEbayLabelTransferStatus(error.route ? {
      transferId,
      ok: false,
      route: error.route,
      message,
    } : {
      transferId,
      ok: false,
      error: message,
    });
  } finally {
    state.ebayLabelBusy = false;
    const next = state.queuedEbayLabelTransfers.shift();
    if (next) void handleEbayLabelTransfer(next);
  }
}

async function importAwaitingReportTransfer(payload) {
  const metadata = payload?.metadata || {};
  const report = payload?.report || {};
  if (!report.base64) throw new Error("The extension did not send a readable eBay report file.");

  const text = base64ToText(report.base64);
  return importEbayPendingOrdersReport(text, {
    source: metadata.source || "ebay-awaiting-shipment-report",
    filename: report.filename || metadata.filename || "eBay-OrdersReport.csv",
    capturedAt: report.capturedAt || metadata.capturedAt || new Date().toISOString(),
    reportGeneratedAt: report.capturedAt || metadata.capturedAt || "",
    importTimestamp: new Date().toISOString(),
    pageUrl: metadata.pageUrl || report.url || "",
    visibleSummaryText: metadata.visibleSummaryText || "",
  });
}

async function handleEbayAwaitingReportTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (!state.ebayTransferReceiverReady) {
    queueEbayTransfer("queuedEbayReportTransfers", payload);
    return;
  }
  if (transferId && state.handledEbayReportTransferIds.has(transferId)) return;
  if (state.ebayReportBusy) return;
  if (transferId) state.handledEbayReportTransferIds.add(transferId);
  state.ebayReportBusy = true;
  setEbayReportTransferStatus("Report received. Importing orders...");
  postEbayReportTransferStatus({
    transferId,
    phase: "started",
    message: "Pending Orders accepted the eBay awaiting-shipment report transfer.",
  });

  try {
    if (!canImportOrders()) throw new Error("Your OG user is not allowed to import eBay order reports.");
    const result = await importAwaitingReportTransfer(payload);
    await loadOrders();
    const warningText = result.warnings?.length ? ` Warning: ${result.warnings.join(" ")}` : "";
    const message = `Pending orders updated: ${result.ordersInReport} order(s) in report, ${result.newOrdersAdded} new order(s), ${result.newLinesAdded} new line item(s), ${result.existingOrdersChecked} existing order(s) checked.${warningText}`;
    setEbayReportTransferStatus(message, result.warnings?.length ? "error" : "success");
    showCompletedHistoryConflictsModal(result.completedHistoryConflicts);
    if (transferId && window.chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage({
        type: "OG_EBAY_CLEAR_PENDING_REPORT",
        transferId,
      }).catch(() => null);
    }
    postEbayReportTransferStatus({
      transferId,
      ok: true,
      message,
      ...result,
    });
  } catch (error) {
    console.error("eBay awaiting report transfer failed:", error);
    const message = error.message || "Could not import the eBay awaiting-shipment report.";
    setEbayReportTransferStatus(message, "error");
    postEbayReportTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
  } finally {
    state.ebayReportBusy = false;
  }
}

function getVideoReceiptPhotoLineMatches(metadata = {}) {
  const itemNumber = String(metadata.itemNumber || metadata.selectedItemId || "").trim();
  const transactionId = String(metadata.transactionId || "").trim();
  const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || "");
  if (!itemNumber) return [];

  return state.orders.filter((line) => {
    const order = getOrderFromLine(line);
    if (String(line.item_number || "").trim() !== itemNumber) return false;
    if (transactionId && String(line.transaction_id || "").trim() !== transactionId) return false;
    if (orderNumber && normalizeEbayOrderNumber(order.order_number) !== orderNumber) return false;
    return true;
  });
}

async function findVideoReceiptPhotoLine(metadata = {}) {
  let matches = getVideoReceiptPhotoLineMatches(metadata);
  if (!matches.length) {
    const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || "");
    const itemNumber = String(metadata.itemNumber || metadata.selectedItemId || "").trim();
    const transactionId = String(metadata.transactionId || "").trim();
    await ensureExtensionOrderLinesLoaded({
      orderNumbers: orderNumber ? [orderNumber] : [],
      itemNumber,
      transactionId,
    });
    matches = getVideoReceiptPhotoLineMatches(metadata);
  }
  if (!matches.length) return null;
  const openMatch = matches.find(isOpenOrderLine);
  return openMatch || matches[0];
}

function getVideoReceiptScreenshotBlob(screenshot = {}) {
  if (screenshot.base64) return base64ToBlob(screenshot.base64, screenshot.mimeType || "image/png");
  const dataUrl = String(screenshot.dataUrl || "");
  const match = dataUrl.match(/^data:([^;,]+)?;base64,(.+)$/);
  if (!match) throw new Error("The extension did not send a readable video receipt screenshot.");
  return base64ToBlob(match[2], match[1] || screenshot.mimeType || "image/png");
}

function getVideoReceiptAuditActor() {
  return state.user?.email || state.employee?.display_name || "logged-in account";
}

async function addVideoReceiptPhotoToNoInventoryEvidence(line = {}, savedPhoto = {}, metadata = {}, screenshot = {}) {
  if (!savedPhoto.bucket || !savedPhoto.path) return null;
  const capturedAt = screenshot.capturedAt || metadata.capturedAt || savedPhoto.created_at || new Date().toISOString();
  const actor = savedPhoto.signed_by_email || getVideoReceiptAuditActor();
  const photo = await ensureEvidencePhotoPreviewUrls({
    ...savedPhoto,
    id: savedPhoto.id || `${savedPhoto.bucket}:${savedPhoto.path}`,
    label: savedPhoto.label || `Video receipt - ${line.item_number || metadata.itemNumber || "item"}`,
    signed_by_email: actor,
    auditText: `Captured by ${actor} on ${formatDate(capturedAt)}`,
    videoReceiptUrl: metadata.videoReceiptUrl || metadata.pageUrl || "",
    created_at: capturedAt,
  });
  if (!photo?.previewUrl) return null;
  if (line.id) state.videoReceiptEvidenceByLineId.set(line.id, photo);
  const key = getNoInventoryEvidencePhotoKey(photo);
  const existingIndex = state.noInventoryEvidencePhotos.findIndex((entry) => getNoInventoryEvidencePhotoKey(entry) === key);
  if (existingIndex >= 0) state.noInventoryEvidencePhotos[existingIndex] = photo;
  else state.noInventoryEvidencePhotos.unshift(photo);
  state.noInventoryEvidencePhotoUploadKeys.add(key);
  renderWorkerNoInventoryList();
  renderNoInventoryEvidencePhotos();
  setNoInventoryPhotoStatus(`Video receipt screenshot added for item ${line.item_number || metadata.itemNumber || "item"}.`, "success");
  return photo;
}

async function rememberVideoReceiptPhotoForQueue(line = {}, savedPhoto = {}, metadata = {}, screenshot = {}) {
  if (!savedPhoto.bucket || !savedPhoto.path || !line?.id) return null;
  const capturedAt = screenshot.capturedAt || metadata.capturedAt || savedPhoto.created_at || new Date().toISOString();
  const actor = savedPhoto.signed_by_email || getVideoReceiptAuditActor();
  const photo = await ensureEvidencePhotoPreviewUrls({
    ...savedPhoto,
    id: savedPhoto.id || `${savedPhoto.bucket}:${savedPhoto.path}`,
    label: savedPhoto.label || `Video receipt - ${line.item_number || metadata.itemNumber || "item"}`,
    signed_by_email: actor,
    auditText: `Captured by ${actor} on ${formatDate(capturedAt)}`,
    videoReceiptUrl: metadata.videoReceiptUrl || metadata.pageUrl || "",
    created_at: capturedAt,
  }).catch(() => ({
    ...savedPhoto,
    id: savedPhoto.id || `${savedPhoto.bucket}:${savedPhoto.path}`,
    signed_by_email: actor,
    auditText: `Captured by ${actor} on ${formatDate(capturedAt)}`,
    created_at: capturedAt,
  }));
  state.videoReceiptEvidenceByLineId.set(line.id, photo);
  return photo;
}

let receiptPreviewJobs;
function getReceiptPreviewJobs() {
  if (!window.OGReceiptPreviewJobs) return null;
  if (!receiptPreviewJobs) receiptPreviewJobs = window.OGReceiptPreviewJobs.create({
    client: supabase, createDerivatives: createAndUploadEvidenceDerivatives,
    onUpdated: async (job, derivatives) => {
      const line = state.orders.find(entry => entry.id === job.photo.metadata?.orderLineId);
      if (line) await refreshCapturedReceiptDetails(line, {...job.photo, ...derivatives}, {id: job.task_id});
    },
  });
  return receiptPreviewJobs;
}

async function refreshCapturedReceiptDetails(line, savedPhoto, task) {
  const cachedEvents = state.queueVideoReceiptTaskEvents.get(task?.id);
  const stillCached = () => cachedEvents && state.queueVideoReceiptTaskEvents.get(task.id) === cachedEvents;
  const currentPhoto = () => {
    const photo = state.videoReceiptEvidenceByLineId.get(line.id);
    return photo?.bucket === savedPhoto.bucket && photo?.path === savedPhoto.path ? photo : null;
  };
  const repaint = () => hydrateQueueVideoReceiptEvidenceThumbnails([line], {skipTaskLoad: true});
  await Promise.allSettled([
    (async () => {
      const hydrated = await ensureEvidencePhotoPreviewUrls(savedPhoto);
      const current = currentPhoto();
      if ((!current && !stillCached()) || !hydrated.previewUrl) return;
      if (current) state.videoReceiptEvidenceByLineId.set(line.id, {...current, ...hydrated});
      if (stillCached()) cachedEvents.forEach(event => {
        event.photo_attachments = (event.photo_attachments || []).map(photo =>
          photo.bucket === savedPhoto.bucket && photo.path === savedPhoto.path ? {...photo, ...hydrated} : photo);
      });
      await repaint();
    })(),
    (async () => {
      if (!task?.id) return;
      const {data: events, error} = await supabase.from("ebay_order_task_events")
        .select("*").eq("task_id", task.id).order("created_at", {ascending: true});
      if (error) {
        state.queueVideoReceiptLoadedOrderIds.delete(line.order_id);
        throw error;
      }
      const current = currentPhoto();
      if (!stillCached()) return; // A removal or queue reload must not be overwritten by a late response.
      const event = (events || []).find(entry => (entry.photo_attachments || [])
        .some(photo => photo.bucket === savedPhoto.bucket && photo.path === savedPhoto.path));
      if (!event) return;
      state.queueVideoReceiptTaskEvents.set(task.id, events);
      if (current) state.videoReceiptEvidenceByLineId.set(line.id, {...current, receiptEventId: event.id, receiptOrderId: line.order_id});
      await repaint();
    })(),
  ]).then(results => results.forEach(result => {
    if (result.status === "rejected") console.warn("Receipt saved; could not refresh its display details:", result.reason);
  }));
}

async function showVideoReceiptPhotoInNoInventoryModal(line = {}, savedPhoto = {}, metadata = {}, screenshot = {}) {
  const modalHasLine = () => state.workerNoInventoryCandidates.some((entry) => entry.id === line.id);
  if (!isWorkerNoInventoryModalOpen() || !modalHasLine()) {
    if (state.selectedLine?.id !== line.id) selectOrderLine(line.id);
    await openWorkerNoInventoryModal();
  }

  if (!isWorkerNoInventoryModalOpen() || !modalHasLine()) return;
  state.workerNoInventoryLineIds.add(line.id);
  renderWorkerNoInventoryList();
  await addVideoReceiptPhotoToNoInventoryEvidence(line, savedPhoto, metadata, screenshot);
}

function returnToPendingQueueAfterVideoReceiptCapture(line = {}) {
  if (!$("worker-no-inventory-modal")?.classList.contains("hidden")) {
    closeWorkerNoInventoryModal({ suppressEbayReturn: true, suppressMobileReturn: true });
  }
  if (!$("fulfillment-workflow")?.classList.contains("hidden")) {
    $("fulfillment-workflow")?.classList.add("hidden");
  }
  document.body.classList.remove("pending-order-detail-open");
  document.body.classList.remove("pending-mobile-sheet-open");
  $("selected-order-empty")?.classList.remove("hidden");
  state.selectedLine = null;
  state.activeBuyerKey = "";
  setBuyerGroupExpanded(getBuyerKey(line), true, { render: false });
  document.querySelectorAll(".buyer-order-card.is-selected, .buyer-line-btn.is-selected")
    .forEach(element => element.classList.remove("is-selected"));
  renderOrders({buyerKey: getBuyerKey(line)});
  window.setTimeout(() => {
    const card = line?.id
      ? [...document.querySelectorAll("[data-line-id]")].find((entry) => entry.dataset.lineId === line.id)
      : null;
    card?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, 80);
}

function getManualVideoReceiptLine() {
  if (!state.manualVideoReceiptLineId) return null;
  return state.orders.find((entry) => entry.id === state.manualVideoReceiptLineId) || null;
}

function getManualVideoReceiptLines() {
  const ids = new Set((state.manualVideoReceiptLineIds || []).filter(Boolean));
  if (!ids.size && state.manualVideoReceiptLineId) ids.add(state.manualVideoReceiptLineId);
  return state.orders.filter((entry) => ids.has(entry.id));
}

function setManualVideoReceiptError(message = "", type = "error") {
  const el = $("manual-video-receipt-error");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function clearManualVideoReceiptPhoto() {
  if (state.manualVideoReceiptBusy) return;
  if (state.manualVideoReceiptPreviewUrl?.startsWith("blob:")) {
    URL.revokeObjectURL(state.manualVideoReceiptPreviewUrl);
  }
  state.manualVideoReceiptPhoto = null;
  state.manualVideoReceiptPreviewUrl = "";
  const preview = $("manual-video-receipt-preview");
  if (preview) {
    preview.src = "";
    preview.classList.add("hidden");
  }
  const video = $("manual-video-receipt-video-preview");
  if (video) {
    video.pause?.();
    video.removeAttribute("src");
    video.load?.();
    video.classList.add("hidden");
  }
  $("manual-video-receipt-empty")?.classList.remove("hidden");
  $("save-manual-video-receipt")?.toggleAttribute("disabled", true);
}

function setManualVideoReceiptPhoto(blob, metadata = {}) {
  if (state.manualVideoReceiptBusy || !state.manualVideoReceiptLineId) return;
  const mediaType = getEvidenceMediaType({ ...metadata, mime_type: blob?.type || metadata.type || "" });
  if (state.manualVideoReceiptMode === "screenshot" && (mediaType !== "image" || !isAcceptedEvidenceFile({name: metadata.name, type: blob?.type}))) {
    setManualVideoReceiptError("Choose a screenshot or photo from Photos. Videos can be uploaded with Add item video.");
    return;
  }
  if (!(blob instanceof Blob) || !/^(image|video)\//i.test(blob.type || "") && !["image", "video"].includes(mediaType)) {
    setManualVideoReceiptError("Choose a video or photo file for this evidence.");
    return;
  }
  if (state.manualVideoReceiptPreviewUrl?.startsWith("blob:")) {
    URL.revokeObjectURL(state.manualVideoReceiptPreviewUrl);
  }
  const previewUrl = URL.createObjectURL(blob);
  state.manualVideoReceiptPhoto = {
    blob,
    name: metadata.name || `manual-order-evidence.${mediaType === "video" ? "mp4" : "png"}`,
    type: blob.type || metadata.type || (mediaType === "video" ? "video/mp4" : "image/png"),
    media_type: mediaType,
    size: blob.size || 0,
  };
  state.manualVideoReceiptPreviewUrl = previewUrl;
  const preview = $("manual-video-receipt-preview");
  const video = $("manual-video-receipt-video-preview");
  if (preview) {
    preview.src = previewUrl;
    preview.classList.toggle("hidden", mediaType === "video");
  }
  if (video) {
    video.src = previewUrl;
    video.classList.toggle("hidden", mediaType !== "video");
  }
  $("manual-video-receipt-empty")?.classList.add("hidden");
  $("save-manual-video-receipt")?.toggleAttribute("disabled", false);
  setManualVideoReceiptError("");
}

function handleManualVideoReceiptPaste(event) {
  const items = [...(event.clipboardData?.items || [])];
  const imageItem = items.find((item) => /^image\//i.test(item.type || ""));
  if (!imageItem) return;
  const file = imageItem.getAsFile();
  if (!file) return;
  event.preventDefault();
  event.stopPropagation();
  setManualVideoReceiptPhoto(file, { name: file.name || "pasted-video-receipt.png", type: file.type });
}

function handleManualVideoReceiptFile(event) {
  const file = [...(event.target?.files || [])].find(isAcceptedEvidenceFile);
  if (!file) {
    setManualVideoReceiptError("Choose a video or photo file for this evidence.");
    return;
  }
  setManualVideoReceiptPhoto(file, { name: file.name, type: file.type });
  if (event.target) event.target.value = "";
}

function closeManualVideoReceiptModal() {
  if (state.manualVideoReceiptBusy) return;
  clearManualVideoReceiptPhoto();
  state.manualVideoReceiptLineId = "";
  state.manualVideoReceiptLineIds = [];
  state.manualVideoReceiptScope = "line";
  state.manualVideoReceiptMode = "evidence";
  state.manualVideoReceiptBusy = false;
  setManualVideoReceiptError("");
  closeModal("manual-video-receipt-modal");
  returnToOrdersAfterMobileModalClose({ suppressMobileReturn: true });
}

function getSavedEvidenceVideoLine() {
  if (!state.savedEvidenceVideoLineId) return null;
  return state.orders.find((entry) => entry.id === state.savedEvidenceVideoLineId) || null;
}

function setSavedEvidenceVideosError(message = "", type = "error") {
  const el = $("saved-evidence-videos-error");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function closeSavedEvidenceVideosModal() {
  state.savedEvidenceVideoLineId = "";
  state.savedEvidenceVideoScope = "line";
  state.savedEvidenceVideos = [];
  state.savedEvidenceVideoLoadToken += 1;
  setSavedEvidenceVideosError("");
  closeModal("saved-evidence-videos-modal");
  returnToOrdersAfterMobileModalClose({ suppressMobileReturn: true });
}

function renderSavedEvidenceVideosList() {
  const list = $("saved-evidence-videos-list");
  if (!list) return;
  const scope = state.savedEvidenceVideoScope === "order" ? "order" : "line";
  const emptyLabel = scope === "order" ? "No saved videos for this full order yet." : "No saved videos for this item line yet.";
  if (!state.savedEvidenceVideos.length) {
    list.innerHTML = `<div class="empty-state">${escapeHtml(emptyLabel)}</div>`;
    return;
  }

  list.innerHTML = state.savedEvidenceVideos.map((video, index) => {
    const createdAt = video.created_at || video.metadata?.capturedAt || "";
    const actor = video.signed_by_email || getVideoReceiptAuditActor();
    const sizeText = formatFileSize(video.size_bytes || video.size || 0);
    const label = video.label || (scope === "order" ? "Order evidence video" : "Item evidence video");
    const note = video.auditText || video.metadata?.notePreview || "";
    return `
      <button type="button" class="saved-evidence-video-card" data-saved-evidence-video-index="${index}">
        <span class="saved-evidence-video-icon">Play</span>
        <span class="saved-evidence-video-copy">
          <strong>${escapeHtml(label)}</strong>
          <small>${escapeHtml([createdAt ? formatDate(createdAt) : "", sizeText, actor].filter(Boolean).join(" - "))}</small>
          ${note ? `<em>${escapeHtml(note)}</em>` : ""}
        </span>
      </button>
    `;
  }).join("");

  list.querySelectorAll("[data-saved-evidence-video-index]").forEach((button) => {
    button.addEventListener("click", () => {
      const video = state.savedEvidenceVideos[Number(button.dataset.savedEvidenceVideoIndex || 0)];
      if (!video?.previewUrl) {
        setSavedEvidenceVideosError("Could not open this saved video. Refresh and try again.");
        return;
      }
      openEvidencePhotoObjectViewer({
        ...video,
        auditText: video.auditText || "Saved evidence video.",
      }, "saved-evidence-videos-modal");
    });
  });
}

async function loadSavedEvidenceVideosForModal() {
  const line = getSavedEvidenceVideoLine();
  const scope = state.savedEvidenceVideoScope === "order" ? "order" : "line";
  const loadToken = state.savedEvidenceVideoLoadToken + 1;
  state.savedEvidenceVideoLoadToken = loadToken;
  const list = $("saved-evidence-videos-list");
  if (list) list.innerHTML = `<div class="empty-state">Loading saved videos...</div>`;
  setSavedEvidenceVideosError("");

  try {
    const targetLines = getSavedEvidenceVideoScopeLines(line, scope);
    await ensureQueueVideoReceiptTasksLoaded(targetLines);
    const videos = getSavedEvidenceVideosForLines(targetLines, scope);
    const hydrated = await Promise.all(videos.map((video) => ensureEvidencePhotoPreviewUrls(video).catch(() => video)));
    if (loadToken !== state.savedEvidenceVideoLoadToken) return;
    state.savedEvidenceVideos = hydrated;
    renderSavedEvidenceVideosList();
  } catch (error) {
    console.warn("Could not load saved evidence videos:", error);
    if (loadToken !== state.savedEvidenceVideoLoadToken) return;
    state.savedEvidenceVideos = [];
    renderSavedEvidenceVideosList();
    setSavedEvidenceVideosError(error?.message || "Could not load saved videos.");
  }
}

function openSavedEvidenceVideosModal(lineId, options = {}) {
  const line = state.orders.find((entry) => entry.id === lineId);
  if (!line?.id || !line.order_id) {
    setStatus("Select a pending eBay order line before viewing saved videos.", "error");
    return;
  }
  const scope = options.scope === "order" ? "order" : "line";
  const targetLines = getSavedEvidenceVideoScopeLines(line, scope);
  const order = getOrderFromLine(line);
  state.savedEvidenceVideoLineId = line.id;
  state.savedEvidenceVideoScope = scope;
  state.savedEvidenceVideos = [];
  $("saved-evidence-videos-title").textContent = scope === "order" ? "Saved videos for this order" : "Saved videos for this item";
  $("saved-evidence-videos-subtitle").textContent = scope === "order"
    ? "Full-order videos are loaded only in this window."
    : "Item-line videos are loaded only in this window.";
  $("saved-evidence-videos-context").innerHTML = `
    <strong>${escapeHtml(order.order_number || "eBay order")} - ${escapeHtml(order.buyer_username || "unknown buyer")}</strong>
    <span>${scope === "order" ? `${targetLines.length.toLocaleString()} item line${targetLines.length === 1 ? "" : "s"}` : escapeHtml(line.item_title || "Untitled item")}</span>
    <small>${scope === "order" ? "Showing full-order videos only" : `${escapeHtml(line.item_number || "No item number")} - item videos only`}</small>
  `;
  openModal("saved-evidence-videos-modal");
  loadSavedEvidenceVideosForModal();
}

function openManualVideoReceiptModal(lineId, options = {}) {
  if (state.manualVideoReceiptBusy) return;
  const line = state.orders.find((entry) => entry.id === lineId);
  if (!line?.id || !line.order_id) {
    setStatus("Select a pending eBay order line before adding video evidence.", "error");
    return;
  }
  const isScreenshot = options.mode === "screenshot";
  const scope = !isScreenshot && options.scope === "order" ? "order" : "line";
  const scopedLines = scope === "order"
    ? state.orders.filter((entry) => entry.order_id === line.order_id)
    : [line];
  state.manualVideoReceiptLineId = line.id;
  state.manualVideoReceiptLineIds = scopedLines.map((entry) => entry.id).filter(Boolean);
  state.manualVideoReceiptScope = scope;
  state.manualVideoReceiptMode = isScreenshot ? "screenshot" : "evidence";
  clearManualVideoReceiptPhoto();
  setManualVideoReceiptError("");
  const order = getOrderFromLine(line);
  $("manual-video-receipt-modal").classList.toggle("is-screenshot-upload", isScreenshot);
  $("manual-video-receipt-title").textContent = isScreenshot ? "Upload receipt screenshot" : scope === "order" ? "Add video to full order" : "Add video to item line";
  $("manual-video-receipt-subtitle").textContent = isScreenshot
    ? "Choose your screenshot from Photos, check the preview, then save it to this item."
    : scope === "order"
    ? "This video or photo will save to the full order audit trail without creating a task."
    : "This video or photo will save to this item line audit trail without creating a task.";
  $("manual-video-receipt-note").value = isScreenshot ? "Video receipt screenshot uploaded manually." : "";
  $("manual-video-receipt-note-label").textContent = isScreenshot ? "Note (optional)" : "Audit Note";
  $("manual-video-receipt-note-section").open = !isScreenshot;
  $("manual-video-receipt-file").accept = isScreenshot ? "image/*" : "image/*,video/*";
  $("manual-video-receipt-file").value = "";
  $("manual-video-receipt-picker-label").textContent = isScreenshot ? "Choose screenshot" : "Choose Video / Photo";
  $("manual-video-receipt-empty").querySelector("strong").textContent = isScreenshot ? "Choose a receipt screenshot" : "Add video or photo";
  $("manual-video-receipt-empty").querySelector("span").textContent = isScreenshot ? "Select the screenshot you took on your phone. You can also paste an image." : "Choose a recorded video from this device, or paste a photo with Ctrl+V.";
  $("save-manual-video-receipt").textContent = isScreenshot ? "Save screenshot" : "Save Evidence";
  $("manual-video-receipt-context").innerHTML = `
    <strong>${escapeHtml(order.order_number || "eBay order")} - ${escapeHtml(order.buyer_username || "unknown buyer")}</strong>
    <span>${scope === "order" ? `${scopedLines.length.toLocaleString()} item line${scopedLines.length === 1 ? "" : "s"}` : escapeHtml(line.item_title || "Untitled item")}</span>
    <small>${scope === "order" ? "Applies to the whole order" : `${escapeHtml(line.item_number || "No item number")} - Qty ${Number(line.quantity || 1).toLocaleString()}`}</small>
  `;
  openModal("manual-video-receipt-modal");
  // Stay inside the tap's user activation so iPhone Safari opens the photo picker.
  $("manual-video-receipt-file")?.click();
}

async function saveManualVideoReceipt() {
  const line = getManualVideoReceiptLine();
  const targetLines = getManualVideoReceiptLines();
  const photo = state.manualVideoReceiptPhoto;
  if (!line?.id || !line.order_id) return setManualVideoReceiptError("This order line is no longer visible. Refresh pending orders and try again.");
  if (!targetLines.length) return setManualVideoReceiptError("No order lines are available for this evidence.");
  if (!photo?.blob) return setManualVideoReceiptError("Choose a video or photo before saving.");

  const isScreenshot = state.manualVideoReceiptMode === "screenshot";
  if (isScreenshot && photo.media_type !== "image") return setManualVideoReceiptError("Choose a screenshot or photo before saving.");
  const note = String($("manual-video-receipt-note")?.value || "").trim()
    || (isScreenshot ? "Video receipt screenshot uploaded manually." : "");
  if (!note) return setManualVideoReceiptError("Write an audit note before saving this evidence.");
  if (state.manualVideoReceiptBusy) return;

  const button = $("save-manual-video-receipt");
  state.manualVideoReceiptBusy = true;
  button?.toggleAttribute("disabled", true);
  ["manual-video-receipt-file", "manual-video-receipt-note", "clear-manual-video-receipt-photo", "close-manual-video-receipt", "cancel-manual-video-receipt"].forEach((id) => $(id)?.toggleAttribute("disabled", true));
  setManualVideoReceiptError("Saving order evidence...", "info");

  try {
    const order = getOrderFromLine(line);
    const dateFolder = new Date().toISOString().slice(0, 10);
    const orderSegment = safeStorageSegment(order.order_number || line.order_id, "order");
    const isWholeOrder = state.manualVideoReceiptScope === "order";
    const itemSegment = safeStorageSegment(isWholeOrder ? "whole-order" : line.item_number || line.id, "item");
    const mediaType = getEvidenceMediaType({ media_type: photo.media_type, mime_type: photo.type, path: photo.name });
    const extension = getNoInventoryEvidenceFileExtension({ path: photo.name, mime_type: photo.type }, photo.blob);
    const destinationPath = [
      isScreenshot ? "video-receipts" : "standalone-order-evidence",
      "manual",
      dateFolder,
      orderSegment,
      `${Date.now()}-${crypto.randomUUID()}-${itemSegment}.${extension}`,
    ].join("/");

    const { error: uploadError } = await supabase.storage
      .from(NO_INVENTORY_EVIDENCE_BUCKET)
      .upload(destinationPath, photo.blob, {
        contentType: photo.type || photo.blob.type || (mediaType === "video" ? "video/mp4" : "image/png"),
        upsert: false,
      });
    if (uploadError) throw new Error(uploadError.message || "Could not upload the order evidence.");

    const nowIso = new Date().toISOString();
    const actor = getVideoReceiptAuditActor();
    const derivativeData = mediaType === "video"
      ? {}
      : await createAndUploadEvidenceDerivatives(photo.blob, NO_INVENTORY_EVIDENCE_BUCKET, destinationPath);
    const savedPhoto = {
      bucket: NO_INVENTORY_EVIDENCE_BUCKET,
      path: destinationPath,
      ...derivativeData,
      source_bucket: null,
      source_path: isScreenshot ? getOrderVideoReceiptUrl(line) || "manual-video-receipt-screenshot" : "manual-paste",
      capture_job_id: null,
      sort_order: 0,
      label: isScreenshot ? `Video receipt - ${line.item_number || "item"}` : `${isWholeOrder ? "Order" : "Item"} evidence ${mediaType === "video" ? "video" : "photo"} - ${isWholeOrder ? order.order_number || "order" : line.item_number || "item"}`,
      mime_type: photo.type || photo.blob.type || (mediaType === "video" ? "video/mp4" : "image/png"),
      media_type: mediaType,
      size_bytes: photo.blob.size || photo.size || 0,
      created_at: nowIso,
      signed_by_email: actor,
      order_line_ids: targetLines.map((entry) => entry.id).filter(Boolean),
      attachment_scope: isWholeOrder ? "order" : "line",
      metadata: {
        source: isScreenshot ? "manual_video_receipt_screenshot" : "standalone_order_evidence",
        ...(isScreenshot ? { videoReceiptUrl: getOrderVideoReceiptUrl(line), selectedItemId: line.item_number || "" } : {}),
        manual: true,
        capturedAt: nowIso,
        scope: isWholeOrder ? "order" : "line",
        orderNumber: order.order_number || "",
        buyerUsername: order.buyer_username || "",
        itemNumber: isWholeOrder ? "" : line.item_number || "",
        itemNumbers: targetLines.map((entry) => entry.item_number).filter(Boolean),
      },
    };

    const auditNote = [
      isScreenshot ? `Video receipt screenshot uploaded for eBay item ${line.item_number || "item"}.` : `${mediaType === "video" ? "Video" : "Photo"} evidence added manually for ${isWholeOrder ? "the full order" : `eBay item ${line.item_number || "item"}`}.`,
      note,
    ].filter(Boolean).join("\n");

    for (const targetLine of targetLines) {
      const linePhoto = {
        ...savedPhoto,
        metadata: {
          ...savedPhoto.metadata,
          itemNumber: targetLine.item_number || "",
          itemTitle: targetLine.item_title || "",
        },
      };
      const { error: noteError } = await supabase.rpc("add_pending_order_line_note", {
        _order_line_id: targetLine.id,
        _note: auditNote,
        _photo_attachments: [linePhoto],
        _signed_by_email: state.user?.email || state.employee?.display_name || "",
      });
      if (noteError) throw new Error(noteError.message || "Could not attach this evidence to the order audit trail.");
      targetLine.line_note_count = getLineNoteCount(targetLine) + 1;
      targetLine.latest_line_note = auditNote;
      state.sharedOrderNoteHistory.delete(targetLine.order_id);
      state.customerTaskNotes = new Map();
    }

    state.queueVideoReceiptLoadedOrderIds.delete(line.order_id);
    if (isScreenshot) {
      await rememberVideoReceiptPhotoForQueue(line, savedPhoto, savedPhoto.metadata);
      // The write is complete. A failed refresh must not leave Save enabled for
      // the same screenshot and encourage attaching it a second time.
      try {
        if (state.selectedLine?.order_id === line.order_id) {
          await loadSelectedOrderTasks();
          await renderSelectedVideoReceiptEvidence();
        }
      } catch (refreshError) {
        console.warn("Receipt screenshot saved; preview refresh failed:", refreshError);
      }
      state.manualVideoReceiptBusy = false;
      closeManualVideoReceiptModal();
      setBuyerGroupExpanded(getBuyerKey(line), true, { render: false });
      renderOrders();
      renderWorkerNoInventoryList();
      hydrateQueueVideoReceiptEvidenceThumbnails(state.filteredOrders).catch((error) => console.warn("Could not refresh saved receipt thumbnails:", error));
      setStatus("Receipt screenshot saved to this item.", "success");
      return;
    }
    if (state.selectedLine?.id === line.id || state.selectedLine?.order_id === line.order_id) {
      await loadSelectedOrderTasks();
      await renderSelectedVideoReceiptEvidence();
    }

    const savedScope = isWholeOrder ? "order" : "line";
    state.manualVideoReceiptBusy = false;
    closeManualVideoReceiptModal();
    renderOrders();
    setStatus(`${mediaType === "video" ? "Video" : "Photo"} evidence saved to the ${isWholeOrder ? "order" : "item line"} audit trail.`, "success");
    if (mediaType === "video") {
      setTimeout(() => openSavedEvidenceVideosModal(line.id, { scope: savedScope }), 120);
    }
  } catch (error) {
    console.error("Could not save order evidence:", error);
    setManualVideoReceiptError(error?.message || "Could not save the order evidence.");
  } finally {
    state.manualVideoReceiptBusy = false;
    button?.toggleAttribute("disabled", !state.manualVideoReceiptPhoto);
    ["manual-video-receipt-file", "manual-video-receipt-note", "clear-manual-video-receipt-photo", "close-manual-video-receipt", "cancel-manual-video-receipt"].forEach((id) => $(id)?.toggleAttribute("disabled", false));
  }
}

function getLineNoteLine() {
  if (!state.lineNoteLineId) return null;
  return state.orders.find((entry) => entry.id === state.lineNoteLineId) || null;
}

function setLineNoteError(message = "", type = "error") {
  const el = $("line-note-error");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function clearLineNotePhotos() {
  state.lineNotePhotos.forEach((photo) => {
    if (photo.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
  });
  state.lineNotePhotos = [];
  renderLineNotePhotoList();
}

function removeLineNotePhoto(localId) {
  const current = state.lineNotePhotos.find((photo) => photo.localId === localId);
  if (current?.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(current.previewUrl);
  state.lineNotePhotos = state.lineNotePhotos.filter((photo) => photo.localId !== localId);
  renderLineNotePhotoList();
}

function addLineNotePhoto(blob, metadata = {}) {
  if (!(blob instanceof Blob) || !/^image\//i.test(blob.type || "")) {
    setLineNoteError("Choose or paste image files only.");
    return;
  }
  const previewUrl = URL.createObjectURL(blob);
  state.lineNotePhotos.push({
    localId: `local:${crypto.randomUUID()}`,
    file: blob,
    name: metadata.name || "line-note-photo.png",
    type: blob.type || metadata.type || "image/png",
    size: blob.size || 0,
    previewUrl,
  });
  setLineNoteError("");
  renderLineNotePhotoList();
}

function renderLineNotePhotoList() {
  const list = $("line-note-photo-list");
  const empty = $("line-note-photo-empty");
  if (!list) return;
  empty?.classList.toggle("hidden", state.lineNotePhotos.length > 0);
  list.innerHTML = state.lineNotePhotos.map((photo) => `
    <article class="line-note-photo-chip" data-line-note-photo="${escapeHtml(photo.localId)}">
      <img src="${escapeHtml(photo.previewUrl)}" alt="Line note evidence preview" />
      <span>
        <strong>${escapeHtml(photo.name || "Evidence photo")}</strong>
        <small>${escapeHtml(formatFileSize(photo.size || 0))}</small>
      </span>
      <button type="button" aria-label="Remove photo" data-remove-line-note-photo="${escapeHtml(photo.localId)}">x</button>
    </article>
  `).join("");
  list.querySelectorAll("[data-remove-line-note-photo]").forEach((button) => {
    button.addEventListener("click", () => removeLineNotePhoto(button.dataset.removeLineNotePhoto));
  });
}

function handleLineNoteFiles(event) {
  const files = [...(event.target?.files || [])].filter((file) => /^image\//i.test(file.type || ""));
  if (!files.length) {
    setLineNoteError("Choose one or more image files for the note.");
    return;
  }
  files.forEach((file) => addLineNotePhoto(file, { name: file.name, type: file.type }));
  if (event.target) event.target.value = "";
}

function handleLineNotePaste(event) {
  const items = [...(event.clipboardData?.items || [])];
  const imageItems = items.filter((item) => /^image\//i.test(item.type || ""));
  if (!imageItems.length) return;
  event.preventDefault();
  event.stopPropagation();
  imageItems.forEach((item, index) => {
    const file = item.getAsFile();
    if (file) addLineNotePhoto(file, { name: file.name || `pasted-line-note-${index + 1}.png`, type: file.type });
  });
}

function isWrittenLineNote(event, task) {
  const source = event.payload?.source || task.metadata?.source;
  if (source !== "pending_order_line_note" || (event.action && event.action !== "commented")) return false;
  const note = String(event.notes || "").trim();
  if (!note) return false;
  const photos = Array.isArray(event.photo_attachments) ? event.photo_attachments : [];
  if (photos.length) {
    // Photos attached through Notes have their own origin. Receipt and video
    // uploads use this same RPC, but their attachment origins are different.
    return photos.every((photo) => photo.metadata?.source === "pending_order_line_note"
      || photo.source_path === "manual-line-note"
      || String(photo.path || "").startsWith("line-notes/"));
  }
  // Deleted receipt photos leave the generated upload message in the event.
  return !/^(?:Video receipt screenshot uploaded for eBay item [^\n]+\.\n|(?:Video|Photo) evidence added manually for (?:eBay item [^\n]+|the full order)\.\n)/.test(note);
}

function getLineNoteHistoryEvents(line, tasks = [], events = []) {
  const tasksById = new Map(tasks
    .filter((task) => task.order_id === line.order_id && !task.metadata?.history_removed_at)
    .map((task) => [task.id, task]));
  return events.filter((event) => {
    const task = tasksById.get(event.task_id);
    if (!task || !isWrittenLineNote(event, task)) return false;
    // A specific event's scope takes precedence over its parent task's scope.
    const eventLineIds = [
      ...(Array.isArray(event.payload?.order_line_ids) ? event.payload.order_line_ids : []),
      event.payload?.order_line_id,
    ].filter(Boolean);
    const lineIds = eventLineIds.length ? eventLineIds : task.order_line_ids || [];
    if (lineIds.length && !lineIds.includes(line.id)) return false;
    return true;
  }).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    || String(b.id).localeCompare(String(a.id)));
}

async function loadLineNoteHistory() {
  const line = getLineNoteLine();
  const list = $("line-note-history");
  if (!line?.order_id || !list) return;
  const token = ++state.lineNoteHistoryLoadToken;
  const isCurrent = () => token === state.lineNoteHistoryLoadToken && state.lineNoteLineId === line.id;
  list.setAttribute("aria-busy", "true");
  list.innerHTML = `<div class="empty-state">Loading notes from all users...</div>`;

  try {
    // Always refresh when explicitly opening history, including resolved notes.
    const { tasks, events } = await readSharedOrderNoteHistory(line.order_id);
    if (!isCurrent()) return;
    const notes = getLineNoteHistoryEvents(line, tasks, events);
    list.innerHTML = notes.length
      ? notes.map(renderAssignedOrderTaskDetailEvent).join("")
      : `<div class="empty-state">No notes yet. Add the first note below for everyone to see.</div>`;
    list.scrollTop = 0;
    list.querySelectorAll("[data-assigned-task-photo]").forEach((button) => {
      button.addEventListener("click", () => openOrderTaskPhoto(button.dataset.bucket, button.dataset.path, {
        label: button.dataset.label || "",
        signedBy: button.dataset.signedBy || "",
        createdAt: button.dataset.createdAt || "",
        previewBucket: button.dataset.previewBucket || "",
        previewPath: button.dataset.previewPath || "",
        thumbnailBucket: button.dataset.thumbnailBucket || "",
        thumbnailPath: button.dataset.thumbnailPath || "",
        mediaType: button.dataset.mediaType || "",
        returnFocusId: "line-note-history-title",
      }));
    });
    hydrateOrderTaskVideoReceiptThumbnails();
  } catch (error) {
    if (!isCurrent()) return;
    console.warn("Could not load shared item notes:", error);
    list.innerHTML = `<div class="empty-state">Could not load notes. Use Refresh notes to try again.</div>`;
  } finally {
    if (isCurrent()) list.setAttribute("aria-busy", "false");
  }
}

function closeLineNoteModal() {
  state.lineNoteHistoryLoadToken += 1;
  clearLineNotePhotos();
  state.lineNoteLineId = "";
  state.lineNoteBusy = false;
  setLineNoteError("");
  const note = $("line-note-text");
  if (note) note.value = "";
  closeModal("line-note-modal");
  returnToOrdersAfterMobileModalClose({ suppressMobileReturn: true });
}

function openLineNoteModal(lineId, { focusInput = true } = {}) {
  const line = state.orders.find((entry) => entry.id === lineId);
  if (!line?.id || !line.order_id) {
    setStatus("Select a pending eBay order line before adding a note.", "error");
    return;
  }
  state.lineNoteLineId = line.id;
  clearLineNotePhotos();
  setLineNoteError("");
  const note = $("line-note-text");
  if (note) note.value = "";
  const order = getOrderFromLine(line);
  $("line-note-context").innerHTML = `
    <strong>${escapeHtml(order.order_number || "eBay order")} - ${escapeHtml(order.buyer_username || "unknown buyer")}</strong>
    <span>${escapeHtml(line.item_title || "Untitled item")}</span>
    <small>${escapeHtml(line.item_number || "No item number")} - Qty ${Number(line.quantity || 1).toLocaleString()} - ${escapeHtml(formatMoney(line.total_price || line.sold_for || 0))}</small>
  `;
  renderLineNotePhotoList();
  openModal("line-note-modal");
  loadLineNoteHistory();
  setTimeout(() => {
    if (state.lineNoteLineId !== line.id) return;
    $(focusInput ? "line-note-text" : "line-note-history-title")?.focus();
  }, 80);
}

async function uploadLineNotePhoto(line = {}, photo = {}, index = 0, note = "") {
  const file = photo.file;
  if (!file) return null;
  const order = getOrderFromLine(line);
  const dateFolder = new Date().toISOString().slice(0, 10);
  const orderSegment = safeStorageSegment(order.order_number || line.order_id, "order");
  const itemSegment = safeStorageSegment(line.item_number || line.id, "item");
  const extension = getNoInventoryEvidenceFileExtension({ path: photo.name, mime_type: photo.type }, file);
  const destinationPath = [
    "line-notes",
    dateFolder,
    orderSegment,
    `${Date.now()}-${crypto.randomUUID()}-${itemSegment}-${index + 1}.${extension}`,
  ].join("/");

  const { error: uploadError } = await supabase.storage
    .from(NO_INVENTORY_EVIDENCE_BUCKET)
    .upload(destinationPath, file, {
      contentType: photo.type || file.type || "image/png",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message || "Could not upload an item note photo.");

  const nowIso = new Date().toISOString();
  const actor = getVideoReceiptAuditActor();
  const derivativeData = await createAndUploadEvidenceDerivatives(file, NO_INVENTORY_EVIDENCE_BUCKET, destinationPath);
  return {
    bucket: NO_INVENTORY_EVIDENCE_BUCKET,
    path: destinationPath,
    ...derivativeData,
    source_bucket: null,
    source_path: "manual-line-note",
    capture_job_id: null,
    sort_order: index,
    label: `Item note photo - ${line.item_number || "item"}`,
    mime_type: photo.type || file.type || "image/png",
    size_bytes: file.size || photo.size || 0,
    created_at: nowIso,
    signed_by_email: actor,
    metadata: {
      source: "pending_order_line_note",
      manual: true,
      capturedAt: nowIso,
      orderNumber: order.order_number || "",
      buyerUsername: order.buyer_username || "",
      itemNumber: line.item_number || "",
      notePreview: note.slice(0, 180),
    },
  };
}

async function saveLineNote() {
  const line = getLineNoteLine();
  if (!line?.id || !line.order_id) return setLineNoteError("This order line is no longer visible. Refresh pending orders and try again.");
  const note = String($("line-note-text")?.value || "").trim() || (state.lineNotePhotos.length ? "Photo note" : "");
  if (!note) return setLineNoteError("Write a note or add a photo before saving.");
  if (state.lineNoteBusy) return;

  const button = $("save-line-note");
  state.lineNoteBusy = true;
  button?.toggleAttribute("disabled", true);
  setLineNoteError("Saving item note...", "info");

  try {
    const uploadedPhotos = [];
    for (let index = 0; index < state.lineNotePhotos.length; index += 1) {
      const uploaded = await uploadLineNotePhoto(line, state.lineNotePhotos[index], index, note);
      if (uploaded) uploadedPhotos.push(uploaded);
    }

    const { error } = await supabase.rpc("add_pending_order_line_note", {
      _order_line_id: line.id,
      _note: note,
      _photo_attachments: uploadedPhotos,
      _signed_by_email: state.user?.email || state.employee?.display_name || "",
    });
    if (error) throw new Error(error.message || "Could not save the item note.");

    line.line_note_count = getLineNoteCount(line) + 1;
    line.latest_line_note = note;
    state.sharedOrderNoteHistory.delete(line.order_id);
    state.customerTaskNotes = new Map();
    if (state.selectedLine?.id === line.id) {
      state.selectedLine.line_note_count = line.line_note_count;
      state.selectedLine.latest_line_note = note;
      await loadSelectedOrderTasks();
    }

    closeLineNoteModal();
    renderOrders();
    setStatus("Item note saved to the order audit trail.", "success");
  } catch (error) {
    console.error("Could not save line note:", error);
    setLineNoteError(error?.message || "Could not save the item note.");
  } finally {
    state.lineNoteBusy = false;
    button?.toggleAttribute("disabled", false);
  }
}

async function attachVideoReceiptPhotoToPendingLine(payload = {}) {
  const review = await window.PendingPayments?.capture?.(payload);
  if (review) return review;
  const startedAt = nowMs();
  const metadata = payload.metadata || {};
  const screenshot = payload.screenshot || {};
  const line = await findVideoReceiptPhotoLine(metadata);
  if (!line?.id || !line.order_id) {
    const itemNumber = metadata.itemNumber || metadata.selectedItemId || "that item";
    throw new Error(`Could not find pending eBay item ${itemNumber} in OG. Import the latest pending orders report, then try the capture again.`);
  }

  const order = getOrderFromLine(line);
  const blob = getVideoReceiptScreenshotBlob(screenshot);
  const dateFolder = new Date().toISOString().slice(0, 10);
  const orderSegment = safeStorageSegment(order.order_number || line.order_id, "order");
  const itemSegment = safeStorageSegment(metadata.itemNumber || line.item_number || line.id, "item");
  const destinationPath = [
    "video-receipts",
    dateFolder,
    orderSegment,
    `${Date.now()}-${crypto.randomUUID()}-${itemSegment}.png`,
  ].join("/");

  const previewJobs = getReceiptPreviewJobs();
  const [{error: uploadError}, derivativeData] = await Promise.all([
    supabase.storage.from(NO_INVENTORY_EVIDENCE_BUCKET).upload(destinationPath, blob, {
      contentType: blob.type || screenshot.mimeType || "image/png", upsert: false,
    }).catch(error => ({error})),
    previewJobs ? Promise.resolve({}) : createAndUploadEvidenceDerivatives(blob, NO_INVENTORY_EVIDENCE_BUCKET, destinationPath),
  ]);
  if (uploadError) throw new Error(uploadError.message || "Could not save the video receipt screenshot.");
  const uploadedAt = nowMs();

  const savedPhoto = {
    bucket: NO_INVENTORY_EVIDENCE_BUCKET,
    path: destinationPath,
    ...derivativeData,
    source_bucket: null,
    source_path: metadata.videoReceiptUrl || metadata.pageUrl || null,
    capture_job_id: null,
    sort_order: 0,
    label: `Video receipt - ${line.item_number || "item"}`,
    mime_type: blob.type || screenshot.mimeType || "image/png",
    size_bytes: blob.size || 0,
    created_at: new Date().toISOString(),
    signed_by_email: getVideoReceiptAuditActor(),
    metadata: {
      ...(previewJobs ? {receipt_previews_pending: true, orderLineId: line.id} : {}),
      videoReceiptUrl: metadata.videoReceiptUrl || metadata.pageUrl || "",
      eventId: metadata.eventId || "",
      selectedItemId: metadata.selectedItemId || metadata.itemNumber || "",
      capturedAt: screenshot.capturedAt || metadata.capturedAt || new Date().toISOString(),
      videoRect: screenshot.videoRect || null,
    },
  };

  const question = [
    `Video receipt screenshot captured for eBay item ${line.item_number || metadata.itemNumber || "item"}.`,
    metadata.videoReceiptUrl || metadata.pageUrl ? `Receipt: ${metadata.videoReceiptUrl || metadata.pageUrl}` : "",
  ].filter(Boolean).join("\n");

  const {data: taskData, error: taskError} = await supabase.rpc("create_ebay_order_coordination_task", {
    _order_id: line.order_id,
    _order_line_ids: [line.id],
    _assigned_to_user_id: null,
    _priority: "normal",
    _question: question,
    _due_at: order.ship_by_date || null,
    _photo_attachments: [savedPhoto],
    _signed_by_email: state.user?.email || state.employee?.display_name || "",
  });
  if (taskError) throw new Error(taskError.message || "Could not attach the video receipt photo to the order task.");
  const task = Array.isArray(taskData) ? taskData[0] : taskData;
  const committedAt = nowMs();

  // The captured bytes are already local. Do not wait for signed URLs or history reads to show them.
  // Only the persisted storage references above are written to the audit record.
  const capturedUrl = screenshot.base64
    ? `data:${blob.type || "image/png"};base64,${screenshot.base64}` : screenshot.dataUrl;
  const queuePhoto = await rememberVideoReceiptPhotoForQueue(line, {
    ...savedPhoto, previewUrl: capturedUrl, thumbnailUrl: capturedUrl,
  }, metadata, screenshot);
  if (task?.id) {
    if (!state.queueVideoReceiptTasks.some(entry => entry.id === task.id)) {
      state.queueVideoReceiptTasks.push({...task, order_id: line.order_id, order_line_ids: [line.id]});
    }
    // Keep every durably saved capture visible, even if another arrives before its event lookup.
    // There is no event ID yet, so removal stays disabled until the real event is read.
    state.queueVideoReceiptTaskEvents.set(task.id, [{task_id: task.id, order_id: line.order_id,
      photo_attachments: [queuePhoto], created_at: savedPhoto.created_at, signed_by_email: savedPhoto.signed_by_email}]);
  }
  returnToPendingQueueAfterVideoReceiptCapture(line);
  previewJobs?.add({task_id: task?.id, photo: savedPhoto, blob});
  // Hydrate just this receipt's removal details and smaller previews after the durable save.
  void refreshCapturedReceiptDetails(line, savedPhoto, task);
  const timings = {uploadAndMatchMs: uploadedAt - startedAt, auditMs: committedAt - uploadedAt,
    displayMs: nowMs() - committedAt, totalMs: nowMs() - startedAt};
  // Local diagnostic samples contain durations only, never customer or image data.
  window.OGReceiptCaptureTimings = [...(window.OGReceiptCaptureTimings || []).slice(-19), timings];
  logPendingOrderPerf("receipt saved", startedAt, timings);

  return {
    lineId: line.id,
    orderId: line.order_id,
    orderNumber: order.order_number || "",
    itemNumber: line.item_number || metadata.itemNumber || "",
    storagePath: destinationPath,
    photo: savedPhoto,
    saveDurationMs: Math.round(timings.totalMs),
  };
}

async function handleVideoReceiptPhotoTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (!state.ebayTransferReceiverReady) {
    queueEbayTransfer("queuedVideoReceiptPhotoTransfers", payload);
    return;
  }
  if (transferId && state.handledVideoReceiptPhotoTransferIds.has(transferId)) return;
  if (transferId) state.handledVideoReceiptPhotoTransferIds.add(transferId);
  setVideoReceiptPhotoTransferStatus("Saving video receipt photo to OG...");
  postVideoReceiptPhotoTransferStatus({
    transferId,
    phase: "started",
    message: "Pending Orders accepted the video receipt photo.",
  });

  try {
    const attached = await attachVideoReceiptPhotoToPendingLine(payload);
    const captureStartedAt = Number(payload.metadata?.captureStartedAt || 0);
    const elapsed = captureStartedAt > 0 && Date.now() >= captureStartedAt && Date.now() - captureStartedAt < 120000
      ? Date.now() - captureStartedAt : attached.saveDurationMs;
    const message = `Video receipt photo saved for item ${attached.itemNumber || "item"} (${(elapsed / 1000).toFixed(1)}s).`;
    setVideoReceiptPhotoTransferStatus(message, "success");
    postVideoReceiptPhotoTransferStatus({
      transferId,
      ok: true,
      message,
      ...attached,
    });
  } catch (error) {
    console.error("Video receipt photo transfer failed:", error);
    const message = error.message || "Could not save the video receipt photo.";
    setVideoReceiptPhotoTransferStatus(message, "error");
    postVideoReceiptPhotoTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
  }
}

function getEbayCancelProofLineMatches(metadata = {}) {
  const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || metadata.omsOrderId || "");
  const itemNumber = String(metadata.itemNumber || metadata.itemId || "").trim();
  if (!orderNumber && !itemNumber) return [];

  return state.orders.filter((line) => {
    const order = getOrderFromLine(line);
    if (orderNumber && normalizeEbayOrderNumber(order.order_number) !== orderNumber) return false;
    if (itemNumber && String(line.item_number || "").trim() !== itemNumber) return false;
    return true;
  });
}

async function findEbayCancelProofLine(metadata = {}) {
  if (!normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || metadata.omsOrderId || "")) {
    throw new Error("The cancellation screenshot needs an exact eBay order number. Capture the order's cancellation details page again.");
  }
  let matches = getEbayCancelProofLineMatches(metadata);
  if (!matches.length) {
    const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || metadata.omsOrderId || "");
    const itemNumber = String(metadata.itemNumber || metadata.itemId || "").trim();
    await ensureExtensionOrderLinesLoaded({
      orderNumbers: orderNumber ? [orderNumber] : [],
      itemNumber,
    });
    matches = getEbayCancelProofLineMatches(metadata);
  }
  if (!matches.length) return null;
  const openMatch = matches.find(isOpenOrderLine);
  return openMatch || matches[0];
}

function createLocalCancelProofPhoto(blob, metadata = {}, screenshot = {}) {
  const capturedAt = screenshot.capturedAt || metadata.capturedAt || new Date().toISOString();
  const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || metadata.omsOrderId || "");
  const cancelId = String(metadata.cancelId || "").trim();
  const localId = `local:${crypto.randomUUID()}`;
  const previewUrl = URL.createObjectURL(blob);
  return {
    localId,
    file: blob,
    bucket: "",
    path: `ebay-cancel-proof-${safeNoInventoryEvidenceSegment(orderNumber || cancelId, "order")}.png`,
    previewUrl,
    thumbnailUrl: previewUrl,
    label: `eBay cancel proof${orderNumber ? ` - ${orderNumber}` : ""}`,
    mime_type: blob.type || screenshot.mimeType || "image/png",
    created_at: capturedAt,
    metadata: {
      source: "ebay-cancel-confirmation",
      orderNumber,
      cancelId,
      cancellationReason: metadata.cancellationReason || "",
      pageUrl: metadata.pageUrl || "",
      pageTitle: metadata.pageTitle || "",
      capturedAt,
    },
  };
}

function applyEbayCancelProofNote(metadata = {}) {
  const noteEl = $("worker-cancel-order-note");
  if (!noteEl || String(noteEl.value || "").trim()) return;
  const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || metadata.omsOrderId || "");
  const parts = [
    "Canceled on eBay.",
    metadata.cancellationReason ? `Reason: ${metadata.cancellationReason}.` : "",
    metadata.cancelId ? `Cancel ID: ${metadata.cancelId}.` : "",
    orderNumber ? `Order: ${orderNumber}.` : "",
  ].filter(Boolean);
  noteEl.value = parts.join(" ");
}

async function attachEbayCancelProofToWorkerModal(payload = {}) {
  const metadata = payload.metadata || {};
  const screenshot = payload.screenshot || {};
  const blob = getVideoReceiptScreenshotBlob(screenshot);
  if (!blob.size || !blob.type.startsWith("image/")) throw new Error("The cancellation screenshot is empty or unreadable. Please capture it again.");
  const line = await findEbayCancelProofLine(metadata);
  const orderNumber = normalizeEbayOrderNumber(metadata.orderNumber || metadata.orderId || metadata.omsOrderId || "");
  if (!line?.id) {
    throw new Error(`Could not find eBay order ${orderNumber || "from the cancellation page"} in the pending or cancellation queue. Import/sync pending orders, then try again.`);
  }
  if (!isOpenOrderLine(line)) throw new Error(`Order ${orderNumber} is already closed. No cancellation was changed and no proof was attached.`);
  if (state.busy) throw new Error("Wait for the current save to finish, then capture the cancellation proof again.");
  const modalOpen = !$("worker-cancel-order-modal")?.classList.contains("hidden");
  const sameCancellation = modalOpen && state.workerCancelMode === "cancelled"
    && state.workerCancelCandidates.some((candidate) => candidate.order_id === line.order_id);
  if (payload.restoreOnly && !sameCancellation) throw new Error("Cancellation form was closed before draft recovery finished.");
  if (modalOpen && !sameCancellation) throw new Error("Another cancellation or refund is open. Finish or exit that form, then capture this order's proof again.");

  if (!sameCancellation) {
    if (state.selectedLine?.id !== line.id) selectOrderLine(line.id, { openDetail: false });
    openWorkerCancelOrderModal({ lineIds: [line.id], openEbayCancel: false });
  }

  const photo = createLocalCancelProofPhoto(blob, metadata, screenshot);
  photo.transferId = payload.transferId || "";
  state.workerCancelEvidencePhotos.unshift(photo);
  state.workerCancelEvidencePhotoUploadKeys.add(photo.localId);
  renderWorkerCancelEvidencePhotos();
  applyEbayCancelProofNote(metadata);
  setEbayCancelProofTransferStatus("Screenshot ready. Sign and Mark Canceled to save it permanently with this order's history.", "success");
  $("worker-cancel-order-modal")?.classList.add("is-proof-attached");
  window.setTimeout(() => $("worker-cancel-order-note")?.focus(), 120);

  return {
    lineId: line.id,
    orderId: line.order_id || "",
    orderNumber: getOrderFromLine(line).order_number || orderNumber,
    cancelId: metadata.cancelId || "",
  };
}

async function handleEbayCancelProofTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (!state.ebayTransferReceiverReady) {
    queueEbayTransfer("queuedEbayCancelProofTransfers", payload);
    return;
  }
  if (transferId && state.handledEbayCancelProofTransferIds.has(transferId)) return;
  if (transferId) state.handledEbayCancelProofTransferIds.add(transferId);
  setEbayCancelProofTransferStatus("Attaching eBay cancellation proof...");
  postEbayCancelProofTransferStatus({
    transferId,
    phase: "started",
    message: "Pending Orders accepted the eBay cancellation proof transfer.",
  });

  try {
    const attached = await attachEbayCancelProofToWorkerModal(payload);
    postEbayCancelProofTransferStatus({
      transferId,
      ok: true,
      phase: "attached",
      message: `Cancellation proof attached for eBay order ${attached.orderNumber || "order"}.`,
      ...attached,
    });
  } catch (error) {
    if (transferId) state.handledEbayCancelProofTransferIds.delete(transferId);
    console.error("eBay cancellation proof transfer failed:", error);
    const message = error.message || "Could not attach eBay cancellation proof.";
    setEbayCancelProofTransferStatus(message, "error");
    postEbayCancelProofTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
  }
}

async function importEbayCancellationPageTransfer(payload = {}) {
  const cancellations = Array.isArray(payload.cancellations) ? payload.cancellations : [];
  if (!cancellations.length) throw new Error("The extension did not find visible eBay cancellation rows on that page.");
  if (!canImportOrders()) throw new Error("Your OG user is not allowed to import eBay cancellation pages.");

  const metadata = {
    ...(payload.metadata || {}),
    source: payload.metadata?.source || "ebay-cancellations-page",
    cancellationCount: cancellations.length,
    importTimestamp: new Date().toISOString(),
  };

  const { data, error } = await supabase.rpc("import_ebay_order_cancellation_page", {
    _cancellations: cancellations,
    _metadata: metadata,
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw new Error(error.message || "Could not import the eBay cancellation page.");
  const row = Array.isArray(data) ? data[0] || {} : data || {};
  return {
    importedCount: Number(row.imported_count || row.importedCount || 0),
    matchedPendingLines: Number(row.matched_pending_lines || row.matchedPendingLines || 0),
    unmatchedCount: Number(row.unmatched_count || row.unmatchedCount || 0),
  };
}

async function handleEbayCancellationPageTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (!state.ebayTransferReceiverReady) {
    queueEbayTransfer("queuedEbayCancellationTransfers", payload);
    return;
  }
  if (transferId && state.handledEbayCancellationTransferIds.has(transferId)) return;
  if (state.ebayCancellationImportBusy) return;
  if (transferId) state.handledEbayCancellationTransferIds.add(transferId);
  state.ebayCancellationImportBusy = true;
  setEbayCancellationTransferStatus("Importing eBay cancellations page...");
  postEbayCancellationTransferStatus({
    transferId,
    phase: "started",
    message: "Pending Orders accepted the eBay cancellation page transfer.",
  });

  try {
    const result = await importEbayCancellationPageTransfer(payload);
    if (result.matchedPendingLines) {
      const statusFilter = $("order-status-filter");
      if (statusFilter) statusFilter.value = "cancellations";
    }
    await loadOrders();
    const parts = [
      `${result.importedCount.toLocaleString()} cancellation row${result.importedCount === 1 ? "" : "s"} imported`,
      `${result.matchedPendingLines.toLocaleString()} pending line${result.matchedPendingLines === 1 ? "" : "s"} flagged`,
      result.unmatchedCount ? `${result.unmatchedCount.toLocaleString()} not in current pending queue` : "",
    ].filter(Boolean);
    const message = parts.join(", ") || "eBay cancellation page imported.";
    setEbayCancellationTransferStatus(message, result.unmatchedCount ? "info" : "success");
    if (transferId && window.chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage({
        type: "OG_EBAY_CLEAR_PENDING_CANCELLATION_PAGE",
        transferId,
      }).catch(() => null);
    }
    postEbayCancellationTransferStatus({
      transferId,
      ok: true,
      message,
      ...result,
    });
  } catch (error) {
    console.error("eBay cancellation page transfer failed:", error);
    const message = error.message || "Could not import the eBay cancellation page.";
    setEbayCancellationTransferStatus(message, "error");
    postEbayCancellationTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
  } finally {
    state.ebayCancellationImportBusy = false;
  }
}

function getPendingLabelReceiverState() {
  const selectedOrderNumber = normalizeEbayOrderNumber(state.selectedLine?.order?.order_number);
  return {
    pageType: "pending-orders",
    selectedOrderNumber,
    hasOpenSession: Boolean(selectedOrderNumber),
    noInventoryModalOpen: isWorkerNoInventoryModalOpen(),
    receiverReady: state.ebayTransferReceiverReady,
    supportsDirectLabelTransfer: true,
    canAutoRoute: !selectedOrderNumber,
  };
}

function normalizeEbayPriorityBuyerKey(value) {
  return String(value || "").trim().toLowerCase();
}

function getEbayPriorityRank(shipByDate, order = null) {
  const urgency = getOrderUrgency(shipByDate, order);
  if (urgency?.level === "overdue") return 0;
  if (urgency?.level === "today") return 1;
  if (urgency?.level === "tomorrow") return 2;
  if (shipByDate) return 3;
  return 4;
}

function buildEbayPendingPriorityPayload() {
  const groups = new Map();
  state.orders.filter(isOpenOrderLine).forEach((line) => {
    const buyerUsername = String(line.order?.buyer_username || "").trim();
    const buyerKey = normalizeEbayPriorityBuyerKey(buyerUsername || getBuyerKey(line));
    if (!buyerKey) return;

    if (!groups.has(buyerKey)) {
      groups.set(buyerKey, {
        buyerKey,
        buyerUsername: buyerUsername || getBuyerLabel(line),
        orderNumbers: new Set(),
        lines: [],
        pendingLines: 0,
        pendingUnits: 0,
        nextShipBy: "",
        priorityRank: 4,
        priorityLabel: "Pending",
      });
    }

    const group = groups.get(buyerKey);
    const orderNumber = normalizeEbayOrderNumber(line.order?.order_number);
    if (orderNumber) group.orderNumbers.add(orderNumber);
    const remainingQuantity = getRemainingLineQuantity(line) || 0;
    group.pendingLines += 1;
    group.pendingUnits += remainingQuantity;

    const shipBy = line.order?.ship_by_date || "";
    const rank = getEbayPriorityRank(shipBy, line.order);
    const urgency = getOrderUrgency(shipBy, line.order);
    group.lines.push({
      orderNumber,
      itemNumber: line.item_number || "",
      transactionId: line.transaction_id || "",
      itemTitle: line.item_title || "",
      remainingQuantity,
      shippingEligible: !getLineFulfillmentBlock(line) && remainingQuantity > 0,
      shippingBlockReason: getLineFulfillmentBlock(line),
      shipByDate: shipBy,
      priorityRank: rank,
      priorityLabel: urgency?.label || (shipBy ? "Upcoming" : "Pending"),
    });
    if (
      rank < group.priorityRank
      || (rank === group.priorityRank && getShipTimestamp(shipBy) < getShipTimestamp(group.nextShipBy))
    ) {
      group.nextShipBy = shipBy;
      group.priorityRank = rank;
      group.priorityLabel = urgency?.label || (shipBy ? "Upcoming" : "Pending");
    }
  });

  const priorities = [...groups.values()]
    .map((group) => ({
      ...group,
      orderNumbers: [...group.orderNumbers],
    }))
    .sort((a, b) =>
      a.priorityRank - b.priorityRank
      || getShipTimestamp(a.nextShipBy) - getShipTimestamp(b.nextShipBy)
      || a.buyerUsername.localeCompare(b.buyerUsername, undefined, { sensitivity: "base" })
    );

  const urgent = priorities.filter((entry) => entry.priorityRank <= 1);
  return {
    source: "og-pending-orders",
    pageUrl: window.location.href,
    generatedAt: new Date().toISOString(),
    shippingCheckReady: Boolean(state.ebayTransferReceiverReady),
    priorities,
    urgentBuyerCount: urgent.length,
    overdueBuyerCount: priorities.filter((entry) => entry.priorityRank === 0).length,
    dueTodayBuyerCount: priorities.filter((entry) => entry.priorityRank === 1).length,
    urgentLineCount: urgent.reduce((sum, entry) => sum + Number(entry.pendingLines || 0), 0),
    urgentUnitCount: urgent.reduce((sum, entry) => sum + Number(entry.pendingUnits || 0), 0),
  };
}

function setupEbayLabelReceiver() {
  if (state.ebayTransferReceiverSetup) return;
  state.ebayTransferReceiverSetup = true;
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === "OG_EBAY_LABEL_RECEIVER_STATE_REQUEST") {
      window.postMessage({
        type: "OG_EBAY_LABEL_RECEIVER_STATE_RESPONSE",
        requestId: event.data.requestId,
        payload: getPendingLabelReceiverState(),
      }, window.location.origin);
      return;
    }
    if (event.data?.type === "OG_EBAY_PENDING_PRIORITIES_REQUEST") {
      window.postMessage({
        type: "OG_EBAY_PENDING_PRIORITIES_RESPONSE",
        requestId: event.data.requestId,
        payload: buildEbayPendingPriorityPayload(),
      }, window.location.origin);
      return;
    }
    if (event.data?.type === "OG_EBAY_LABEL_TRANSFER") {
      handleEbayLabelTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_AWAITING_REPORT_TRANSFER") {
      handleEbayAwaitingReportTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_VIDEO_RECEIPT_PHOTO_TRANSFER") {
      handleVideoReceiptPhotoTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_CANCEL_PROOF_TRANSFER") {
      handleEbayCancelProofTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_CANCELLATION_PAGE_TRANSFER") {
      handleEbayCancellationPageTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_FOCUS_BUYER") {
      const payload = event.data.payload || {};
      const requestKey = getEbayFocusBuyerRequestKey(payload);
      if (requestKey && state.handledEbayFocusBuyerRequestIds.has(requestKey)) return;
      if (requestKey) {
        state.handledEbayFocusBuyerRequestIds.add(requestKey);
        window.setTimeout(() => state.handledEbayFocusBuyerRequestIds.delete(requestKey), 120000);
      }
      const result = focusEbayBuyerFromVideoReceipt(payload);
      window.postMessage({
        type: "OG_EBAY_FOCUS_BUYER_STATUS",
        payload: {
          ...result,
          requestedAt: payload.requestedAt || null,
        },
      }, window.location.origin);
      return;
    }
  });
}

async function previewSelectedEbayLabel() {
  const label = getSelectedOrderLabelData();
  if (!label.path) return setStatus("No eBay label is attached yet.", "error");
  const url = await getEbayLabelPreviewUrl(label.bucket, label.path);
  if (!url) return setStatus("Could not create a preview link for that label.", "error");
  window.open(url, "_blank", "noopener,noreferrer");
}

function setupEvidencePhotoViewerListeners() {
  $("no-inventory-photo-viewer-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "no-inventory-photo-viewer-modal") closeNoInventoryEvidencePhotoViewer();
  });
  $("close-no-inventory-photo-viewer")?.addEventListener("click", closeNoInventoryEvidencePhotoViewer);
  $("dismiss-no-inventory-photo-viewer")?.addEventListener("click", closeNoInventoryEvidencePhotoViewer);
  $("zoom-in-no-inventory-photo")?.addEventListener("click", () => adjustEvidencePhotoViewerZoom(0.25));
  $("zoom-out-no-inventory-photo")?.addEventListener("click", () => adjustEvidencePhotoViewerZoom(-0.25));
  $("reset-zoom-no-inventory-photo")?.addEventListener("click", resetEvidencePhotoViewerTransform);
  const frame = $("no-inventory-photo-viewer-frame");
  frame?.addEventListener("wheel", zoomEvidencePhotoWithWheel, {passive: false});
  frame?.addEventListener("pointerdown", startEvidencePhotoPan);
  frame?.addEventListener("pointermove", moveEvidencePhotoPan);
  frame?.addEventListener("pointerup", endEvidencePhotoPan);
  frame?.addEventListener("pointercancel", endEvidencePhotoPan);
  frame?.addEventListener("lostpointercapture", endEvidencePhotoPan);
}

function setupListeners() {
  window.PendingPayments?.init(supabase);
  window.PendingBagScan?.init();
  setupLatestFound();
  $("refresh-orders")?.addEventListener("click", async () => {
    clearEbayLaunchFilter({ apply: false });
    clearOrderSearch({ apply: false });
    if ($("order-created-date-filter")?.value) clearOrderCreatedDateFilter({ apply: false });
    await loadOrders();
  });
  $("close-mobile-order-detail")?.addEventListener("click", closeMobileOrderDetail);
  window.addEventListener("resize", syncMobileOrderDetailMode);
  $("ebay-order-sync-check")?.addEventListener("click", () => runEbayOrderApiSync(true));
  $("ebay-order-sync-run")?.addEventListener("click", () => runEbayOrderApiSync(false));
  $("preview-ebay-reconciliation")?.addEventListener("click", () => runEbayReconciliation({ dryRun: true }));
  $("apply-ebay-reconciliation")?.addEventListener("click", () => runEbayReconciliation({ dryRun: false }));
  $("import-ebay-orders")?.addEventListener("click", importEbayOrdersFromCsv);
  $("ebay-orders-file")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    setImportStatus(file ? `Ready to import ${file.name}. Existing pending orders will be checked for missing lines; closed history orders will be skipped.` : "");
  });
  $("order-search")?.addEventListener("input", () => {
    clearEbayLaunchFilter({ apply: false });
    applyOrderFilters();
  });
  $("order-status-filter")?.addEventListener("change", loadOrders);
  $("pending-hold-reason")?.addEventListener("change", () => {
    if ($("pending-hold-release-date")) $("pending-hold-release-date").value = "all";
    clearEbayLaunchFilter({ apply: false });
    applyOrderFilters();
  });
  $("pending-hold-release-date")?.addEventListener("change", () => {
    clearEbayLaunchFilter({ apply: false });
    applyOrderFilters();
  });
  document.querySelectorAll("[data-order-due-filter]").forEach(button => {
    button.addEventListener("click", () => {
      state.orderDueFilter = button.dataset.orderDueFilter;
      clearEbayLaunchFilter({ apply: false });
      applyOrderFilters();
    });
  });
  $("cancellation-review-toggle")?.addEventListener("click", async () => {
    const select = $("order-status-filter");
    if (!select) return;
    select.value = isCancellationReviewMode(select.value) ? "pending" : "cancellations";
    clearEbayLaunchFilter({ apply: false });
    await loadOrders();
  });
  function changeSaleFilter(event) {
    const input = event.currentTarget;
    if (input.id === "order-created-date-filter") {
      $("order-sale-date-filter").value = "";
      state.overnightSales = false;
    } else {
      $("order-created-date-filter").value = "";
      if (input.id === "orders-since-last-night") state.overnightSales = !state.overnightSales;
      else if (!input.value) state.overnightSales = false;
    }
    clearEbayLaunchFilter({ apply: false });
    applyOrderFilters();
  }
  for (const id of ["order-created-date-filter", "order-sale-date-filter"]) {
    const input = $(id);
    input?.addEventListener(input.type === "text" ? "input" : "change", changeSaleFilter);
  }
  $("orders-since-last-night")?.addEventListener("click", changeSaleFilter);
  $("order-date-basis")?.addEventListener("change", changeSaleFilter);
  $("all-sale-dates")?.addEventListener("click", () => clearOrderCreatedDateFilter());
  $("clear-sale-results")?.addEventListener("click", () => clearOrderCreatedDateFilter());
  $("clear-order-created-date-filter")?.addEventListener("click", () => clearOrderCreatedDateFilter());
  $("order-sort")?.addEventListener("change", (event) => {
    state.orderSort = event.target.value;
    window.OGPendingBuyerRefunds?.sortChanged?.();
    applyOrderFilters();
  });
  $("checkout-store-select")?.addEventListener("change", handleCheckoutStoreChange);
  $("admin-clear-order-selection")?.addEventListener("click", clearAdminOrderSelection);
  $("admin-open-ebay-labels")?.addEventListener("click", openAdminSelectedEbayLabelPages);
  $("admin-mark-packed-no-stock")?.addEventListener("click", () => openAdminOrderCloseoutModal("fulfilled_no_inventory"));
  $("admin-mark-cancelled")?.addEventListener("click", () => openAdminOrderCloseoutModal("cancelled"));
  $("admin-select-visible-pending")?.addEventListener("click", () => setVisibleAdminOrderSelection(true));
  $("admin-bulk-cancel")?.addEventListener("click", () => openWorkerCancelOrderModal({ bulk: true }));
  $("close-admin-order-closeout")?.addEventListener("click", closeAdminOrderCloseoutModal);
  $("cancel-admin-order-closeout")?.addEventListener("click", closeAdminOrderCloseoutModal);
  $("confirm-admin-order-closeout")?.addEventListener("click", confirmAdminOrderCloseout);
  $("close-ebay-completed-conflicts")?.addEventListener("click", closeCompletedHistoryConflictsModal);
  $("dismiss-ebay-completed-conflicts")?.addEventListener("click", closeCompletedHistoryConflictsModal);
  $("find-item")?.addEventListener("click", () => {
    clearItemSearchTimer();
    searchInventoryItems();
  });
  $("use-item-checkout")?.addEventListener("click", useItemCheckout);
  $("find-live-lot")?.addEventListener("click", () => {
    clearLiveLotSearchTimer();
    loadLiveLotByScan();
  });
  $("global-find-live-lot")?.addEventListener("click", () => {
    clearLiveLotSearchTimer();
    if (window.PendingBagScan) return window.PendingBagScan.enqueue($("global-live-lot-scan")?.value);
    loadLiveLotByScan($("global-live-lot-scan")?.value);
  });
  $("global-clear-live-lot")?.addEventListener("click", () => {
    if (window.PendingBagScan) return window.PendingBagScan.reset();
    clearLiveLotSelection({ render: true });
    setStatus("Auction bag lookup cleared. Scan the next bag when ready.", "info");
    setTimeout(() => $("global-live-lot-scan")?.focus(), 80);
  });
  $("find-location")?.addEventListener("click", searchSourceLocation);
  $("stage-current-line")?.addEventListener("click", () => stageCurrentLine({ autoAdvance: true }));
  $("multi-item-mode")?.addEventListener("click", () => startPieceCheckout(state.selectedLine?.id));
  $("fulfill-sold-price")?.addEventListener("change", () => {
    const entry = state.stagedFulfillments.get(state.pieceLineId);
    if (entry?.pieces && inPieceMode() && !state.busy && isAdminUser()) entry.soldPrice = parseMoney($("fulfill-sold-price").value) || null;
  });
  $("single-item-mode")?.addEventListener("click", leavePieceMode);
  $("piece-done")?.addEventListener("click", finishPieceLine);
  $("piece-clear-scan")?.addEventListener("click", () => { if (!state.busy) clearPieceScan(); });
  $("piece-list")?.addEventListener("click", event => {
    const button = event.target.closest("[data-piece-change]");
    if (button) changePieceQuantity(Number(button.dataset.index), Number(button.dataset.pieceChange));
  });
  $("cancel-pending-order")?.addEventListener("click", () => openWorkerCancelOrderModal({ openEbayCancel: true }));
  $("stage-without-inventory")?.addEventListener("click", stageLineWithoutInventory);
  $("complete-no-inventory")?.addEventListener("click", openWorkerNoInventoryModal);
  $("fulfill-order")?.addEventListener("click", fulfillSelectedOrder);
  $("fulfill-seller")?.addEventListener("change", persistSelectedLineSeller);
  $("clear-selection")?.addEventListener("click", () => { if (!state.busy) clearSelection(); });
  $("preview-ebay-label")?.addEventListener("click", previewSelectedEbayLabel);
  $("print-ebay-label")?.addEventListener('click', event => {
    const label=getSelectedOrderLabelData();
    void window.shippingLabelPrint.run(event.currentTarget,{bucket:label.bucket,path:label.path,title:`Shipping label ${state.selectedLine?.order?.order_number || ''}`});
  });
  $("open-ebay-label-page")?.addEventListener("click", openSelectedEbayLabelPage);
  $("assign-order-task")?.addEventListener("click", handleSelectedOrderTaskButtonClick);
  $("open-order-task-modal")?.addEventListener("click", () => openOrderTaskModal({ scope: "order" }));
  $("submit-order-task")?.addEventListener("click", submitOrderTask);
  $("cancel-order-task")?.addEventListener("click", closeOrderTaskModal);
  $("close-order-task-modal")?.addEventListener("click", closeOrderTaskModal);
  $("close-order-task-details-modal")?.addEventListener("click", closeOrderTaskDetailsModal);
  $("done-order-task-details-modal")?.addEventListener("click", closeOrderTaskDetailsModal);
  $("add-order-task-update-from-details")?.addEventListener("click", (event) => {
    openOrderTaskModalFromDetails({
      taskId: event.currentTarget.dataset.taskId || "",
      lineId: event.currentTarget.dataset.lineId || "",
    }).catch((error) => {
      console.error("Could not open task update modal:", error);
      setStatus(error?.message || "Could not open the task update form.", "error");
    });
  });
  $("create-order-task-from-details")?.addEventListener("click", (event) => {
    openOrderTaskModalFromDetails({
      taskId: event.currentTarget.dataset.taskId || "",
      lineId: event.currentTarget.dataset.lineId || "",
      createNew: true,
    }).catch((error) => {
      console.error("Could not open new order task modal:", error);
      setStatus(error?.message || "Could not open the new task form.", "error");
    });
  });
  $("order-task-capture-station")?.addEventListener("change", (event) => {
    setSelectedNoInventoryCaptureStation(event.target.value);
  });
  $("refresh-order-task-stations")?.addEventListener("click", () => {
    loadNoInventoryCaptureStations().then(() => {
      setOrderTaskPhotoStatus("Camera stations refreshed.", "info");
    }).catch((error) => setOrderTaskPhotoStatus(error?.message || "Could not refresh stations.", "error"));
  });
  $("request-order-task-photo")?.addEventListener("click", requestOrderTaskPhoto);
  $("order-task-photo-file")?.addEventListener("change", handleOrderTaskPhotoFiles);
  $("select-all-order-task-photos")?.addEventListener("click", () => setAllOrderTaskPhotosSelected(true));
  $("deselect-all-order-task-photos")?.addEventListener("click", () => setAllOrderTaskPhotosSelected(false));
  $("close-manual-video-receipt")?.addEventListener("click", closeManualVideoReceiptModal);
  $("cancel-manual-video-receipt")?.addEventListener("click", closeManualVideoReceiptModal);
  $("save-manual-video-receipt")?.addEventListener("click", saveManualVideoReceipt);
  $("manual-video-receipt-file")?.addEventListener("change", handleManualVideoReceiptFile);
  $("manual-video-receipt-dropzone")?.addEventListener("paste", handleManualVideoReceiptPaste);
  $("manual-video-receipt-modal")?.addEventListener("paste", handleManualVideoReceiptPaste);
  $("clear-manual-video-receipt-photo")?.addEventListener("click", () => {
    clearManualVideoReceiptPhoto();
    setManualVideoReceiptError("");
    setTimeout(() => $("manual-video-receipt-dropzone")?.focus(), 50);
  });
  $("close-line-note")?.addEventListener("click", closeLineNoteModal);
  $("cancel-line-note")?.addEventListener("click", closeLineNoteModal);
  $("save-line-note")?.addEventListener("click", saveLineNote);
  $("refresh-line-note-history")?.addEventListener("click", loadLineNoteHistory);
  $("line-note-photo-file")?.addEventListener("change", handleLineNoteFiles);
  $("line-note-camera")?.addEventListener("change", handleLineNoteFiles);
  $("line-note-dropzone")?.addEventListener("paste", handleLineNotePaste);
  $("line-note-modal")?.addEventListener("paste", handleLineNotePaste);
  $("clear-line-note-photos")?.addEventListener("click", () => {
    clearLineNotePhotos();
    setLineNoteError("");
    setTimeout(() => $("line-note-dropzone")?.focus(), 50);
  });
  $("confirm-item-choice")?.addEventListener("click", confirmItemCandidate);
  $("cancel-item-confirm")?.addEventListener("click", closeItemConfirmModal);
  $("close-item-confirm")?.addEventListener("click", closeItemConfirmModal);
  $("confirm-bundle-review")?.addEventListener("click", () => fulfillSelectedOrder({ skipReview: true }));
  $("cancel-bundle-review")?.addEventListener("click", closeBundleReviewModal);
  $("close-bundle-review")?.addEventListener("click", closeBundleReviewModal);
  $("confirm-worker-no-inventory")?.addEventListener("click", confirmWorkerNoInventoryCompletion);
  $("cancel-worker-no-inventory")?.addEventListener("click", closeWorkerNoInventoryModal);
  $("close-worker-no-inventory")?.addEventListener("click", closeWorkerNoInventoryModal);
  $("confirm-worker-cancel-order")?.addEventListener("click", confirmWorkerCancelOrder);
  $("open-ebay-cancel-flow")?.addEventListener("click", () => openEbayCancelFlowForWorkerModal());
  $("cancel-worker-cancel-order")?.addEventListener("click", closeWorkerCancelOrderModal);
  $("close-worker-cancel-order")?.addEventListener("click", closeWorkerCancelOrderModal);
  $("select-all-worker-cancel-order")?.addEventListener("click", () => setAllWorkerCancelOrderLines(true));
  $("deselect-all-worker-cancel-order")?.addEventListener("click", () => setAllWorkerCancelOrderLines(false));
  $("worker-cancel-capture-station")?.addEventListener("change", (event) => {
    setSelectedNoInventoryCaptureStation(event.target.value);
  });
  $("refresh-worker-cancel-stations")?.addEventListener("click", () => {
    loadNoInventoryCaptureStations().then(() => {
      setWorkerCancelPhotoStatus("Camera stations refreshed.", "info");
    }).catch((error) => setWorkerCancelPhotoStatus(error?.message || "Could not refresh stations.", "error"));
  });
  $("request-worker-cancel-photo")?.addEventListener("click", requestWorkerCancelEvidencePhoto);
  $("worker-cancel-evidence-file")?.addEventListener("change", handleWorkerCancelEvidenceFiles);
  $("select-all-worker-cancel-photos")?.addEventListener("click", () => setAllWorkerCancelEvidencePhotosSelected(true));
  $("deselect-all-worker-cancel-photos")?.addEventListener("click", () => setAllWorkerCancelEvidencePhotosSelected(false));
  $("select-all-worker-no-inventory")?.addEventListener("click", () => setAllWorkerNoInventoryLines(true));
  $("deselect-all-worker-no-inventory")?.addEventListener("click", () => setAllWorkerNoInventoryLines(false));
  $("no-inventory-capture-station")?.addEventListener("change", (event) => {
    setSelectedNoInventoryCaptureStation(event.target.value);
  });
  $("refresh-no-inventory-stations")?.addEventListener("click", () => loadNoInventoryCaptureStations());
  $("request-no-inventory-photo")?.addEventListener("click", requestNoInventoryEvidencePhoto);
  document.querySelectorAll("[data-completion-source]").forEach(button => {
    button.addEventListener("click", () => openCompletionPhotos(
      getCompletionPhotoLines(button.dataset.completionSource), button.dataset.completionPicker || ""
    ));
  });
  document.querySelectorAll('[data-phone-camera]:not([data-phone-camera="buyer"])').forEach(button => {
    button.addEventListener("click", () => sendOrderToPhone(button.dataset.phoneCamera === "photos"
      ? getCompletionPhotoController().lines : getCompletionPhotoLines(button.dataset.phoneCamera)));
  });
  document.querySelectorAll("[data-order-label-source]").forEach(button => {
    button.addEventListener("click", () => {
      const source = button.dataset.orderLabelSource;
      const lines = source === "selected" ? [state.selectedLine].filter(Boolean) : getCompletionPhotoLines(source);
      const status = $(`${source}-shipping-label-status`);
      if (status) status.textContent = lines.length ? "" : "Select at least one order item before adding its shipping label.";
      openOrderShippingLabels(lines, button.dataset.orderLabelPicker || "");
    });
  });
  $("select-all-no-inventory-photos")?.addEventListener("click", () => setAllNoInventoryEvidencePhotosSelected(true));
  $("deselect-all-no-inventory-photos")?.addEventListener("click", () => setAllNoInventoryEvidencePhotosSelected(false));

  $("item-scan")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      clearItemSearchTimer();
      searchInventoryItems();
    }
  });

  $("item-scan")?.addEventListener("input", scheduleItemSearch);

  $("live-lot-scan")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      clearLiveLotSearchTimer();
      loadLiveLotByScan();
    }
  });
  $("live-lot-scan")?.addEventListener("input", () => scheduleLiveLotSearch("live-lot-scan"));

  $("global-live-lot-scan")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      clearLiveLotSearchTimer();
      if (window.PendingBagScan) return window.PendingBagScan.enqueue($("global-live-lot-scan")?.value);
      loadLiveLotByScan($("global-live-lot-scan")?.value);
    }
  });
  $("global-live-lot-scan")?.addEventListener("input", () => {
    if (!window.PendingBagScan) return scheduleLiveLotSearch("global-live-lot-scan");
    clearLiveLotSearchTimer();
    const term = $("global-live-lot-scan")?.value;
    if (term?.trim()) state.liveLotSearchTimer = setTimeout(() => window.PendingBagScan.enqueue(term), 700);
  });

  $("location-scan")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      searchSourceLocation();
    }
  });
  $("location-scan")?.addEventListener("input", scheduleSourceLocationSearch);

  $("fulfill-quantity")?.addEventListener("input", () => {
    if (state.selectedStockRow) scheduleQuantityAutoStage();
  });

  $("fulfill-quantity")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      stageCurrentLine({ autoAdvance: true, autoReview: true });
    }
  });

  $("fulfill-notes")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      fulfillSelectedOrder();
    }
  });

  $("item-confirm-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "item-confirm-modal") closeItemConfirmModal();
  });

  $("bundle-review-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "bundle-review-modal") closeBundleReviewModal();
  });

  $("worker-no-inventory-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "worker-no-inventory-modal") closeWorkerNoInventoryModal();
  });

  $("worker-cancel-order-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "worker-cancel-order-modal") closeWorkerCancelOrderModal();
  });

  $("order-task-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "order-task-modal") closeOrderTaskModal();
  });

  $("order-task-details-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "order-task-details-modal") closeOrderTaskDetailsModal();
  });

  $("manual-video-receipt-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "manual-video-receipt-modal") closeManualVideoReceiptModal();
  });

  $("saved-evidence-videos-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "saved-evidence-videos-modal") closeSavedEvidenceVideosModal();
  });
  $("close-saved-evidence-videos")?.addEventListener("click", closeSavedEvidenceVideosModal);
  $("dismiss-saved-evidence-videos")?.addEventListener("click", closeSavedEvidenceVideosModal);

  $("line-note-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "line-note-modal") closeLineNoteModal();
  });

  setupEvidencePhotoViewerListeners();

  $("admin-order-closeout-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "admin-order-closeout-modal") closeAdminOrderCloseoutModal();
  });

  $("ebay-completed-conflicts-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "ebay-completed-conflicts-modal") closeCompletedHistoryConflictsModal();
  });

  $("admin-order-closeout-password")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      confirmAdminOrderCloseout();
    }
  });

  $("worker-cancel-order-password")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      confirmWorkerCancelOrder();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!$("phone-camera-pair-modal")?.classList.contains("hidden")) {
      if (event.key === "Escape") {event.preventDefault();phoneCameraDesktop?.close();}
      return;
    }
    if (!$("no-inventory-photo-viewer-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        closeNoInventoryEvidencePhotoViewer();
      }
      return;
    }

    if (!$("order-shipping-labels-modal")?.classList.contains("hidden")) {
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        getOrderShippingLabelController()?.close();
      }
      return;
    }

    if (!$("completion-photos-modal")?.classList.contains("hidden")) {
      if (event.key === "Escape") {
        event.preventDefault();
        getCompletionPhotoController()?.close();
      }
      return;
    }

    if (!$("saved-evidence-videos-modal")?.classList.contains("hidden")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSavedEvidenceVideosModal();
      }
      return;
    }

    if (!$("admin-order-closeout-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        confirmAdminOrderCloseout();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeAdminOrderCloseoutModal();
      }
      return;
    }

    if (!$("ebay-completed-conflicts-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        closeCompletedHistoryConflictsModal();
      }
      return;
    }

    if (!$("order-task-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        submitOrderTask();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeOrderTaskModal();
      }
      return;
    }

    if (!$("order-task-details-modal")?.classList.contains("hidden")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeOrderTaskDetailsModal();
      }
      return;
    }

    if (!$("manual-video-receipt-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        saveManualVideoReceipt();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeManualVideoReceiptModal();
      }
      return;
    }

    if (!$("line-note-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        saveLineNote();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeLineNoteModal();
      }
      return;
    }

    if (!$("worker-no-inventory-modal")?.classList.contains("hidden")) {
      const target = event.target;
      const targetTag = target?.tagName?.toLowerCase();
      const skipEnter = targetTag === "textarea"
        || targetTag === "input"
        || (targetTag === "button" && target?.id !== "confirm-worker-no-inventory");
      if (event.key === "Enter" && !skipEnter) {
        event.preventDefault();
        confirmWorkerNoInventoryCompletion();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeWorkerNoInventoryModal();
      }
      return;
    }

    if (!$("worker-cancel-order-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        confirmWorkerCancelOrder();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeWorkerCancelOrderModal();
      }
      return;
    }

    if (!$("item-confirm-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter") {
        event.preventDefault();
        confirmItemCandidate();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeItemConfirmModal();
      }
      return;
    }

    if (!$("bundle-review-modal")?.classList.contains("hidden")) {
      if (event.key === "Enter") {
        event.preventDefault();
        fulfillSelectedOrder({ skipReview: true });
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeBundleReviewModal();
      }
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await waitForSupabaseReady();
  const phoneSession = window.OGPhoneCamera?.sessionIdFromUrl();
  if (phoneSession) {
    document.body.classList.add("phone-camera-mode");
    $("phone-camera-home").classList.remove("hidden");
    // A phone needs only its explicit order scope, never the entire packing queue.
    phoneCameraReceiver = window.OGPhoneCamera.createReceiver({
      sessionId: phoneSession, getClient: () => supabase,
      onUser: user => {state.user = user;}, getPhotoController: getCompletionPhotoController,
    });
    // Photo previews use the same close controls as the full packing screen.
    setupEvidencePhotoViewerListeners();
    await phoneCameraReceiver.connect();
    return;
  }
  setupEbayLabelReceiver();
  const ok = await loadCurrentWorker();
  if (!ok) return;
  const refreshPromises = async () => {
    if (document.hidden) return;
    state.customerTaskNotes = new Map();
    const groups = groupLinesByBuyer(state.filteredOrders);
    await Promise.all([...document.querySelectorAll('.buyer-order-card')].map(card => {
      const group = groups.find(group => group.key === card.dataset.buyerKey);
      const rect = card.getBoundingClientRect();
      if (state.orderNotesObserver && (rect.bottom < -300 || rect.top > window.innerHeight + 300)) {
        state.orderNotesObserver.observe(card);
        return;
      }
      return group && hydrateBuyerGroupNotes(card, group);
    }));
  };
  window.OGBuyerTasks?.init({client:supabase,userId:state.user.id,onSaved:refreshPromises});
  window.OGBuyerPromiseCheckout?.init({client:supabase,onSaved:refreshPromises});
  window.OGExtraShipments?.init(supabase,state.user);
  window.addEventListener('focus', refreshPromises);
  setupDashboardShell();
  setupImportVisibility();
  setupListeners();
  window.OGPendingBuyerRefunds?.init({client:supabase,getLines:()=>state.orders,onChange:applyOrderFilters});
  state.launchOrderTaskId = getRequestedOrderTaskId();
  loadOrderTaskAssignees().catch((error) => console.warn("Could not preload order task assignees:", error));
  loadPackingSellerDirectory().catch((error) => console.warn("Could not preload seller directory:", error));
  clearOrderSearch({ apply: false });
  clearOrderCreatedDateFilter({ apply: false });
  window.PendingOrderChats?.start({client:supabase,userId:state.user.id,getLines:()=>state.orders});
  window.OGPendingBatches?.start();
  await Promise.all([loadCheckoutStores(), loadOrders()]);
  startFinanceQueueStatus();
  window.EbayAutoSync?.start({db:supabase,refresh:()=>$("refresh-orders")?.click()});
  const bagParams = new URLSearchParams(window.location.search);
  if (bagParams.get("bag")) {
    if (window.PendingBagScan && !bagParams.get("bagLine")) await window.PendingBagScan.enqueue(bagParams.get("bag"));
    else {
      await loadLiveLotByScan(bagParams.get("bag"), {search:bagParams.get("bagSearch") || ""});
      await openRequestedBagOrder(bagParams);
    }
  }
  const openedTask = await openRequestedOrderTask();
  if (!openedTask) {
    const requestedOrders = getRequestedEbayOrderNumbers();
    if (requestedOrders.length) await applyEbayLaunchOrderSelection();
    else if (!applyRequestedEbayBuyerSelection()) window.OGPendingBatches?.openLinkedBatch();
  }
  markEbayTransferReceiverReady();
  startItemSearchUpdates();
  startOrderDeadlineUpdates();
  window.OGOrderWatches?.start();
  window.OGPendingWork?.start();
  getReceiptPreviewJobs()?.start();
  if (window.lucide) window.lucide.createIcons();
});
