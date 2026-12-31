const state = {
  user: null,
  employee: null,
  lines: [],
  historyFinancials: new Map(),
  historyCheckoutTransactions: [],
  historyFinancialsStatus: "idle",
  adminEvents: [],
  revertEvents: [],
  labelEvents: [],
  returnCases: [],
  returnEvents: [],
  returnTasks: [],
  returnTaskEvents: [],
  returnMessages: [],
  returnTaskSearchIndex: new Map(),
  expandedReturnTaskIds: new Set(),
  returnTaskHydratingIds: new Set(),
  returnMessageLoadedTaskIds: new Set(),
  returnMessageLoadingTaskIds: new Set(),
  returnTaskLines: new Map(),
  returnTaskOrderEvents: [],
  relatedOrderTasks: [],
  relatedOrderTaskEvents: [],
  returnAssignees: [],
  historyOrderTaskAssignees: [],
  activeHistoryOrderTaskGroup: null,
  activeHistoryOrderTaskGroupKey: "",
  historyOrderTaskPreviewUrls: [],
  activeHistoryExtraPhotoGroup: null,
  activeHistoryExtraPhotoGroupKey: "",
  historyExtraEvidencePastedFiles: [],
  historyExtraPhotoPreviewUrls: [],
  returnTaskLaunchApplied: false,
  relatedAdminEvents: [],
  relatedRevertEvents: [],
  relatedLabelEvents: [],
  relatedReturnEvents: [],
  filteredLines: [],
  historyLineSearchIndex: new Map(),
  historySearchRelatedLineIds: new Set(),
  adminCloseoutLineIds: new Set(),
  selectedRevertLineIds: [],
  returnModalLineIds: [],
  returnSelectedLineIds: new Set(),
  returnDestinationLocation: null,
  returnLocations: [],
  returnCaptureStations: [],
  selectedReturnCaptureStationId: "",
  returnEvidencePhotos: [],
  returnEvidencePhotoUploadKeys: new Set(),
  returnCaptureBusy: false,
  activeReturnTransfer: null,
  queuedHistoryReturnTransfers: [],
  queuedHistoryReturnMessageTransfers: [],
  handledReturnTransferIds: new Set(),
  handledReturnMessageTransferIds: new Set(),
  processingReturnTransferIds: new Set(),
  lastReturnImportSummary: null,
  awaitingLabelGroup: null,
  queuedHistoryLabelTransfers: [],
  pendingHistoryLabelReplacement: null,
  pendingHistoryExtraLabelTransfer: null,
  historyLoaded: false,
  labelPreviewUrls: new Map(),
  handledLabelTransferIds: new Set(),
  labelBusy: false,
  labelBackfillBusy: false,
  accountHistorySyncBusy: false,
  historySearchUserEdited: false,
  historyLoadedTargetedSearch: false,
  historyLoadedAllDatesSearch: false,
  historySearchReadyForNextScan: false,
  historySearchReadyValue: "",
  expandedHistoryGroupIds: new Set(),
  targetHistoryReturnLineIds: new Set(),
  autoExpandedHistoryReturnLineGroups: new Set(),
  targetHistoryFocus: null,
  autoExpandedHistoryFocusGroups: new Set(),
  historyFocusScrolled: false,
  lastBarcodeLookupMissLog: "",
  busy: false,
};

let evidencePhotoViewerReturnFocus = null;
let historyTargetedSearchTimer = null;
let historyNextScanReadyTimer = null;
let historyLoadVersion = 0;
let proofTrailRenderVersion = 0;
let proofTrailPhotoObserver = null;
const evidencePhotoViewerState = {
  zoom: 1,
  panX: 0,
  panY: 0,
  panning: false,
  panStart: null,
};
const EBAY_LABEL_BUCKET = "ebay-labels";
const EXTRA_LABEL_EVIDENCE_BUCKET = "order-evidence-photos";
const EBAY_RETURN_EVIDENCE_BUCKET = "ebay-return-evidence";
const RETURN_CAPTURE_STATION_TABLE = "capture_stations";
const RETURN_CAPTURE_JOB_TABLE = "capture_jobs";
const RETURN_CAPTURE_PHOTO_TABLE = "capture_job_photos";
const RETURN_CAPTURE_POLL_TIMEOUT_MS = 60 * 60 * 1000;
const RETURN_CAPTURE_POLL_INTERVAL_MS = 1500;
const RETURN_CAPTURE_PHOTO_SETTLE_MS = 3000;
const RETURN_EVIDENCE_SIGNED_URL_TTL_SECONDS = 60 * 60;
const RETURN_THUMBNAIL_TRANSFORM = { width: 260, height: 260, resize: "contain", quality: 60 };
const HISTORY_EVIDENCE_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif", "gif"]);
const HISTORY_EVIDENCE_VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "webm", "ogg"]);
const HISTORY_EVIDENCE_DOCUMENT_EXTENSIONS = new Set(["pdf"]);
const RETURN_EXTERNAL_NAV_RESTORE_KEY = "ogReturnExternalNavigationRestore";
const RETURN_ACTIVE_TASK_STATUSES = new Set(["open", "assigned", "in_progress", "blocked", "deferred", "completed_by_employee", "sent_back_for_rework"]);
const RETURN_INACTIVE_TASK_STATUSES = new Set(["resolved", "closed", "cancelled"]);
const TRACKING_NUMBER_PATTERN = /\b\d{20,30}\b/g;
const FORMATTED_TRACKING_NUMBER_PATTERN = /\b\d{2,4}(?:[\s-]+\d{2,4}){4,8}\b/g;
const BARCODE_GROUP_SEPARATOR = String.fromCharCode(29);
const BARCODE_SUFFIX_MIN_LENGTH = 12;
const BARCODE_SUFFIX_MAX_CANDIDATE_LENGTH = 40;
const BARCODE_LOOKUP_CANDIDATE_LIMIT = 80;
const ORDER_HISTORY_PAGE_SIZE = 500;
const ORDER_HISTORY_MAX_LINES = 5000;
const ORDER_HISTORY_MAX_BUYER_ORDERS = 2500;
const ORDER_HISTORY_RELATED_ID_CHUNK_SIZE = 150;
const ORDER_HISTORY_LINE_SELECT = `
  id,
  order_id,
  item_number,
  transaction_id,
  item_title,
  custom_label,
  quantity,
  sold_for,
  shipping_and_handling,
  total_price,
  net_payout,
  line_status,
  internal_item_id,
  stock_location_row_id,
  location_id,
  fulfilled_quantity,
  fulfilled_by,
  fulfilled_by_email,
  fulfilled_at,
  raw_payload,
  sale_id,
  sale_item_id,
  stock_transaction_id,
  notes,
  ebay_orders!inner(
    id,
    order_number,
    sales_record_number,
    buyer_username,
    buyer_name,
    sale_date,
    paid_on_date,
    ship_by_date,
    shipped_on_date,
    status,
    shipping_and_handling,
    seller_collected_tax,
    ebay_collected_tax,
    ebay_collected_charges,
    total_price,
    net_payout,
    tracking_number,
    ebay_shipment_id,
    label_status,
    label_storage_bucket,
    label_file_path,
    label_uploaded_at,
    label_metadata,
    raw_payload
  )
`;

function $(id) {
  return document.getElementById(id);
}

function isReturnsWorkbenchPage() {
  return document.body?.dataset?.page === "ebay-returns"
    || /\/ebay-returns\.html$/i.test(window.location.pathname || "");
}

function isModalOpen(id) {
  const element = $(id);
  return Boolean(element && !element.classList.contains("hidden"));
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

const historyMoneyFormatter = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const historyDateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const historyDateOnlyFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric",
});

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "$0.00";
  return historyMoneyFormatter.format(number);
}

function parseMoney(value) {
  const number = Number(String(value || "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return historyDateTimeFormatter.format(date);
}

function formatDateOnly(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return historyDateOnlyFormatter.format(date);
}

function toDateInputValue(date = new Date()) {
  const copy = new Date(date);
  copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());
  return copy.toISOString().slice(0, 10);
}

function getMondayOfCurrentWeek(date = new Date()) {
  const copy = new Date(date);
  const day = copy.getDay();
  const daysSinceMonday = (day + 6) % 7;
  copy.setDate(copy.getDate() - daysSinceMonday);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function getDateRange() {
  const fromValue = $("history-from")?.value || toDateInputValue();
  const toValue = $("history-to")?.value || fromValue;
  const from = new Date(`${fromValue}T00:00:00`);
  const to = new Date(`${toValue}T23:59:59.999`);
  return {
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
  };
}

function chunkArray(items = [], size = 100) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function uniqueById(rows = []) {
  const byId = new Map();
  rows.forEach((row) => {
    const key = row?.id || JSON.stringify(row);
    if (key && !byId.has(key)) byId.set(key, row);
  });
  return [...byId.values()];
}

// History datasets are replaced after each load. Index their relationships once
// instead of scanning every task/event for every line and buyer group. Keep row
// order and duplicates intact; callers own their existing deduplication rules.
const historyRowIndexes = new WeakMap();
function getHistoryRowsByKeys(rows, field, keys = []) {
  const wanted = keys.filter(Boolean);
  if (!wanted.length || !rows.length) return [];
  let indexes = historyRowIndexes.get(rows);
  if (!indexes || indexes.length !== rows.length) {
    indexes = { length: rows.length, fields: new Map() };
    historyRowIndexes.set(rows, indexes);
  }
  let index = indexes.fields.get(field);
  if (!index) {
    index = new Map();
    rows.forEach((row, position) => {
      const values = Array.isArray(row[field]) ? row[field] : [row[field]];
      new Set(values.filter(Boolean)).forEach((value) => {
        if (!index.has(value)) index.set(value, []);
        index.get(value).push(position);
      });
    });
    indexes.fields.set(field, index);
  }
  const positions = new Set(wanted.flatMap((key) => index.get(key) || []));
  return [...positions].sort((a, b) => a - b).map((position) => rows[position]);
}

function getOrderFromLine(line) {
  const order = line?.ebay_orders || line?.order || {};
  return Array.isArray(order) ? order[0] || {} : order;
}

function normalizeLine(row) {
  const order = getOrderFromLine(row);
  const labelSearchText = getLabelMetadataSearchText(row.label_metadata, order.label_metadata);
  const apiSourceLabel = getEbayHistoryApiSourceLabel(row);
  const financePayload = getFinancePayload(row);
  return {
    ...row,
    order,
    searchText: buildHistorySearchText([
      row.item_title,
      row.item_number,
      row.transaction_id,
      row.custom_label,
      row.quantity,
      row.fulfilled_quantity,
      row.sold_for,
      row.total_price,
      row.line_status,
      getLineStatusLabel(row),
      row.fulfilled_by_email,
      row.fulfilled_at,
      row.notes,
      order.order_number,
      order.buyer_username,
      order.buyer_name,
      order.sales_record_number,
      order.sale_date,
      order.paid_on_date,
      order.ship_by_date,
      order.status,
      order.tracking_number,
      apiSourceLabel,
      financePayload?.statusLabel,
      financePayload?.status,
      labelSearchText,
    ]),
  };
}

function getEbayHistoryApiSourceLabel(line = {}) {
  const order = getOrderFromLine(line);
  const source = String(line?.raw_payload?.source || order?.raw_payload?.source || "").trim();
  if (source === "ebay_account_history_sync") return "Synced from eBay API archive";
  if (source === "ebay_buyer_history_sync") return "Synced from eBay API buyer scan";
  if (source.includes("ebay")) return "Synced from eBay API";
  return "";
}

function isEbayApiHistoryLine(line = {}) {
  const order = getOrderFromLine(line);
  const source = String(line?.raw_payload?.source || order?.raw_payload?.source || "").trim();
  return source === "ebay_account_history_sync" || source === "ebay_buyer_history_sync";
}

function getValidDateValue(...values) {
  for (const value of values) {
    const text = String(value || "").trim();
    if (!text) continue;
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return text;
  }
  return "";
}

const historyPurchaseDayFormatter = new Intl.DateTimeFormat('en-US', {year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
const historyPurchaseTimeFormatter = new Intl.DateTimeFormat('en-US', {
  year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:'America/New_York',timeZoneName:'short'
});
// Purchase time is independent of payment, packing, and history completion time.
function historyDateOnly(value) {
  const text = String(value || '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const slash = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const named = text.match(/^([A-Za-z]{3})-(\d{1,2})-(\d{2,4})$/);
  if (!iso && !slash && !named) return '';
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  let year = Number(iso ? iso[1] : slash ? slash[3] : named[3]);
  if (year < 100) year += 2000;
  const month = iso ? Number(iso[2])-1 : slash ? Number(slash[1])-1 : months.indexOf(named[1].toLowerCase());
  const day = Number(iso ? iso[3] : slash ? slash[2] : named[2]);
  const date = new Date(Date.UTC(year, month, day, 12));
  return month >= 0 && date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date.toISOString() : '';
}

function getHistoryPurchaseTime(line = {}) {
  const order = getOrderFromLine(line), raw = order.raw_payload || {};
  const valid = value => value && Number.isFinite(Date.parse(value));
  const precise = value => valid(value) && /T\d{2}:\d{2}/.test(value) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const apiDate = [raw.order?.creationDate, raw.ebay_order_dates?.sale_date].find(precise);
  const sale = order.sale_date;
  let value = raw.date_precision?.sale_date === 'timestamp' && precise(sale) ? sale : apiDate || sale;
  if (!valid(value)) return {value:'', text:'Purchase time unavailable', precision:'unknown'};
  const originalDay = historyDateOnly(Object.entries(raw.first_row || {}).find(([key]) => key.trim().toLowerCase() === 'sale date')?.[1]);
  const dateOnly = !apiDate && (raw.date_precision?.sale_date === 'day' || historyDateOnly(value)
    || (raw.date_precision?.sale_date !== 'timestamp' && originalDay && Date.parse(originalDay) === Date.parse(value)));
  if (dateOnly) {
    value = historyDateOnly(value) || value;
    return {value, precision:'day', text:historyPurchaseDayFormatter.format(new Date(value)) + ' · time not provided'};
  }
  if (!precise(value)) return {value:'',text:'Purchase time unavailable',precision:'unknown'};
  return {value, precision:'timestamp', text:historyPurchaseTimeFormatter.format(new Date(value))};
}

function getHistoryLiveShowUrl(receiptUrl) {
  if (!receiptUrl) return '';
  const url = new URL(receiptUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set('playback','true');
  return url.toString();
}

function getHistoryLineTimelineAt(line = {}) {
  const order = getOrderFromLine(line);
  const apiOrder = order?.raw_payload?.order || {};
  if (isEbayApiHistoryLine(line)) {
    if (line.line_status === "cancelled") {
      return getValidDateValue(
        apiOrder?.cancelStatus?.cancelCloseDate,
        apiOrder?.cancelStatus?.cancelCompletedDate,
        apiOrder?.cancelStatus?.cancelRequestDate,
        apiOrder?.cancelStatus?.cancelDate,
        order.paid_on_date,
        order.sale_date,
        apiOrder?.creationDate,
        line.fulfilled_at
      );
    }
    return getValidDateValue(
      order.paid_on_date,
      order.sale_date,
      apiOrder?.paymentSummary?.payments?.[0]?.paymentDate,
      apiOrder?.creationDate,
      line.fulfilled_at
    );
  }
  return getValidDateValue(line.fulfilled_at, order.shipped_on_date, order.paid_on_date, order.sale_date);
}

function getHistoryLineTimelineText(line = {}) {
  const dateText = formatDateTime(getHistoryLineTimelineAt(line));
  if (isEbayApiHistoryLine(line)) {
    if (line.line_status === "cancelled") return `eBay cancel date ${dateText}`;
    return `eBay archive date ${dateText}`;
  }
  return dateText;
}

function getHistoryGroupTimelineText(group = {}) {
  if (group.completion) return `Completed ${formatDateTime(group.completion.completedAt)}`;
  if (group.shippedAt) return `Shipped ${formatDateTime(group.shippedAt)}`;
  const allApi = (group.lines || []).length > 0 && (group.lines || []).every(isEbayApiHistoryLine);
  const dateText = formatDateTime(group.latestAt);
  if (allApi) return `eBay archive date ${dateText}`;
  return `Closed ${dateText}`;
}

function unique(values) {
  return [...new Set((values || []).filter(Boolean).map(String))];
}

function normalizeTrackingNumber(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return /^\d{20,30}$/.test(digits) ? digits : "";
}

function normalizeBarcodeSeparators(value) {
  return String(value || "")
    .replace(/\u241d/g, BARCODE_GROUP_SEPARATOR)
    .replace(/\u00e2\u0090\u009d/g, BARCODE_GROUP_SEPARATOR);
}

function stripBarcodeScannerPrefix(value) {
  return String(value || "").trim().replace(/^\][A-Za-z0-9]{2}/, "");
}

function normalizeBarcode(value) {
  return stripBarcodeScannerPrefix(normalizeBarcodeSeparators(value))
    .split(BARCODE_GROUP_SEPARATOR)
    .join("")
    .replace(/[\s-]/g, "");
}

function extractCandidateAfterBarcodeSeparator(rawValue) {
  const raw = stripBarcodeScannerPrefix(normalizeBarcodeSeparators(rawValue));
  if (!raw.includes(BARCODE_GROUP_SEPARATOR)) return null;
  const parts = raw.split(BARCODE_GROUP_SEPARATOR);
  return normalizeBarcode(parts[parts.length - 1]);
}

function getBarcodeLookupCandidates(value) {
  const candidates = [];
  const separatorCandidate = extractCandidateAfterBarcodeSeparator(value);
  const normalizedScan = normalizeBarcode(value).replace(/[^a-z0-9]/gi, "");

  if (separatorCandidate && separatorCandidate.length >= BARCODE_SUFFIX_MIN_LENGTH) {
    candidates.push(separatorCandidate);
  }

  if (normalizedScan.length >= BARCODE_SUFFIX_MIN_LENGTH) {
    const maxLength = Math.min(normalizedScan.length, BARCODE_SUFFIX_MAX_CANDIDATE_LENGTH);
    for (let length = maxLength; length >= BARCODE_SUFFIX_MIN_LENGTH; length -= 1) {
      candidates.push(normalizedScan.slice(-length));
    }
  }

  return unique(candidates).slice(0, BARCODE_LOOKUP_CANDIDATE_LIMIT);
}

function getBarcodeLookupDebug(rawValue) {
  return {
    rawScan: String(rawValue || ""),
    normalizedScan: normalizeBarcode(rawValue),
    separatorCandidate: extractCandidateAfterBarcodeSeparator(rawValue),
    suffixCandidates: getBarcodeLookupCandidates(rawValue).slice(0, 12),
  };
}

function logBarcodeLookupMiss(rawValue, context = "order-history") {
  const rawScan = String(rawValue || "").trim();
  if (!rawScan) return;
  const key = `${context}:${rawScan}`;
  if (state.lastBarcodeLookupMissLog === key) return;
  state.lastBarcodeLookupMissLog = key;
  console.info("No order found for scanned barcode", {
    context,
    ...getBarcodeLookupDebug(rawScan),
  });
}

function getHistorySearchNeedles(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return [];
  const compact = raw.replace(/[\s-]+/g, "");
  const digits = raw.replace(/\D/g, "");
  return unique([
    raw,
    compact && compact !== raw ? compact : "",
    digits.length >= 6 && digits !== raw && digits !== compact ? digits : "",
  ]);
}

function getHistorySearchTextParts(values = []) {
  const chunks = (Array.isArray(values) ? values : [values])
    .flatMap(flattenLabelMetadataValues)
    .filter(Boolean)
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  return unique(chunks.flatMap(getHistorySearchNeedles));
}

function buildHistorySearchText(values = []) {
  return getHistorySearchTextParts(values).join(" ");
}

function historySearchTextIncludes(haystack, term) {
  const text = String(haystack || "").toLowerCase();
  const needles = getHistorySearchNeedles(term);
  if (!needles.length || needles.some((needle) => text.includes(needle))) return true;
  const trackingPart = window.OGTrackingSearch?.needle(term);
  if (trackingPart && text.includes(trackingPart)) return true;
  if (!historySearchLooksLikeLabelScan(term)) return false;
  return getBarcodeLookupCandidates(term)
    .map((candidate) => candidate.toLowerCase())
    .some((candidate) => text.includes(candidate));
}

function historySearchLooksLikeLabelScan(value) {
  if (window.OGTrackingSearch) return window.OGTrackingSearch.isScan(value);
  const digits = normalizeBarcode(value).replace(/\D/g, "");
  return digits.length >= 12;
}

function getTrackingNumbersFromText(text) {
  const body = String(text || "");
  return unique([
    ...(body.match(TRACKING_NUMBER_PATTERN) || []),
    ...(body.match(FORMATTED_TRACKING_NUMBER_PATTERN) || []),
  ].map(normalizeTrackingNumber));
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
    "externalLabelProvider",
    "externalLabelEvidence",
  ];
  return buildHistorySearchText(metadataObjects.flatMap((metadata) => {
    if (!metadata || typeof metadata !== "object") return [];
    return keys.flatMap((key) => flattenLabelMetadataValues(metadata[key]));
  }));
}

let historyLabelSearchSnapshot = null;
function getHistoryLabelSearchRows() {
  const snapshot = historyLabelSearchSnapshot;
  if (snapshot && snapshot.labels === state.labelEvents && snapshot.related === state.relatedLabelEvents
    && snapshot.labelCount === state.labelEvents.length && snapshot.relatedCount === state.relatedLabelEvents.length) {
    return snapshot.rows;
  }
  const events = new Map();
  [...state.labelEvents, ...state.relatedLabelEvents].forEach((event) => {
    const key = event.id || `${event.label_file_path}:${event.created_at}`;
    if (!events.has(key)) events.set(key, event);
  });
  const rows = [...events.values()].map((event, position) => ({
    event,
    position,
    order_line_ids: event.order_line_ids || [],
    order_numbers: (event.order_numbers || []).map(normalizeEbayOrderNumber),
    parts: null,
  }));
  historyLabelSearchSnapshot = {
    labels: state.labelEvents, related: state.relatedLabelEvents,
    labelCount: state.labelEvents.length, relatedCount: state.relatedLabelEvents.length, rows,
  };
  return rows;
}

function getHistoryLabelSearchParts(row) {
  if (!row.parts) {
    const { event } = row;
    row.parts = getHistorySearchTextParts([
      event.action, event.shipment_id, event.label_file_path, event.signed_by_email,
      getLabelMetadataSearchText(event.label_metadata), ...(event.order_numbers || []),
    ]);
  }
  return row.parts;
}

function getLabelEventSearchTextForLine(line) {
  const rows = getHistoryLabelSearchRows();
  const matches = new Set([
    ...getHistoryRowsByKeys(rows, "order_line_ids", [line?.id]),
    ...getHistoryRowsByKeys(rows, "order_numbers", [normalizeEbayOrderNumber(line?.order?.order_number)]),
  ]);
  // Keep first-event precedence, source order, and the original search tokens.
  return unique([...matches].sort((a, b) => a.position - b.position).flatMap(getHistoryLabelSearchParts)).join(" ");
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
  return unique([
    metadata.trackingNumber,
    metadata.shippingBarcodeNumber,
    ...(Array.isArray(metadata.trackingNumbers) ? metadata.trackingNumbers : []),
    ...(Array.isArray(metadata.shippingBarcodeNumbers) ? metadata.shippingBarcodeNumbers : []),
    ...(Array.isArray(metadata.labelRows) ? metadata.labelRows.flatMap((row) => row?.trackingNumbers || row?.shippingBarcodeNumbers || []) : []),
  ]).join(", ");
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

function getReturnLineVideoReceiptUrl(line = {}, photos = []) {
  const order = getOrderFromLine(line);
  return [
    ...getMetadataVideoReceiptUrls(line.label_metadata),
    ...getMetadataVideoReceiptUrls(order.label_metadata),
    line.videoReceiptUrl,
    ...photos.flatMap(photo => [
      ...getMetadataVideoReceiptUrls(photo.metadata),
      photo.metadata?.pageUrl,
      ...getMetadataVideoReceiptUrls(photo.event?.payload),
      ...getMetadataVideoReceiptUrls(photo.event?.task_metadata),
    ]),
  ].map((url) => normalizeVideoReceiptUrlForLine(url, line)).find(Boolean) || "";
}

function buildEbayOrderDetailsUrl(orderNumber = "") {
  const cleanNumber = String(orderNumber || "").trim();
  if (!cleanNumber) return "";
  const url = new URL("https://www.ebay.com/mesh/ord/details");
  url.searchParams.set("orderid", cleanNumber);
  return url.toString();
}

function getReturnLineVideoReceiptLink(line = {}, photos = []) {
  const order = getOrderFromLine(line);
  const directUrl = getReturnLineVideoReceiptUrl(line, photos);
  return {
    url: directUrl,
    orderId: line.order_id || order.id || "",
    orderNumber: order.order_number || "",
    orderDetailsUrl: buildEbayOrderDetailsUrl(order.order_number),
    itemNumber: line.item_number || "",
    transactionId: line.transaction_id || "",
    itemTitle: line.item_title || "",
    itemUrl: line.item_number ? `https://www.ebay.com/itm/${encodeURIComponent(line.item_number)}` : "",
    direct: Boolean(directUrl),
    title: directUrl
      ? "Open the captured eBay Live video receipt"
      : "View receipt options and open the order on eBay",
  };
}

function openReturnVideoReceiptLink(event, receiptLink = {}) {
  return window.OGVideoReceipts.open(event, receiptLink);
}

function formatFileSize(bytes) {
  const size = Number(bytes || 0);
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function getLineGross(line) {
  const total = Number(line.total_price || 0);
  if (total > 0) return total;
  return Number(line.sold_for || 0) * Math.max(Number(line.fulfilled_quantity || line.quantity || 1), 1);
}

async function fetchHistoryFinancials(lines) {
  if (!isAdminUser() || isReturnsWorkbenchPage()) return { records: new Map(), status: "idle" };
  const orders = [...new Set(lines.map(line => getOrderFromLine(line).order_number).filter(Boolean))];
  if (!orders.length) return { records: new Map(), status: "ready" };
  const records = new Map();
  let next = 0, failures = 0;
  const read = async () => {
    while (next < orders.length) {
      const batch = orders.slice(next, next + 25);
      next += 25;
      try {
        const { data, error } = await supabase.rpc("get_order_history_financials", { _orders: batch });
        if (error || !Array.isArray(data)) throw error || new Error("Missing financial reconciliation");
        for (const record of data) records.set(record.order_number, record);
      } catch (error) {
        failures++;
        console.warn("Order history financial verification unavailable:", error);
      }
    }
  };
  await Promise.all(Array.from({length: Math.min(3, Math.ceil(orders.length / 25))}, read));
  return { records, status: failures ? records.size ? "partial" : "error" : "ready" };
}

function getHistoryFinancialTotals(lines, records = state.historyFinancials) {
  const orders = new Map();
  for (const line of lines) {
    const number = getOrderFromLine(line).order_number || line.order_id || line.id;
    if (!orders.has(number)) orders.set(number, new Set());
    orders.get(number).add(line.id);
  }
  const totals = { orders: orders.size, original: 0, cancelled: 0, refunded: 0, sales: 0,
    earnings: 0, salesKnown: 0, earningsKnown: 0, partialOrders: 0 };
  const money = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  for (const [number, visibleIds] of orders) {
    const record = records.get(number);
    if (!record || !Array.isArray(record.line_ids) || !record.line_ids.length) continue;
    const allIds = new Set(record.line_ids);
    // Never repeat order earnings on each line or guess an allocation when
    // search/status/date filters show only some of a multi-line order.
    if (allIds.size !== visibleIds.size || [...allIds].some(id => !visibleIds.has(id))) {
      totals.partialOrders++;
      continue;
    }
    if (record.sales_complete === true && [record.net_sales, record.original, record.cancelled, record.refunded].every(money)) {
      totals.salesKnown++;
      totals.sales += Number(record.net_sales);
      totals.original += Number(record.original);
      totals.cancelled += Number(record.cancelled);
      totals.refunded += Number(record.refunded);
    }
    if (money(record.earnings)) {
      if (record.earnings_complete === true) {
        totals.earningsKnown++;
        totals.earnings += Number(record.earnings);
      } else {
        // Match the dashboard: preserve known losses while withholding an
        // unverified positive balance. Zero/negative is never "missing".
        totals.earnings += Math.min(0, Number(record.earnings));
      }
    }
  }
  for (const key of ["original", "cancelled", "refunded", "sales", "earnings"]) totals[key] = roundMoney(totals[key]);
  return totals;
}

function historyFinancialValue(totals, kind) {
  const known = kind === "sales" ? totals.salesKnown : totals.earningsKnown;
  return totals.orders && !known && totals[kind] === 0 ? "Needs verification" : formatMoney(totals[kind]);
}

function historyFinancialCoverage(totals, kind) {
  const known = kind === "sales" ? totals.salesKnown : totals.earningsKnown;
  const missing = totals.orders - known;
  return missing ? `${known} of ${totals.orders} orders verified · ${missing} need verification${totals.partialOrders ? " (includes partially shown orders)" : ""}`
    : `${known} order${known === 1 ? "" : "s"} verified`;
}

function roundMoney(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : 0;
}

function getLinePayoutSource(line) {
  if (line?.line_status === "cancelled") return "none";
  if (Number(line?.net_payout || 0) > 0) return "line";

  const order = getOrderFromLine(line);
  const lineGross = getLineGross(line);
  if (lineGross <= 0) return "none";

  const orderTotal = Number(order.total_price || 0);
  if (Number(order.net_payout || 0) > 0 && orderTotal > 0) return "order";

  const orderDeductions = Number(order.ebay_collected_tax || 0)
    + Number(order.ebay_collected_charges || 0)
    + Number(order.seller_collected_tax || 0);
  if (orderDeductions > 0 && orderTotal > 0) return "deduction_estimate";

  return "gross_estimate";
}

function getLinePayout(line) {
  if (line?.line_status === "cancelled") return 0;

  const directPayout = Number(line?.net_payout || 0);
  if (directPayout > 0) return roundMoney(directPayout);

  const order = getOrderFromLine(line);
  const lineGross = getLineGross(line);
  if (lineGross <= 0) return 0;

  const orderTotal = Number(order.total_price || 0);
  const orderPayout = Number(order.net_payout || 0);
  if (orderPayout > 0 && orderTotal > 0) {
    return roundMoney(orderPayout * (lineGross / orderTotal));
  }

  const orderDeductions = Number(order.ebay_collected_tax || 0)
    + Number(order.ebay_collected_charges || 0)
    + Number(order.seller_collected_tax || 0);
  if (orderDeductions > 0 && orderTotal > 0) {
    return roundMoney(Math.max(0, lineGross - (orderDeductions * (lineGross / orderTotal))));
  }

  return roundMoney(lineGross);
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
    payload?.syncedAt ? `Checked ${formatDateTime(payload.syncedAt)}` : "",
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

function getLinesFinanceStatus(lines = []) {
  const badges = lines.map(getFinanceStatusBadge).filter(Boolean);
  if (!badges.length) return null;
  return badges.sort((left, right) => Number(right.rank || 0) - Number(left.rank || 0))[0];
}

function getLineStatusLabel(line) {
  if (line.line_status === "cancelled") return "Canceled";
  if (line.line_status === "skipped" && isEbayApiHistoryLine(line)) return "Archived";
  if (isAdminCloseoutLine(line)) return "No-inventory completion";
  if (line.line_status === "fulfilled") return "Shipped";
  return line.line_status || "Closed";
}

function getLineStatusClass(line) {
  if (line.line_status === "cancelled") return "is-cancelled";
  if (isAdminCloseoutLine(line)) return "is-admin";
  return "";
}

function isAdminCloseoutLine(line) {
  return state.adminCloseoutLineIds.has(line.id)
    || (line.line_status === "fulfilled" && !line.stock_transaction_id && !isEbayApiHistoryLine(line));
}

function isRefundCloseoutEvent(event = {}) {
  const payload = event.payload || {};
  return event.action === "cancelled"
    && (
      payload.closeout_reason === "refunded"
      || payload.source === "worker_ebay_order_refunded"
      || payload.refund_verified === true
    );
}

function isAdminUser() {
  return String(state.employee?.role || "").toLowerCase() === "admin";
}

function canRevertOrders() {
  return state.employee?.active === true && ["admin", "manager"].includes(String(state.employee.role).toLowerCase());
}

function employeeHasPostOrderIssueAccess(employee = {}) {
  return String(employee.role || "").toLowerCase() === "admin"
    || employee.post_order_issue_access === true;
}

async function canAccessPostOrderIssues(employee = {}) {
  if (employeeHasPostOrderIssueAccess(employee)) return true;

  try {
    const { data, error } = await supabase.rpc("can_access_post_order_issues");
    if (error) throw error;
    return data === true;
  } catch (error) {
    console.warn("Could not verify Requests/Returns/Disputes access:", error);
    return false;
  }
}

function getEventGpsLabel(event) {
  const status = String(event?.gps_status || event?.payload?.gps?.status || "").trim();
  if (!status) return "";
  if (status === "captured" && event?.gps_latitude != null && event?.gps_longitude != null) {
    const lat = Number(event.gps_latitude).toFixed(5);
    const lng = Number(event.gps_longitude).toFixed(5);
    const accuracy = event.gps_accuracy_meters != null ? `, ${Number(event.gps_accuracy_meters).toFixed(0)} m` : "";
    return `GPS ${lat}, ${lng}${accuracy}`;
  }
  return `GPS ${status.replace(/_/g, " ")}`;
}

function getEvidencePhotoBucket(photo = {}) {
  return photo.bucket || photo.storage_bucket || photo.source_bucket || EXTRA_LABEL_EVIDENCE_BUCKET;
}

function getEvidencePhotoPath(photo = {}) {
  return photo.path || photo.storage_path || photo.source_path || "";
}

const CANCELLATION_EVIDENCE_NOTE_MARKER = "Cancellation proof saved in OG evidence storage:";

function trimStoragePathToken(value = "") {
  return String(value || "").trim().replace(/[),.;]+$/g, "");
}

function getCancellationEvidencePhotosFromText(text = "", source = {}) {
  const note = String(text || "");
  if (!note.includes(CANCELLATION_EVIDENCE_NOTE_MARKER) && !note.includes("pending-order-cancellations/")) return [];

  const photos = [];
  const seen = new Set();
  const pathPattern = /\b(order-evidence-photos)\/([^\s]+?\.(?:png|jpe?g|webp|gif|heic|heif))/gi;
  let match = pathPattern.exec(note);
  while (match) {
    const bucket = match[1];
    const path = trimStoragePathToken(match[2]);
    const key = `${bucket}:${path}`;
    if (path && !seen.has(key)) {
      seen.add(key);
      photos.push({
        bucket,
        path,
        label: "Cancellation proof",
        signed_by_email: source.signed_by_email || source.fulfilled_by_email || source.created_by_email || "",
        created_at: source.created_at || source.fulfilled_at || "",
        metadata: {
          source: "cancellation_proof_note",
        },
      });
    }
    match = pathPattern.exec(note);
  }
  return photos;
}

function getDisplayHistoryNote(note = "") {
  const text = String(note || "");
  const markerIndex = text.indexOf(CANCELLATION_EVIDENCE_NOTE_MARKER);
  if (markerIndex < 0) return text;

  const before = text.slice(0, markerIndex).trimEnd();
  const after = text
    .slice(markerIndex + CANCELLATION_EVIDENCE_NOTE_MARKER.length)
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      return !/^(?:\d+\.\s*)?order-evidence-photos\/[^\s]+/i.test(trimmed);
    })
    .join("\n")
    .trim();

  return [before, after].filter(Boolean).join("\n\n");
}

function getEventEvidencePhotos(event) {
  const photos = [
    ...(Array.isArray(event?.evidence_photos) ? event.evidence_photos : []),
    ...(Array.isArray(event?.payload?.evidence_photos) ? event.payload.evidence_photos : []),
    ...(Array.isArray(event?.label_metadata?.evidence_photos) ? event.label_metadata.evidence_photos : []),
    ...(Array.isArray(event?.photo_attachments) ? event.photo_attachments : []),
    ...getCancellationEvidencePhotosFromText(event?.notes, event),
  ];
  return photos
    .map((photo) => ({
      ...photo,
      bucket: getEvidencePhotoBucket(photo),
      path: getEvidencePhotoPath(photo),
      signed_by_email: photo?.signed_by_email || event?.signed_by_email || event?.created_by_email || "",
      created_at: photo?.created_at || event?.created_at || "",
      event,
    }))
    .filter((photo) => photo?.bucket && photo?.path);
}

function getLineCancellationEvidencePhotos(line = {}) {
  return getCancellationEvidencePhotosFromText(line.notes, {
    signed_by_email: line.fulfilled_by_email,
    created_at: line.fulfilled_at,
  });
}

function isVideoReceiptEvidencePhoto(photo = {}) {
  const text = [
    photo.label,
    photo.path,
    photo.source_path,
    photo.metadata?.videoReceiptUrl,
    photo.metadata?.pageUrl,
    photo.metadata?.source,
  ].filter(Boolean).join(" ");
  return /video[-_\s]?receipt|ebaylive\/events/i.test(text);
}

function isPendingOrderLineNoteTaskEvent(event = {}) {
  return event.payload?.source === "pending_order_line_note"
    || event.task_metadata?.source === "pending_order_line_note";
}

function isPendingOrderLineNotePhoto(photo = {}) {
  const event = photo.event || {};
  const text = [
    photo.label,
    photo.path,
    photo.source_path,
    photo.metadata?.source,
    event.action,
    event.payload?.source,
    event.task_metadata?.source,
  ].filter(Boolean).join(" ");
  return /pending_order_line_note|manual-line-note|line-notes/i.test(text);
}

function isHistoryExtraOrderProofPhoto(photo = {}) {
  const event = photo.event || {};
  const text = [
    photo.label,
    photo.path,
    photo.metadata?.source,
    photo.metadata?.proof_type,
    event.action,
    event.payload?.source,
    event.payload?.proof_type,
  ].filter(Boolean).join(" ");
  return /order_history_extra_photo|order_history_media_evidence|history_extra_photo|extra_order_proof/i.test(text);
}

function getHistoryExtraOrderProofPhotos(group = {}) {
  return getHistoryGroupEvidencePhotos(group).filter(isHistoryExtraOrderProofPhoto);
}

function getEvidencePhotoAuditText(photo = {}) {
  const actor = photo.signed_by_email || "logged-in user";
  const capturedAt = photo.created_at || photo.metadata?.capturedAt || "";
  return `Captured by ${actor}${capturedAt ? ` on ${formatDateTime(capturedAt)}` : ""}`;
}

function getEvidencePhotoViewerMeta(photo = {}) {
  return [
    getEvidencePhotoAuditText(photo),
    photo.bucket && photo.path ? `${photo.bucket}/${photo.path}` : "",
  ].filter(Boolean).join(" - ");
}

function normalizeEvidenceItemNumber(value = "") {
  return String(value || "").replace(/\D/g, "");
}

function getEvidencePhotoExplicitItemNumbers(photo = {}) {
  const values = [
    photo.itemNumber,
    photo.item_number,
    photo.selectedItemId,
    photo.metadata?.itemNumber,
    photo.metadata?.item_number,
    photo.metadata?.selectedItemId,
  ];

  const label = String(photo.label || "");
  const labelMatch = label.match(/video[-_\s]?receipt\s*[-:]?\s*(\d{6,})/i);
  if (labelMatch?.[1]) values.push(labelMatch[1]);

  const path = String(photo.path || "");
  const pathMatch = path.match(/(?:^|[-_/])(\d{6,})(?:\.png|[-_/]|$)/i);
  if (pathMatch?.[1]) values.push(pathMatch[1]);

  return [...new Set(values.map(normalizeEvidenceItemNumber).filter(Boolean))];
}

function evidencePhotoMatchesLine(photo = {}, event = {}, line = {}) {
  const itemNumber = normalizeEvidenceItemNumber(line.item_number);
  const lineIds = getEventLineIds(event);
  const eventIncludesLine = Boolean(line.id && lineIds.includes(line.id));
  const attachmentLineIds = [
    ...(Array.isArray(photo.order_line_ids) ? photo.order_line_ids : []),
    ...(Array.isArray(photo.metadata?.order_line_ids) ? photo.metadata.order_line_ids : []),
  ];
  if (attachmentLineIds.length && !attachmentLineIds.includes(line.id)) return false;
  if (lineIds.length && !eventIncludesLine) return false;

  const explicitItemNumbers = getEvidencePhotoExplicitItemNumbers(photo);
  if (explicitItemNumbers.length) return Boolean(itemNumber && explicitItemNumbers.includes(itemNumber));
  if (isVideoReceiptEvidencePhoto(photo)) return false;

  return eventIncludesLine;
}

function getHistoryLineVideoReceiptPhotos(line = {}, events = []) {
  const seen = new Set();
  return events
    .filter((event) => {
      const lineIds = getEventLineIds(event);
      return !lineIds.length || lineIds.includes(line.id);
    })
    .flatMap((event) => getEventEvidencePhotos(event)
      .filter(isVideoReceiptEvidencePhoto)
      .filter((photo) => evidencePhotoMatchesLine(photo, event, line))
      .map((photo) => ({ ...photo, event })))
    .filter((photo) => {
      const key = `${photo.bucket}:${photo.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function getReturnItemsForLine(lineId) {
  if (!lineId) return [];
  return state.returnCases
    .flatMap((entry) => Array.isArray(entry.ebay_return_items) ? entry.ebay_return_items : [])
    .filter((item) => item.order_line_id === lineId);
}

function isActiveReturnCase(returnCase = {}) {
  const status = String(returnCase.status || "").toLowerCase();
  return !["closed", "cancelled", "canceled", "resolved"].includes(status);
}

function getReturnCasesForLineIds(lineIds = []) {
  const wanted = new Set(lineIds.filter(Boolean));
  if (!wanted.size) return [];
  return state.returnCases.filter((entry) =>
    (Array.isArray(entry.ebay_return_items) ? entry.ebay_return_items : [])
      .some((item) => wanted.has(item.order_line_id))
  );
}

function getDirectReturnCasesForLine(line = {}) {
  return getReturnCasesForLineIds(line?.id ? [line.id] : []);
}

function getReturnCasesForOrderIds(orderIds = []) {
  const wanted = new Set(orderIds.filter(Boolean));
  if (!wanted.size) return [];
  return state.returnCases.filter((entry) => wanted.has(entry.order_id));
}

function sortReturnCasesNewestFirst(cases = []) {
  return [...cases].sort((a, b) =>
    new Date(b.opened_at || b.received_at || b.updated_at || b.created_at || 0)
      - new Date(a.opened_at || a.received_at || a.updated_at || a.created_at || 0)
  );
}

function uniqueReturnCases(cases = []) {
  const byKey = new Map();
  cases.filter(Boolean).forEach((entry) => {
    const key = entry.id || entry.ebay_return_id || `${entry.order_id || ""}:${entry.opened_at || ""}:${entry.status || ""}`;
    if (!key || byKey.has(key)) return;
    byKey.set(key, entry);
  });
  return sortReturnCasesNewestFirst([...byKey.values()]);
}

function getReturnCasesForLine(line = {}) {
  return uniqueReturnCases([
    ...getReturnCasesForLineIds(line?.id ? [line.id] : []),
    ...getReturnCasesForOrderIds(line?.order_id ? [line.order_id] : []),
  ]);
}

function getReturnCasesForGroup(group = {}) {
  const lines = group.lines || [];
  const lineIds = lines.map((line) => line.id).filter(Boolean);
  const orderIds = lines.map((line) => line.order_id || line.order?.id).filter(Boolean);
  return uniqueReturnCases([
    ...getReturnCasesForLineIds(lineIds),
    ...getReturnCasesForOrderIds(orderIds),
  ]);
}

function getReturnCasePayload(returnCase = {}) {
  if (!returnCase || typeof returnCase !== "object") return {};
  return returnCase.raw_payload && typeof returnCase.raw_payload === "object" ? returnCase.raw_payload : {};
}

function getReturnCaseDetailsUrl(returnCase = {}) {
  const payload = getReturnCasePayload(returnCase);
  return String(
    payload.detailsUrl
      || payload.pageUrl
      || payload.returnDetails?.detailsUrl
      || payload.returnDetails?.orderDetailsUrl
      || payload.orderDetailsUrl
      || ""
  ).trim();
}

function getReturnIssueText(returnCase = {}) {
  const payload = getReturnCasePayload(returnCase);
  return [
    returnCase.case_type,
    returnCase.status,
    returnCase.return_reason,
    payload.returnStatus,
    payload.returnState,
    payload.returnAction,
    payload.returnLifecycleStage,
    payload.ebaySummary?.escalationInfo?.caseId,
    payload.returnDetails?.buyerComment,
  ].filter(Boolean).join(" ").toLowerCase();
}

function getReturnIssueKindFromCase(returnCase = {}) {
  return /(dispute|escalat|case|claim|appeal)/i.test(getReturnIssueText(returnCase)) ? "dispute" : "return";
}

function getHistoryLineReturnIssue(line = {}) {
  const directCases = getDirectReturnCasesForLine(line);
  const targeted = state.targetHistoryReturnLineIds.has(line.id);
  const orderCases = targeted ? getReturnCasesForLine(line) : [];
  const cases = uniqueReturnCases([...directCases, ...orderCases]);
  if (!cases.length && !targeted) return null;
  const latest = cases[0] || null;
  const activeCount = cases.filter(isActiveReturnCase).length;
  const returnItems = cases
    .flatMap((entry) => Array.isArray(entry.ebay_return_items) ? entry.ebay_return_items : [])
    .filter((item) => item.order_line_id === line.id);
  const issueKind = latest ? getReturnIssueKindFromCase(latest) : "return";
  const status = latest ? getReturnStatusLabel(latest.status) : "Post-order issue";
  const reason = latest?.return_reason || getReturnCasePayload(latest)?.returnReason || getReturnCasePayload(latest)?.returnDetails?.buyerComment || "";
  return {
    targeted,
    active: activeCount > 0 || targeted,
    issueKind,
    label: issueKind === "dispute"
      ? activeCount ? "Active dispute on this line" : "Dispute on this line"
      : activeCount ? "Active return on this line" : "Return on this line",
    summary: [
      status,
      reason,
      returnItems.length ? `${returnItems.length} item record${returnItems.length === 1 ? "" : "s"}` : "",
    ].filter(Boolean).join(" - "),
  };
}

function renderHistoryLineReturnIssue(line = {}) {
  const issue = getHistoryLineReturnIssue(line);
  if (!issue) return "";
  return `
    <div class="history-line-return-issue ${issue.active ? "is-active" : ""}">
      <span>${escapeHtml(issue.label)}</span>
      ${issue.summary ? `<small>${escapeHtml(issue.summary)}</small>` : ""}
    </div>
  `;
}

function getReturnEventsForLineIds(lineIds = []) {
  const wanted = new Set(lineIds.filter(Boolean));
  if (!wanted.size) return [];
  return [...state.returnEvents, ...state.relatedReturnEvents]
    .filter((event) => (event.order_line_ids || []).some((lineId) => wanted.has(lineId)))
    .filter((event, index, array) => array.findIndex((entry) => entry.id === event.id) === index)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function getReturnStatusLabel(status = "") {
  const key = String(status || "").toLowerCase();
  if (key === "needs_review") return "Needs review";
  if (key === "partially_received") return "Partially received";
  if (key === "received") return "Received";
  if (key === "closed") return "Return closed";
  if (key === "cancelled") return "Return canceled";
  if (key === "open") return "Return open";
  return key ? key.replace(/_/g, " ") : "Return";
}

function getReturnDispositionLabel(value = "") {
  const labels = {
    restock: "Restocked",
    quarantine: "Quarantined",
    damaged: "Damaged",
    wrong_item: "Wrong item",
    refund_only: "Refund only",
    missing: "Missing",
    admin_review: "Needs review",
  };
  return labels[value] || String(value || "Return").replace(/_/g, " ");
}

function getReturnSearchTextForLine(line) {
  const lineId = line?.id || "";
  const items = getReturnItemsForLine(lineId);
  const events = getReturnEventsForLineIds([lineId]);
  const cases = getReturnCasesForLine(line);
  return buildHistorySearchText([
    ...items.flatMap((item) => [
      item.condition_received,
      item.disposition,
      item.notes,
      item.item_title,
      item.item_number,
    ]),
    ...cases.flatMap((entry) => [
      entry.status,
      entry.return_reason,
      entry.return_tracking_number,
      entry.ebay_return_id,
      entry.created_by_email,
      entry.notes,
    ]),
    ...events.flatMap((event) => [
      event.action,
      event.notes,
      event.signed_by_email,
      ...(event.evidence_photos || []).map((photo) => `${photo.bucket}/${photo.path}`),
    ]),
  ]);
}

function getOrderTaskEventSearchTextForLine(line) {
  const lineId = line?.id || "";
  if (!lineId) return "";
  const events = getHistoryTaskEventsForLineIds([lineId]);
  return buildHistorySearchText(events.flatMap((event) => [
    event.action,
    event.notes,
    event.signed_by_email,
    event.task_title,
    event.task_question,
    event.task_latest_note,
    event.payload?.source,
    event.payload?.proof_type,
    event.payload?.evidence_type,
    event.payload?.tracking_number,
    event.payload?.label_provider,
    ...(getEventEvidencePhotos(event) || []).flatMap((photo) => [
      photo.label,
      photo.original_name,
      photo.metadata?.source,
      photo.metadata?.proof_type,
      photo.metadata?.evidenceType,
      photo.metadata?.trackingNumber,
      photo.metadata?.labelProvider,
      `${photo.bucket}/${photo.path}`,
    ]),
  ]));
}

function getHistoryPhotoThumbnail(photo) {
  const variant = photo.variants?.thumbnail || {};
  return {
    bucket: photo.thumbnail_bucket || variant.bucket || photo.bucket,
    path: photo.thumbnail_path || variant.path || photo.path,
  };
}

function historyPhotoTimeout(promise) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Photo request timed out")), 12000);
  })]).finally(() => clearTimeout(timer));
}

async function signEventEvidencePhoto(photo, options = {}) {
  const thumbnail = options.thumbnail !== false && getHistoryEvidenceMediaType(photo) === "image";
  const ref = thumbnail ? getHistoryPhotoThumbnail(photo) : photo;
  // Saved derivatives also work when Storage image transformations are unavailable.
  const refs = [ref];
  if (ref.bucket !== photo.bucket || ref.path !== photo.path) refs.push(photo);
  for (const entry of refs) {
    try {
      const { data, error } = await historyPhotoTimeout(
        supabase.storage.from(entry.bucket).createSignedUrl(entry.path, 600)
      );
      if (!error && data?.signedUrl) return data.signedUrl;
    } catch (_) {}
  }
  return "";
}

function historyPhotoThumbnailAttributes(photo) {
  const ref = getHistoryPhotoThumbnail(photo);
  return `data-thumbnail-bucket="${escapeHtml(ref.bucket)}" data-thumbnail-path="${escapeHtml(ref.path)}"`;
}

function renderHistoryEvidencePhoto(photo, index) {
  const label = photo.label || `Evidence ${index + 1}`;
  return `<button type="button" class="event-photo-thumb" data-history-evidence-photo="1"
    data-bucket="${escapeHtml(photo.bucket)}" data-path="${escapeHtml(photo.path)}"
    ${historyPhotoThumbnailAttributes(photo)} data-label="${escapeHtml(label)}"
    data-meta="${escapeHtml(getEvidencePhotoViewerMeta(photo))}"
    data-evidence-photo-label="${escapeHtml(label)}" data-evidence-media-type="${escapeHtml(getHistoryEvidenceMediaType(photo))}">
    <span data-history-video-receipt-image>Loading photo…</span><span>${escapeHtml(label)}</span>
    <small>${escapeHtml(getEvidencePhotoAuditText(photo))}</small>
  </button>`;
}

function applyEvidencePhotoViewerTransform() {
  const image = $("evidence-photo-viewer-image");
  const frame = $("evidence-photo-viewer-frame");
  if (!image || image.classList.contains("hidden")) return;
  image.style.transform = `translate(${evidencePhotoViewerState.panX}px, ${evidencePhotoViewerState.panY}px) scale(${evidencePhotoViewerState.zoom})`;
  frame?.classList.toggle("is-pannable", evidencePhotoViewerState.zoom > 1);
}

function resetEvidencePhotoViewerTransform() {
  evidencePhotoViewerState.zoom = 1;
  evidencePhotoViewerState.panX = 0;
  evidencePhotoViewerState.panY = 0;
  evidencePhotoViewerState.panning = false;
  evidencePhotoViewerState.panStart = null;
  $("evidence-photo-viewer-frame")?.classList.remove("is-panning");
  applyEvidencePhotoViewerTransform();
}

function setEvidencePhotoViewerZoom(nextZoom) {
  const clamped = Math.max(1, Math.min(5, Number(nextZoom) || 1));
  evidencePhotoViewerState.zoom = clamped;
  if (clamped === 1) {
    evidencePhotoViewerState.panX = 0;
    evidencePhotoViewerState.panY = 0;
  }
  applyEvidencePhotoViewerTransform();
}

function adjustEvidencePhotoViewerZoom(delta) {
  setEvidencePhotoViewerZoom(evidencePhotoViewerState.zoom + delta);
}

function startEvidencePhotoViewerPan(event) {
  if (evidencePhotoViewerState.zoom <= 1) return;
  const image = $("evidence-photo-viewer-image");
  if (!image || image.classList.contains("hidden")) return;
  evidencePhotoViewerState.panning = true;
  evidencePhotoViewerState.panStart = {
    pointerId: event.pointerId,
    clientX: event.clientX,
    clientY: event.clientY,
    panX: evidencePhotoViewerState.panX,
    panY: evidencePhotoViewerState.panY,
  };
  image.setPointerCapture?.(event.pointerId);
  $("evidence-photo-viewer-frame")?.classList.add("is-panning");
}

function moveEvidencePhotoViewerPan(event) {
  if (!evidencePhotoViewerState.panning || !evidencePhotoViewerState.panStart) return;
  event.preventDefault();
  const start = evidencePhotoViewerState.panStart;
  evidencePhotoViewerState.panX = start.panX + event.clientX - start.clientX;
  evidencePhotoViewerState.panY = start.panY + event.clientY - start.clientY;
  applyEvidencePhotoViewerTransform();
}

function endEvidencePhotoViewerPan(event) {
  if (!evidencePhotoViewerState.panning) return;
  $("evidence-photo-viewer-image")?.releasePointerCapture?.(event.pointerId);
  evidencePhotoViewerState.panning = false;
  evidencePhotoViewerState.panStart = null;
  $("evidence-photo-viewer-frame")?.classList.remove("is-panning");
}

function openEvidencePhotoViewer(url, label = "Evidence photo", meta = "", mediaType = "image") {
  if (!url) return;
  if (mediaType === "pdf") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  evidencePhotoViewerReturnFocus = document.activeElement;
  const image = $("evidence-photo-viewer-image");
  const video = $("evidence-photo-viewer-video");
  const title = $("evidence-photo-viewer-title");
  const caption = $("evidence-photo-viewer-caption");
  const tools = document.querySelector("#evidence-photo-viewer-modal .evidence-viewer-tools");
  const isVideo = mediaType === "video" || isHistoryEvidenceVideo({ path: meta, label, media_type: mediaType });
  resetEvidencePhotoViewerTransform();
  if (video) {
    if (isVideo) {
      video.src = url;
      video.classList.remove("hidden");
      video.setAttribute("aria-label", label || "Evidence video");
    } else {
      video.pause?.();
      video.removeAttribute("src");
      video.load?.();
      video.classList.add("hidden");
    }
  }
  if (image) {
    image.classList.toggle("hidden", isVideo);
    if (isVideo) {
      image.removeAttribute("src");
      image.style.transform = "";
    } else {
    image.src = url;
    image.alt = label;
    image.draggable = false;
    }
  }
  tools?.classList.toggle("hidden", isVideo);
  if (title) title.textContent = label;
  if (caption) caption.textContent = meta;
  openModal("evidence-photo-viewer-modal");
  setTimeout(() => $("close-evidence-photo-viewer")?.focus(), 80);
}

function closeEvidencePhotoViewer() {
  const image = $("evidence-photo-viewer-image");
  const video = $("evidence-photo-viewer-video");
  if (image) {
    image.src = "";
    image.style.transform = "";
    image.classList.remove("hidden");
  }
  if (video) {
    video.pause?.();
    video.removeAttribute("src");
    video.load?.();
    video.classList.add("hidden");
  }
  document.querySelector("#evidence-photo-viewer-modal .evidence-viewer-tools")?.classList.remove("hidden");
  resetEvidencePhotoViewerTransform();
  closeModal("evidence-photo-viewer-modal");
  evidencePhotoViewerReturnFocus?.focus?.();
  evidencePhotoViewerReturnFocus = null;
}

function openProofTrailModal() {
  openModal("proof-trail-modal");
  renderEventList();
  setTimeout(() => $("close-proof-trail-modal")?.focus(), 80);
}

function closeProofTrailModal() {
  proofTrailRenderVersion += 1;
  proofTrailPhotoObserver?.disconnect();
  proofTrailPhotoObserver = null;
  closeModal("proof-trail-modal");
}

function isProofTrailOpen() {
  const modal = $("proof-trail-modal");
  return Boolean(modal && !modal.classList.contains("hidden"));
}

async function hydrateEventEvidencePhotos(events, renderVersion = proofTrailRenderVersion, indexes = events.map((_, index) => index)) {
  for (const eventIndex of indexes) {
    if (!isProofTrailOpen() || renderVersion !== proofTrailRenderVersion) return;
    const event = events[eventIndex];
    const photos = getEventEvidencePhotos(event);
    const container = document.querySelector(`[data-event-evidence-index="${eventIndex}"]`);
    if (!container || !photos.length) continue;

    const signed = await Promise.all(photos.map(async (photo, index) => ({
      ...photo,
      thumbUrl: await signEventEvidencePhoto(photo),
      fullUrl: await signEventEvidencePhoto(photo, { thumbnail: false }),
      media_type: getHistoryEvidenceMediaType(photo),
      label: photo.label || `Evidence ${getHistoryEvidenceMediaType(photo) === "video" ? "video" : getHistoryEvidenceMediaType(photo) === "pdf" ? "PDF" : "photo"} ${index + 1}`,
    })));
    const visible = signed.filter((photo) => photo.thumbUrl || photo.fullUrl);
    if (!isProofTrailOpen() || renderVersion !== proofTrailRenderVersion) return;
    if (!visible.length) continue;

    container.innerHTML = visible.map((photo) => `
      <button class="event-photo-thumb" type="button" data-evidence-photo-url="${escapeHtml(photo.fullUrl || photo.thumbUrl)}" data-evidence-photo-label="${escapeHtml(photo.label)}" data-evidence-photo-meta="${escapeHtml(photo.bucket + "/" + photo.path)}" data-evidence-media-type="${escapeHtml(photo.media_type || "image")}">
        ${photo.media_type === "video"
          ? `<video src="${escapeHtml(photo.thumbUrl || photo.fullUrl)}" muted playsinline preload="metadata"></video>`
          : photo.media_type === "pdf"
            ? `<span class="event-file-thumb" aria-hidden="true">PDF</span>`
            : `<img src="${escapeHtml(photo.thumbUrl || photo.fullUrl)}" alt="${escapeHtml(photo.label)}" />`}
        <span>${escapeHtml(photo.label)}</span>
      </button>
    `).join("");

    container.querySelectorAll("[data-evidence-photo-url]").forEach((button) => {
      button.addEventListener("click", () => {
        openEvidencePhotoViewer(
          button.dataset.evidencePhotoUrl,
          button.dataset.evidencePhotoLabel,
          button.dataset.evidencePhotoMeta,
          button.dataset.evidenceMediaType || "image"
        );
      });
    });
  }
}

function observeEventEvidencePhotos(events, renderVersion) {
  proofTrailPhotoObserver?.disconnect();
  proofTrailPhotoObserver = null;
  if (typeof IntersectionObserver === "undefined") {
    hydrateEventEvidencePhotos(events, renderVersion).catch((error) => {
      console.warn("Could not load event evidence photos:", error);
    });
    return;
  }

  const pending = [];
  const queued = new Set();
  let active = 0;
  const loadVisible = () => {
    if (!isProofTrailOpen() || renderVersion !== proofTrailRenderVersion) return;
    while (active < 2 && pending.length) {
      const index = pending.shift();
      active += 1;
      hydrateEventEvidencePhotos(events, renderVersion, [index])
        .catch((error) => console.warn("Could not load event evidence photos:", error))
        .finally(() => { active -= 1; loadVisible(); });
    }
  };
  proofTrailPhotoObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const index = Number(entry.target.dataset.eventEvidenceIndex);
      observer.unobserve(entry.target);
      if (!Number.isInteger(index) || !events[index] || queued.has(index)) continue;
      queued.add(index);
      pending.push(index);
    }
    loadVisible();
  }, { rootMargin: "200px" });
  $("event-list")?.querySelectorAll("[data-event-evidence-index]").forEach((container) => {
    proofTrailPhotoObserver.observe(container);
  });
}

async function checkHistoryAuth() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) {
    window.location.href = "index.html";
    return false;
  }

  let { data: employee, error: employeeError } = await supabase
    .from("employees")
    .select("id, user_id, email, role, active, display_name, post_order_issue_access")
    .eq("user_id", session.user.id)
    .maybeSingle();

  if (employeeError && isReturnsWorkbenchPage()) {
    console.warn("Employee access lookup with post-order flag failed; retrying base employee lookup:", employeeError);
    const fallback = await supabase
      .from("employees")
      .select("id, user_id, email, role, active, display_name")
      .eq("user_id", session.user.id)
      .maybeSingle();
    employee = fallback.data || null;
    employeeError = fallback.error || null;
  }

  if (employeeError || !employee || employee.active === false) {
    window.location.href = "worker-dashboard.html";
    return false;
  }

  const hasPostOrderIssueAccess = isReturnsWorkbenchPage()
    ? await canAccessPostOrderIssues(employee)
    : employeeHasPostOrderIssueAccess(employee);
  if (isReturnsWorkbenchPage() && !hasPostOrderIssueAccess) {
    window.location.href = "worker-dashboard.html";
    return false;
  }

  state.user = session.user;
  state.employee = employee;
  window.__ogPostOrderIssueAccess = hasPostOrderIssueAccess;
  const greeting = $("history-greeting");
  if (greeting) {
    const pageTitle = isReturnsWorkbenchPage() ? "Customer Issues" : "eBay Order History";
    greeting.textContent = `${pageTitle}${employee.display_name ? ` - ${employee.display_name}` : ""}`;
  }
  const subtitle = $("history-subtitle");
  if (subtitle) {
    subtitle.textContent = isReturnsWorkbenchPage()
      ? "Requests, returns, disputes, assignments, unmatched refunds, and intake photos."
      : isAdminUser()
        ? "Admin shipping monitor - completed, canceled, and reverted orders"
        : "Search completed orders and open packing proof evidence.";
  }
  const mode = $("history-mode-label");
  if (mode) mode.textContent = isReturnsWorkbenchPage() ? "Post-order issues" : isAdminUser() ? "Admin" : "Proof";
  if (!isAdminUser()) {
    document.body.classList.add("history-worker-proof-mode");
    if (!canRevertOrders()) $("history-status")?.querySelector('option[value="reverted"]')?.remove();
    if ($("return-task-status-filter")) $("return-task-status-filter").value = "mine";
  }
  if (canRevertOrders()) $("summary-reversals")?.closest('[data-admin-only]')?.removeAttribute('data-admin-only');
  if (window.OGRoleNavigation?.render) {
    window.OGRoleNavigation.render(isAdminUser() ? "admin" : "worker");
  }
  return true;
}

function setupDashboardShell() {
  const menuToggle = $("menu-toggle");
  const mobileMenu = $("mobile-menu");
  menuToggle?.addEventListener("click", () => mobileMenu?.classList.toggle("open"));
  $("logout")?.addEventListener("click", logout);
  $("logout-mobile")?.addEventListener("click", logout);

  const datePill = $("history-date-pill");
  if (datePill) {
    datePill.innerHTML = `Date: <b>${new Date().toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    })}</b>`;
  }
}

async function logout(event) {
  event?.preventDefault();
  await supabase.auth.signOut();
  window.location.href = "index.html";
}

function setupDefaultDates() {
  const todayDate = new Date();
  const today = toDateInputValue(todayDate);
  const weekStart = toDateInputValue(getMondayOfCurrentWeek(todayDate));
  if ($("history-from") && !$("history-from").value) $("history-from").value = weekStart;
  if ($("history-to") && !$("history-to").value) $("history-to").value = today;
  resetHistorySearchInput({ apply: false });
}

function resetHistorySearchInput(options = {}) {
  const search = $("history-search");
  if (!search) return;
  search.value = "";
  search.defaultValue = "";
  state.historySearchUserEdited = false;
  search.setAttribute("autocomplete", "new-password");
  search.setAttribute("autocorrect", "off");
  search.setAttribute("autocapitalize", "off");
  search.setAttribute("spellcheck", "false");
  search.setAttribute("data-form-type", "other");
  search.setAttribute("data-lpignore", "true");
  search.setAttribute("data-1p-ignore", "true");
  search.name = `og-history-search-disabled-${Date.now()}`;
  if (options.apply !== false && state.historyLoaded) applyFilters();
}

function preventHistorySearchAutofill(options = {}) {
  const force = options.force === true;
  const search = $("history-search");
  if (!search) return;
  if (force || !state.historySearchUserEdited) {
    resetHistorySearchInput({ apply: options.apply });
  }
  window.setTimeout(() => {
    if (force || !state.historySearchUserEdited) resetHistorySearchInput({ apply: true });
  }, 100);
  window.setTimeout(() => {
    if (force || !state.historySearchUserEdited) resetHistorySearchInput({ apply: true });
  }, 650);
}

function setupHistorySearchAutofillGuard() {
  const search = $("history-search");
  if (!search) return;

  const markUserEdited = () => {
    state.historySearchUserEdited = true;
  };
  search.addEventListener("input", markUserEdited);
  search.addEventListener("search", markUserEdited);
  search.addEventListener("focus", () => {
    window.setTimeout(() => {
      if (!state.historySearchUserEdited) resetHistorySearchInput({ apply: true });
    }, 80);
  });
  window.addEventListener("pageshow", () => preventHistorySearchAutofill({ force: true }));
  window.addEventListener("focus", () => preventHistorySearchAutofill({ force: false }));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) preventHistorySearchAutofill({ force: false });
  });
}

function buildClosedOrderHistoryLineQuery(fromIso, toIso) {
  return supabase
    .from("ebay_order_lines")
    .select(ORDER_HISTORY_LINE_SELECT)
    .in("line_status", ["fulfilled", "cancelled", "skipped"])
    .gte("fulfilled_at", fromIso)
    .lte("fulfilled_at", toIso)
    .order("fulfilled_at", { ascending: false });
}

async function fetchClosedOrderHistoryLines(fromIso, toIso) {
  const rows = [];

  for (let start = 0; start < ORDER_HISTORY_MAX_LINES; start += ORDER_HISTORY_PAGE_SIZE) {
    const end = Math.min(start + ORDER_HISTORY_PAGE_SIZE - 1, ORDER_HISTORY_MAX_LINES - 1);
    const { data, error } = await buildClosedOrderHistoryLineQuery(fromIso, toIso).range(start, end);
    if (error) return { data: rows, error };

    const page = data || [];
    rows.push(...page);
    if (page.length < ORDER_HISTORY_PAGE_SIZE) {
      return { data: rows, error: null, capped: false };
    }
  }

  return { data: rows, error: null, capped: true };
}

function getHistoryLabelLookupCandidates(searchTerm) {
  return unique([
    ...getBarcodeLookupCandidates(searchTerm),
    ...getHistorySearchNeedles(searchTerm)
    .map((value) => String(value || "").replace(/[^a-z0-9]/gi, ""))
    .filter((value) => value.length >= 8),
  ])
    .slice(0, BARCODE_LOOKUP_CANDIDATE_LIMIT);
}

async function fetchOrderIdsByLabelMetadataSearch(searchTerm) {
  if (!historySearchLooksLikeLabelScan(searchTerm)) return [];
  const partialFilter = window.OGTrackingSearch?.filter([
    'tracking_number', 'label_metadata->>trackingNumber', 'label_metadata->>shippingBarcodeNumber',
    'label_metadata->>trackingNumbers', 'label_metadata->>shippingBarcodeNumbers', 'label_metadata->>lookupKeys', 'label_metadata->>labelRows',
  ], searchTerm);
  if (partialFilter) {
    const {data, error} = await supabase.from('ebay_orders').select('id').or(partialFilter).limit(250);
    if (error) throw error;
    return unique((data || []).map(order => order.id));
  }
  const candidates = getHistoryLabelLookupCandidates(searchTerm);
  if (!candidates.length) return [];
  const orderIds = new Set();

  const collect = async (query) => {
    const { data, error } = await query.limit(250);
    if (error) {
      console.warn("Label metadata order lookup skipped one filter:", error);
      return;
    }
    (data || []).forEach((order) => {
      if (order?.id) orderIds.add(order.id);
    });
  };

  for (const candidate of candidates) {
    await collect(supabase.from("ebay_orders").select("id").eq("tracking_number", candidate));
    await collect(supabase.from("ebay_orders").select("id").eq("label_metadata->>trackingNumber", candidate));
    await collect(supabase.from("ebay_orders").select("id").eq("label_metadata->>shippingBarcodeNumber", candidate));
    await collect(supabase.from("ebay_orders").select("id").contains("label_metadata", { trackingNumbers: [candidate] }));
    await collect(supabase.from("ebay_orders").select("id").contains("label_metadata", { shippingBarcodeNumbers: [candidate] }));
    await collect(supabase.from("ebay_orders").select("id").contains("label_metadata", { lookupKeys: [candidate] }));
  }

  return [...orderIds];
}

async function fetchOrderIdsByOrderNumberSearch(searchTerm) {
  const raw = String(searchTerm || "").trim();
  const compactDigits = raw.replace(/\D/g, "");
  if (!raw || compactDigits.length < 6) return [];
  const orderIds = new Set();
  const patterns = unique([
    raw.replace(/[%_]/g, ""),
    compactDigits,
  ].filter((value) => value.length >= 6).map((value) => `%${value}%`));

  const collect = async (query) => {
    const { data, error } = await query.limit(250);
    if (error) {
      console.warn("Order number lookup skipped one filter:", error);
      return;
    }
    (data || []).forEach((order) => {
      if (order?.id) orderIds.add(order.id);
    });
  };

  for (const pattern of patterns) {
    await collect(supabase.from("ebay_orders").select("id").ilike("order_number", pattern));
    await collect(supabase.from("ebay_orders").select("id").ilike("sales_record_number", pattern));
  }

  return [...orderIds];
}

async function fetchOrderIdsByReturnTrackingSearch(searchTerm) {
  if (!historySearchLooksLikeLabelScan(searchTerm)) return [];
  const partialFilter = window.OGTrackingSearch?.filter(['return_tracking_number'], searchTerm);
  if (partialFilter) {
    const {data, error} = await supabase.from('ebay_return_cases').select('order_id').or(partialFilter).limit(250);
    if (error) throw error;
    return unique((data || []).map(row => row.order_id));
  }
  const candidates = getHistoryLabelLookupCandidates(searchTerm);
  if (!candidates.length) return [];
  const orderIds = new Set();

  const collect = async (query) => {
    const { data, error } = await query.limit(250);
    if (error) {
      console.warn("Return tracking lookup skipped one filter:", error);
      return;
    }
    (data || []).forEach((returnCase) => {
      if (returnCase?.order_id) orderIds.add(returnCase.order_id);
    });
  };

  for (const candidate of candidates) {
    await collect(supabase.from("ebay_return_cases").select("order_id").eq("return_tracking_number", candidate));
  }

  return [...orderIds];
}

async function fetchOrderIdsByOrderNumbers(orderNumbers = []) {
  const cleanNumbers = parseHistoryOrderNumbers(orderNumbers);
  if (!cleanNumbers.length) return [];
  const orderIds = [];

  for (const chunk of chunkArray(cleanNumbers, ORDER_HISTORY_RELATED_ID_CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from("ebay_orders")
      .select("id")
      .in("order_number", chunk);

    if (error) {
      console.warn("Could not expand label search by event order numbers:", error);
      continue;
    }
    orderIds.push(...(data || []).map((order) => order.id).filter(Boolean));
  }

  return [...new Set(orderIds)];
}

function applyOrderHistoryDateRange(query, options = {}) {
  let nextQuery = query;
  if (options.fromIso) nextQuery = nextQuery.gte("fulfilled_at", options.fromIso);
  if (options.toIso) nextQuery = nextQuery.lte("fulfilled_at", options.toIso);
  return nextQuery;
}

async function fetchOrderHistoryLinesByIds(lineIds = [], options = {}) {
  const cleanLineIds = [...new Set(lineIds.filter(Boolean))];
  if (!cleanLineIds.length) return { data: [], error: null };
  const rows = [];

  for (const chunk of chunkArray(cleanLineIds, ORDER_HISTORY_RELATED_ID_CHUNK_SIZE)) {
    let query = supabase
      .from("ebay_order_lines")
      .select(ORDER_HISTORY_LINE_SELECT)
      .in("line_status", ["fulfilled", "cancelled", "skipped"])
      .in("id", chunk);
    query = applyOrderHistoryDateRange(query, options);
    const { data, error } = await query.limit(ORDER_HISTORY_PAGE_SIZE);

    if (error) return { data: rows, error };
    rows.push(...(data || []));
  }

  return { data: uniqueById(rows), error: null };
}

async function fetchOrderHistoryLinesByOrderIds(orderIds = [], options = {}) {
  const cleanOrderIds = [...new Set(orderIds.filter(Boolean))];
  if (!cleanOrderIds.length) return { data: [], error: null };
  const rows = [];

  for (const chunk of chunkArray(cleanOrderIds, ORDER_HISTORY_RELATED_ID_CHUNK_SIZE)) {
    let query = supabase
      .from("ebay_order_lines")
      .select(ORDER_HISTORY_LINE_SELECT)
      .in("line_status", ["fulfilled", "cancelled", "skipped"])
      .in("order_id", chunk);
    query = applyOrderHistoryDateRange(query, options);
    const { data, error } = await query
      .order("fulfilled_at", { ascending: false, nullsFirst: false })
      .limit(ORDER_HISTORY_PAGE_SIZE);

    if (error) return { data: rows, error };
    rows.push(...(data || []));
  }

  return { data: uniqueById(rows), error: null };
}

async function fetchLabelEventsByTrackingSearch(searchTerm) {
  if (!historySearchLooksLikeLabelScan(searchTerm)) return { data: [], error: null };
  const partialFilter = window.OGTrackingSearch?.filter([
    'label_metadata->>trackingNumber', 'label_metadata->>shippingBarcodeNumber',
    'label_metadata->>trackingNumbers', 'label_metadata->>shippingBarcodeNumbers', 'label_metadata->>lookupKeys', 'label_metadata->>labelRows',
  ], searchTerm);
  if (partialFilter) return await supabase.from('ebay_order_label_events').select('*').or(partialFilter).limit(250);
  const candidates = getHistoryLabelLookupCandidates(searchTerm);
  if (!candidates.length) return { data: [], error: null };
  const events = [];

  const collect = async (query) => {
    const { data, error } = await query.limit(250);
    if (error) {
      console.warn("Label event tracker lookup skipped one filter:", error);
      return;
    }
    events.push(...(data || []));
  };

  for (const candidate of candidates) {
    await collect(supabase.from("ebay_order_label_events").select("*").eq("label_metadata->>trackingNumber", candidate));
    await collect(supabase.from("ebay_order_label_events").select("*").eq("label_metadata->>shippingBarcodeNumber", candidate));
    await collect(supabase.from("ebay_order_label_events").select("*").contains("label_metadata", { trackingNumbers: [candidate] }));
    await collect(supabase.from("ebay_order_label_events").select("*").contains("label_metadata", { shippingBarcodeNumbers: [candidate] }));
    await collect(supabase.from("ebay_order_label_events").select("*").contains("label_metadata", { lookupKeys: [candidate] }));
  }

  return { data: uniqueById(events), error: null };
}

function getEventCoveredOrderNumbers(event = {}) {
  const metadata = event.label_metadata && typeof event.label_metadata === "object" ? event.label_metadata : {};
  return parseHistoryOrderNumbers([
    ...(Array.isArray(event.order_numbers) ? event.order_numbers : []),
    metadata.orderNumber,
    metadata.orderId,
    ...(Array.isArray(metadata.orderNumbers) ? metadata.orderNumbers : []),
    ...(Array.isArray(metadata.orderIds) ? metadata.orderIds : []),
    ...(Array.isArray(metadata.coveredOrderNumbers) ? metadata.coveredOrderNumbers : []),
  ]);
}

async function expandOrderHistoryRowsByRelatedEvents(rows = [], searchTerm = "", options = {}) {
  const baseRows = uniqueById(rows);
  const baseLineIds = baseRows.map((line) => line.id).filter(Boolean);
  const baseOrderIds = baseRows.map((line) => line.order_id).filter(Boolean);
  const shouldSearchTrackingEvents = historySearchLooksLikeLabelScan(searchTerm);
  if (!baseLineIds.length && !baseOrderIds.length && !shouldSearchTrackingEvents) {
    return { rows: baseRows, relatedLineIds: [] };
  }

  const [adminEventsResult, labelLineEventsResult, labelOrderEventsResult, labelTrackerEventsResult] = await Promise.all([
    baseLineIds.length
      ? fetchOverlappingRows("ebay_order_admin_events", "order_line_ids", baseLineIds)
      : Promise.resolve({ data: [], error: null }),
    baseLineIds.length
      ? fetchOverlappingRows("ebay_order_label_events", "order_line_ids", baseLineIds)
      : Promise.resolve({ data: [], error: null }),
    baseOrderIds.length
      ? fetchOverlappingRows("ebay_order_label_events", "order_ids", baseOrderIds)
      : Promise.resolve({ data: [], error: null }),
    shouldSearchTrackingEvents
      ? fetchLabelEventsByTrackingSearch(searchTerm)
      : Promise.resolve({ data: [], error: null }),
  ]);

  [adminEventsResult, labelLineEventsResult, labelOrderEventsResult, labelTrackerEventsResult].forEach((result) => {
    if (result.error) console.warn("Could not expand order history search by related event:", result.error);
  });

  const events = uniqueById([
    ...(adminEventsResult.data || []),
    ...(labelLineEventsResult.data || []),
    ...(labelOrderEventsResult.data || []),
    ...(labelTrackerEventsResult.data || []),
  ]);
  const relatedLineIds = new Set(baseLineIds);
  const relatedOrderIds = new Set(baseOrderIds);
  const relatedOrderNumbers = new Set();

  events.forEach((event) => {
    (event.order_line_ids || []).forEach((lineId) => {
      if (lineId) relatedLineIds.add(lineId);
    });
    (event.order_ids || []).forEach((orderId) => {
      if (orderId) relatedOrderIds.add(orderId);
    });
    getEventCoveredOrderNumbers(event).forEach((orderNumber) => relatedOrderNumbers.add(orderNumber));
  });

  const orderIdsFromNumbers = await fetchOrderIdsByOrderNumbers([...relatedOrderNumbers]);
  orderIdsFromNumbers.forEach((orderId) => relatedOrderIds.add(orderId));

  const loadedLineIds = new Set(baseLineIds);
  const missingLineIds = [...relatedLineIds].filter((lineId) => !loadedLineIds.has(lineId));
  const missingOrderIds = [...relatedOrderIds].filter((orderId) => orderId && !baseOrderIds.includes(orderId));

  const [linesByIdResult, linesByOrderResult] = await Promise.all([
    fetchOrderHistoryLinesByIds(missingLineIds, options),
    fetchOrderHistoryLinesByOrderIds(missingOrderIds, options),
  ]);

  if (linesByIdResult.error) console.warn("Could not load related order history lines by id:", linesByIdResult.error);
  if (linesByOrderResult.error) console.warn("Could not load related order history lines by order id:", linesByOrderResult.error);

  const expandedRows = uniqueById([
    ...baseRows,
    ...(linesByIdResult.data || []),
    ...(linesByOrderResult.data || []),
  ]);

  expandedRows.forEach((line) => {
    if (line?.id) relatedLineIds.add(line.id);
  });

  return {
    rows: expandedRows,
    relatedLineIds: [...relatedLineIds],
  };
}

async function fetchTargetedRangeOrderHistoryLines(searchTerm, fromIso, toIso) {
  const cleanTerm = String(searchTerm || "").trim();
  const rangeOptions = { fromIso, toIso };
  if (!cleanTerm) return { data: [], error: null, capped: false, relatedLineIds: [] };

  const [
    labelOrderIds,
    orderNumberIds,
    returnTrackingOrderIds,
    labelTrackerEventsResult,
  ] = await Promise.all([
    fetchOrderIdsByLabelMetadataSearch(cleanTerm),
    fetchOrderIdsByOrderNumberSearch(cleanTerm),
    fetchOrderIdsByReturnTrackingSearch(cleanTerm),
    fetchLabelEventsByTrackingSearch(cleanTerm),
  ]);

  if (labelTrackerEventsResult.error) {
    console.warn("Could not search label events by tracking number:", labelTrackerEventsResult.error);
  }

  const labelTrackerEvents = labelTrackerEventsResult.data || [];
  const eventLineIds = [];
  const eventOrderIds = [];
  const eventOrderNumbers = [];
  labelTrackerEvents.forEach((event) => {
    eventLineIds.push(...(event.order_line_ids || []));
    eventOrderIds.push(...(event.order_ids || []));
    eventOrderNumbers.push(...getEventCoveredOrderNumbers(event));
  });

  const eventOrderNumberIds = await fetchOrderIdsByOrderNumbers(eventOrderNumbers);
  const orderIds = [...new Set([
    ...labelOrderIds,
    ...orderNumberIds,
    ...returnTrackingOrderIds,
    ...eventOrderIds,
    ...eventOrderNumberIds,
  ].filter(Boolean))];

  const [rowsByOrderResult, rowsByIdResult] = await Promise.all([
    fetchOrderHistoryLinesByOrderIds(orderIds, rangeOptions),
    fetchOrderHistoryLinesByIds(eventLineIds, rangeOptions),
  ]);

  if (rowsByOrderResult.error) return { data: rowsByOrderResult.data || [], error: rowsByOrderResult.error };
  if (rowsByIdResult.error) return { data: rowsByIdResult.data || [], error: rowsByIdResult.error };

  const rows = uniqueById([
    ...(rowsByOrderResult.data || []),
    ...(rowsByIdResult.data || []),
  ]);
  const expanded = await expandOrderHistoryRowsByRelatedEvents(rows, cleanTerm, rangeOptions);
  const expandedRows = uniqueById(expanded.rows || rows);
  expandedRows.sort((a, b) => new Date(b.fulfilled_at || 0) - new Date(a.fulfilled_at || 0));

  return {
    data: expandedRows.slice(0, ORDER_HISTORY_MAX_LINES),
    error: null,
    capped: expandedRows.length >= ORDER_HISTORY_MAX_LINES,
    relatedLineIds: expanded.relatedLineIds || [],
  };
}

async function fetchAllDateOrderHistoryLines(searchTerm) {
  const buyerTerm = String(searchTerm || "").trim();
  if (!buyerTerm) return { data: [], error: null, capped: false, relatedLineIds: [] };

  const searchLooksLikeTracking = historySearchLooksLikeLabelScan(buyerTerm);
  const buyerPattern = `%${buyerTerm.replace(/[%]/g, "")}%`;
  const orders = [];
  const [
    labelOrderIds,
    orderNumberIds,
    returnTrackingOrderIds,
    labelTrackerEventsResult,
  ] = await Promise.all([
    fetchOrderIdsByLabelMetadataSearch(buyerTerm),
    fetchOrderIdsByOrderNumberSearch(buyerTerm),
    fetchOrderIdsByReturnTrackingSearch(buyerTerm),
    fetchLabelEventsByTrackingSearch(buyerTerm),
  ]);

  if (labelTrackerEventsResult.error) {
    console.warn("Could not search label events by tracking number:", labelTrackerEventsResult.error);
  }

  if (!searchLooksLikeTracking) {
    const seenBuyerOrderIds = new Set();
    const buyerSearchColumns = ["buyer_username", "buyer_name"];
    for (const buyerColumn of buyerSearchColumns) {
      for (let start = 0; start < ORDER_HISTORY_MAX_BUYER_ORDERS; start += ORDER_HISTORY_PAGE_SIZE) {
        const end = Math.min(start + ORDER_HISTORY_PAGE_SIZE - 1, ORDER_HISTORY_MAX_BUYER_ORDERS - 1);
        const { data, error } = await supabase
          .from("ebay_orders")
          .select("id")
          .ilike(buyerColumn, buyerPattern)
          .order("sale_date", { ascending: false, nullsFirst: false })
          .range(start, end);

        if (error) return { data: [], error };
        const page = data || [];
        page.forEach((order) => {
          if (!order?.id || seenBuyerOrderIds.has(order.id)) return;
          seenBuyerOrderIds.add(order.id);
          orders.push(order);
        });
        if (page.length < ORDER_HISTORY_PAGE_SIZE) break;
        if (orders.length >= ORDER_HISTORY_MAX_BUYER_ORDERS) break;
      }
      if (orders.length >= ORDER_HISTORY_MAX_BUYER_ORDERS) break;
    }
  }

  const labelTrackerEvents = labelTrackerEventsResult.data || [];
  const eventLineIds = [];
  const eventOrderIds = [];
  const eventOrderNumbers = [];
  labelTrackerEvents.forEach((event) => {
    eventLineIds.push(...(event.order_line_ids || []));
    eventOrderIds.push(...(event.order_ids || []));
    eventOrderNumbers.push(...getEventCoveredOrderNumbers(event));
  });

  const eventOrderNumberIds = await fetchOrderIdsByOrderNumbers(eventOrderNumbers);
  const orderIds = [...new Set([
    ...orders.map((order) => order.id),
    ...labelOrderIds,
    ...orderNumberIds,
    ...returnTrackingOrderIds,
    ...eventOrderIds,
    ...eventOrderNumberIds,
  ].filter(Boolean))];
  if (!orderIds.length && !eventLineIds.length) return { data: [], error: null, capped: false, relatedLineIds: [] };

  const rows = [];
  for (const chunk of chunkArray(orderIds, ORDER_HISTORY_RELATED_ID_CHUNK_SIZE)) {
    const { data, error } = await fetchOrderHistoryLinesByOrderIds(chunk);
    if (error) return { data: rows, error };
    rows.push(...(data || []));
    if (rows.length >= ORDER_HISTORY_MAX_LINES) break;
  }
  const rowsByIdResult = await fetchOrderHistoryLinesByIds(eventLineIds);
  if (rowsByIdResult.error) return { data: rows, error: rowsByIdResult.error };
  rows.push(...(rowsByIdResult.data || []));

  const expanded = await expandOrderHistoryRowsByRelatedEvents(rows, buyerTerm);
  const expandedRows = uniqueById(expanded.rows || rows);
  expandedRows.sort((a, b) => new Date(b.fulfilled_at || 0) - new Date(a.fulfilled_at || 0));

  return {
    data: expandedRows.slice(0, ORDER_HISTORY_MAX_LINES),
    error: null,
    capped: expandedRows.length >= ORDER_HISTORY_MAX_LINES || orders.length >= ORDER_HISTORY_MAX_BUYER_ORDERS,
    relatedLineIds: expanded.relatedLineIds || [],
  };
}

async function fetchHistoryRowsInChunks(ids, readChunk, chunkSize = ORDER_HISTORY_RELATED_ID_CHUNK_SIZE) {
  const chunks = chunkArray([...new Set(ids.filter(Boolean))], chunkSize);
  const rows = [];
  // Overlap a small pair of independent reads per dataset. Consume results in
  // source order so duplicates and errors keep their existing precedence.
  for (let start = 0; start < chunks.length; start += 2) {
    const results = await Promise.all(chunks.slice(start, start + 2).map(readChunk));
    for (const { data, error } of results) {
      if (error) return { data: rows, error };
      rows.push(...(data || []));
    }
  }
  return { data: uniqueById(rows), error: null };
}

async function fetchOverlappingRows(tableName, columnName, ids = [], options = {}) {
  return fetchHistoryRowsInChunks(ids, (chunk) => {
    let query = supabase
      .from(tableName)
      .select(options.select || "*")
      .overlaps(columnName, chunk);

    if (options.orderBy) {
      query = query.order(options.orderBy, { ascending: options.ascending ?? false });
    }

    return query.limit(options.limitPerChunk || 500);
  }, options.chunkSize || ORDER_HISTORY_RELATED_ID_CHUNK_SIZE);
}

async function fetchReturnCasesForOrders(orderIds = []) {
  return fetchHistoryRowsInChunks(orderIds, (chunk) => supabase
      .from("ebay_return_cases")
      .select("*, ebay_return_items(*)")
      .in("order_id", chunk)
      .order("opened_at", { ascending: false })
      .limit(500));
}

async function loadOrderHistory() {
  const loadVersion = ++historyLoadVersion;
  state.historyLoaded = false;
  state.historyFinancials = new Map();
  state.historyFinancialsStatus = "loading";
  for (const id of ["summary-gross", "summary-payout"]) if ($(id)) $(id).textContent = "Checking…";
  for (const id of ["summary-gross-detail", "summary-payout-detail"]) if ($(id)) $(id).textContent = "";
  const list = $("history-list");
  const eventList = $("event-list");
  if (list) list.innerHTML = `<div class="history-empty">Loading order history...</div>`;
  if (eventList) eventList.innerHTML = `<div class="history-empty">Loading proof events...</div>`;

  const { fromIso, toIso } = getDateRange();
  const searchTerm = String($("history-search")?.value || "").trim();
  const buyerAllDates = Boolean($("history-buyer-all-dates")?.checked);
  const searchAllDates = Boolean(searchTerm && buyerAllDates);
  const targetedRangeSearch = Boolean(searchTerm && !searchAllDates && historySearchLooksLikeLabelScan(searchTerm));
  if ((searchAllDates || targetedRangeSearch) && list) {
    const scope = searchAllDates ? "all stored history" : "selected date range";
    const searchKind = historySearchLooksLikeLabelScan(searchTerm) ? "label/tracking scan" : "buyer/order search";
    list.innerHTML = `<div class="history-empty">Searching ${escapeHtml(scope)} for ${escapeHtml(searchKind)} "${escapeHtml(searchTerm)}"...</div>`;
  }

  const linesQuery = searchAllDates
    ? fetchAllDateOrderHistoryLines(searchTerm)
    : targetedRangeSearch
    ? fetchTargetedRangeOrderHistoryLines(searchTerm, fromIso, toIso)
    : fetchClosedOrderHistoryLines(fromIso, toIso);

  const adminEventsQuery = supabase
    .from("ebay_order_admin_events")
    .select("*")
    .gte("created_at", fromIso)
    .lte("created_at", toIso)
    .order("created_at", { ascending: false })
    .limit(300);

  const revertEventsQuery = canRevertOrders()
    ? supabase
      .from("ebay_order_revert_events")
      .select("*")
      .gte("created_at", fromIso)
      .lte("created_at", toIso)
      .order("created_at", { ascending: false })
      .limit(300)
    : Promise.resolve({ data: [], error: null });
  const labelEventsQuery = supabase
    .from("ebay_order_label_events")
    .select("*")
    .gte("created_at", fromIso)
    .lte("created_at", toIso)
    .order("created_at", { ascending: false })
    .limit(300);
  const returnEventsQuery = supabase
    .from("ebay_return_events")
    .select("*")
    .gte("created_at", fromIso)
    .lte("created_at", toIso)
    .order("created_at", { ascending: false })
    .limit(300);

  const [linesResult, adminEventsResult, revertEventsResult, labelEventsResult, returnEventsResult] = await Promise.all([
    linesQuery,
    adminEventsQuery,
    revertEventsQuery,
    labelEventsQuery,
    returnEventsQuery,
  ]);
  if (loadVersion !== historyLoadVersion) return;

  if (linesResult.error) {
    console.error("Failed to load eBay order history:", linesResult.error);
    if (list) list.innerHTML = `<div class="history-empty">Could not load order history.</div>`;
    for (const id of ["summary-gross", "summary-payout"]) if ($(id)) $(id).textContent = "Unavailable";
    return;
  }

  if (linesResult.capped) {
    console.warn(
      searchAllDates
        ? `Order History loaded the first ${ORDER_HISTORY_MAX_LINES} closed lines for all-date search "${searchTerm}". Use a more exact buyer, order, or tracking value if you need fewer rows.`
        : targetedRangeSearch
        ? `Order History loaded the first ${ORDER_HISTORY_MAX_LINES} matching closed lines for label/tracking scan "${searchTerm}" in this date range. Narrow the dates if you need fewer rows.`
        : `Order History loaded the first ${ORDER_HISTORY_MAX_LINES} closed lines for this date range. Narrow the dates if you need older rows.`
    );
  }

  if (adminEventsResult.error) {
    console.warn("Failed to load admin closeout events:", adminEventsResult.error);
  }

  if (revertEventsResult.error) {
    console.warn("Failed to load eBay revert events. Push the latest migration if this is new:", revertEventsResult.error);
  }

  if (labelEventsResult.error) {
    console.warn("Failed to load eBay label audit events. Push the latest label audit migration if this is new:", labelEventsResult.error);
  }

  if (returnEventsResult.error) {
    console.warn("Failed to load eBay return events. Push the latest returns migration if this is new:", returnEventsResult.error);
  }

  const closedLines = (linesResult.data || []).map(normalizeLine);
  const financialsPromise = fetchHistoryFinancials(closedLines);
  const checkoutTransactionsPromise = fetchHistoryCheckoutTransactions(closedLines);
  const closedLineIds = closedLines.map((line) => line.id).filter(Boolean);
  const closedOrderIds = [...new Set(closedLines.map((line) => line.order_id).filter(Boolean))];
  state.historySearchRelatedLineIds = new Set(linesResult.relatedLineIds || []);
  let relatedAdminEvents = [];
  let relatedRevertEvents = [];
  let relatedLabelEvents = [];
  let relatedReturnEvents = [];
  let relatedOrderTasks = [];
  let relatedOrderTaskEvents = [];
  let returnCases = [];

  if (closedLineIds.length) {
    const [relatedAdminResult, relatedRevertResult, relatedLabelResult, returnCasesResult, relatedReturnResult, relatedOrderTaskResult] = await Promise.all([
      fetchOverlappingRows("ebay_order_admin_events", "order_line_ids", closedLineIds),
      canRevertOrders()
        ? fetchOverlappingRows("ebay_order_revert_events", "order_line_ids", closedLineIds)
        : Promise.resolve({ data: [], error: null }),
      fetchOverlappingRows("ebay_order_label_events", "order_line_ids", closedLineIds),
      closedOrderIds.length
        ? fetchReturnCasesForOrders(closedOrderIds)
        : Promise.resolve({ data: [], error: null }),
      fetchOverlappingRows("ebay_return_events", "order_line_ids", closedLineIds),
      loadOrderTaskDataForLines(closedLineIds, closedOrderIds, { lines: closedLines })
        .then((data) => ({ data, error: null }))
        .catch((error) => ({ data: { tasks: [], events: [] }, error })),
    ]);

    if (relatedAdminResult.error) {
      console.warn("Failed to load related admin events for visible order lines:", relatedAdminResult.error);
    } else {
      relatedAdminEvents = relatedAdminResult.data || [];
    }

    if (relatedRevertResult.error) {
      console.warn("Failed to load related revert events for visible order lines:", relatedRevertResult.error);
    } else {
      relatedRevertEvents = relatedRevertResult.data || [];
    }

    if (relatedLabelResult.error) {
      console.warn("Failed to load related label events for visible order lines:", relatedLabelResult.error);
    } else {
      relatedLabelEvents = relatedLabelResult.data || [];
    }

    if (returnCasesResult.error) {
      console.warn("Failed to load eBay return cases for visible order lines:", returnCasesResult.error);
    } else {
      returnCases = returnCasesResult.data || [];
    }

    if (relatedReturnResult.error) {
      console.warn("Failed to load related eBay return events for visible order lines:", relatedReturnResult.error);
    } else {
      relatedReturnEvents = relatedReturnResult.data || [];
    }

    if (relatedOrderTaskResult.error) {
      console.warn("Failed to load order coordination tasks for visible order lines:", relatedOrderTaskResult.error);
    } else {
      relatedOrderTasks = relatedOrderTaskResult.data?.tasks || [];
      relatedOrderTaskEvents = relatedOrderTaskResult.data?.events || [];
    }
  }

  const [financials, checkoutTransactions] = await Promise.all([financialsPromise, checkoutTransactionsPromise]);
  if (loadVersion !== historyLoadVersion) return;
  state.adminEvents = adminEventsResult.data || [];
  state.revertEvents = revertEventsResult.data || [];
  state.labelEvents = labelEventsResult.error ? [] : labelEventsResult.data || [];
  state.returnEvents = returnEventsResult.error ? [] : returnEventsResult.data || [];
  state.relatedAdminEvents = relatedAdminEvents;
  state.relatedRevertEvents = relatedRevertEvents;
  state.relatedLabelEvents = relatedLabelEvents;
  state.relatedReturnEvents = relatedReturnEvents;
  state.relatedOrderTasks = relatedOrderTasks;
  state.relatedOrderTaskEvents = relatedOrderTaskEvents;
  state.returnCases = returnCases;
  state.adminCloseoutLineIds = new Set(
    [...state.adminEvents, ...state.relatedAdminEvents]
      .filter((event) => event.action === "fulfilled_no_inventory")
      .flatMap((event) => Array.isArray(event.order_line_ids) ? event.order_line_ids : [])
  );
  state.lines = closedLines;
  state.historyCheckoutTransactions = checkoutTransactions;
  state.historyFinancials = financials.records;
  state.historyFinancialsStatus = financials.status;
  state.historyLoadedTargetedSearch = targetedRangeSearch;
  state.historyLoadedAllDatesSearch = searchAllDates;
  state.historyLoaded = true;
  rebuildHistoryLineSearchIndex();
  renderWorkerOptions();
  applyHistoryBuyerLaunchSearch();
  applyFilters();
  applyHistoryLabelLaunchSelection();
  drainQueuedHistoryLabelTransfers();
  drainQueuedHistoryReturnTransfers();
  drainQueuedHistoryReturnMessageTransfers();
}

const ORDER_HISTORY_TASK_SELECT = "id, order_id, order_line_ids, parent_task_id, task_type, title, question, status, priority, assigned_to_user_id, assigned_to_email, assigned_by_email, due_at, latest_note, latest_photo_count, created_by_email, created_at, updated_at, metadata";

async function loadOrderTaskDataForLines(lineIds = [], orderIds = [], options = {}) {
  const cleanLineIds = [...new Set(lineIds.filter(Boolean))];
  const cleanOrderIds = [...new Set(orderIds.filter(Boolean))];
  if (!cleanLineIds.length && !cleanOrderIds.length) return { tasks: [], events: [] };

  const lineIdsByOrderId = new Map();
  (options.lines || []).forEach((line) => {
    if (!line?.order_id || !line?.id) return;
    const ids = lineIdsByOrderId.get(line.order_id) || [];
    ids.push(line.id);
    lineIdsByOrderId.set(line.order_id, ids);
  });

  // Line-scoped and order-scoped tasks are independent; only their events
  // need to wait for both. Keep each branch's chunks bounded.
  const [lineTasksResult, orderTasks] = await Promise.all([
    cleanLineIds.length
      ? fetchOverlappingRows("ebay_order_tasks", "order_line_ids", cleanLineIds, {
        select: ORDER_HISTORY_TASK_SELECT,
        orderBy: "updated_at",
        limitPerChunk: 1000,
      })
      : Promise.resolve({ data: [], error: null }),
    (async () => {
      const { data, error } = await fetchHistoryRowsInChunks(cleanOrderIds, (chunk) => supabase
          .from("ebay_order_tasks")
          .select(ORDER_HISTORY_TASK_SELECT)
          .in("order_id", chunk)
          .order("updated_at", { ascending: false })
          .limit(1000));
      if (error) throw error;
      return data;
    })(),
  ]);
  if (lineTasksResult.error) throw lineTasksResult.error;
  const taskRows = [...(lineTasksResult.data || []), ...orderTasks];

  const tasks = uniqueById(taskRows).map((task) => {
    const taskLineIds = Array.isArray(task.order_line_ids) ? task.order_line_ids.filter(Boolean) : [];
    if (taskLineIds.length || !task.order_id) return task;
    return {
      ...task,
      order_line_ids: lineIdsByOrderId.get(task.order_id) || [],
    };
  });
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const taskIds = [...taskById.keys()];
  if (!taskIds.length) return { tasks: [], events: [] };

  const events = [];
  const eventChunks = chunkArray(taskIds, ORDER_HISTORY_RELATED_ID_CHUNK_SIZE);
  // These reads are independent. Bound the batch so large date ranges do not
  // start a request for every chunk at once, and preserve the original row order.
  for (let start = 0; start < eventChunks.length; start += 3) {
    const results = await Promise.all(eventChunks.slice(start, start + 3).map((chunk) => supabase
      .from("ebay_order_task_events")
      .select("*")
      .in("task_id", chunk)
      .order("created_at", { ascending: false })
      .limit(1000)));
    for (const { data, error: eventError } of results) {
      if (eventError) throw eventError;
      events.push(...(data || []));
    }
  }

  const enrichedEvents = uniqueById(events).map((event) => {
    const task = taskById.get(event.task_id) || {};
    return {
      ...event,
      category: "task",
      order_line_ids: Array.isArray(task.order_line_ids) ? task.order_line_ids : [],
      task_title: task.title || "",
      task_question: task.question || "",
      task_status: task.status || "",
      task_priority: task.priority || "",
      task_assigned_to_user_id: task.assigned_to_user_id || "",
      task_assigned_to_email: task.assigned_to_email || "",
      task_due_at: task.due_at || "",
      task_latest_note: task.latest_note || "",
      task_metadata: task.metadata && typeof task.metadata === "object" ? task.metadata : {},
      task_created_by_email: task.created_by_email || "",
      created_by_email: event.signed_by_email || task.created_by_email || "",
    };
  });

  return { tasks, events: enrichedEvents };
}

async function loadOrderTaskEventsForLines(lineIds = []) {
  const result = await loadOrderTaskDataForLines(lineIds, [], { lines: state.lines });
  return result.events || [];
}

function renderWorkerOptions() {
  const select = $("history-worker");
  if (!select) return;
  const current = select.value;
  const workers = new Set();

  state.lines.forEach((line) => {
    if (line.fulfilled_by_email) workers.add(line.fulfilled_by_email);
  });

  select.innerHTML = `<option value="">All users</option>${[...workers].sort().map((email) => (
    `<option value="${escapeHtml(email)}">${escapeHtml(email)}</option>`
  )).join("")}`;
  if ([...workers].includes(current)) select.value = current;
}

function getHistoryLineSearchHaystack(line) {
  if (!line) return "";
  return [
    line.searchText,
    getLabelEventSearchTextForLine(line),
    getReturnSearchTextForLine(line),
    getOrderTaskEventSearchTextForLine(line),
  ].join(" ");
}

function rebuildHistoryLineSearchIndex() {
  state.historyLineSearchIndex = new Map(
    state.lines.map((line) => [line.id, getHistoryLineSearchHaystack(line)])
  );
}

function getIndexedHistoryLineSearchHaystack(line) {
  if (!line?.id) return getHistoryLineSearchHaystack(line);
  return state.historyLineSearchIndex.get(line.id) || getHistoryLineSearchHaystack(line);
}

function loadedHistoryHasLocalSearchMatch(term) {
  const cleanTerm = String(term || "").trim();
  if (!cleanTerm) return true;
  return state.lines.some((line) => historySearchTextIncludes(getIndexedHistoryLineSearchHaystack(line), cleanTerm));
}

function getLocalSearchExpandedLineIds(term) {
  const cleanTerm = String(term || "").trim();
  if (!cleanTerm || !historySearchLooksLikeLabelScan(cleanTerm) || !state.lines.length) return new Set();

  const directMatches = state.lines.filter((line) => historySearchTextIncludes(getIndexedHistoryLineSearchHaystack(line), cleanTerm));
  const directlyMatchedLineIds = new Set(directMatches.map((line) => line.id).filter(Boolean));
  if (!directlyMatchedLineIds.size) return new Set();

  const expandedLineIds = new Set(directlyMatchedLineIds);
  const matchedOrderIds = new Set(directMatches.map((line) => line.order_id || line.order?.id).filter(Boolean));
  const matchedOrderNumbers = new Set(directMatches.map((line) => normalizeEbayOrderNumber(line.order?.order_number)).filter(Boolean));
  getRelatedEventsForLineIds([...directlyMatchedLineIds]).forEach((event) => {
    getEventLineIds(event).forEach((lineId) => {
      if (lineId) expandedLineIds.add(lineId);
    });
    (event.order_ids || []).forEach((orderId) => {
      if (orderId) matchedOrderIds.add(orderId);
    });
    getEventOrderNumbers(event).forEach((orderNumber) => {
      const normalized = normalizeEbayOrderNumber(orderNumber);
      if (normalized) matchedOrderNumbers.add(normalized);
    });
  });
  state.lines.forEach((line) => {
    const lineOrderId = line.order_id || line.order?.id;
    const lineOrderNumber = normalizeEbayOrderNumber(line.order?.order_number);
    if (
      (lineOrderId && matchedOrderIds.has(lineOrderId))
      || (lineOrderNumber && matchedOrderNumbers.has(lineOrderNumber))
    ) {
      if (line.id) expandedLineIds.add(line.id);
    }
  });
  return expandedLineIds;
}

function shouldReloadHistoryForSearchInput(value) {
  const cleanTerm = String(value || "").trim();
  const buyerAllDates = Boolean($("history-buyer-all-dates")?.checked);
  if (!cleanTerm) return state.historyLoadedTargetedSearch || state.historyLoadedAllDatesSearch;
  if (buyerAllDates) return true;
  if (!historySearchLooksLikeLabelScan(cleanTerm)) {
    return state.historyLoadedTargetedSearch || state.historyLoadedAllDatesSearch;
  }
  if (!state.historyLoaded || !state.lines.length) return true;
  return !loadedHistoryHasLocalSearchMatch(cleanTerm);
}

function clearHistoryNextScanReady(options = {}) {
  window.clearTimeout(historyNextScanReadyTimer);
  historyNextScanReadyTimer = null;
  state.historySearchReadyForNextScan = false;
  state.historySearchReadyValue = "";
  if (options.clearSelection) {
    const search = $("history-search");
    if (search && document.activeElement === search) {
      const end = search.value.length;
      search.setSelectionRange(end, end);
    }
  }
}

function scheduleHistoryNextScanReady(term) {
  window.clearTimeout(historyNextScanReadyTimer);
  state.historySearchReadyForNextScan = false;
  state.historySearchReadyValue = "";

  const cleanTerm = String(term || "").trim();
  if (!cleanTerm || !historySearchLooksLikeLabelScan(cleanTerm) || !state.filteredLines.length) return;

  historyNextScanReadyTimer = window.setTimeout(() => {
    const search = $("history-search");
    if (!search || document.activeElement !== search) return;
    if (String(search.value || "").trim() !== cleanTerm) return;
    if (!state.filteredLines.length) return;

    state.historySearchReadyForNextScan = true;
    state.historySearchReadyValue = search.value;
    search.select();
  }, 220);
}

function prepareHistorySearchForReplacementInput(event = null) {
  const search = $("history-search");
  if (!search || !state.historySearchReadyForNextScan) return;
  if (document.activeElement !== search) return;
  if (String(search.value || "") !== String(state.historySearchReadyValue || "")) {
    clearHistoryNextScanReady();
    return;
  }
  if (event?.ctrlKey || event?.metaKey || event?.altKey) return;
  if (event?.type === "keydown") {
    const key = event.key || "";
    const allowedControlKeys = new Set(["Backspace", "Delete"]);
    if (key.length !== 1 && !allowedControlKeys.has(key)) return;
  }

  search.value = "";
  clearHistoryNextScanReady();
}

function lineTitleMatchesCheck(line, term) {
  return historySearchTextIncludes(buildHistorySearchText([line?.item_title]), term);
}

function truncateTitleCheckPreview(value = "") {
  const text = String(value || "").trim();
  return text.length > 72 ? `${text.slice(0, 69).trimEnd()}...` : text;
}

function renderHistoryTitleCheck(lines = state.filteredLines) {
  const result = $("history-title-check-result");
  if (!result) return;

  const term = String($("history-title-check")?.value || "").trim();
  result.classList.remove("is-present", "is-missing");
  if (!term) {
    result.textContent = "Type a title word to check matched lines";
    return;
  }

  const matchedLines = (lines || []).filter((line) => lineTitleMatchesCheck(line, term));
  if (matchedLines.length) {
    const firstTitle = truncateTitleCheckPreview(matchedLines[0]?.item_title || "matched title");
    result.classList.add("is-present");
    result.textContent = `Present in ${matchedLines.length.toLocaleString()} of ${(lines || []).length.toLocaleString()} matched title${matchedLines.length === 1 ? "" : "s"} - ${firstTitle}`;
    return;
  }

  result.classList.add("is-missing");
  result.textContent = `Not present in ${(lines || []).length.toLocaleString()} matched title${(lines || []).length === 1 ? "" : "s"}`;
}

function applyFilters() {
  const term = String($("history-search")?.value || "").trim();
  const worker = $("history-worker")?.value || "";
  const status = $("history-status")?.value || "all";
  const relatedSearchLineIds = state.historySearchRelatedLineIds instanceof Set
    ? state.historySearchRelatedLineIds
    : new Set();
  const localExpandedSearchLineIds = getLocalSearchExpandedLineIds(term);

  state.filteredLines = state.lines.filter((line) => {
    if (status === "reverted") return false;
    if (status === "fulfilled" && line.line_status !== "fulfilled") return false;
    if (status === "cancelled" && line.line_status !== "cancelled") return false;
    if (status === "admin_closeout" && !isAdminCloseoutLine(line)) return false;
    if (status === "returns" && !getReturnCasesForLine(line).length) return false;
    if (worker && line.fulfilled_by_email !== worker) return false;
    if (
      term
      && !relatedSearchLineIds.has(line.id)
      && !localExpandedSearchLineIds.has(line.id)
      && !historySearchTextIncludes(getIndexedHistoryLineSearchHaystack(line), term)
    ) return false;
    return true;
  });

  const visibleGroups = getVisibleHistoryGroups();
  renderHistoryTitleCheck(state.filteredLines);
  renderSummary(visibleGroups);
  renderHistoryList(visibleGroups);
  renderEventList();
  scheduleHistoryNextScanReady(term);
}

function getReturnTaskStatusLabel(status = "") {
  const labels = {
    open: "Open",
    assigned: "Assigned",
    in_progress: "In progress",
    blocked: "Blocked",
    deferred: "Deferred",
    resolved: "Resolved",
    cancelled: "Cancelled",
  };
  return labels[status] || String(status || "Task").replace(/_/g, " ");
}

function getReturnTaskTypeLabel(type = "") {
  const labels = {
    return_intake: "Intake",
    return_review: "Review",
    question: "Question",
    follow_up: "Follow-up",
  };
  return labels[type] || String(type || "Task").replace(/_/g, " ");
}

function getReturnTaskPriorityLabel(priority = "") {
  const labels = {
    low: "Low",
    normal: "Normal",
    high: "High",
    urgent: "Urgent",
  };
  return labels[priority] || "Normal";
}

function getReturnTaskCase(task = {}) {
  const entry = task.ebay_return_cases || task.return_case || {};
  return Array.isArray(entry) ? entry[0] || {} : entry;
}

function getReturnTaskLineIds(task = {}) {
  return Array.isArray(task.order_line_ids) ? task.order_line_ids.filter(Boolean) : [];
}

function getReturnTaskLines(task = {}) {
  const ids = new Set(getReturnTaskLineIds(task));
  return [...ids].map((id) => state.returnTaskLines.get(id)).filter(Boolean);
}

function getReturnTaskEvents(task = {}) {
  if (!task.id) return [];
  return state.returnTaskEvents
    .filter((event) => event.task_id === task.id)
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

function getReturnTaskEventLabel(event = {}) {
  const labels = {
    assigned: "Assigned",
    cancelled: "Cancelled",
    commented: "Update",
    created: "Created",
    resolved: "Resolved",
    status_changed: event.new_status ? `Status ${getReturnTaskStatusLabel(event.new_status)}` : "Status update",
  };
  return labels[event.action] || "Update";
}

function getReturnTaskEventPayload(event = {}) {
  return event.payload && typeof event.payload === "object" ? event.payload : {};
}

function isSystemReturnTaskNoteText(note = "") {
  return /return intake task opened from ebay return api|return review task opened from ebay return api|task opened from ebay return api|created from ebay return api|synced from ebay return api/i
    .test(String(note || ""));
}

function isVisibleReturnTaskUpdateEvent(event = {}) {
  const note = String(event.notes || "").trim();
  if (!note) return false;
  if (event.action === "created") return false;
  if (isSystemReturnTaskNoteText(note)) return false;
  const payload = getReturnTaskEventPayload(event);
  if (/(api|import|sync)/i.test(String(payload.source || "")) && !event.signed_by_email) return false;
  return ["assigned", "cancelled", "commented", "resolved", "status_changed"].includes(event.action)
    || Boolean(event.signed_by_email);
}

function getReturnTaskUpdateEvents(task = {}, limit = 6) {
  const events = getReturnTaskEvents(task)
    .filter(isVisibleReturnTaskUpdateEvent)
    .slice(0, limit);
  if (!events.length && String(task.latest_note || "").trim() && !isSystemReturnTaskNoteText(task.latest_note)) {
    return [{
      id: `${task.id || "return-task"}-latest-note`,
      task_id: task.id,
      action: "commented",
      notes: task.latest_note,
      signed_by_email: task.updated_by_email || task.assigned_by_email || task.created_by_email || "",
      created_at: task.updated_at || task.created_at || "",
    }];
  }
  return events;
}

function getReturnTaskLatestUpdate(task = {}) {
  return getReturnTaskUpdateEvents(task, 1)[0] || null;
}

function getReturnTaskUpdateText(event = {}) {
  return String(event.notes || "").trim();
}

function getReturnTaskUpdateActor(event = {}) {
  return event.signed_by_email || event.created_by_email || "Unknown user";
}

function getReturnTaskHoverUpdateText(task = {}) {
  const updates = getReturnTaskUpdateEvents(task, 5);
  if (!updates.length) return "";
  return updates.map((event) => [
    `${getReturnTaskEventLabel(event)} - ${formatDateTime(event.created_at)} - ${getReturnTaskUpdateActor(event)}`,
    getReturnTaskUpdateText(event),
  ].filter(Boolean).join("\n")).join("\n\n");
}

function getReturnTaskUpdateSummary(task = {}) {
  const latest = getReturnTaskLatestUpdate(task);
  if (!latest) return "";
  const note = getReturnTaskUpdateText(latest);
  const actor = getReturnTaskUpdateActor(latest);
  const date = formatDateTime(latest.created_at);
  return [`Update ${date}`, actor, note].filter(Boolean).join(" - ");
}

function getReturnTaskSearchText(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const lines = getReturnTaskLines(task);
  const metadata = returnCase.raw_payload || task.metadata || {};
  const apiDetails = getReturnTaskApiDetails(task);
  return [
    task.title,
    task.question,
    task.latest_note,
    task.status,
    task.priority,
    task.assigned_to_email,
    task.task_type,
    ...getReturnTaskUpdateEvents(task, 10).flatMap((event) => [
      event.notes,
      event.signed_by_email,
      event.action,
      event.new_status,
    ]),
    returnCase.case_type,
    returnCase.order_number,
    returnCase.ebay_return_id,
    returnCase.buyer_username,
    returnCase.return_reason,
    returnCase.return_tracking_number,
    metadata.itemNumber,
    metadata.itemTitle,
    metadata.transactionId,
    metadata.ebayRequestId,
    metadata.ebayIssueId,
    metadata.postOrderIssueLane,
    metadata.apiDetailsText,
    apiDetails.requestId,
    apiDetails.orderNumber,
    apiDetails.orderDetailsUrl,
    apiDetails.buyerUsername,
    apiDetails.itemNumber,
    apiDetails.itemTitle,
    apiDetails.requestAmount,
    apiDetails.reason,
    apiDetails.buyerComment,
    metadata.returnStatus,
    metadata.returnAction,
    metadata.refundText,
    metadata.unmatchedReason,
    metadata.buyerComment,
    metadata.videoReceiptUrl,
    metadata.orderDetailsUrl,
    metadata.requestAmount,
    metadata.onHoldAmount,
    metadata.returnDetails?.buyerComment,
    metadata.returnDetails?.videoReceiptUrl,
    metadata.returnDetails?.orderDetailsUrl,
    metadata.returnDetails?.requestAmount,
    metadata.returnDetails?.onHoldAmount,
    ...(Array.isArray(metadata.returnFileIds) ? metadata.returnFileIds : []),
    ...(Array.isArray(metadata.returnDetails?.returnFileIds) ? metadata.returnDetails.returnFileIds : []),
    ...(lines || []).flatMap((line) => [
      line.item_title,
      line.item_number,
      line.transaction_id,
      line.order?.order_number,
      line.order?.buyer_username,
    ]),
  ].filter(Boolean).join(" ").toLowerCase();
}

function getReturnTaskIssueKind(task = {}) {
  const structuredCase = getReturnTaskCase(task);
  if (["request", "return", "dispute"].includes(structuredCase.issue_kind)) return structuredCase.issue_kind;
  const metadata = getReturnTaskPayload(task);
  const returnCase = getReturnTaskCase(task);
  const displayInfo = getReturnTaskDisplayInfo(task);
  const text = [
    task.task_type,
    displayInfo.taskType,
    task.title,
    task.question,
    returnCase.case_type,
    returnCase.status,
    returnCase.return_reason,
    metadata.caseType,
    metadata.returnStatus,
    metadata.returnState,
    metadata.returnAction,
    metadata.returnLifecycleStage,
    metadata.sellerActionDue,
    metadata.buyerActionDue,
    metadata.escalationCaseId,
    metadata.ebaySummary?.escalationInfo?.caseId,
    metadata.returnDetails?.buyerComment,
  ].filter(Boolean).join(" ").toLowerCase();
  if (/(dispute|escalat|appeal|claim)/i.test(text)) return "dispute";
  const stage = getReturnTaskLifecycleStage(task);
  if (["delivered", "shipped", "ready_to_ship"].includes(stage) || displayInfo.taskType === "return_intake") return "return";
  return "request";
}

function getReturnTaskIssueLabel(task = {}) {
  const labels = {
    request: "Request",
    return: "Return",
    dispute: "Dispute",
  };
  return labels[getReturnTaskIssueKind(task)] || "Issue";
}

function getIndexedReturnTaskSearchText(task = {}) {
  const key = task.id || JSON.stringify([task.title, task.updated_at, task.created_at]);
  const signature = [
    task.updated_at || "",
    task.status || "",
    task.assigned_to_user_id || "",
    task.latest_note || "",
    getReturnTaskLines(task).length,
    getReturnTaskUpdateEvents(task, 3).map((event) => `${event.id}:${event.created_at}:${event.notes || ""}`).join("~"),
    state.returnMessages.length,
  ].join("|");
  const cached = state.returnTaskSearchIndex.get(key);
  if (cached?.signature === signature) return cached.searchText;
  const searchText = getReturnTaskSearchText(task);
  const issueKind = getReturnTaskIssueKind(task);
  state.returnTaskSearchIndex.set(key, { signature, searchText, issueKind });
  return searchText;
}

function getIndexedReturnTaskIssueKind(task = {}) {
  const key = task.id || JSON.stringify([task.title, task.updated_at, task.created_at]);
  const cached = state.returnTaskSearchIndex.get(key);
  if (cached?.issueKind) return cached.issueKind;
  getIndexedReturnTaskSearchText(task);
  return state.returnTaskSearchIndex.get(key)?.issueKind || getReturnTaskIssueKind(task);
}

function getReturnTaskTimestamp(value) {
  const date = value ? new Date(value) : null;
  const time = date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function getReturnTaskDueTimestamp(task = {}) {
  return getReturnTaskTimestamp(getReturnTaskDueInfo(task).date);
}

function getReturnTaskActivityTimestamp(task = {}) {
  return Math.max(
    getReturnTaskTimestamp(task.updated_at),
    getReturnTaskTimestamp(task.created_at),
    getReturnTaskTimestamp(getReturnTaskCase(task)?.created_at),
  );
}

function compareReturnTaskNumbers(left, right, ascending = true) {
  const hasLeft = Number.isFinite(left) && left > 0;
  const hasRight = Number.isFinite(right) && right > 0;
  if (hasLeft && !hasRight) return -1;
  if (!hasLeft && hasRight) return 1;
  if (!hasLeft && !hasRight) return 0;
  return ascending ? left - right : right - left;
}

function sortReturnTasks(tasks = []) {
  const sort = $("return-task-sort")?.value || "newest";
  return [...tasks].sort((a, b) => {
    let result = 0;
    if (sort === "due_asc" || sort === "due_desc") {
      result = compareReturnTaskNumbers(getReturnTaskDueTimestamp(a), getReturnTaskDueTimestamp(b), sort === "due_asc");
    } else if (sort === "payout_asc" || sort === "payout_desc") {
      result = compareReturnTaskNumbers(getReturnTaskPayoutTotal(a), getReturnTaskPayoutTotal(b), sort === "payout_asc");
    }
    if (result) return result;
    return getReturnTaskActivityTimestamp(b) - getReturnTaskActivityTimestamp(a);
  });
}

function getFilteredReturnTasks() {
  const statusFilter = $("return-task-status-filter")?.value || "pending";
  const issueFilter = $("return-task-issue-filter")?.value || "all";
  const assigneeFilter = $("return-task-assignee-filter")?.value || "";
  const term = String($("return-task-search")?.value || "").trim().toLowerCase();
  const filteredTasks = state.returnTasks.filter((task) => {
    if (statusFilter === "pending" && !RETURN_ACTIVE_TASK_STATUSES.has(task.status)) return false;
    if (statusFilter === "mine" && task.assigned_to_user_id !== state.user?.id) return false;
    if (!["pending", "mine", "all"].includes(statusFilter) && task.status !== statusFilter) return false;
    if (issueFilter !== "all" && getIndexedReturnTaskIssueKind(task) !== issueFilter) return false;
    if (assigneeFilter === "unassigned" && task.assigned_to_user_id) return false;
    if (assigneeFilter && assigneeFilter !== "unassigned" && task.assigned_to_user_id !== assigneeFilter) return false;
    if (term && !getIndexedReturnTaskSearchText(task).includes(term)) return false;
    return true;
  });
  return sortReturnTasks(filteredTasks);
}

function renderReturnAssigneeFilter() {
  const select = $("return-task-assignee-filter");
  if (!select) return;
  const current = select.value;
  select.innerHTML = `
    <option value="">All assignees</option>
    <option value="unassigned">Unassigned</option>
    ${state.returnAssignees.map((employee) => (
      `<option value="${escapeHtml(employee.user_id || "")}">${escapeHtml(employee.display_name || employee.email || "Worker")}</option>`
    )).join("")}
  `;
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function getReturnAssigneeLabel(userId = "") {
  if (!userId) return "Unassigned";
  const employee = state.returnAssignees.find((entry) => entry.user_id === userId);
  return employee?.display_name || employee?.email || "selected worker";
}

function setReturnTaskSaveStatus(message = "", type = "info") {
  const el = $("return-task-save-status");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-success", type === "success");
  el.classList.toggle("is-error", type === "error");
}

async function loadReturnAssignees() {
  try {
    const { data, error } = await supabase
      .from("employees")
      .select("id, user_id, display_name, email, role, active")
      .eq("active", true)
      .order("display_name", { ascending: true });
    if (error) throw error;
    state.returnAssignees = (data || []).filter((employee) => employee.user_id);
  } catch (error) {
    console.warn("Could not load full return assignee directory; using current worker only:", error);
    state.returnAssignees = state.employee?.user_id
      ? [{
        id: state.employee.id,
        user_id: state.employee.user_id,
        display_name: state.employee.display_name || state.employee.email || state.user?.email || "Current worker",
        email: state.employee.email || state.user?.email || "",
        role: state.employee.role || "employee",
        active: state.employee.active !== false,
      }]
      : [];
  }
  renderReturnAssigneeFilter();
}

async function loadReturnTaskLines(tasks = []) {
  const ids = [...new Set(tasks.flatMap(getReturnTaskLineIds))];
  state.returnTaskLines = new Map();
  state.returnTaskOrderEvents = [];
  if (!ids.length) return;
  const { data, error } = await supabase
    .from("ebay_order_lines")
    .select(ORDER_HISTORY_LINE_SELECT)
    .in("id", ids)
    .limit(1000);
  if (error) {
    console.warn("Failed to load return task line details:", error);
    return;
  }
  (data || []).map(normalizeLine).forEach((line) => {
    state.returnTaskLines.set(line.id, line);
  });

  try {
    state.returnTaskOrderEvents = await loadOrderTaskEventsForLines(ids);
  } catch (taskEventError) {
    console.warn("Failed to load return video receipt task events:", taskEventError);
    state.returnTaskOrderEvents = [];
  }
}

async function loadReturnTaskEvents(tasks = []) {
  const ids = [...new Set(tasks.map((task) => task.id).filter(Boolean))];
  state.returnTaskEvents = [];
  if (!ids.length) return;

  const events = [];
  for (const chunk of chunkArray(ids, ORDER_HISTORY_RELATED_ID_CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from("ebay_return_task_events")
      .select("id, task_id, return_case_id, action, old_status, new_status, notes, signed_by, signed_by_email, created_at, payload")
      .in("task_id", chunk)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw error;
    events.push(...(data || []));
  }

  state.returnTaskEvents = uniqueById(events)
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

async function loadReturnQueue() {
  if (isReturnsWorkbenchPage() && window.OGCustomerIssues?.ready) return window.OGCustomerIssues.refresh();
  const list = $("return-task-list");
  if (list) list.innerHTML = `<div class="history-empty">Loading return tasks...</div>`;

  try {
    if (!state.returnAssignees.length) await loadReturnAssignees();
    const launchTaskId = new URLSearchParams(window.location.search).get("returnTaskId");
    const { data, error } = await supabase
      .from("ebay_return_tasks")
      .select("*, ebay_return_cases(*)")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    let tasks = data || [];
    if (launchTaskId && !tasks.some((task) => task.id === launchTaskId)) {
      const { data: launchTask, error: launchError } = await supabase
        .from("ebay_return_tasks")
        .select("*, ebay_return_cases(*)")
        .eq("id", launchTaskId)
        .maybeSingle();
      if (launchError) console.warn("Failed to load launched return task:", launchError);
      if (launchTask) tasks = [launchTask, ...tasks.filter((task) => task.id !== launchTask.id)];
    }
    state.returnTasks = tasks;
    state.returnTaskSearchIndex = new Map();
    state.returnMessages = [];
    state.returnMessageLoadedTaskIds = new Set();
    state.returnMessageLoadingTaskIds = new Set();
    await loadReturnTaskLines(state.returnTasks);
    try {
      await loadReturnTaskEvents(state.returnTasks);
    } catch (taskEventError) {
      state.returnTaskEvents = [];
      console.warn("Failed to load return task updates:", taskEventError);
    }
    renderReturnQueue();
    applyReturnTaskLaunchSelection();
  } catch (error) {
    console.error("Failed to load eBay return queue:", error);
    if (list) {
      list.innerHTML = `<div class="history-empty">Could not load return tasks. Push the latest return task migration if this is new.</div>`;
    }
  }
}

function getReturnTaskLineSummary(task = {}) {
  const lines = getReturnTaskLines(task);
  const returnCase = getReturnTaskCase(task);
  if (!lines.length) {
    const metadata = returnCase.raw_payload || task.metadata || {};
    const apiDetails = getReturnTaskApiDetails(task);
    if (returnCase.case_type === "unmatched_legacy" || metadata.caseType === "unmatched_legacy") {
      const item = [apiDetails.itemNumber || metadata.itemNumber || metadata.item_number, apiDetails.itemTitle || metadata.itemTitle || metadata.item_title]
        .filter(Boolean)
        .join(" - ");
      const order = apiDetails.orderNumber ? `Order ${apiDetails.orderNumber}` : "No matched OG order history";
      const reason = apiDetails.reason || returnCase.return_reason || metadata.returnReason || metadata.return_reason || "";
      return `${order}${item ? ` - ${item}` : ""}${reason ? ` (${reason})` : ""}`;
    }
    return "No line details loaded";
  }
  const first = lines[0];
  const extra = lines.length > 1 ? ` +${lines.length - 1} more` : "";
  return `${first.item_number || "No item #"} - ${first.item_title || "Returned item"}${extra}`;
}

function getReturnTaskPricePills(task = {}) {
  const payoutTotal = getReturnTaskPayoutTotal(task);
  if (payoutTotal > 0) return [`Payout ${formatMoney(payoutTotal)}`];
  const apiAmount = getReturnTaskApiDetails(task).requestAmount;
  return apiAmount ? [`Amount ${apiAmount}`] : [];
}

function getReturnTaskHoldFinancePill(task = {}) {
  const apiDetails = getReturnTaskApiDetails(task);
  const hold = apiDetails.financeHoldDetails || {};
  const amountLabel = [
    apiDetails.onHoldAmount,
    hold.onHoldAmount,
    hold.amountText,
  ].map(prettifyApiMoneyText).find(hasPositiveMoneyText) || "";
  const requestIds = unique([
    apiDetails.requestId,
    ...(Array.isArray(hold.requestIds) ? hold.requestIds : []),
  ].map((value) => String(value || "").trim()).filter(Boolean));
  const returnIds = unique([
    ...(Array.isArray(hold.returnIds) ? hold.returnIds : []),
  ].map((value) => String(value || "").trim()).filter(Boolean));
  const url = normalizeEbayWebUrl(hold.requestDetailsUrl || hold.detailsUrl || apiDetails.detailsUrl)
    || normalizeEbayWebUrl(hold.transactionListUrl)
    || "";
  const hasHoldSignal = Boolean(
    amountLabel
      || hold.transactionId
      || hold.requestDetailsUrl
      || hold.transactionListUrl
      || String(hold.memo || "").match(/\b(on hold|funds held|held for)\b/i)
  );
  if (!hasHoldSignal) return null;
  return {
    label: amountLabel ? `On hold ${amountLabel}` : "On hold",
    status: "on_hold",
    rank: 200,
    title: [
      "eBay says funds for this request, return, or dispute are on hold.",
      requestIds.length ? `Request ${requestIds.slice(0, 2).join(", ")}` : "",
      returnIds.length ? `Return ${returnIds.slice(0, 2).join(", ")}` : "",
      amountLabel ? `Amount ${amountLabel}` : "",
      hold.memo,
      url ? "Click to open eBay details." : "",
    ].filter(Boolean).join(" | "),
    url,
  };
}

function getReturnTaskFinancePill(task = {}) {
  return getReturnTaskHoldFinancePill(task) || getLinesFinanceStatus(getReturnTaskLines(task));
}

function getReturnTaskPayoutTotal(task = {}) {
  return getReturnTaskLines(task).reduce((sum, line) => sum + getLinePayout(line), 0);
}

function isPendingReturnTaskLine(line = {}) {
  return ["pending", "partially_fulfilled"].includes(String(line.line_status || "").toLowerCase());
}

function getReturnTaskOrderDestination(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const lines = getReturnTaskLines(task);
  const lineIds = getReturnTaskLineIds(task);
  const apiDetails = getReturnTaskApiDetails(task);
  const orderNumber = returnCase.order_number
    || lines.map((line) => line.order?.order_number).find(Boolean)
    || apiDetails.orderNumber
    || "";
  if (!orderNumber) {
    return {
      label: returnCase.case_type === "unmatched_legacy" ? "Legacy / no OG match" : "No OG order",
      href: "",
      page: "unmatched",
    };
  }
  if (!lines.length && apiDetails.orderDetailsUrl) {
    return {
      label: `eBay ${orderNumber}`,
      href: apiDetails.orderDetailsUrl,
      page: "external",
    };
  }
  const hasPendingLine = lines.some(isPendingReturnTaskLine);
  const params = new URLSearchParams();
  if (hasPendingLine) {
    params.set("orderId", orderNumber);
    return {
      label: `Pending ${orderNumber}`,
      href: `pending-orders.html?${params.toString()}`,
      page: "pending",
    };
  }
  params.set("orderHistorySearch", orderNumber);
  params.set("historyAllDates", "true");
  if (lineIds.length) params.set("returnLineIds", lineIds.join(","));
  return {
    label: `History ${orderNumber}`,
    href: `ebay-order-history.html?${params.toString()}`,
    page: "history",
  };
}

function getReturnTaskBuyerDisplay(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const apiDetails = getReturnTaskApiDetails(task);
  const lines = getReturnTaskLines(task);
  const order = lines.map((line) => line.order).find(Boolean) || {};
  const username = returnCase.buyer_username || metadata.buyerUsername || metadata.buyer_username || apiDetails.buyerUsername || order.buyer_username || "";
  const name = order.buyer_name || metadata.buyerName || metadata.buyer_name || metadata.returnDetails?.buyerName || "";
  if (name && username && name.toLowerCase() !== username.toLowerCase()) return `${name} (${username})`;
  return name || username || "No buyer";
}

function getReturnComplaintDetails(task = {}) {
  const metadata = getReturnTaskPayload(task);
  const detail = metadata.returnDetails || {};
  const apiDetails = getReturnTaskApiDetails(task);
  const imageUrls = unique([
    ...(Array.isArray(task.complaintImageUrls) ? task.complaintImageUrls : []),
    metadata.complaintImageUrl,
    ...(Array.isArray(metadata.complaintImageUrls) ? metadata.complaintImageUrls : []),
    ...(Array.isArray(detail.complaintImageUrls) ? detail.complaintImageUrls : []),
  ]).filter((url) => !String(url).startsWith("blob:"));
  const blobUrls = unique([
    ...(Array.isArray(metadata.complaintBlobUrls) ? metadata.complaintBlobUrls : []),
    ...(Array.isArray(detail.complaintBlobUrls) ? detail.complaintBlobUrls : []),
  ]);
  const returnFileIds = unique([
    ...(Array.isArray(metadata.returnFileIds) ? metadata.returnFileIds : []),
    ...(Array.isArray(detail.returnFileIds) ? detail.returnFileIds : []),
  ]);
  return {
    buyerComment: metadata.buyerComment || detail.buyerComment || apiDetails.buyerComment || "",
    requestAmount: prettifyApiMoneyText(metadata.requestAmount || detail.requestAmount || apiDetails.requestAmount || ""),
    onHoldAmount: [
      metadata.onHoldAmount,
      detail.onHoldAmount,
      apiDetails.onHoldAmount,
    ].map(prettifyApiMoneyText).find(hasPositiveMoneyText) || "",
    trackingNumber: getReturnTaskTrackingNumber(task),
    orderDetailsUrl: metadata.orderDetailsUrl || detail.orderDetailsUrl || apiDetails.orderDetailsUrl || "",
    videoReceiptUrl: metadata.videoReceiptUrl || detail.videoReceiptUrl || "",
    detailsUrl: apiDetails.detailsUrl
      || normalizeEbayWebUrl(metadata.detailsUrl || detail.detailsUrl || getReturnTaskPayload(task).pageUrl || ""),
    itemImageUrl: metadata.itemImageUrl || detail.itemImageUrl || "",
    datePurchased: metadata.datePurchased || detail.datePurchased || "",
    returnFileIds,
    imageUrls,
    blobUrls,
  };
}

function getReturnComplaintImageRecordsFromPayload(metadata = {}) {
  const detail = metadata.returnDetails || {};
  return [
    ...(Array.isArray(metadata.complaintImages) ? metadata.complaintImages : []),
    ...(Array.isArray(metadata.ebayComplaintImages) ? metadata.ebayComplaintImages : []),
    ...(Array.isArray(detail.complaintImages) ? detail.complaintImages : []),
  ].filter((image) => image && typeof image === "object");
}

async function hydrateReturnComplaintImageUrls(tasks = []) {
  for (const task of tasks || []) {
    const records = getReturnComplaintImageRecordsFromPayload(getReturnTaskPayload(task));
    const urls = await Promise.all(records.map(async (record) => {
      if (record.url && !String(record.url).startsWith("blob:")) {
        return record.url;
      }
      const bucket = record.bucket || record.storage_bucket;
      const path = record.path || record.storage_path;
      if (!bucket || !path) return "";
      return createReturnSignedImageUrl(bucket, path);
    }));
    task.complaintImageUrls = unique(urls.filter(Boolean));
  }
}

async function loadReturnMessagesForTasks(tasks = []) {
  const cases = tasks.map(getReturnTaskCase).filter((entry) => entry?.id || entry?.ebay_return_id || entry?.order_number);
  if (!cases.length) {
    state.returnMessages = [];
    return;
  }
  try {
    const { data, error } = await supabase
      .from("ebay_return_messages")
      .select("*")
      .order("logged_at", { ascending: false })
      .limit(1000);
    if (error) throw error;

    const caseIds = new Set(cases.map((entry) => entry.id).filter(Boolean));
    const returnIds = new Set(cases.map((entry) => normalizeReturnLookup(entry.ebay_return_id)).filter(Boolean));
    const orderNumbers = new Set(cases.map((entry) => normalizeReturnLookup(entry.order_number)).filter(Boolean));
    state.returnMessages = (data || []).filter((message) => {
      return Boolean(
        message.return_case_id && caseIds.has(message.return_case_id)
        || message.ebay_return_id && returnIds.has(normalizeReturnLookup(message.ebay_return_id))
        || message.order_number && orderNumbers.has(normalizeReturnLookup(message.order_number))
      );
    });
  } catch (error) {
    state.returnMessages = [];
    console.warn("Could not load eBay return message logs:", error);
  }
}

function getReturnMessageCacheKey(message = {}) {
  return message.id || [
    message.return_case_id || "",
    normalizeReturnLookup(message.ebay_return_id || ""),
    normalizeReturnLookup(message.order_number || ""),
    message.direction || "",
    normalizeReturnMessageText(message.message_body || ""),
  ].join("|");
}

async function loadReturnMessagesForTask(task = {}) {
  const taskId = task.id || "";
  if (!taskId || state.returnMessageLoadedTaskIds.has(taskId) || state.returnMessageLoadingTaskIds.has(taskId)) return;
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const returnId = returnCase.ebay_return_id || metadata.returnId || metadata.ebayReturnId || "";
  const orderNumber = returnCase.order_number || metadata.orderNumber || metadata.order_number || "";
  const queries = [];
  if (returnCase.id) {
    queries.push(supabase.from("ebay_return_messages").select("*").eq("return_case_id", returnCase.id).order("logged_at", { ascending: false }).limit(100));
  }
  if (returnId) {
    queries.push(supabase.from("ebay_return_messages").select("*").eq("ebay_return_id", returnId).order("logged_at", { ascending: false }).limit(100));
  }
  if (orderNumber) {
    queries.push(supabase.from("ebay_return_messages").select("*").eq("order_number", orderNumber).order("logged_at", { ascending: false }).limit(100));
  }
  if (!queries.length) {
    state.returnMessageLoadedTaskIds.add(taskId);
    return;
  }

  state.returnMessageLoadingTaskIds.add(taskId);
  try {
    const results = await Promise.all(queries);
    const rows = [];
    results.forEach((result) => {
      if (result.error) throw result.error;
      rows.push(...(result.data || []));
    });
    const byKey = new Map();
    [...state.returnMessages, ...rows].forEach((message) => {
      const key = getReturnMessageCacheKey(message);
      if (key && !byKey.has(key)) byKey.set(key, message);
    });
    state.returnMessages = [...byKey.values()];
    state.returnMessageLoadedTaskIds.add(taskId);
    state.returnTaskSearchIndex.delete(taskId);
  } catch (error) {
    console.warn("Could not load eBay return messages for task:", error);
  } finally {
    state.returnMessageLoadingTaskIds.delete(taskId);
  }
}

async function hydrateReturnTaskDetails(taskId = "") {
  const task = getReturnTaskById(taskId);
  if (!task || state.returnTaskHydratingIds.has(taskId)) return;
  state.returnTaskHydratingIds.add(taskId);
  renderReturnQueue();
  try {
    await Promise.all([
      task.complaintImageUrlsHydrated ? Promise.resolve() : hydrateReturnComplaintImageUrls([task]).then(() => {
        task.complaintImageUrlsHydrated = true;
      }),
      loadReturnMessagesForTask(task),
    ]);
  } finally {
    state.returnTaskHydratingIds.delete(taskId);
    renderReturnQueue();
  }
}

function getReturnMessagesForTask(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const returnId = normalizeReturnLookup(returnCase.ebay_return_id || metadata.returnId || metadata.ebayReturnId);
  const orderNumber = normalizeReturnLookup(returnCase.order_number || metadata.orderNumber || metadata.order_number);
  const loggedMessages = (state.returnMessages || [])
    .filter((message) => Boolean(
      message.return_case_id && returnCase.id && message.return_case_id === returnCase.id
      || returnId && normalizeReturnLookup(message.ebay_return_id) === returnId
      || orderNumber && normalizeReturnLookup(message.order_number) === orderNumber
    ));
  const payloadMessages = getReturnMessagesFromPayload(task);
  const seen = new Set();
  return [...loggedMessages, ...payloadMessages]
    .filter((message) => {
      if (looksLikeReturnReferenceOnlyMessage(message.message_body, task)) return false;
      const key = [
        normalizeReturnLookup(message.ebay_return_id || returnId),
        message.direction || "",
        normalizeReturnMessageText(message.message_body || ""),
      ].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return Boolean(normalizeReturnMessageText(message.message_body || ""));
    })
    .sort((a, b) => new Date(a.sent_at || a.logged_at || a.created_at || 0) - new Date(b.sent_at || b.logged_at || b.created_at || 0));
}

function decodeReturnHtmlEntities(value = "") {
  let decoded = String(value || "");
  for (let i = 0; i < 2; i += 1) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = decoded;
    const next = textarea.value || decoded;
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

function normalizeReturnMessageText(value = "") {
  return decodeReturnHtmlEntities(value).replace(/\s+/g, " ").trim().toLowerCase();
}

function looksLikeReturnReferenceOnlyMessage(value = "", task = {}) {
  const text = normalizeReturnMessageText(value);
  if (!text || text.length < 3) return true;
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const detail = metadata.returnDetails || {};
  const references = [
    returnCase.ebay_return_id,
    metadata.ebayReturnId,
    metadata.returnId,
    returnCase.order_number,
    metadata.orderNumber,
    metadata.order_number,
    metadata.itemNumber,
    detail.itemNumber,
    metadata.transactionId,
    detail.transactionId,
    metadata.requestAmount,
    detail.requestAmount,
    metadata.onHoldAmount,
    detail.onHoldAmount,
    metadata.refundText,
  ].map(normalizeReturnMessageText).filter(Boolean);
  if (references.includes(text)) return true;
  return /^\d{5,}$/.test(text.replace(/[-\s]/g, ""));
}

function returnCommentText(...values) {
  for (const value of values) {
    if (value == null) continue;
    if (typeof value === "string" || typeof value === "number") {
      const text = decodeReturnHtmlEntities(value).replace(/\s+/g, " ").trim();
      if (text) return text;
      continue;
    }
    if (Array.isArray(value)) {
      const text = returnCommentText(...value);
      if (text) return text;
      continue;
    }
    if (typeof value !== "object") continue;
    if (Array.isArray(value.textSpans)) {
      const text = returnCommentText(...value.textSpans.map((span) => span?.text || span?.content || span));
      if (text) return text;
    }
    const text = returnCommentText(
      value.content,
      value.text,
      value.textValue,
      value.plainText,
      value.message,
      value.messageText,
      value.comment,
      value.comments,
      value.note,
      value.notes,
      value.value,
      value.localizedText,
      value.sellerComments,
      value.sellerComment,
      value.buyerComments,
      value.buyerComment,
      value.returnComments,
      value.additionalInfo
    );
    if (text) return text;
  }
  return "";
}

function getReturnPayloadDate(...values) {
  for (const value of values) {
    if (!value) continue;
    const raw = typeof value === "object"
      ? value.value || value.formattedValue || value.date || value.timestamp || value
      : value;
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return "";
}

function findReturnPageModuleContainers(root, depth = 0, seen = new Set()) {
  if (!root || typeof root !== "object" || depth > 5 || seen.has(root)) return [];
  seen.add(root);
  const containers = [];
  if (root.MESSAGE_SUMMARY || root.HISTORY) containers.push(root);
  [
    root.modules,
    root.inputModules?.response?.modules,
    root.response?.modules,
    root.model?.modules,
    root.data?.modules,
    root.s?.modules,
  ].forEach((candidate) => {
    if (candidate && typeof candidate === "object" && (candidate.MESSAGE_SUMMARY || candidate.HISTORY)) {
      containers.push(candidate);
    }
  });
  if (Array.isArray(root)) {
    root.forEach((item) => containers.push(...findReturnPageModuleContainers(item, depth + 1, seen)));
  } else {
    Object.values(root).forEach((value) => {
      if (value && typeof value === "object") {
        containers.push(...findReturnPageModuleContainers(value, depth + 1, seen));
      }
    });
  }
  return [...new Set(containers)];
}

function getReturnPageModelMessages(task = {}, base = {}) {
  const metadata = getReturnTaskPayload(task);
  const detail = metadata.returnDetails || {};
  const containers = findReturnPageModuleContainers([
    metadata,
    detail,
    metadata.ebayDetail,
    metadata.ebaySummary,
    metadata.pageModel,
    metadata.returnPageModel,
  ]);
  const messages = [];
  containers.forEach((modules, moduleIndex) => {
    const historyActivities = Array.isArray(modules.HISTORY?.historyActivities)
      ? modules.HISTORY.historyActivities
      : [];
    const summaryBody = returnCommentText(
      modules.MESSAGE_SUMMARY?.comments?.description,
      modules.MESSAGE_SUMMARY?.comments?.message,
      modules.MESSAGE_SUMMARY?.comments?.value
    );
    if (summaryBody && !looksLikeReturnReferenceOnlyMessage(summaryBody, task)) {
      const matchingHistory = historyActivities.find((activity) => {
        const title = returnCommentText(activity?.historyDetail?.title, activity?.title).toLowerCase();
        const body = returnCommentText(activity?.historyDetail?.descriptions, activity?.descriptions);
        return /sent.*message|message.*sent|you sent/i.test(title) && normalizeReturnMessageText(body) === normalizeReturnMessageText(summaryBody);
      });
      messages.push({
        ...base,
        direction: "outbound",
        message_body: summaryBody,
        sent_at: getReturnPayloadDate(matchingHistory?.date) || metadata.syncedAt || task.updated_at || task.created_at,
        logged_at: metadata.syncedAt || task.updated_at || task.created_at,
        metadata: { source: "ebay_return_page_model", kind: "message_summary", moduleIndex },
      });
    }
    historyActivities.forEach((activity, index) => {
      const title = returnCommentText(activity?.historyDetail?.title, activity?.title);
      const body = returnCommentText(activity?.historyDetail?.descriptions, activity?.descriptions);
      if (!body || looksLikeReturnReferenceOnlyMessage(body, task)) return;
      const titleKey = title.toLowerCase();
      messages.push({
        ...base,
        direction: /you sent|seller.*sent|sent.*message|message.*sent/.test(titleKey)
          ? "outbound"
          : /buyer|return started|buyer sent|buyer message/.test(titleKey)
            ? "inbound"
            : "internal",
        message_body: body,
        sent_at: getReturnPayloadDate(activity?.date) || metadata.syncedAt || task.updated_at || task.created_at,
        logged_at: metadata.syncedAt || task.updated_at || task.created_at,
        metadata: { source: "ebay_return_page_model", kind: "history_activity", title, moduleIndex, index },
      });
    });
  });
  return messages;
}

function getReturnMessagesFromPayload(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const detail = metadata.returnDetails || {};
  const returnId = returnCase.ebay_return_id || metadata.ebayReturnId || metadata.returnId || "";
  const orderNumber = returnCase.order_number || metadata.orderNumber || metadata.order_number || "";
  const buyerUsername = returnCase.buyer_username || metadata.buyerUsername || metadata.buyer_username || "";
  const base = {
    return_case_id: returnCase.id || null,
    order_number: orderNumber,
    ebay_return_id: returnId,
    buyer_username: buyerUsername,
    channel: "ebay_return_api",
    message_status: "imported",
  };
  const messages = [];
  const buyerComment = returnCommentText(metadata.buyerComment, detail.buyerComment);
  if (buyerComment && !looksLikeReturnReferenceOnlyMessage(buyerComment, task)) {
    messages.push({
      ...base,
      direction: "inbound",
      message_body: buyerComment,
      sent_at: metadata.returnInitiated || detail.datePurchased || returnCase.opened_at || task.created_at,
      logged_at: metadata.syncedAt || task.updated_at || task.created_at,
      metadata: { source: "ebay_return_payload", kind: "buyer_creation_comment" },
    });
  }

  const history = Array.isArray(metadata.ebayDetail?.responseHistory)
    ? metadata.ebayDetail.responseHistory
    : Array.isArray(detail.responseHistory)
      ? detail.responseHistory
      : Array.isArray(metadata.responseHistory)
        ? metadata.responseHistory
        : [];
  history.forEach((entry, index) => {
    const attributes = entry?.attributes || {};
    const body = returnCommentText(
      attributes.comments?.content,
      attributes.comments,
      attributes.comment?.content,
      attributes.comment,
      attributes.message?.content,
      attributes.message,
      attributes.sellerComments?.content,
      attributes.sellerComments,
      attributes.sellerComment?.content,
      attributes.sellerComment,
      attributes.buyerComments?.content,
      attributes.buyerComments,
      attributes.buyerComment?.content,
      attributes.buyerComment,
      attributes.note,
      attributes.notes,
      entry.comments?.content,
      entry.comment,
      entry.comments,
      entry.message,
      entry.note,
      entry.notes?.content,
      entry.notes
    );
    if (!body || looksLikeReturnReferenceOnlyMessage(body, task)) return;
    const author = [
      entry.author,
      entry.actor,
      entry.role,
      entry.authorRole,
      entry.activityActor,
      entry.activity,
    ].filter(Boolean).join(" ").toLowerCase();
    messages.push({
      ...base,
      direction: author.includes("seller") ? "outbound" : author.includes("buyer") ? "inbound" : "internal",
      message_body: body,
      sent_at: getReturnPayloadDate(entry.creationDate, entry.activityDate, entry.date, entry.timestamp) || metadata.syncedAt || task.updated_at || task.created_at,
      logged_at: metadata.syncedAt || task.updated_at || task.created_at,
      metadata: { source: "ebay_return_payload", kind: "response_history", index },
    });
  });

  messages.push(...getReturnPageModelMessages(task, base));
  return messages;
}

function getReturnMessageDirectionLabel(message = {}) {
  if (message.direction === "inbound") return "Buyer";
  if (message.direction === "outbound") return "Seller / OG";
  return "eBay update";
}

function renderReturnMessageLog(task = {}) {
  const messages = getReturnMessagesForTask(task);
  if (!messages.length) return "";
  return `
    <div class="return-message-log">
      <div class="return-complaint-header">
        <span class="eyebrow">eBay Message Log</span>
      </div>
      ${messages.slice(-12).map((message) => `
        <article class="return-message-entry is-${escapeHtml(message.direction || "outbound")}">
          <div>
            <strong>${escapeHtml(getReturnMessageDirectionLabel(message))}</strong>
            <time>${escapeHtml(formatDateTime(message.sent_at || message.logged_at))}</time>
          </div>
          <p>${escapeHtml(decodeReturnHtmlEntities(message.message_body || ""))}</p>
          <small>${escapeHtml(message.message_status === "sent_from_ebay_page_unverified" ? "Logged from eBay send-message page" : message.message_status || "Logged")}</small>
        </article>
      `).join("")}
    </div>
  `;
}

function renderReturnComplaintDetails(task = {}, { compact = false } = {}) {
  const detail = getReturnComplaintDetails(task);
  const returnCase = getReturnTaskCase(task);
  const apiDetails = getReturnTaskApiDetails(task);
  const externalLinkAttrs = [
    `data-return-external-link="${escapeHtml(task.id || "")}"`,
    `data-return-external-return-id="${escapeHtml(returnCase.ebay_return_id || apiDetails.requestId || "")}"`,
    `data-return-external-order-number="${escapeHtml(returnCase.order_number || apiDetails.orderNumber || "")}"`,
    `data-return-external-buyer="${escapeHtml(returnCase.buyer_username || apiDetails.buyerUsername || "")}"`,
    `data-return-external-item-number="${escapeHtml(apiDetails.itemNumber || getReturnTaskPayload(task).itemNumber || getReturnTaskPayload(task).item_number || "")}"`,
  ].join(" ");
  const hasDetails = Boolean(
    detail.buyerComment
    || detail.requestAmount
    || detail.onHoldAmount
    || detail.orderDetailsUrl
    || detail.videoReceiptUrl
    || detail.returnFileIds.length
    || detail.imageUrls.length
    || detail.blobUrls.length
  );
  if (!hasDetails) return "";

  const photoCount = detail.imageUrls.length || detail.returnFileIds.length || detail.blobUrls.length;
  return `
    <div class="return-complaint-details">
      ${compact ? "" : `<div class="return-complaint-header">
        <span class="eyebrow">eBay Complaint Detail</span>
        <div>
          ${detail.detailsUrl ? `<a href="${escapeHtml(detail.detailsUrl)}" target="_blank" rel="noopener" ${externalLinkAttrs}>Open eBay return</a>` : ""}
          ${detail.orderDetailsUrl ? `<a href="${escapeHtml(detail.orderDetailsUrl)}" target="_blank" rel="noopener" ${externalLinkAttrs}>Order details</a>` : ""}
          ${detail.videoReceiptUrl ? `<a href="${escapeHtml(detail.videoReceiptUrl)}" target="_blank" rel="noopener" ${externalLinkAttrs}>Video receipt</a>` : ""}
        </div>
      </div>`}
      ${detail.buyerComment ? `
        <p class="return-complaint-comment">
          <strong>Buyer comment</strong>
          <span>${escapeHtml(detail.buyerComment)}</span>
        </p>
      ` : ""}
      <div class="return-complaint-grid">
        ${detail.requestAmount ? `<span><small>Request amount</small><b>${escapeHtml(detail.requestAmount)}</b></span>` : ""}
        ${detail.onHoldAmount ? `<span><small>On hold</small><b>${escapeHtml(detail.onHoldAmount)}</b></span>` : ""}
        ${detail.trackingNumber ? `<span><small>Return tracking</small><b>${escapeHtml(detail.trackingNumber)}</b></span>` : ""}
        ${!compact && detail.datePurchased ? `<span><small>Date purchased</small><b>${escapeHtml(detail.datePurchased)}</b></span>` : ""}
        ${photoCount ? `<span><small>Buyer photos</small><b>${escapeHtml(`${photoCount} captured reference${photoCount === 1 ? "" : "s"}`)}</b></span>` : ""}
      </div>
      ${compact && detail.videoReceiptUrl ? `<p><a href="${escapeHtml(detail.videoReceiptUrl)}" target="_blank" rel="noopener" ${externalLinkAttrs}>Video receipt</a></p>` : ""}
      ${detail.imageUrls.length ? `
        <div class="return-complaint-images">
          ${detail.imageUrls.slice(0, 8).map((url) => `
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener">
              <img src="${escapeHtml(url)}" alt="eBay return complaint image" loading="lazy" />
            </a>
          `).join("")}
        </div>
      ` : ""}
      ${!detail.imageUrls.length && (detail.returnFileIds.length || detail.blobUrls.length) ? `
        <p class="return-complaint-photo-note">
          eBay exposed ${escapeHtml(String(photoCount))} buyer photo reference${photoCount === 1 ? "" : "s"}. Open the eBay return detail page to view the actual images.
        </p>
      ` : ""}
    </div>
  `;
}

function renderReturnTaskSummary(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const displayInfo = getReturnTaskDisplayInfo(task);
  const dueInfo = getReturnTaskDueInfo(task);
  const issueKind = getIndexedReturnTaskIssueKind(task);
  const orderDestination = getReturnTaskOrderDestination(task);
  const apiDetails = getReturnTaskApiDetails(task);
  const buyer = getReturnTaskBuyerDisplay(task);
  const reason = apiDetails.reason || returnCase.return_reason || metadata.returnReason || metadata.return_reason || "";
  const expanded = state.expandedReturnTaskIds.has(task.id);
  const loading = state.returnTaskHydratingIds.has(task.id) || state.returnMessageLoadingTaskIds.has(task.id);
  const pricePills = getReturnTaskPricePills(task);
  const financePill = getReturnTaskFinancePill(task);
  const dueLabel = dueInfo.iso ? `Due ${dueInfo.label}` : "";
  const latestUpdateSummary = getReturnTaskUpdateSummary(task);
  const hoverUpdateText = getReturnTaskHoverUpdateText(task);
  return `
    <div
      class="return-task-summary"
      role="button"
      tabindex="0"
      aria-expanded="${expanded ? "true" : "false"}"
      data-return-task-toggle="${escapeHtml(task.id || "")}"
      ${hoverUpdateText ? `title="${escapeHtml(hoverUpdateText)}"` : ""}
    >
      <div class="return-task-summary-primary">
        <span class="return-task-kind is-${escapeHtml(issueKind)}">${escapeHtml(getReturnTaskIssueLabel(task))}</span>
        <div>
          <h3>${escapeHtml(displayInfo.title)}</h3>
        </div>
      </div>
      <div class="return-task-summary-meta">
        <span>${escapeHtml(getReturnTaskStatusLabel(task.status))}</span>
        <span>${escapeHtml(getReturnTaskPriorityLabel(task.priority))}</span>
        ${orderDestination.href ? `
          <a class="return-task-order-link is-${escapeHtml(orderDestination.page)}" href="${escapeHtml(orderDestination.href)}">${escapeHtml(orderDestination.label)}</a>
        ` : `<span>${escapeHtml(orderDestination.label)}</span>`}
        ${apiDetails.requestId ? `<span title="eBay request ID">Request ${escapeHtml(apiDetails.requestId)}</span>` : ""}
        ${pricePills.map((label) => `<span class="return-task-price-pill">${escapeHtml(label)}</span>`).join("")}
        ${renderFinanceBadgeMarkup(financePill, "return-task-finance-pill")}
        <span>${escapeHtml(buyer)}</span>
        ${dueLabel ? `<span>${escapeHtml(dueLabel)}</span>` : ""}
      </div>
      <div class="return-task-summary-foot">
        <small>${escapeHtml(getReturnTaskLineSummary(task))}</small>
        ${reason ? `<small>${escapeHtml(reason)}</small>` : ""}
        ${latestUpdateSummary ? `<small class="return-task-latest-update" title="${escapeHtml(hoverUpdateText || latestUpdateSummary)}">${escapeHtml(latestUpdateSummary)}</small>` : ""}
        <b>${loading ? "Loading..." : expanded ? "Collapse" : "Expand"}</b>
      </div>
    </div>
  `;
}

function renderReturnTaskUpdates(task = {}, canWorkTask = false) {
  const updates = getReturnTaskUpdateEvents(task, 8);
  return `
    <div class="return-task-updates">
      <div class="return-task-updates-header">
        <h4>Internal updates</h4>
        ${updates.length ? `<span>${updates.length} shown</span>` : ""}
      </div>
      ${canWorkTask ? `
        <div class="return-task-update-compose">
          <textarea rows="2" data-return-task-update-note="${escapeHtml(task.id)}" placeholder="Add the latest status, next step, or reason this is waiting"></textarea>
          <button type="button" class="secondary-btn" data-return-task-add-update="${escapeHtml(task.id)}">Save Update</button>
        </div>
      ` : ""}
      <div class="return-task-update-list">
        ${updates.length ? updates.map((event) => `
          <div class="return-task-update-entry">
            <div>
              <strong>${escapeHtml(getReturnTaskEventLabel(event))}</strong>
              <span>${escapeHtml(formatDateTime(event.created_at))} - ${escapeHtml(getReturnTaskUpdateActor(event))}</span>
            </div>
            <p>${escapeHtml(getReturnTaskUpdateText(event))}</p>
          </div>
        `).join("") : `<p class="return-task-update-empty">No internal updates yet.</p>`}
      </div>
    </div>
  `;
}

function renderReturnTaskApiDetails(task = {}) {
  const apiDetails = getReturnTaskApiDetails(task);
  const hasDetails = Boolean(
    apiDetails.requestId
    || apiDetails.orderNumber
    || apiDetails.buyerUsername
    || apiDetails.itemNumber
    || apiDetails.itemTitle
    || apiDetails.requestAmount
    || apiDetails.onHoldAmount
    || apiDetails.reason
    || apiDetails.buyerComment
  );
  if (!hasDetails) return "";
  const linkAttrs = [
    `data-return-external-link="${escapeHtml(task.id || "")}"`,
    `data-return-external-return-id="${escapeHtml(apiDetails.requestId || "")}"`,
    `data-return-external-order-number="${escapeHtml(apiDetails.orderNumber || "")}"`,
    `data-return-external-buyer="${escapeHtml(apiDetails.buyerUsername || "")}"`,
    `data-return-external-item-number="${escapeHtml(apiDetails.itemNumber || "")}"`,
  ].join(" ");
  return `
    <div class="return-task-api-details">
      <div class="return-complaint-header">
        <span class="eyebrow">eBay API Details</span>
        <div>
          ${apiDetails.detailsUrl ? `<a href="${escapeHtml(apiDetails.detailsUrl)}" target="_blank" rel="noopener" ${linkAttrs}>Open eBay request</a>` : ""}
          ${apiDetails.orderDetailsUrl ? `<a href="${escapeHtml(apiDetails.orderDetailsUrl)}" target="_blank" rel="noopener" ${linkAttrs}>Open eBay order</a>` : ""}
        </div>
      </div>
      <div class="return-complaint-grid">
        ${apiDetails.requestId ? `<span><small>Request ID</small><b>${escapeHtml(apiDetails.requestId)}</b></span>` : ""}
        ${apiDetails.orderNumber ? `<span><small>Order number</small><b>${escapeHtml(apiDetails.orderNumber)}</b></span>` : ""}
        ${apiDetails.buyerUsername ? `<span><small>Buyer</small><b>${escapeHtml(apiDetails.buyerUsername)}</b></span>` : ""}
        ${apiDetails.requestAmount ? `<span><small>Amount</small><b>${escapeHtml(apiDetails.requestAmount)}</b></span>` : ""}
        ${apiDetails.onHoldAmount ? `<span><small>On hold</small><b>${escapeHtml(apiDetails.onHoldAmount)}</b></span>` : ""}
        ${apiDetails.itemNumber ? `<span><small>Item number</small><b>${escapeHtml(apiDetails.itemNumber)}</b></span>` : ""}
        ${apiDetails.itemTitle ? `<span><small>Item title</small><b>${escapeHtml(apiDetails.itemTitle)}</b></span>` : ""}
        ${apiDetails.reason ? `<span><small>Reason</small><b>${escapeHtml(apiDetails.reason)}</b></span>` : ""}
        ${apiDetails.requestedAt ? `<span><small>Date opened</small><b>${escapeHtml(formatDateOnly(apiDetails.requestedAt))}</b></span>` : ""}
      </div>
      ${apiDetails.buyerComment ? `
        <p class="return-complaint-comment">
          <strong>Buyer comment</strong>
          <span>${escapeHtml(apiDetails.buyerComment)}</span>
        </p>
      ` : ""}
    </div>
  `;
}

function renderReturnTaskDetails(task = {}) {
  if (!state.expandedReturnTaskIds.has(task.id)) return "";
  const returnCase = getReturnTaskCase(task);
  const pending = !["resolved", "cancelled"].includes(task.status);
  const canWorkTask = isAdminUser() || task.assigned_to_user_id === state.user?.id || task.created_by === state.user?.id;
  const lineIds = getReturnTaskLineIds(task);
  const dueInfo = getReturnTaskDueInfo(task);
  const requestedLabel = getReturnTaskRequestedLabel(task);
  const complaintDetail = getReturnComplaintDetails(task);
  const displayInfo = getReturnTaskDisplayInfo(task);
  const apiDetails = getReturnTaskApiDetails(task);
  const taskExternalLinkAttrs = [
    `data-return-external-link="${escapeHtml(task.id || "")}"`,
    `data-return-external-return-id="${escapeHtml(returnCase.ebay_return_id || apiDetails.requestId || "")}"`,
    `data-return-external-order-number="${escapeHtml(returnCase.order_number || apiDetails.orderNumber || "")}"`,
    `data-return-external-buyer="${escapeHtml(returnCase.buyer_username || apiDetails.buyerUsername || "")}"`,
    `data-return-external-item-number="${escapeHtml(apiDetails.itemNumber || getReturnTaskPayload(task).itemNumber || getReturnTaskPayload(task).item_number || "")}"`,
  ].join(" ");
  return `
    <div class="return-task-expanded">
      <div class="return-task-main">
        <div>
          <div class="return-task-facts">
            <span>
              <small>eBay deadline</small>
              <b>${escapeHtml(dueInfo.label)}</b>
              <em>${escapeHtml(dueInfo.sourceText || "No eBay action text captured")}</em>
            </span>
            <span>
              <small>Requested</small>
              <b>${escapeHtml(requestedLabel || "-")}</b>
              <em>${escapeHtml(returnCase.return_reason || getReturnTaskPayload(task).returnReason || "No reason captured")}</em>
            </span>
            <span>
              <small>eBay request</small>
              <b>${escapeHtml(apiDetails.requestId || "-")}</b>
              <em>${escapeHtml(apiDetails.issueLane || "return")}</em>
            </span>
            <span>
              <small>API order</small>
              <b>${escapeHtml(apiDetails.orderNumber || "-")}</b>
              <em>${escapeHtml([apiDetails.buyerUsername, apiDetails.requestAmount].filter(Boolean).join(" - ") || "No buyer or amount captured")}</em>
            </span>
          </div>
          ${state.returnTaskHydratingIds.has(task.id) ? `<div class="return-task-loading">Loading eBay complaint photos and messages...</div>` : ""}
          ${renderReturnTaskApiDetails(task)}
          ${renderReturnTaskVideoReceiptPanel(task)}
          ${renderReturnComplaintDetails(task)}
          ${renderReturnMessageLog(task)}
          ${renderReturnTaskUpdates(task, canWorkTask)}
        </div>
        <div class="return-task-buttons">
          ${displayInfo.taskType === "return_intake" && lineIds.length ? `<button type="button" class="secondary-btn" data-return-task-open="${escapeHtml(task.id)}">Open Intake</button>` : ""}
          ${displayInfo.taskType === "return_review" && complaintDetail.detailsUrl ? `<a class="secondary-btn" href="${escapeHtml(complaintDetail.detailsUrl)}" target="_blank" rel="noopener" ${taskExternalLinkAttrs}>Open eBay</a>` : ""}
          ${isAdminUser() ? `<button type="button" class="secondary-btn" data-return-task-assign="${escapeHtml(task.id)}">Assign Task</button>` : ""}
          ${pending && canWorkTask ? `<button type="button" class="secondary-btn" data-return-task-start="${escapeHtml(task.id)}">Start</button>` : ""}
          ${pending && canWorkTask ? `<button type="button" class="secondary-btn" data-return-task-progress="${escapeHtml(task.id)}">Progress / Delay</button>` : ""}
          ${pending && canWorkTask ? `<button type="button" class="primary-btn" data-return-task-resolve="${escapeHtml(task.id)}">Resolve</button>` : ""}
        </div>
      </div>
    </div>
  `;
}

function getReturnQueueCountLabel(visibleCount = 0, totalCount = 0) {
  const statusFilter = $("return-task-status-filter")?.value || "pending";
  const issueFilter = $("return-task-issue-filter")?.value || "all";
  const assigneeFilter = $("return-task-assignee-filter")?.value || "";
  const term = String($("return-task-search")?.value || "").trim();
  const hasExtraFilters = issueFilter !== "all" || assigneeFilter || term;
  if (statusFilter === "pending" && !hasExtraFilters) {
    return `${visibleCount} OG pending task${visibleCount === 1 ? "" : "s"}`;
  }
  if (statusFilter === "all" && !hasExtraFilters) {
    return `${totalCount} total task${totalCount === 1 ? "" : "s"}`;
  }
  return `${visibleCount} shown`;
}

function getReturnLocalQueueStats() {
  const tasks = Array.isArray(state.returnTasks) ? state.returnTasks : [];
  return tasks.reduce((stats, task) => {
    const status = String(task?.status || "").toLowerCase();
    stats.total += 1;
    if (RETURN_ACTIVE_TASK_STATUSES.has(status)) stats.active += 1;
    else if (RETURN_INACTIVE_TASK_STATUSES.has(status)) stats.inactive += 1;
    else stats.other += 1;
    return stats;
  }, { total: 0, active: 0, inactive: 0, other: 0 });
}

function getReturnSummaryNumber(summary = {}, keys = []) {
  for (const key of keys) {
    const value = Number(summary?.[key]);
    if (Number.isFinite(value)) return value;
  }
  return 0;
}

function getReturnSummaryEbayTotal(summary = state.lastReturnImportSummary) {
  if (!summary) return null;
  const value = Number(summary.ebayTotalEntries ?? summary.requestedCount ?? summary.total);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function getReturnSummaryEbayLabel(summary = state.lastReturnImportSummary) {
  return summary?.ebayTotalLabel || summary?.sourceLabel || (summary?.source === "ebay-return-api" ? "API issues" : "eBay visible");
}

function formatReturnLaneCounts(laneCounts = {}) {
  const entries = Object.entries(laneCounts || {})
    .map(([key, value]) => [key, Number(value)])
    .filter(([, value]) => Number.isFinite(value) && value > 0);
  if (!entries.length) return "";
  const labels = {
    returns: "returns",
    return: "returns",
    inquiry: "requests",
    inquiries: "requests",
  };
  return entries
    .map(([key, value]) => `${labels[key] || key} ${value.toLocaleString()}`)
    .join(" / ");
}

function renderReturnQueueReconciliation() {
  const panel = $("return-queue-reconciliation");
  if (!panel) return;
  const summary = state.lastReturnImportSummary;
  const local = getReturnLocalQueueStats();
  const ebayTotal = getReturnSummaryEbayTotal(summary);

  if (!summary || ebayTotal == null) {
    panel.classList.remove("hidden", "is-warning", "is-clear");
    panel.classList.add("is-warning");
    panel.title = "OG pending is the active local work queue count. Run an eBay check or sync to compare it against eBay's current visible count.";
    panel.innerHTML = `
      <span><small>eBay source</small><b>Check needed</b></span>
      <span><small>OG pending</small><b>${local.active.toLocaleString()}</b></span>
      <span><small>Gap vs eBay</small><b>-</b></span>
      <span><small>Loaded closed/resolved</small><b>${local.inactive.toLocaleString()}</b></span>
      <em>Latest eBay visible count is not stored yet.</em>
    `;
    return;
  }

  const matched = getReturnSummaryNumber(summary, ["importedCreatedCount", "matched"]);
  const unmatched = getReturnSummaryNumber(summary, ["unmatchedCreated", "unmatched"]);
  const failed = getReturnSummaryNumber(summary, ["failedCount", "errors"]);
  const alreadyInactive = getReturnSummaryNumber(summary, ["duplicateResolvedCount", "taskSkippedCount"]);
  const heldOpen = getReturnSummaryNumber(summary, ["staleCasesHeldOpen"]);
  const fetched = getReturnSummaryNumber(summary, ["fetchedCount", "ebayFetchedEntries", "requestedCount"]);
  const prepared = getReturnSummaryNumber(summary, ["preparedCount", "ebayPreparedEntries", "processedCount"]);
  const activeGap = Math.max(0, ebayTotal - local.active);
  const ebayLabel = getReturnSummaryEbayLabel(summary);
  const notFetched = fetched ? Math.max(0, ebayTotal - fetched) : 0;
  const notPrepared = fetched && prepared ? Math.max(0, fetched - prepared) : 0;
  const syncedAt = summary.finishedAt || summary.startedAt || "";
  const statusText = [
    formatReturnLaneCounts(summary.laneCounts) ? `API split: ${formatReturnLaneCounts(summary.laneCounts)}` : "",
    alreadyInactive ? `${alreadyInactive.toLocaleString()} already closed/resolved locally` : "",
    unmatched ? `${unmatched.toLocaleString()} no OG match` : "",
    failed ? `${failed.toLocaleString()} failed/rejected` : "",
    notFetched ? `${notFetched.toLocaleString()} not fetched from eBay yet` : "",
    notPrepared ? `${notPrepared.toLocaleString()} fetched but not extracted` : "",
    heldOpen ? `${heldOpen.toLocaleString()} held open for local action` : "",
  ].filter(Boolean).join(" - ");

  panel.classList.remove("hidden", "is-warning", "is-clear");
  panel.classList.add(activeGap ? "is-warning" : "is-clear");
  panel.title = `${ebayLabel} is the raw open eBay result count from the last check/import. OG pending is the active local work queue count after statuses are applied.`;
  panel.innerHTML = `
    <span><small>${escapeHtml(ebayLabel)}</small><b>${ebayTotal.toLocaleString()}</b></span>
    <span><small>OG pending</small><b>${local.active.toLocaleString()}</b></span>
    <span><small>Gap vs eBay</small><b>${activeGap.toLocaleString()}</b></span>
    <span><small>Loaded closed/resolved</small><b>${local.inactive.toLocaleString()}</b></span>
    <span><small>Matched to OG</small><b>${matched.toLocaleString()}</b></span>
    ${statusText ? `<em>${escapeHtml(statusText)}</em>` : `<em>Last sync accounted for the visible eBay result count.</em>`}
    ${syncedAt ? `<em>Checked ${escapeHtml(formatDateTime(syncedAt))}</em>` : ""}
  `;
}

function renderReturnQueue() {
  const list = $("return-task-list");
  const count = $("return-task-count");
  if (!list) return;
  const tasks = getFilteredReturnTasks();
  if (count) {
    count.textContent = getReturnQueueCountLabel(tasks.length, state.returnTasks.length);
    count.title = `${state.returnTasks.length} total OG return task${state.returnTasks.length === 1 ? "" : "s"} loaded, including resolved and cancelled history. eBay's raw visible count is shown in the reconciliation panel after a check or sync.`;
  }
  renderReturnQueueReconciliation();

  if (!tasks.length) {
    list.innerHTML = `<div class="history-empty">No return tasks match this view.</div>`;
    return;
  }

  list.innerHTML = tasks.map((task) => `
    <article class="return-task-card is-${escapeHtml(task.status || "open")} priority-${escapeHtml(task.priority || "normal")} ${state.expandedReturnTaskIds.has(task.id) ? "is-expanded" : "is-collapsed"}" data-return-task-id="${escapeHtml(task.id)}">
      ${renderReturnTaskSummary(task)}
      ${renderReturnTaskDetails(task)}
    </article>
  `).join("");

  bindReturnQueueActions();
  bindReturnVideoReceiptLinks(list);
  hydrateHistoryVideoReceiptThumbnails().catch((error) => {
    console.warn("Could not load return queue video receipt screenshots:", error);
  });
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

function getReturnTaskById(taskId) {
  return state.returnTasks.find((task) => task.id === taskId) || null;
}

function toggleReturnTaskExpanded(taskId = "") {
  if (!taskId) return;
  if (state.expandedReturnTaskIds.has(taskId)) {
    state.expandedReturnTaskIds.delete(taskId);
    renderReturnQueue();
    return;
  }
  state.expandedReturnTaskIds.add(taskId);
  renderReturnQueue();
  hydrateReturnTaskDetails(taskId).catch((error) => {
    console.warn("Could not hydrate expanded return task:", error);
  });
}

function openReturnTaskIntake(taskId) {
  const task = getReturnTaskById(taskId);
  if (!task) return;
  const lineIds = getReturnTaskLineIds(task);
  if (!lineIds.length) return;
  const fetchedLines = getReturnTaskLines(task);
  if (fetchedLines.length) mergeHistoryLines(fetchedLines);
  const returnCase = getReturnTaskCase(task);
  openReturnIntakeModal(lineIds, returnCase);
  $("return-ebay-id").value = returnCase.ebay_return_id || "";
  $("return-reason").value = mapEbayReturnReasonToValue(returnCase.return_reason);
  $("return-note").value = [
    returnCase.notes || "",
    task.question ? `Task: ${task.question}` : "",
  ].filter(Boolean).join("\n\n");
  setReturnIntakeStatus(`Opened return task for ${returnCase.order_number || "this order"}. Attach photos, inspect the item, then save.`, "success");
}

function getReturnAssigneePromptText() {
  return state.returnAssignees
    .map((employee, index) => `${index + 1}. ${employee.display_name || employee.email || "Worker"}${employee.email ? ` (${employee.email})` : ""}`)
    .join("\n");
}

function resolveReturnAssigneeChoice(value = "") {
  const clean = String(value || "").trim();
  if (!clean) return null;
  const index = Number(clean);
  if (Number.isInteger(index) && index >= 1 && index <= state.returnAssignees.length) {
    return state.returnAssignees[index - 1];
  }
  const normalized = clean.toLowerCase();
  return state.returnAssignees.find((employee) => [
    employee.display_name,
    employee.email,
    employee.user_id,
  ].filter(Boolean).some((entry) => String(entry).toLowerCase() === normalized || String(entry).toLowerCase().includes(normalized))) || null;
}

async function assignReturnTask(taskId, button = null) {
  const task = getReturnTaskById(taskId);
  if (!task) return;
  if (!state.returnAssignees.length) await loadReturnAssignees();
  const promptText = getReturnAssigneePromptText();
  if (!promptText) {
    setReturnTaskSaveStatus("No active assignees are available.", "error");
    return;
  }
  const answer = window.prompt(
    `Assign this return task to:\n\n${promptText}\n\nType the number, name, or email.`,
    ""
  );
  if (answer === null) return;
  const assignee = resolveReturnAssigneeChoice(answer);
  if (!assignee?.user_id) {
    setReturnTaskSaveStatus("Could not match that assignee. Use the number, exact name, or email.", "error");
    return;
  }
  const priority = task.priority || "normal";
  const dueAt = task.due_at || null;
  const originalText = button?.textContent || "";
  if (button) {
    button.disabled = true;
    button.textContent = "Saving...";
  }
  setReturnTaskSaveStatus("Saving assignment...", "info");
  try {
    const { error } = await supabase.rpc("assign_ebay_return_task", {
      _task_id: taskId,
      _assigned_to_user_id: assignee.user_id,
      _priority: priority,
      _due_at: dueAt,
      _notes: `Task assigned to ${assignee.display_name || assignee.email || "worker"}.`,
      _signed_by_email: state.user?.email || null,
    });
    if (error) throw error;
    await loadReturnQueue();
    const assigneeLabel = getReturnAssigneeLabel(assignee.user_id);
    setReturnTaskSaveStatus(
      `Assigned to ${assigneeLabel}. It will show on their worker dashboard.`,
      "success"
    );
  } catch (error) {
    setReturnTaskSaveStatus(error.message || "Could not save assignment.", "error");
    throw error;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText || "Assign Task";
    }
  }
}

async function updateReturnTaskStatus(taskId, status) {
  const resolution = status === "resolved"
    ? window.prompt("Resolution note for this return task?", "Handled in return workflow.")
    : null;
  if (status === "resolved" && resolution === null) return;
  const { error } = await supabase.rpc("update_ebay_return_task_status", {
    _task_id: taskId,
    _status: status,
    _resolution_notes: resolution || null,
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw error;
  await loadReturnQueue();
}

async function updateReturnTaskProgress(taskId) {
  const note = window.prompt("Why could this return task not be completed yet? What should happen next?", "");
  if (note === null) return;
  if (!String(note || "").trim()) {
    setReturnTaskSaveStatus("Write a progress note before saving the delay.", "error");
    return;
  }
  const dueValue = window.prompt("Next follow-up date/time, optional. Use format YYYY-MM-DD HH:MM.", "");
  if (dueValue === null) return;
  let dueAt = null;
  if (String(dueValue || "").trim()) {
    const dueDate = new Date(String(dueValue).replace(" ", "T"));
    if (Number.isNaN(dueDate.getTime())) {
      setReturnTaskSaveStatus("Progress note not saved: the follow-up date was not valid.", "error");
      return;
    }
    dueAt = dueDate.toISOString();
  }
  const { error } = await supabase.rpc("update_ebay_return_task_status", {
    _task_id: taskId,
    _status: dueAt ? "deferred" : "blocked",
    _resolution_notes: note || null,
    _signed_by_email: state.user?.email || null,
    _due_at: dueAt,
  });
  if (error) throw error;
  await loadReturnQueue();
  setReturnTaskSaveStatus("Return task progress saved.", "success");
}

async function addReturnTaskUpdate(taskId, button = null) {
  const input = document.querySelector(`[data-return-task-update-note="${CSS.escape(taskId)}"]`);
  const note = String(input?.value || "").trim();
  if (!note) {
    setReturnTaskSaveStatus("Write an update before saving.", "error");
    input?.focus();
    return;
  }
  const originalText = button?.textContent || "";
  if (button) {
    button.disabled = true;
    button.textContent = "Saving...";
  }
  setReturnTaskSaveStatus("Saving return update...", "info");
  try {
    const { error } = await supabase.rpc("add_ebay_return_task_update", {
      _task_id: taskId,
      _note: note,
      _signed_by_email: state.user?.email || null,
    });
    if (error) throw error;
    await loadReturnQueue();
    setReturnTaskSaveStatus("Return update saved.", "success");
  } catch (error) {
    setReturnTaskSaveStatus(error.message || "Could not save return update.", "error");
    throw error;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText || "Save Update";
    }
  }
}

function bindReturnQueueActions() {
  document.querySelectorAll("[data-return-task-toggle]").forEach((row) => {
    row.addEventListener("click", (event) => {
      if (event.target.closest("a, button, input, select, textarea, label")) return;
      toggleReturnTaskExpanded(row.dataset.returnTaskToggle);
    });
    row.addEventListener("keydown", (event) => {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      toggleReturnTaskExpanded(row.dataset.returnTaskToggle);
    });
  });
  document.querySelectorAll("[data-return-external-link]").forEach((link) => {
    link.addEventListener("click", () => rememberReturnExternalNavigation(link));
  });
  document.querySelectorAll("[data-return-task-open]").forEach((button) => {
    button.addEventListener("click", () => openReturnTaskIntake(button.dataset.returnTaskOpen));
  });
  document.querySelectorAll("[data-return-task-start]").forEach((button) => {
    button.addEventListener("click", () => updateReturnTaskStatus(button.dataset.returnTaskStart, "in_progress").catch((error) => alert(error.message || "Could not start task.")));
  });
  document.querySelectorAll("[data-return-task-progress]").forEach((button) => {
    button.addEventListener("click", () => updateReturnTaskProgress(button.dataset.returnTaskProgress).catch((error) => alert(error.message || "Could not save progress.")));
  });
  document.querySelectorAll("[data-return-task-resolve]").forEach((button) => {
    button.addEventListener("click", () => updateReturnTaskStatus(button.dataset.returnTaskResolve, "resolved").catch((error) => alert(error.message || "Could not resolve task.")));
  });
  document.querySelectorAll("[data-return-task-add-update]").forEach((button) => {
    button.addEventListener("click", () => addReturnTaskUpdate(button.dataset.returnTaskAddUpdate, button).catch((error) => alert(error.message || "Could not save update.")));
  });
  document.querySelectorAll("[data-return-task-assign]").forEach((button) => {
    button.addEventListener("click", () => assignReturnTask(button.dataset.returnTaskAssign, button).catch((error) => alert(error.message || "Could not assign task.")));
  });
}

function applyReturnTaskLaunchSelection() {
  if (state.returnTaskLaunchApplied) return;
  const params = new URLSearchParams(window.location.search);
  const taskId = params.get("returnTaskId");
  if (!taskId) return;
  const task = getReturnTaskById(taskId);
  if (!task) return;
  state.returnTaskLaunchApplied = true;
  const returnCase = getReturnTaskCase(task);
  $("return-task-status-filter").value = "all";
  if ($("return-task-issue-filter")) $("return-task-issue-filter").value = "all";
  $("return-task-search").value = returnCase.ebay_return_id || returnCase.order_number || task.title || "";
  state.expandedReturnTaskIds.add(taskId);
  renderReturnQueue();
  hydrateReturnTaskDetails(taskId).catch((error) => console.warn("Could not hydrate launched return task:", error));
  window.setTimeout(() => {
    document.querySelector(`[data-return-task-id="${CSS.escape(taskId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (getReturnTaskLineIds(task).length) openReturnTaskIntake(taskId);
  }, 120);
}

async function refreshHistoryAndReturns() {
  if (!isReturnsWorkbenchPage()) await loadOrderHistory();
  await loadReturnQueue();
}

function getUniqueLinesFromGroups(groups = []) {
  const lines = new Map();
  groups.forEach((group) => {
    (group.lines || []).forEach((line) => {
      const key = line.id || `${line.order_id || ""}:${line.item_number || ""}:${line.transaction_id || ""}`;
      if (key && !lines.has(key)) lines.set(key, line);
    });
  });
  return [...lines.values()];
}

function getUniqueEventsFromGroups(groups = []) {
  const events = new Map();
  groups.forEach((group) => {
    (group.events || []).forEach((event) => {
      const key = `${event.category || "event"}:${event.id || event.created_at || JSON.stringify(event.order_line_ids || [])}`;
      if (!events.has(key)) events.set(key, event);
    });
  });
  return [...events.values()];
}

function setSummaryCardLabel(valueId, label) {
  const value = $(valueId);
  const labelNode = value?.closest(".history-summary-card")?.querySelector("span");
  if (labelNode) labelNode.textContent = label;
}

function renderSummary(groups = getVisibleHistoryGroups()) {
  const visibleLines = getUniqueLinesFromGroups(groups);
  const visibleEvents = getUniqueEventsFromGroups(groups);
  const visibleOrders = getUniqueOrdersFromLines(visibleLines);
  const status = $("history-status")?.value || "all";
  const financials = getHistoryFinancialTotals(visibleLines);
  const closeoutEvents = visibleEvents.filter((event) => event.action === "fulfilled_no_inventory");
  const closeouts = visibleLines.filter(isAdminCloseoutLine).length;
  const closeoutProofDetail = closeoutEvents.length
    ? `${closeoutEvents.length.toLocaleString()} proof event${closeoutEvents.length === 1 ? "" : "s"}`
    : closeouts
    ? "No saved proof event"
    : "";
  const cancelled = visibleLines.filter((line) => line.line_status === "cancelled").length;
  const returnCount = new Set(getReturnCasesForLineIds(visibleLines.map((line) => line.id)).map((entry) => entry.id)).size;
  const reverted = visibleEvents
    .filter((event) => event.category === "revert")
    .reduce((sum, event) => sum + Number(event.payload?.reverted_lines || event.order_line_ids?.length || 1), 0);

  const primaryLabels = {
    all: ["Closed Orders", "Closed Lines"],
    fulfilled: ["Orders Shipped", "Lines Shipped"],
    cancelled: ["Canceled Orders", "Canceled Lines"],
    admin_closeout: ["No-Inventory Orders", "No-Inventory Lines"],
    returns: ["Return Orders", "Return Lines"],
  }[status] || ["Visible Orders", "Visible Lines"];

  setSummaryCardLabel("summary-shipped-orders", primaryLabels[0]);
  setSummaryCardLabel("summary-shipped-lines", primaryLabels[1]);
  $("summary-shipped-orders").textContent = String(visibleOrders.length || groups.length);
  $("summary-shipped-lines").textContent = String(visibleLines.length);
  setSummaryCardLabel("summary-gross", financials.salesKnown < financials.orders ? "Net Item Sales · Verified Subtotal" : "Net Item Sales");
  setSummaryCardLabel("summary-payout", financials.earningsKnown < financials.orders ? "Order Earnings · Verified Subtotal" : "Order Earnings");
  $("summary-gross").textContent = historyFinancialValue(financials, "sales");
  $("summary-payout").textContent = historyFinancialValue(financials, "earnings");
  const salesDetail = $("summary-gross-detail");
  if (salesDetail) salesDetail.textContent = `Original items ${formatMoney(financials.original)} − canceled ${formatMoney(financials.cancelled)} − refunded ${formatMoney(financials.refunded)}. ${historyFinancialCoverage(financials, "sales")}. Tax and shipping excluded.`;
  const payoutDetail = $("summary-payout-detail");
  if (payoutDetail) {
    payoutDetail.textContent = state.historyFinancialsStatus === "error"
      ? "Financial verification unavailable. Refresh to retry."
      : `${historyFinancialCoverage(financials, "earnings")}. After recorded refunds, eBay fees and eBay postage. Known losses are included. Before financing repayments; see dashboard cash reconciliation for bank payouts.${state.historyFinancialsStatus === "partial" ? " Some records could not load; refresh to retry." : ""}`;
  }
  $("summary-admin-closeouts").textContent = String(closeouts);
  const closeoutDetail = $("summary-admin-closeouts-detail");
  if (closeoutDetail) closeoutDetail.textContent = closeoutProofDetail;
  $("summary-cancelled").textContent = String(cancelled);
  $("summary-returns").textContent = String(returnCount);
  $("summary-reversals").textContent = String(reverted);
}

function getEventLineIds(event) {
  return Array.isArray(event?.order_line_ids) ? event.order_line_ids.filter(Boolean) : [];
}

function getLineByIdMap(lines = state.lines) {
  return new Map(lines.map((line) => [line.id, line]));
}

function getBuyerKeyFromLine(line) {
  return String(line?.order?.buyer_username || line?.order?.order_number || line?.order_id || line?.id || "unknown")
    .trim()
    .toLowerCase();
}

function getBuyerLabelFromLine(line) {
  return String(line?.order?.buyer_username || "").trim() || "No buyer username";
}

function getEventBuyerLabel(event, lines = []) {
  const snapshots = Array.isArray(event?.payload?.line_snapshots) ? event.payload.line_snapshots : [];
  return snapshots.find((snapshot) => snapshot?.buyer_username)?.buyer_username
    || lines.find((line) => line?.order?.buyer_username)?.order?.buyer_username
    || "No buyer username";
}

function getEventOrderNumbers(event, lines = []) {
  const values = new Set();
  const snapshots = Array.isArray(event?.payload?.line_snapshots) ? event.payload.line_snapshots : [];
  snapshots.forEach((snapshot) => {
    if (snapshot?.order_number) values.add(snapshot.order_number);
  });
  lines.forEach((line) => {
    if (line?.order?.order_number) values.add(line.order.order_number);
  });
  return [...values];
}

function getRelatedEventsForLineIds(lineIds = []) {
  const seenByCategory = new Map();
  const events = [];
  [
    [state.relatedAdminEvents, "admin"],
    [state.relatedRevertEvents, "revert"],
    [state.relatedLabelEvents, "label"],
    [state.relatedReturnEvents, "return"],
    [state.relatedOrderTaskEvents, "task"],
    [state.adminEvents, "admin"],
    [state.revertEvents, "revert"],
    [state.labelEvents, "label"],
    [state.returnEvents, "return"],
  ].forEach(([rows, category]) => {
    if (!seenByCategory.has(category)) seenByCategory.set(category, new Set());
    const seen = seenByCategory.get(category);
    getHistoryRowsByKeys(rows, "order_line_ids", lineIds).forEach((event) => {
      if (seen.has(event.id)) return;
      seen.add(event.id);
      events.push(category === "revert" ? { ...event, category, action: "reverted" } : { ...event, category });
    });
  });
  return events.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function getEventLabel(event) {
  if (event.category === "revert") return "Reverted";
  if (event.category === "label") return event.action === "cleared" ? "Shipping label removed" : event.source === "label-restore" ? "Shipping label restored" : event.action === "replaced" ? "Shipping label replaced" : "Shipping label attached";
  if (event.category === "task") {
    if (isHistoryExtraPhotoTaskEvent(event)) return "Order history evidence";
    if (isPendingOrderLineNoteTaskEvent(event)) return "Order line note";
    return getEventEvidencePhotos(event).some(isVideoReceiptEvidencePhoto)
      ? "Video receipt screenshot"
      : "Order coordination";
  }
  if (event.category === "return") {
    if (event.action === "restocked") return "Return restocked";
    if (event.action === "item_inspected") return "Return inspected";
    if (event.action === "return_created") return "Return started";
    if (event.action === "closed") return "Return closed";
    return "Return received";
  }
  if (event.action === "fulfilled_no_inventory") return "No-inventory completion";
  if (isRefundCloseoutEvent(event)) return "Refunded";
  if (event.action === "cancelled") return "Canceled";
  return event.action || "Event";
}

function getHistoryGroupStatus(group) {
  const returnCases = getReturnCasesForGroup(group);
  if (returnCases.some(isActiveReturnCase)) return "Post-order issue";
  if (returnCases.length) return "Returned";
  if (group.events.some((event) => event.category === "revert")) return "Has reversal";
  if (group.events.some(isRefundCloseoutEvent)) return "Refunded";
  if (group.lines.some((line) => line.line_status === "cancelled")) return "Canceled";
  if (group.kind === "completion") return "Completed";
  if ((group.lines || []).length && group.lines.every(isEbayApiHistoryLine)) return "Archived sale";
  if (group.events.some((event) => event.action === "fulfilled_no_inventory") || group.lines.some(isAdminCloseoutLine)) {
    return "No-inventory completion";
  }
  return group.kind === "order" ? "Closed" : "Shipment record";
}

function getHistoryGroupStatusClass(group) {
  const label = getHistoryGroupStatus(group);
  if (label === "Returned" || label === "Post-order issue") return "is-returned";
  if (label === "Canceled" || label === "Refunded") return "is-cancelled";
  if (label === "No-inventory completion" || label === "Has reversal") return "is-admin";
  return "";
}

function getHistoryGroupEvidencePhotos(group) {
  const seen = new Set();
  return [
    ...(group.events || [])
      .filter((event) => !isNormalHistoryCompletion(event) || group.completion?.eventIds.includes(event.id))
      .flatMap(getEventEvidencePhotos),
    ...(group.lines || []).flatMap(getLineCancellationEvidencePhotos),
  ]
    .filter((photo) => !isVideoReceiptEvidencePhoto(photo))
    .filter((photo) => !isPendingOrderLineNotePhoto(photo))
    .filter((photo) => {
    const key = `${photo.bucket}:${photo.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function groupLinesByOrder(lines) {
  const groups = new Map();
  lines.forEach((line) => {
    const order = line.order || {};
    const key = order.id || line.order_id || line.id;
    if (!groups.has(key)) {
      groups.set(key, {
        id: key,
        order,
        lines: [],
        gross: 0,
        payout: 0,
        latestAt: null,
      });
    }

    const group = groups.get(key);
    group.lines.push(line);
    group.gross += getLineGross(line);
    group.payout += getLinePayout(line);
    const historyAt = getHistoryLineTimelineAt(line);
    const fulfilledAt = historyAt ? new Date(historyAt) : null;
    if (fulfilledAt && !Number.isNaN(fulfilledAt.getTime())) {
      const current = group.latestAt ? new Date(group.latestAt) : null;
      if (!current || fulfilledAt > current) group.latestAt = historyAt;
    }
  });

  return [...groups.values()].sort((a, b) => {
    const aTime = a.latestAt ? new Date(a.latestAt).getTime() : 0;
    const bTime = b.latestAt ? new Date(b.latestAt).getTime() : 0;
    return bTime - aTime;
  });
}

const HISTORY_NORMAL_COMPLETION_SOURCES = new Set([
  "worker_physical_item_not_in_inventory",
  "worker_physical_item_not_in_inventory_batch",
  "mixed_pending_checkout",
]);

function isNormalHistoryCompletion(event) {
  return event?.action === "fulfilled_no_inventory"
    && HISTORY_NORMAL_COMPLETION_SOURCES.has(event.payload?.source);
}

function historyCompletionMatchesLine(line, at, userId, email) {
  if (line.line_status !== "fulfilled" || !line.fulfilled_at || !at
    || !Number.isFinite(Date.parse(at)) || Date.parse(line.fulfilled_at) !== Date.parse(at)) return false;
  if (line.fulfilled_by && userId) return line.fulfilled_by === userId;
  return Boolean(line.fulfilled_by_email && email
    && line.fulfilled_by_email.trim().toLowerCase() === email.trim().toLowerCase());
}

function getHistoryNormalCompletions(lines) {
  const result = new Map();
  const lineById = getLineByIdMap(lines);
  const forced = new Set();
  const events = uniqueById([...state.relatedAdminEvents, ...state.adminEvents])
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)
      || String(a.id).localeCompare(String(b.id)));
  events.forEach((event) => {
    if (event.action !== "fulfilled_no_inventory") return;
    const completedAt = event.payload?.completed_at || event.created_at;
    getEventLineIds(event).forEach((id) => {
      const line = lineById.get(id);
      if (!line || !historyCompletionMatchesLine(line, completedAt, event.signed_by, event.signed_by_email)) return;
      if (!isNormalHistoryCompletion(event)) { forced.add(id); return; }
      if (result.has(id)) return;
      const request = event.payload?.checkout_request_id;
      result.set(id, {
        key: request ? `checkout:${event.signed_by || event.signed_by_email}:${request}` : `completion:${event.id}`,
        completedAt, eventIds: [event.id],
      });
    });
  });
  const transactions = new Map(state.historyCheckoutTransactions.map((row) => [row.id, row]));
  lines.forEach((line) => {
    if (forced.has(line.id)) { result.delete(line.id); return; }
    if (result.has(line.id)) return;
    const transaction = transactions.get(line.stock_transaction_id);
    const completedAt = transaction?.confirmed_at || transaction?.timestamp;
    if (transaction?.action_type !== "checkout"
      || !historyCompletionMatchesLine(line, completedAt, transaction.user_id, transaction.email)) return;
    const request = transaction.metadata?.pending_checkout_request_id;
    result.set(line.id, {
      key: request ? `checkout:${transaction.user_id || transaction.email}:${request}` : `checkout-line:${transaction.id}`,
      completedAt, eventIds: [],
    });
  });
  return result;
}

async function fetchHistoryCheckoutTransactions(lines) {
  const ids = unique(lines.map((line) => line.stock_transaction_id));
  if (!ids.length) return [];
  try {
    const result = await fetchHistoryRowsInChunks(ids, (chunk) => supabase.from("stock_transactions")
      .select("id,action_type,confirmed_at,timestamp,user_id,email,metadata")
      .in("id", chunk).limit(chunk.length));
    if (result.error) console.warn("Some history checkout records could not load:", result.error);
    return result.data || [];
  } catch (error) {
    console.warn("History checkout records could not load:", error);
    return [];
  }
}

// Shipment identity is independent of the buyer and of administrative closeouts.
// Never join packages transitively through an order with multiple tracking numbers.
function historyShipmentTokens(values, tracking = false) {
  return unique(values.flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value) => typeof value === "string")
    .flatMap((value) => tracking ? value.split(/[,;|\n]+/) : [value])
    .map((value) => tracking ? value.replace(/[\s-]/g, "").toUpperCase() : value.trim())
    .filter((value) => tracking ? /^[A-Z0-9]{6,40}$/.test(value) && /\d/.test(value) : Boolean(value)));
}

function getHistoryLabelShipmentEvidence(record = {}, order = {}) {
  const metadata = record.label_metadata || {};
  const rows = Array.isArray(metadata.labelRows) ? metadata.labelRows.filter(Boolean) : [];
  const tracking = (value) => historyShipmentTokens([
    value.trackingNumber, value.trackingNumbers, value.shippingBarcodeNumber, value.shippingBarcodeNumbers,
  ], true);
  const shipments = (value) => historyShipmentTokens([value.shipmentId, value.shipmentIds]);
  const orderNumber = normalizeEbayOrderNumber(order.order_number);
  const matching = orderNumber ? rows.filter((row) => historyShipmentTokens([
    row.orderNumber, row.orderNumbers, row.orderId, row.orderIds,
  ]).map(normalizeEbayOrderNumber).includes(orderNumber)) : [];
  // Bulk exports can contain both a whole-page row and individual package rows.
  // Use package rows explicitly naming this order, never the batch's first tracker.
  const specific = matching.filter((row) => tracking(row).length <= 1 && shipments(row).length <= 1
    && (tracking(row).length || shipments(row).length));
  const scoped = specific.length ? specific : matching;
  const trackingNumbers = scoped.length
    ? historyShipmentTokens(scoped.flatMap(tracking), true)
    : historyShipmentTokens([record.tracking_number, ...tracking(metadata), ...rows.flatMap(tracking)], true);
  const shipmentIds = scoped.length ? historyShipmentTokens(scoped.flatMap(shipments))
    : historyShipmentTokens([record.ebay_shipment_id, record.shipment_id, ...shipments(metadata), ...rows.flatMap(shipments)]);
  const multiple = trackingNumbers.length > 1 || shipmentIds.length > 1
    || (!scoped.length && Number(metadata.labelCount) > 1);
  const file = record.label_file_path
    ? `${record.label_storage_bucket || "ebay-labels"}/${record.label_file_path}` : "";
  let key = "";
  if (!multiple && trackingNumbers.length === 1) key = `tracking:${trackingNumbers[0]}`;
  else if (!multiple && shipmentIds.length === 1) key = `shipment:${shipmentIds[0]}`;
  else if (!multiple && file && Number(metadata.labelCount) === 1) key = `label:${file}`;
  return { key, trackingNumbers, shipmentIds, multiple, file,
    reason: multiple ? "Multiple packages or conflicting shipping records. Kept separate until the items can be matched."
      : "No single shipment is recorded for this order. Kept separate from the buyer’s other orders." };
}

function getHistoryOrderShipmentEvidence(order, lines, labelRows) {
  const matches = new Set([
    ...getHistoryRowsByKeys(labelRows, "order_line_ids", lines.map((line) => line.id)),
    ...getHistoryRowsByKeys(labelRows, "order_numbers", [normalizeEbayOrderNumber(order.order_number)]),
  ]);
  const events = [...matches].map((row) => row.event)
    .filter((event) => ["attached", "replaced", "extra_label"].includes(event.action))
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  const primary = events.find((event) => event.action !== "extra_label"
    && (!order.label_file_path || event.label_file_path === order.label_file_path));
  const saved = getHistoryLabelShipmentEvidence(order, order);
  // Current order metadata wins over historical/replaced labels. Event metadata
  // only fills a missing identity for the same current label (or a legacy order).
  const evidence = !saved.key && !saved.multiple && primary
    ? getHistoryLabelShipmentEvidence({ ...primary, tracking_number: order.tracking_number }, order) : saved;
  const lineShipments = lines.flatMap((line) => Array.isArray(line.raw_payload?.shipping_reconciliation?.shipments)
    ? line.raw_payload.shipping_reconciliation.shipments : []);
  const knownTrackers = historyShipmentTokens([
    ...evidence.trackingNumbers, ...lineShipments.map((entry) => entry?.trackingNumber),
  ], true);
  if (lineShipments.length && knownTrackers.length > 1) return { ...evidence, key: "", multiple: true,
    reason: "Items in this order have different shipment records. Items without a package match stay separate." };
  const extras = events.filter((event) => event.action === "extra_label")
    .map((event) => getHistoryLabelShipmentEvidence(event, order));
  if (extras.some((extra) => extra.multiple || (extra.key ? extra.key !== evidence.key : extra.file !== evidence.file))) {
    return { ...evidence, key: "", multiple: true,
      reason: "Additional shipping labels are saved. The item-to-package assignment needs confirmation." };
  }
  return evidence;
}

function getHistoryLineShipmentEvidence(line, orderEvidence) {
  // Cancellation/admin batch membership does not prove shipment.
  if (line.line_status === "cancelled") return { key: "", trackingNumbers: [],
    reason: "Canceled order. Kept separate from shipped items." };
  const shipments = line.raw_payload?.shipping_reconciliation?.shipments;
  if (Array.isArray(shipments) && shipments.length) {
    const trackingNumbers = historyShipmentTokens(shipments.map((entry) => entry?.trackingNumber), true);
    if (trackingNumbers.length === 1 && shipments.every((entry) => historyShipmentTokens([entry?.trackingNumber], true).length)) {
      return { key: `tracking:${trackingNumbers[0]}`, trackingNumbers,
        shippedAt: getValidDateValue(...shipments.map((entry) => entry?.shippedAt)) };
    }
    return { key: "", trackingNumbers, multiple: true,
      reason: "This item has multiple shipment records. Kept separate to avoid combining different packages." };
  }
  return { ...orderEvidence, shippedAt: orderEvidence.key ? getValidDateValue(line.order?.shipped_on_date) : null };
}

function buildHistoryGroups(lines = []) {
  const groups = new Map();
  const completions = getHistoryNormalCompletions(lines);
  const labelRows = getHistoryLabelSearchRows();
  const orderLines = new Map();
  const orderKey = (line) => line.order?.id || line.order_id || line.order?.order_number || line.id;
  // Use all loaded lines to assess order-level ambiguity, even when a line filter
  // hides part of an order. Never let searching make an ambiguous package certain.
  uniqueById([...state.lines, ...lines]).forEach((line) => {
    const key = orderKey(line);
    if (!orderLines.has(key)) orderLines.set(key, []);
    orderLines.get(key).push(line);
  });
  const orderEvidence = new Map();
  const seen = new Set();
  lines.forEach((line) => {
    if (!line?.id || seen.has(line.id)) return;
    seen.add(line.id);
    const orderId = orderKey(line);
    if (!orderEvidence.has(orderId)) orderEvidence.set(orderId,
      getHistoryOrderShipmentEvidence(line.order || {}, orderLines.get(orderId) || [line], labelRows));
    const evidence = getHistoryLineShipmentEvidence(line, orderEvidence.get(orderId));
    const completion = completions.get(line.id);
    const kind = completion ? "completion" : evidence.key ? "shipment" : "order";
    // Buyer is a boundary, not evidence. Unknown buyers stay separated by order.
    const key = completion ? JSON.stringify([getBuyerKeyFromLine(line), completion.key])
      : evidence.key ? JSON.stringify([getBuyerKeyFromLine(line), evidence.key])
      : JSON.stringify([orderId, line.line_status === "cancelled" ? "cancelled" : "unconfirmed"]);
    if (!groups.has(key)) groups.set(key, {
      id: `${kind}-${key}`, kind, buyer: getBuyerLabelFromLine(line), lines: [], events: [],
      gross: 0, payout: 0, latestAt: null, shippedAt: null, shipment: evidence,
      completion: completion ? { ...completion, eventIds: [] } : null,
    });
    const group = groups.get(key);
    group.lines.push(line);
    if (completion) group.completion.eventIds = unique([...group.completion.eventIds, ...completion.eventIds]);
    group.gross += getLineGross(line);
    group.payout += getLinePayout(line);
    if (evidence.multiple) group.shipment = evidence;
    const historyAt = completion?.completedAt || evidence.shippedAt || getHistoryLineTimelineAt(line);
    if ((Date.parse(historyAt) || 0) > (Date.parse(group.latestAt) || 0)) group.latestAt = historyAt;
    if ((Date.parse(evidence.shippedAt) || 0) > (Date.parse(group.shippedAt) || 0)) group.shippedAt = evidence.shippedAt;
  });
  return [...groups.values()].map((group) => {
    group.events = getRelatedEventsForLineIds(group.lines.map((line) => line.id));
    const numbers = unique(group.lines.map((line) => line.order?.order_number));
    group.subtitle = `${numbers.length} order(s): ${numbers.join(", ")}`;
    return group;
  }).sort((a, b) => (Date.parse(b.latestAt) || 0) - (Date.parse(a.latestAt) || 0) || a.id.localeCompare(b.id));
}

function renderHistoryShipmentSummary(group) {
  const shipment = group.shipment || {};
  const completed = group.kind === "completion";
  const confirmed = completed || group.kind === "shipment";
  const cancelled = group.lines.every((line) => line.line_status === "cancelled");
  const title = completed ? "Completed together" : confirmed ? "Shipment record" : cancelled ? "Canceled order" : "Shipment unconfirmed";
  const detail = completed ? "Items closed in the same normal packing batch, with their saved proof." : confirmed
    ? shipment.trackingNumbers?.length ? `Tracking · ${shipment.trackingNumbers.join(", ")}`
      : shipment.shipmentIds?.length ? `Shipment · ${shipment.shipmentIds.join(", ")}` : "One saved shipping label"
    : shipment.reason || "No single shipment is recorded for this order.";
  return `<div class="history-shipment-summary ${confirmed ? "is-linked" : "is-unconfirmed"}">
    <strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span>
  </div>`;
}

function getUniqueOrdersFromLines(lines = []) {
  const orders = new Map();
  lines.forEach((line) => {
    const order = line.order || {};
    const key = order.id || order.order_number || line.order_id;
    if (!key || orders.has(key)) return;
    orders.set(key, order);
  });
  return [...orders.values()];
}

function buildBuyerInsightCurrentItems(lines = []) {
  return (lines || []).map((line) => ({
    title: line.item_title || "Untitled eBay item",
    itemNumber: line.item_number || "",
    orderNumber: line.order?.order_number || "",
    quantity: Number(line.fulfilled_quantity || line.quantity || 0),
    grossSales: getLineGross(line),
    status: getLineStatusLabel(line),
    shipByDate: line.order?.ship_by_date || null,
  }));
}

function buyerInsightCurrentItemsAttribute(lines = []) {
  return escapeHtml(JSON.stringify(buildBuyerInsightCurrentItems(lines)));
}

function getOrderNumbersFromOrders(orders = []) {
  return [...new Set(orders
    .map((order) => normalizeEbayOrderNumber(order?.order_number))
    .filter(Boolean))];
}

function getAttachedHistoryOrder(orders = []) {
  return orders.find((order) => order?.label_file_path) || null;
}

function historyGroupHasAttachedLabel(group) {
  return getUniqueOrdersFromLines(group?.lines || []).some((order) => order?.label_file_path);
}

function getExtraLabelEventsForOrderNumbers(orderNumbers = []) {
  const wanted = new Set(parseHistoryOrderNumbers(orderNumbers));
  if (!wanted.size) return [];
  const events = new Map();
  [...state.labelEvents, ...state.relatedLabelEvents].forEach((event) => {
    const key = event.id || `${event.label_file_path}:${event.created_at}`;
    if (!events.has(key)) events.set(key, event);
  });
  return [...events.values()]
    .filter((event) => ["extra_label", "restored_proof"].includes(event.action))
    .filter((event) => (event.order_numbers || []).some((orderNumber) => wanted.has(normalizeEbayOrderNumber(orderNumber))))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function renderExtraLabelEvents(orderNumbers = [], showDeletion = false) {
  const events = getExtraLabelEventsForOrderNumbers(orderNumbers);
  if (!events.length) return "";

  return `
    <div class="history-extra-label-list" aria-label="Extra shipping labels">
      ${events.map((event, index) => {
        const trackingText = getLabelTrackingDisplay(event.label_metadata || {});
        const evidenceCount = getEventEvidencePhotos(event).length;
        return `
          <article>
            <div>
              <strong>${event.action === "restored_proof" ? "Restored shipping proof" : `Extra label ${events.length - index}`}</strong>
              <span>${escapeHtml(formatDateTime(event.created_at))} - ${escapeHtml(event.signed_by_email || "Unknown user")}</span>
              <span>Tracker: ${escapeHtml(trackingText || "Not captured yet")}</span>
              ${["manual-label-upload", "extension-append"].includes(event.source)
                ? `<span>${escapeHtml(event.label_metadata?.fileName || "Uploaded label PDF")}</span>`
                : `<span>${evidenceCount} forgotten-item photo${evidenceCount === 1 ? "" : "s"}</span>`}
            </div>
            <button type="button" class="secondary-btn history-label-open-btn" data-history-extra-label-open="${escapeHtml(event.id)}">Open Extra Label</button> <button type="button" class="secondary-btn history-label-open-btn" data-history-extra-label-print="${escapeHtml(event.id)}">Print extra label</button>
            ${showDeletion ? `<button type="button" class="secondary-btn" data-delete-history-orders="${escapeHtml(orderNumbers.join(","))}" data-delete-history-path="${escapeHtml(event.label_file_path)}" data-delete-history-extra="${escapeHtml(event.id)}">Delete label</button>` : ""}
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function bindHistoryExtraLabelOpenButtons(root = document) {
  root.querySelectorAll("[data-history-extra-label-open]").forEach((button) => {
    if (button.dataset.extraLabelBound === "true") return;
    button.dataset.extraLabelBound = "true";
    button.addEventListener("click", () => handleOpenHistoryExtraLabelButtonClick(button.dataset.historyExtraLabelOpen));
  });
}

function getHistoryGroupCompletedBy(group) {
  return [...new Set((group?.lines || []).map((line) => line.fulfilled_by_email).filter(Boolean))]
    .join(", ") || "Unknown";
}

function compareText(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, { sensitivity: "base", numeric: true });
}

function getVisibleHistoryGroups() {
  const labelFilter = $("history-label-filter")?.value || "all";
  const proofFilter = $("history-proof-filter")?.value || "all";
  const sort = $("history-sort")?.value || "date_desc";
  const groups = buildHistoryGroups(state.filteredLines)
    .filter((group) => {
      if (labelFilter === "all") return true;
      const hasLabel = historyGroupHasAttachedLabel(group);
      if (labelFilter === "missing") return !hasLabel;
      if (labelFilter === "attached") return hasLabel;
      return true;
    })
    .filter((group) => {
      if (proofFilter === "all") return true;
      const extraProofCount = getHistoryExtraOrderProofPhotos(group).length;
      if (proofFilter === "extra_photos") return extraProofCount > 0;
      if (proofFilter === "missing_extra_photos") return extraProofCount === 0;
      return true;
    });

  const dateValue = (group) => group.latestAt ? new Date(group.latestAt).getTime() || 0 : 0;
  const labelValue = (group) => historyGroupHasAttachedLabel(group) ? 1 : 0;

  groups.sort((a, b) => {
    if (sort === "date_asc") return dateValue(a) - dateValue(b);
    if (sort === "amount_desc") return Number(b.gross || 0) - Number(a.gross || 0);
    if (sort === "amount_asc") return Number(a.gross || 0) - Number(b.gross || 0);
    if (sort === "buyer_asc") return compareText(a.buyer, b.buyer);
    if (sort === "buyer_desc") return compareText(b.buyer, a.buyer);
    if (sort === "worker_asc") return compareText(getHistoryGroupCompletedBy(a), getHistoryGroupCompletedBy(b));
    if (sort === "label_missing") return labelValue(a) - labelValue(b) || dateValue(b) - dateValue(a);
    if (sort === "label_attached") return labelValue(b) - labelValue(a) || dateValue(b) - dateValue(a);
    return dateValue(b) - dateValue(a);
  });

  return groups;
}

function renderGroupLabelControl(group, orders = []) {
  if (!orders.length) return "";
  const orderNumbers = getOrderNumbersFromOrders(orders);
  const attachedOrder = getAttachedHistoryOrder(orders);
  const labelPath = attachedOrder?.label_file_path || "";
  const trackingText = (group.shipment?.trackingNumbers || []).join(", ") || getLabelTrackingDisplay(attachedOrder?.label_metadata || {});
  const orderCount = orderNumbers.length || orders.length;
  const orderWord = orderCount === 1 ? "order" : "orders";
  const attachedCount = orders.filter((order) => order?.label_file_path).length;
  const labelSummary = labelPath
    ? `Attached ${formatDateTime(attachedOrder.label_uploaded_at)} - ${attachedCount >= orderCount ? `covers ${orderCount} ${orderWord}` : `${attachedCount} of ${orderCount} ${orderWord}`}`
    : `No label attached - ${orderCount} ${orderWord}`;
  const extraLabelEvents = getExtraLabelEventsForOrderNumbers(orderNumbers);
  const allowDeletion = state.employee?.active === true && !isReturnsWorkbenchPage();
  const encodedOrderNumbers = escapeHtml(orderNumbers.join(","));

  return `
    <div class="history-order-label-strip">
      <div class="history-order-label-control">
        <div>
          <span class="eyebrow">Shipping Label</span>
          <strong>${escapeHtml(group.buyer || "Grouped completion")}</strong>
          <small>${escapeHtml(labelSummary)}</small>
          ${labelPath ? `<small class="history-label-tracker-inline">Tracker: <b>${escapeHtml(trackingText || "Not captured yet")}</b></small>` : ""}
        </div>
        <div>
          ${labelPath ? `<button type="button" class="secondary-btn history-label-open-btn" data-history-label-open-group="${encodedOrderNumbers}">Open Label</button> <button type="button" class="secondary-btn history-label-open-btn" data-history-label-print-group="${encodedOrderNumbers}">Print shipping label</button>` : ""}
          <button type="button" class="secondary-btn history-label-btn" data-history-label-group="${encodedOrderNumbers}">${labelPath ? "Replace Label" : "Add Label"}</button>
          ${labelPath ? `<button type="button" class="secondary-btn history-label-btn" data-history-label-extra-group="${encodedOrderNumbers}">Add Extra Label</button>` : ""}
          ${allowDeletion && labelPath ? `<button type="button" class="secondary-btn" data-delete-history-orders="${encodedOrderNumbers}" data-delete-history-path="${escapeHtml(labelPath)}">Delete label</button>` : ""}
        </div>
      </div>
      ${extraLabelEvents.length ? renderExtraLabelEvents(orderNumbers, allowDeletion) : ""}
    </div>
  `;
}

function renderGroupReturnControl(group) {
  const lineIds = (group?.lines || []).map((line) => line.id).filter(Boolean);
  if (!lineIds.length) return "";
  const returnCases = getReturnCasesForGroup(group);
  const latestCase = returnCases[0];
  const activeCount = returnCases.filter(isActiveReturnCase).length;
  const returnItems = returnCases.flatMap((entry) => Array.isArray(entry.ebay_return_items) ? entry.ebay_return_items : []);
  const restockedUnits = returnItems
    .filter((item) => item.disposition === "restock")
    .reduce((sum, item) => sum + Number(item.received_quantity || 0), 0);
  const problemCount = returnItems.filter((item) => ["admin_review", "wrong_item", "damaged", "missing"].includes(item.disposition)).length;
  const encodedLineIds = escapeHtml(lineIds.join(","));
  const detailsUrl = latestCase ? getReturnCaseDetailsUrl(latestCase) : "";
  const awaitingDropoff = returnCases.some(entry => entry.dropoff_status === "expected" && isActiveReturnCase(entry));
  const inPersonReceipt = returnCases.some(entry => entry.dropoff_status === "received");
  const summary = latestCase
    ? `${returnCases.length} eBay request${returnCases.length === 1 ? "" : "s"} - ${activeCount ? `${activeCount} active - ` : ""}${getReturnStatusLabel(latestCase.status)}${restockedUnits ? ` - ${restockedUnits} unit${restockedUnits === 1 ? "" : "s"} restocked` : ""}${problemCount ? ` - ${problemCount} flagged` : ""}`
    : "No eBay return, request, or dispute recorded for this grouped completion.";

  return `
    <div class="history-order-return-strip">
      <div class="history-order-return-control ${activeCount ? "has-active-return-case" : ""}">
        <div>
          <span class="eyebrow">eBay Requests / Returns / Disputes</span>
          <strong>${escapeHtml(latestCase ? (activeCount ? "Active post-order issue" : getReturnStatusLabel(latestCase.status)) : "Return intake")}</strong>
          <small>${escapeHtml(summary)}</small>
          ${awaitingDropoff ? "<small>Awaiting in-person drop-off</small>" : ""}
          ${inPersonReceipt ? "<small>Received in person</small>" : ""}
        </div>
        <div>
          ${detailsUrl ? `<a class="secondary-btn" href="${escapeHtml(detailsUrl)}" target="_blank" rel="noopener">Open eBay</a>` : ""}
          <button type="button" class="secondary-btn history-return-btn" data-return-lines="${encodedLineIds}">${latestCase ? "Add Return Update" : "Start Return"}</button>
        </div>
      </div>
      ${returnItems.length ? `
        <div class="history-return-item-list">
          ${returnItems.slice(0, 4).map((item) => `
            <article>
              <strong>${escapeHtml(item.item_title || "Returned item")}</strong>
              <span>${escapeHtml(getReturnDispositionLabel(item.disposition))} - Qty ${Number(item.received_quantity || 0).toLocaleString()} - ${escapeHtml(formatDateTime(item.processed_at))}</span>
            </article>
          `).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

function renderHistoryLineVideoReceiptPhotos(line = {}, events = []) {
  const photos = getHistoryLineVideoReceiptPhotos(line, events);
  const receiptLink = getReturnLineVideoReceiptLink(line, photos);
  const hasLink = Boolean(receiptLink.url || receiptLink.orderNumber);
  const purchased = getHistoryPurchaseTime(line);
  const showUrl = getHistoryLiveShowUrl(receiptLink.url);

  return `
    <div class="history-video-receipt-strip">
      <div class="history-video-receipt-head">
        <div class="history-purchase-time">
          <span>Purchased</span>
          <strong>${purchased.value ? `<time datetime="${escapeHtml(purchased.precision === 'day' ? new Date(purchased.value).toISOString().slice(0,10) : purchased.value)}">${escapeHtml(purchased.text)}</time>` : escapeHtml(purchased.text)}</strong>
        </div>
        ${hasLink ? `
          <a class="secondary-btn history-video-receipt-link"
            href="${escapeHtml(receiptLink.url || receiptLink.orderDetailsUrl)}"
            target="_blank" rel="noopener noreferrer"
            title="${escapeHtml(receiptLink.title)}"
            data-return-video-receipt-link="1"
            data-order-id="${escapeHtml(receiptLink.orderId)}"
            data-order-number="${escapeHtml(receiptLink.orderNumber)}"
            data-order-details-url="${escapeHtml(receiptLink.orderDetailsUrl)}"
            data-item-number="${escapeHtml(receiptLink.itemNumber)}"
            data-transaction-id="${escapeHtml(receiptLink.transactionId)}"
            data-item-title="${escapeHtml(receiptLink.itemTitle)}"
            data-item-url="${escapeHtml(receiptLink.itemUrl)}"
            data-direct="${receiptLink.direct ? "1" : "0"}"
          >Open video receipt</a>
        ` : ""}
        ${showUrl ? `<a class="secondary-btn history-live-show-link" href="${escapeHtml(showUrl)}" target="_blank" rel="noopener noreferrer" title="Open the live show for this item">Open live show</a>` : ''}
      </div>
      ${photos.length ? `<div class="history-video-receipt-grid">
        ${photos.map((photo, index) => {
          const label = photo.label || `Video receipt ${index + 1}`;
          const meta = getEvidencePhotoViewerMeta(photo);
          return `
            <span class="history-video-receipt-entry">
              <button
                type="button"
                class="history-video-receipt-thumb"
                data-history-video-receipt-photo="1"
                data-bucket="${escapeHtml(photo.bucket)}"
                data-path="${escapeHtml(photo.path)}"
                ${historyPhotoThumbnailAttributes(photo)}
                data-label="${escapeHtml(label)}"
                data-meta="${escapeHtml(meta)}"
              >
                <span class="history-video-receipt-image" data-history-video-receipt-image>Loading...</span>
                <span>${escapeHtml(label)}<small class="history-receipt-preview-label">View screenshot</small></span>
                <small>${escapeHtml(getEvidencePhotoAuditText(photo))}</small>
              </button>
              <button
                type="button"
                class="history-video-receipt-delete"
                data-delete-history-video-receipt="1"
                data-event-id="${escapeHtml(photo.event?.id || "")}"
                data-bucket="${escapeHtml(photo.bucket)}"
                data-path="${escapeHtml(photo.path)}"
                data-label="${escapeHtml(label)}"
              >Delete</button>
            </span>
          `;
        }).join("")}
      </div>` : ""}
    </div>
  `;
}

function getHistoryLineNoteEvents(line = {}, events = []) {
  const lineId = line?.id || "";
  if (!lineId) return [];
  const byId = new Map();
  (events || []).forEach((event) => {
    if (!isPendingOrderLineNoteTaskEvent(event)) return;
    if (!getEventLineIds(event).includes(lineId)) return;
    const key = event.id || `${event.task_id || "task"}:${event.created_at || ""}`;
    if (!byId.has(key)) byId.set(key, event);
  });
  return [...byId.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

function renderHistoryLineNoteEvents(line = {}, events = []) {
  const noteEvents = getHistoryLineNoteEvents(line, events);
  if (!noteEvents.length) return "";

  return `
    <div class="history-line-note-strip">
      <div class="history-line-note-head">
        <span>Item notes</span>
        <strong>${noteEvents.length.toLocaleString()} saved</strong>
      </div>
      <div class="history-line-note-list">
        ${noteEvents.map((event) => {
          const photos = getEventEvidencePhotos(event).filter(isPendingOrderLineNotePhoto);
          return `
            <article class="history-line-note-card">
              <div>
                <strong>${escapeHtml(getDisplayHistoryNote(event.notes) || "No note text recorded.")}</strong>
                <small>${escapeHtml(event.signed_by_email || event.created_by_email || "Unknown user")} - ${escapeHtml(formatDateTime(event.created_at))}</small>
              </div>
              ${photos.length ? `
                <div class="history-video-receipt-grid history-line-note-photo-grid">
                  ${photos.map((photo, index) => {
                    const label = photo.label || `Item note photo ${index + 1}`;
                    const meta = getEvidencePhotoViewerMeta(photo);
                    return `
                      <button
                        type="button"
                        class="history-video-receipt-thumb history-line-note-photo"
                        data-history-video-receipt-photo="1"
                        data-bucket="${escapeHtml(photo.bucket)}"
                        data-path="${escapeHtml(photo.path)}"
                        ${historyPhotoThumbnailAttributes(photo)}
                        data-label="${escapeHtml(label)}"
                        data-meta="${escapeHtml(meta)}"
                      >
                        <span class="history-video-receipt-image" data-history-video-receipt-image>Loading...</span>
                        <span>${escapeHtml(label)}</span>
                        <small>${escapeHtml(getEvidencePhotoAuditText(photo))}</small>
                      </button>
                    `;
                  }).join("")}
                </div>
              ` : ""}
            </article>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function getReturnVideoReceiptEventsForLine(line = {}) {
  const lineId = line?.id || "";
  if (!lineId) return [];
  const byId = new Map();
  [...state.returnTaskOrderEvents, ...state.relatedOrderTaskEvents].forEach((event) => {
    const eventLineIds = getEventLineIds(event);
    if (!eventLineIds.includes(lineId)) return;
    const key = event.id || `${event.task_id || "task"}:${event.created_at || ""}`;
    if (!byId.has(key)) byId.set(key, event);
  });
  return [...byId.values()];
}

function renderReturnLineVideoReceiptPanel(line = {}, options = {}) {
  const receiptLink = getReturnLineVideoReceiptLink(line);
  const photos = getHistoryLineVideoReceiptPhotos(line, getReturnVideoReceiptEventsForLine(line));
  const hasLink = Boolean(receiptLink.url || receiptLink.orderNumber);
  const compact = options.compact === true;
  const showEmpty = options.showEmpty !== false;
  if (!hasLink && !photos.length && !showEmpty) return "";

  const title = compact
    ? `${line.item_number || "Returned item"} video receipt`
    : "Video receipt for inspection";
  return `
    <div class="return-video-receipt-panel ${compact ? "is-compact" : ""}">
      <div class="return-video-receipt-head">
        <div>
          <span class="eyebrow">Video Receipt</span>
          <strong>${escapeHtml(title)}</strong>
          ${!compact ? `<small>${escapeHtml(line.item_title || line.item_number || "Returned item")}</small>` : ""}
        </div>
        ${hasLink ? `
          <a
            class="secondary-btn return-video-receipt-link"
            href="${escapeHtml(receiptLink.url || "#")}"
            target="_blank"
            rel="noopener"
            title="${escapeHtml(receiptLink.title)}"
            data-return-video-receipt-link="1"
            data-order-id="${escapeHtml(receiptLink.orderId)}"
            data-direct="${receiptLink.direct ? "1" : "0"}"
            data-order-number="${escapeHtml(receiptLink.orderNumber)}"
            data-order-details-url="${escapeHtml(receiptLink.orderDetailsUrl)}"
            data-item-number="${escapeHtml(receiptLink.itemNumber)}"
            data-transaction-id="${escapeHtml(receiptLink.transactionId)}"
            data-item-title="${escapeHtml(receiptLink.itemTitle)}"
            data-item-url="${escapeHtml(receiptLink.itemUrl)}"
          >Open</a>
        ` : ""}
      </div>
      ${photos.length ? `
        <div class="history-video-receipt-grid">
          ${photos.map((photo, index) => {
            const label = photo.label || `Video receipt ${index + 1}`;
            const meta = getEvidencePhotoViewerMeta(photo);
            return `
              <button
                type="button"
                class="history-video-receipt-thumb"
                data-history-video-receipt-photo="1"
                data-bucket="${escapeHtml(photo.bucket)}"
                data-path="${escapeHtml(photo.path)}"
                ${historyPhotoThumbnailAttributes(photo)}
                data-label="${escapeHtml(label)}"
                data-meta="${escapeHtml(meta)}"
              >
                <span class="history-video-receipt-image" data-history-video-receipt-image>Loading...</span>
                <span>${escapeHtml(label)}</span>
                <small>${escapeHtml(getEvidencePhotoAuditText(photo))}</small>
              </button>
            `;
          }).join("")}
        </div>
      ` : showEmpty ? `<div class="return-video-receipt-empty">No saved video receipt screenshot yet.</div>` : ""}
    </div>
  `;
}

function renderReturnTaskVideoReceiptPanel(task = {}) {
  const panels = getReturnTaskLines(task)
    .map((line) => renderReturnLineVideoReceiptPanel(line, { compact: true, showEmpty: false }))
    .filter(Boolean);
  if (!panels.length) return "";
  return `<div class="return-task-video-receipts">${panels.join("")}</div>`;
}

function getHistoryGroupKey(group = {}, groupIndex = 0) {
  const orderNumbers = getOrderNumbersFromOrders(getUniqueOrdersFromLines(group.lines || []));
  const stableKey = [
    group.id || "",
    group.kind || "group",
    group.buyer || "",
    orderNumbers.join("|"),
  ].filter(Boolean).join("::");
  return stableKey || `history-group-${groupIndex}`;
}

function getHistoryGroupQuantity(group = {}) {
  return (group.lines || []).reduce((sum, line) => (
    sum + Number(line.fulfilled_quantity || line.quantity || 1)
  ), 0);
}

function getHistoryGroupCustomerNames(group = {}) {
  return unique((group.lines || [])
    .map((line) => line.order?.buyer_name)
    .filter(Boolean));
}

function getHistoryGroupReceiptCount(group = {}) {
  return (group.lines || []).reduce((sum, line) => (
    sum + getHistoryLineVideoReceiptPhotos(line, group.events || []).length
  ), 0);
}

function isActiveHistoryOrderTaskStatus(status) {
  return !["resolved", "cancelled", "closed", "approved_for_shipping", "assigned_for_shipping", "shipped_completed"].includes(String(status || "").toLowerCase());
}

function getHistoryOrderTaskStatusLabel(status) {
  const value = String(status || "").toLowerCase();
  const labels = {
    open: "Open",
    assigned: "Assigned",
    in_progress: "In progress",
    waiting_on_admin: "Waiting on admin",
    waiting_on_worker: "Waiting on worker",
    resolved: "Resolved",
    cancelled: "Cancelled",
    closed: "Closed",
  };
  return labels[value] || (value ? value.replace(/_/g, " ") : "Open");
}

function getHistoryTaskEventsForLineIds(lineIds = []) {
  return getHistoryRowsByKeys(state.relatedOrderTaskEvents, "order_line_ids", lineIds);
}

function getHistoryTaskEventsForTaskId(taskId = "") {
  if (!taskId) return [];
  return getHistoryRowsByKeys(state.relatedOrderTaskEvents, "task_id", [taskId])
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

function isHistoryExtraPhotoTaskEvent(event = {}) {
  return event.action === "history_extra_photo"
    || event.payload?.source === "order_history_extra_photo"
    || event.task_metadata?.source === "order_history_extra_photo";
}

function getHistoryTaskTextForFiltering(task = {}, events = []) {
  return [
    task.title,
    task.question,
    task.latest_note,
    task.metadata?.source,
    task.metadata?.proof_type,
    task.metadata?.task_scope,
    ...events.flatMap((event) => [
      event.action,
      event.notes,
      event.payload?.source,
      event.payload?.proof_type,
      event.payload?.evidence_type,
      event.payload?.tracking_number,
      event.payload?.label_provider,
      event.payload?.assignment_action,
      event.task_title,
      event.task_question,
      event.task_latest_note,
      event.task_metadata?.source,
      event.task_metadata?.proof_type,
      ...(Array.isArray(event.photo_attachments) ? event.photo_attachments.flatMap((photo) => [
        photo.label,
        photo.path,
        photo.source_path,
        photo.metadata?.source,
        photo.metadata?.videoReceiptUrl,
        photo.metadata?.pageUrl,
        photo.metadata?.trackingNumber,
        photo.metadata?.labelProvider,
      ]) : []),
    ]),
  ].filter(Boolean).join(" ");
}

function isVideoReceiptCaptureHistoryTask(task = {}, events = []) {
  return /video[-_\s]?receipt\s+screenshot|video receipt screenshot captured|ebaylive\/events/i
    .test(getHistoryTaskTextForFiltering(task, events));
}

function isCancelledAssignmentHistoryTask(task = {}, events = []) {
  const text = getHistoryTaskTextForFiltering(task, events);
  return !task.assigned_to_user_id
    && !task.assigned_to_email
    && /assignment\s+cancelled|assignment\s+canceled/i.test(text);
}

function isHiddenHistoryOrderTask(task = {}) {
  const events = getHistoryTaskEventsForTaskId(task.id);
  const text = getHistoryTaskTextForFiltering(task, events);
  return Boolean(task.metadata?.hidden_from_task_board || task.metadata?.history_removed_at)
    || /order_history_extra_photo|order_history_media_evidence|history_extra_photo|extra_order_proof/i.test(text)
    || /pending_order_line_note|manual-line-note|line-notes/i.test(text)
    || isVideoReceiptCaptureHistoryTask(task, events)
    || isCancelledAssignmentHistoryTask(task, events);
}

function getHistoryOrderTaskScopeFromTask(task = {}) {
  const scope = String(task.metadata?.task_scope || task.metadata?.scope || "").trim().toLowerCase();
  if (scope === "group" || scope === "order" || scope === "line") return scope;
  return "line";
}

function getHistoryOrderTaskScopeLabelFromTask(task = {}) {
  const scope = getHistoryOrderTaskScopeFromTask(task);
  if (scope === "group") return "Whole group";
  if (scope === "order") return "Whole order";
  return "Specific line";
}

function getHistoryOrderTasksForLineIds(lineIds = [], options = {}) {
  return getHistoryRowsByKeys(state.relatedOrderTasks, "order_line_ids", lineIds)
    .filter((task) => options.includeWholeOrderTasks !== false || getHistoryOrderTaskScopeFromTask(task) === "line")
    .filter((task) => !isHiddenHistoryOrderTask(task));
}

function summarizeHistoryOrderTask(task = {}) {
  const events = getHistoryTaskEventsForTaskId(task.id);
  const latestEvent = events[0] || null;
  return {
    ...task,
    status: task.status || latestEvent?.new_status || "",
    title: task.title || latestEvent?.task_title || "",
    question: task.question || latestEvent?.task_question || "",
    assignee: task.assigned_to_email || latestEvent?.task_assigned_to_email || "",
    dueAt: task.due_at || latestEvent?.task_due_at || "",
    latestAt: task.updated_at || latestEvent?.created_at || task.created_at || "",
    latestEvent,
    events,
  };
}

function getHistoryTaskSummaryFromEvents(lineIds = [], options = {}) {
  const taskMap = new Map();
  getHistoryTaskEventsForLineIds(lineIds)
    .filter((event) => options.includeWholeOrderTasks !== false || getHistoryOrderTaskScopeFromTask({ metadata: event.task_metadata || {} }) === "line")
    .filter((event) => !isHistoryExtraPhotoTaskEvent(event))
    .filter((event) => !isPendingOrderLineNoteTaskEvent(event))
    .filter((event) => !isVideoReceiptCaptureHistoryTask({}, [event]))
    .filter((event) => !isCancelledAssignmentHistoryTask({
      assigned_to_user_id: event.task_assigned_to_user_id,
      assigned_to_email: event.task_assigned_to_email,
    }, [event]))
    .forEach((event) => {
    const taskId = event.task_id || event.id || "";
    if (!taskId) return;
    const status = event.task_status || event.new_status || "";
    const current = taskMap.get(taskId) || {
      id: taskId,
      status,
      title: event.task_title || "",
      question: event.task_question || "",
      assignee: event.task_assigned_to_email || "",
      dueAt: event.task_due_at || "",
      latestAt: "",
      latestEvent: null,
    };
    const currentTime = current.latestAt ? new Date(current.latestAt).getTime() : 0;
    const eventTime = event.created_at ? new Date(event.created_at).getTime() : 0;
    if (!current.latestAt || eventTime >= currentTime) {
      current.status = status || current.status;
      current.title = event.task_title || current.title;
      current.question = event.task_question || current.question;
      current.assignee = event.task_assigned_to_email || current.assignee;
      current.dueAt = event.task_due_at || current.dueAt;
      current.latestAt = event.created_at || current.latestAt;
      current.latestEvent = event;
    }
    taskMap.set(taskId, current);
  });

  const tasks = [...taskMap.values()].sort((a, b) => (
    new Date(b.latestAt || 0) - new Date(a.latestAt || 0)
  ));
  const activeTasks = tasks.filter((task) => isActiveHistoryOrderTaskStatus(task.status));
  return {
    tasks,
    activeTasks,
    totalCount: tasks.length,
    activeCount: activeTasks.length,
    latestTask: tasks[0] || null,
  };
}

function getHistoryTaskSummaryForLineIds(lineIds = [], options = {}) {
  const tasks = getHistoryOrderTasksForLineIds(lineIds, options)
    .map(summarizeHistoryOrderTask)
    .sort((a, b) => new Date(b.latestAt || 0) - new Date(a.latestAt || 0));
  if (!tasks.length) return getHistoryTaskSummaryFromEvents(lineIds, options);
  const activeTasks = tasks.filter((task) => isActiveHistoryOrderTaskStatus(task.status));
  return {
    tasks,
    activeTasks,
    totalCount: tasks.length,
    activeCount: activeTasks.length,
    latestTask: tasks[0] || null,
  };
}

function getHistoryGroupTaskSummary(group = {}) {
  return getHistoryTaskSummaryForLineIds((group.lines || []).map((line) => line.id).filter(Boolean));
}

function getHistoryOrderTaskOptionsForGroup(group = {}) {
  const byOrder = new Map();
  (group.lines || []).forEach((line) => {
    const order = line.order || {};
    const orderId = line.order_id || order.id || "";
    if (!orderId) return;
    const existing = byOrder.get(orderId) || {
      id: orderId,
      order,
      lines: [],
      gross: 0,
    };
    existing.lines.push(line);
    existing.gross += getLineGross(line);
    existing.order = { ...existing.order, ...order, id: orderId };
    byOrder.set(orderId, existing);
  });
  return [...byOrder.values()];
}

function getSelectedHistoryOrderTaskOption() {
  const group = state.activeHistoryOrderTaskGroup;
  const orderId = $("history-order-task-order")?.value || "";
  const options = getHistoryOrderTaskOptionsForGroup(group);
  return options.find((option) => option.id === orderId) || options[0] || null;
}

function getHistoryOrderTaskScopeValue() {
  const value = String($("history-order-task-scope")?.value || "group").trim().toLowerCase();
  if (value === "line") return "line";
  if (value === "order") return "order";
  return "group";
}

function getHistoryOrderTaskScopedLines(option = getSelectedHistoryOrderTaskOption(), group = state.activeHistoryOrderTaskGroup) {
  const scope = getHistoryOrderTaskScopeValue();
  if (scope === "group") return Array.isArray(group?.lines) ? group.lines : [];
  const lines = Array.isArray(option?.lines) ? option.lines : [];
  if (scope !== "line") return lines;
  const lineId = $("history-order-task-line")?.value || "";
  return lines.filter((line) => line.id === lineId) || [];
}

function renderHistoryOrderTaskLineSelect(option = getSelectedHistoryOrderTaskOption()) {
  const scope = getHistoryOrderTaskScopeValue();
  const field = $("history-order-task-line-field");
  const select = $("history-order-task-line");
  if (!field || !select) return;
  const lines = Array.isArray(option?.lines) ? option.lines : [];
  const currentValue = select.value || "";
  field.classList.toggle("hidden", scope !== "line");
  select.replaceChildren();
  lines.forEach((line, index) => {
    const label = [
      line.item_number || `Line ${index + 1}`,
      line.item_title || "Untitled item",
      `Qty ${Number(line.quantity || 1).toLocaleString()}`,
      formatMoney(getLineGross(line)),
    ].filter(Boolean).join(" - ");
    select.appendChild(new Option(label, line.id || ""));
  });
  if ([...select.options].some((entry) => entry.value === currentValue)) {
    select.value = currentValue;
  } else if (lines[0]) {
    select.value = lines[0].id || "";
  }
}

function syncHistoryOrderTaskScopeFields(option = getSelectedHistoryOrderTaskOption()) {
  const scope = getHistoryOrderTaskScopeValue();
  const options = getHistoryOrderTaskOptionsForGroup(state.activeHistoryOrderTaskGroup);
  const orderField = $("history-order-task-order-field");
  if (orderField) orderField.classList.toggle("hidden", scope === "group" || options.length <= 1);
  renderHistoryOrderTaskLineSelect(option);
}

function getHistoryOrderTaskScopeLabel(scope = getHistoryOrderTaskScopeValue()) {
  if (scope === "line") return "Specific Item Line";
  if (scope === "order") return "Specific eBay Order";
  return "Whole Grouped Completion";
}

function getHistoryOrderTaskScopedOrders(lines = []) {
  return getUniqueOrdersFromLines(lines);
}

function getHistoryOrderTaskSelection() {
  const group = state.activeHistoryOrderTaskGroup || {};
  const options = getHistoryOrderTaskOptionsForGroup(group);
  const selectedOption = getSelectedHistoryOrderTaskOption();
  const scope = getHistoryOrderTaskScopeValue();
  const scopedLines = getHistoryOrderTaskScopedLines(selectedOption, group);
  const scopedOrders = getHistoryOrderTaskScopedOrders(scopedLines);
  const scopedOrderIds = unique(scopedLines.map((line) => line.order?.id || line.order_id).filter(Boolean));
  const scopedOrderNumbers = unique(scopedLines.map((line) => normalizeEbayOrderNumber(line.order?.order_number)).filter(Boolean));
  const primaryOrderId = scope === "group"
    ? scopedOrderIds[0] || scopedOrders[0]?.id || options[0]?.id || ""
    : selectedOption?.id || scopedOrderIds[0] || scopedOrders[0]?.id || "";
  const primaryOption = options.find((entry) => entry.id === primaryOrderId) || selectedOption || options[0] || null;
  return {
    group,
    options,
    option: primaryOption,
    selectedOption,
    scope,
    lines: scopedLines,
    orders: scopedOrders,
    orderIds: scopedOrderIds,
    orderNumbers: scopedOrderNumbers,
  };
}

function renderHistoryOrderTaskContext() {
  const context = $("history-order-task-context");
  if (!context) return;
  const selection = getHistoryOrderTaskSelection();
  const option = selection.option;
  if (!option) {
    context.innerHTML = `<div class="history-order-task-empty">No closed order was found for this group.</div>`;
    return;
  }
  syncHistoryOrderTaskScopeFields(option);
  const order = option.order || {};
  const scopedLines = selection.lines;
  const lineCount = scopedLines.length || option.lines.length;
  const scopedLineIds = scopedLines.map((line) => line.id).filter(Boolean);
  const scopedGross = scopedLines.length ? scopedLines.reduce((sum, line) => sum + getLineGross(line), 0) : option.gross;
  const taskSummary = getHistoryTaskSummaryForLineIds(scopedLineIds);
  const scopeLabel = getHistoryOrderTaskScopeLabel(selection.scope);
  const orderNumbers = selection.orderNumbers.length ? selection.orderNumbers.join(", ") : order.order_number || "eBay order";
  const orderCount = selection.orders.length || 1;
  context.innerHTML = `
    <div class="history-order-task-context-card">
      <span class="eyebrow">${escapeHtml(scopeLabel)}</span>
      <strong>${escapeHtml(orderNumbers)} - ${escapeHtml(order.buyer_username || selection.group?.buyer || "unknown buyer")}</strong>
      <span>${escapeHtml(order.buyer_name || "No customer name")} - ${orderCount} order${orderCount === 1 ? "" : "s"} - ${lineCount} line${lineCount === 1 ? "" : "s"} - ${escapeHtml(formatMoney(scopedGross))}</span>
      ${order.ship_by_date ? `<span>Ship by ${escapeHtml(formatDateTime(order.ship_by_date))}</span>` : ""}
    </div>
    <div class="history-order-task-context-card ${taskSummary.activeCount ? "is-active" : ""}">
      <span class="eyebrow">Existing Tasks</span>
      <strong>${taskSummary.activeCount ? `${taskSummary.activeCount} active` : "No active tasks"}</strong>
      <span>${taskSummary.totalCount ? `${taskSummary.totalCount} total task${taskSummary.totalCount === 1 ? "" : "s"} linked to this scope` : "This will create the first task for this scope."}</span>
    </div>
  `;
}

function cleanupHistoryOrderTaskPhotoPreviews() {
  (state.historyOrderTaskPreviewUrls || []).forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch (_) {}
  });
  state.historyOrderTaskPreviewUrls = [];
}

function getHistoryEvidenceFileExtension(value = "") {
  return (String(value || "").toLowerCase().match(/\.([a-z0-9]{2,5})(?:$|[?#\s])/i)?.[1] || "").toLowerCase();
}

function getHistoryEvidenceMediaType(file = {}) {
  const explicitType = String(file.media_type || file.mediaType || "").trim().toLowerCase();
  if (explicitType === "video" || explicitType === "image" || explicitType === "pdf") return explicitType;
  const mimeType = String(file.mime_type || file.mimeType || file.type || "").trim().toLowerCase();
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "application/pdf") return "pdf";
  const extension = getHistoryEvidenceFileExtension(file.name || file.path || file.label || "");
  if (HISTORY_EVIDENCE_DOCUMENT_EXTENSIONS.has(extension)) return "pdf";
  return HISTORY_EVIDENCE_VIDEO_EXTENSIONS.has(extension) ? "video" : "image";
}

function isHistoryEvidenceVideo(file = {}) {
  return getHistoryEvidenceMediaType(file) === "video";
}

function isAcceptedHistoryEvidenceFile(file = {}) {
  const mimeType = String(file.type || file.mime_type || "").toLowerCase();
  if (/^(image|video)\//.test(mimeType)) return true;
  if (mimeType === "application/pdf") return true;
  const extension = getHistoryEvidenceFileExtension(file.name || file.path || "");
  return HISTORY_EVIDENCE_IMAGE_EXTENSIONS.has(extension)
    || HISTORY_EVIDENCE_VIDEO_EXTENSIONS.has(extension)
    || HISTORY_EVIDENCE_DOCUMENT_EXTENSIONS.has(extension);
}

function getHistoryOrderTaskPhotoFiles() {
  return [...($("history-order-task-photo-file")?.files || [])].filter((file) =>
    file && file.size > 0 && isAcceptedHistoryEvidenceFile(file)
  );
}

function renderHistoryOrderTaskPhotoList() {
  cleanupHistoryOrderTaskPhotoPreviews();
  const list = $("history-order-task-photo-list");
  const files = getHistoryOrderTaskPhotoFiles();
  if (!list) return;
  if (!files.length) {
    list.innerHTML = `<div class="history-extra-photo-empty">No task evidence selected yet.</div>`;
    return;
  }
  list.innerHTML = files.map((file, index) => {
    const previewUrl = URL.createObjectURL(file);
    const mediaType = getHistoryEvidenceMediaType(file);
    state.historyOrderTaskPreviewUrls.push(previewUrl);
    return `
      <article class="history-extra-photo-card">
        ${mediaType === "video"
          ? `<video src="${escapeHtml(previewUrl)}" controls playsinline preload="metadata"></video>`
          : mediaType === "pdf"
            ? `<span class="event-file-thumb history-extra-file-thumb" aria-hidden="true">PDF</span>`
          : `<img src="${escapeHtml(previewUrl)}" alt="${escapeHtml(file.name || `Task photo ${index + 1}`)}" />`}
        <div>
          <strong>${escapeHtml(file.name || `Task ${mediaType === "video" ? "video" : "photo"} ${index + 1}`)}</strong>
          <span>${escapeHtml(file.type || mediaType)} ${formatFileSize(file.size) ? `- ${escapeHtml(formatFileSize(file.size))}` : ""}</span>
        </div>
      </article>
    `;
  }).join("");
}

async function uploadHistoryOrderTaskPhotos(files, option = {}, scopedLines = option.lines || []) {
  if (!files.length) return [];
  const order = option.order || {};
  const orderNumber = normalizeEbayOrderNumber(order.order_number) || "closed-order";
  const cleanOrder = safeStorageSegment(orderNumber, "closed-order");
  const cleanRun = safeStorageSegment(window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Date.now()), "upload");
  const cleanLineIds = [...new Set((scopedLines || []).map((line) => line.id).filter(Boolean))];
  const scope = getHistoryOrderTaskScopeValue();
  const uploaded = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const mediaType = getHistoryEvidenceMediaType(file);
    const extension = getHistoryEvidenceFileExtension(file.name) || (mediaType === "video" ? "mp4" : "jpg");
    const path = [
      "order-history-task-photos",
      cleanOrder,
      `${Date.now()}-${cleanRun}-${index + 1}.${extension}`,
    ].join("/");
    const { error } = await supabase.storage
      .from(EXTRA_LABEL_EVIDENCE_BUCKET)
      .upload(path, file, {
        contentType: file.type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
        upsert: false,
      });
    if (error) throw new Error(error.message || `Could not upload task evidence ${index + 1}.`);
    uploaded.push({
      bucket: EXTRA_LABEL_EVIDENCE_BUCKET,
      path,
      label: file.name || `Closed order task ${mediaType === "video" ? "video" : "photo"} ${index + 1}`,
      original_name: file.name || "",
      mime_type: file.type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
      media_type: mediaType,
      size_bytes: file.size || 0,
      uploaded_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      signed_by_email: state.user?.email || state.employee?.display_name || "",
      order_number: orderNumber,
      item_numbers: (scopedLines || []).map((line) => line.item_number).filter(Boolean),
      order_line_ids: cleanLineIds,
      attachment_scope: scope,
      metadata: {
        source: "order_history_task_photo",
        scope,
        orderNumber,
        buyerUsername: order.buyer_username || "",
        buyerName: order.buyer_name || "",
      },
    });
  }

  return uploaded;
}

function getHistoryOrderTaskLinkedEvidenceAttachments(selection = {}) {
  const scopedLines = Array.isArray(selection.lines) ? selection.lines : [];
  const scopedLineIds = [...new Set(scopedLines.map((line) => line.id).filter(Boolean))];
  if (!scopedLineIds.length) return [];
  const evidenceGroup = selection.scope === "group"
    ? selection.group || {}
    : {
      lines: scopedLines,
      events: getRelatedEventsForLineIds(scopedLineIds),
    };
  const orderNumbers = selection.orderNumbers || [];
  const order = selection.option?.order || selection.orders?.[0] || {};
  const seen = new Set();
  return getHistoryGroupEvidencePhotos(evidenceGroup).map((photo, index) => {
    const bucket = getEvidencePhotoBucket(photo);
    const path = getEvidencePhotoPath(photo);
    const key = `${bucket}:${path}`;
    if (!bucket || !path || seen.has(key)) return null;
    seen.add(key);
    const mediaType = getHistoryEvidenceMediaType(photo);
    return {
      bucket,
      path,
      label: photo.label || `Linked closed-order proof ${index + 1}`,
      original_name: photo.original_name || "",
      mime_type: photo.mime_type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
      media_type: mediaType,
      size_bytes: photo.size_bytes || 0,
      uploaded_at: photo.uploaded_at || photo.created_at || new Date().toISOString(),
      created_at: photo.created_at || new Date().toISOString(),
      signed_by_email: photo.signed_by_email || state.user?.email || state.employee?.display_name || "",
      order_number: orderNumbers[0] || order.order_number || "",
      order_numbers: orderNumbers,
      item_numbers: scopedLines.map((line) => line.item_number).filter(Boolean),
      order_line_ids: scopedLineIds,
      attachment_scope: selection.scope || "order",
      metadata: {
        ...(photo.metadata && typeof photo.metadata === "object" ? photo.metadata : {}),
        source: "linked_order_history_evidence",
        original_source: photo.metadata?.source || photo.event?.payload?.source || photo.event?.action || "",
        scope: selection.scope || "order",
        orderNumbers,
        buyerUsername: order.buyer_username || selection.group?.buyer || "",
        buyerName: order.buyer_name || "",
      },
    };
  }).filter(Boolean);
}

function uniqueHistoryTaskAttachments(attachments = []) {
  const seen = new Set();
  return attachments.filter((attachment) => {
    const key = [
      attachment.bucket || attachment.storage_bucket || "",
      attachment.path || attachment.storage_path || "",
      attachment.url || "",
      attachment.label || "",
    ].join(":");
    if (seen.has(key)) return false;
    seen.add(key);
    return Boolean(attachment.bucket || attachment.storage_bucket || attachment.path || attachment.storage_path || attachment.url);
  });
}

function getHistoryTaskLineCount(task = {}) {
  return (Array.isArray(task.order_line_ids) ? task.order_line_ids.filter(Boolean) : []).length;
}

function getHistoryTaskAssigneeLabel(task = {}) {
  return task.assignee || task.assigned_to_email || task.assigned_by_email || task.created_by_email || "Unassigned";
}

function getHistoryTaskLatestUpdateText(task = {}) {
  const event = task.latestEvent || null;
  return getDisplayHistoryNote(event?.notes || task.latest_note || task.question || "No instruction recorded.");
}

function getHistoryTaskLatestUpdateActor(task = {}) {
  const event = task.latestEvent || null;
  return event?.signed_by_email || event?.created_by_email || task.created_by_email || task.assigned_by_email || "Unknown user";
}

function getHistoryTaskOpenUrl(task = {}) {
  return task.id ? `team-tasks.html?taskId=${encodeURIComponent(task.id)}` : "";
}

function getHistoryTaskEvidenceCount(task = {}) {
  const eventPhotos = (task.events || []).reduce((sum, event) => sum + getEventEvidencePhotos(event).length, 0);
  return Math.max(Number(task.latest_photo_count || 0), eventPhotos);
}

function renderHistoryOrderTaskCard(task = {}, options = {}) {
  const active = isActiveHistoryOrderTaskStatus(task.status);
  const compact = options.compact === true;
  const title = task.title || "Closed order task";
  const updateText = getHistoryTaskLatestUpdateText(task);
  const openUrl = getHistoryTaskOpenUrl(task);
  const evidenceCount = getHistoryTaskEvidenceCount(task);
  return `
    <article class="history-order-task-card ${active ? "is-active" : "is-closed"} priority-${escapeHtml(task.priority || "normal")} ${compact ? "is-compact" : ""}">
      <div>
        <div class="history-order-task-card-head">
          <span class="history-status ${active ? "is-admin" : ""}">${escapeHtml(getHistoryOrderTaskStatusLabel(task.status))}</span>
          <strong>${escapeHtml(title)}</strong>
        </div>
        ${!compact ? `<p>${escapeHtml(task.question || updateText)}</p>` : ""}
        <div class="history-order-task-card-meta">
          <span>${escapeHtml(getHistoryOrderTaskScopeLabelFromTask(task))}</span>
          <span>${escapeHtml(getHistoryTaskAssigneeLabel(task))}</span>
          <span>${escapeHtml(task.dueAt ? `Due ${formatDateTime(task.dueAt)}` : "No due date")}</span>
          <span>${getHistoryTaskLineCount(task).toLocaleString()} line${getHistoryTaskLineCount(task) === 1 ? "" : "s"}</span>
          ${evidenceCount ? `<span>${evidenceCount.toLocaleString()} media</span>` : ""}
        </div>
        ${!compact && updateText ? `
          <small class="history-order-task-latest">${escapeHtml(formatDateTime(task.latestAt))} - ${escapeHtml(getHistoryTaskLatestUpdateActor(task))} - ${escapeHtml(updateText)}</small>
        ` : ""}
      </div>
      ${openUrl ? `<a class="secondary-btn history-task-open-link" href="${escapeHtml(openUrl)}">Open task</a>` : ""}
    </article>
  `;
}

function renderHistoryOrderTaskStrip(group = {}) {
  const taskSummary = getHistoryGroupTaskSummary(group);
  if (!taskSummary.totalCount) return "";
  const tasks = taskSummary.tasks.slice(0, 8);
  const hiddenCount = Math.max(0, taskSummary.totalCount - tasks.length);
  return `
    <section class="history-order-task-strip">
      <div class="history-order-task-strip-head">
        <div>
          <span class="eyebrow">Assigned Tasks</span>
          <strong>${taskSummary.activeCount ? `${taskSummary.activeCount} active` : "No active tasks"}</strong>
          <small>${taskSummary.totalCount.toLocaleString()} total task${taskSummary.totalCount === 1 ? "" : "s"} tied to this closed order group</small>
        </div>
        <button type="button" class="secondary-btn history-task-btn" data-history-order-task="${escapeHtml(getHistoryGroupKey(group))}">Add Task</button>
      </div>
      <div class="history-order-task-list">
        ${tasks.map((task) => renderHistoryOrderTaskCard(task)).join("")}
        ${hiddenCount ? `<div class="history-order-task-more">${hiddenCount.toLocaleString()} more task${hiddenCount === 1 ? "" : "s"}</div>` : ""}
      </div>
    </section>
  `;
}

function renderHistoryLineTaskStrip(line = {}) {
  const taskSummary = getHistoryTaskSummaryForLineIds(line?.id ? [line.id] : [], { includeWholeOrderTasks: false });
  if (!taskSummary.totalCount) return "";
  const tasks = taskSummary.tasks.slice(0, 3);
  return `
    <div class="history-line-task-strip">
      <div class="history-line-task-head">
        <span>Assigned task${taskSummary.totalCount === 1 ? "" : "s"}</span>
        <strong>${taskSummary.activeCount ? `${taskSummary.activeCount} active` : `${taskSummary.totalCount} total`}</strong>
      </div>
      <div class="history-line-task-list">
        ${tasks.map((task) => renderHistoryOrderTaskCard(task, { compact: true })).join("")}
      </div>
    </div>
  `;
}

function getHistoryGroupSummaryBadges({ group, primaryStatus, statusClass, hasAttachedLabel, hasReturns, hasActiveReturnCase, groupPhotos, receiptCount, taskSummary }) {
  const badges = [
    `<span class="history-status ${escapeHtml(statusClass)}">${escapeHtml(primaryStatus)}</span>`,
  ];
  if (hasAttachedLabel) badges.push(`<span class="history-label-pill is-compact">Label</span>`);
  if (hasActiveReturnCase) {
    badges.push(`<span class="history-return-pill is-compact is-active">Active issue</span>`);
  } else if (hasReturns) {
    badges.push(`<span class="history-return-pill is-compact">Return</span>`);
  }
  if (taskSummary?.activeCount) {
    badges.push(`<span class="history-task-pill is-active">${taskSummary.activeCount} active task${taskSummary.activeCount === 1 ? "" : "s"}</span>`);
  } else if (taskSummary?.totalCount) {
    badges.push(`<span class="history-task-pill">${taskSummary.totalCount} task${taskSummary.totalCount === 1 ? "" : "s"}</span>`);
  }
  const financeStatus = getLinesFinanceStatus(group.lines || []);
  if (financeStatus) badges.push(renderFinanceBadgeMarkup(financeStatus, "history-line-finance-pill"));
  const extraProofCount = groupPhotos.filter(isHistoryExtraOrderProofPhoto).length;
  if (extraProofCount) badges.push(`<span class="history-proof-pill is-extra">${extraProofCount} extra proof</span>`);
  if (groupPhotos.length) badges.push(`<span class="history-proof-pill">${groupPhotos.length} photo${groupPhotos.length === 1 ? "" : "s"}</span>`);
  if (receiptCount) badges.push(`<span class="history-proof-pill is-video">${receiptCount} receipt${receiptCount === 1 ? "" : "s"}</span>`);
  if ((group.lines || []).length > 1) badges.push(`<span class="history-proof-pill">${group.lines.length} lines</span>`);
  return badges.join("");
}

function bindReturnVideoReceiptLinks(root = document) {
  root.querySelectorAll("[data-return-video-receipt-link]").forEach((link) => {
    if (link.dataset.bound === "true") return;
    link.dataset.bound = "true";
    link.addEventListener("click", (event) => {
      const receiptLink = {
        url: link.getAttribute("href") || "",
        orderId: link.dataset.orderId || "",
        orderNumber: link.dataset.orderNumber || "",
        orderDetailsUrl: link.dataset.orderDetailsUrl || "",
        itemNumber: link.dataset.itemNumber || "",
        transactionId: link.dataset.transactionId || "",
        itemTitle: link.dataset.itemTitle || "",
        itemUrl: link.dataset.itemUrl || "",
        direct: link.dataset.direct === "1",
      };
      openReturnVideoReceiptLink(event, receiptLink);
    });
  });
}

function normalizeHistoryFocusValue(value = "") {
  return String(value || "").trim().toLowerCase();
}

function historyFocusMatchesLine(line = {}, focus = state.targetHistoryFocus) {
  if (!focus) return false;
  const lineId = String(line.id || "").trim();
  const lineOrderNumber = normalizeEbayOrderNumber(line.order?.order_number || line.order_number);
  const lineItemNumber = normalizeHistoryFocusValue(line.item_number);
  const lineTransactionId = normalizeHistoryFocusValue(line.transaction_id);
  const focusItemNumber = normalizeHistoryFocusValue(focus.itemNumber);
  const focusTransactionId = normalizeHistoryFocusValue(focus.transactionId);

  if (focus.lineId && lineId === focus.lineId) return true;
  if (focus.orderNumber && lineOrderNumber && lineOrderNumber !== focus.orderNumber) return false;
  if (focusTransactionId && lineTransactionId === focusTransactionId) return true;
  if (focusItemNumber && lineItemNumber === focusItemNumber) return true;
  return Boolean(focus.orderNumber && lineOrderNumber === focus.orderNumber);
}

function historyFocusMatchesGroup(group = {}, focus = state.targetHistoryFocus) {
  if (!focus) return false;
  return (group.lines || []).some((line) => historyFocusMatchesLine(line, focus));
}

function requestHistoryFocusScroll() {
  if (!state.targetHistoryFocus || state.historyFocusScrolled) return;
  window.requestAnimationFrame(() => {
    const target = document.querySelector('[data-history-line-focus="true"]')
      || document.querySelector('[data-history-group-focus="true"]');
    if (!target) return;
    state.historyFocusScrolled = true;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

function renderHistoryList(groups = getVisibleHistoryGroups()) {
  const list = $("history-list");
  if (!list) return;

  const shipmentCount = groups.filter((group) => group.kind === "shipment").length;
  const completionCount = groups.filter((group) => group.kind === "completion").length;
  const separateCount = groups.length - shipmentCount - completionCount;
  $("history-count").textContent = [
    completionCount ? `${completionCount} completed group${completionCount === 1 ? "" : "s"}` : "",
    shipmentCount ? `${shipmentCount} shipment${shipmentCount === 1 ? "" : "s"}` : "",
    separateCount ? `${separateCount} separate order${separateCount === 1 ? "" : "s"}` : "",
  ].filter(Boolean).join(" · ") || "0 shipments";

  if (!groups.length) {
    const term = String($("history-search")?.value || "").trim();
    if (historySearchLooksLikeLabelScan(term)) {
      logBarcodeLookupMiss(term, "order-history-render");
      list.innerHTML = `<div class="history-empty">No order found for scanned barcode "${escapeHtml(term)}".</div>`;
      return;
    }
    list.innerHTML = `<div class="history-empty">No closed orders match this view.</div>`;
    return;
  }

  list.innerHTML = "";
  groups.forEach((group, groupIndex) => {
    const workers = [...new Set(group.lines.map((line) => line.fulfilled_by_email).filter(Boolean))];
    const primaryStatus = getHistoryGroupStatus(group);
    const statusClass = getHistoryGroupStatusClass(group);
    const lineIds = group.lines.map((line) => line.id);
    const groupPhotos = getHistoryGroupEvidencePhotos(group);
    const auditEvents = group.events.slice(0, 6);
    const groupOrders = getUniqueOrdersFromLines(group.lines);
    const hasAttachedLabel = groupOrders.some((order) => order.label_file_path);
    const returnCases = getReturnCasesForGroup(group);
    const hasReturns = returnCases.length > 0;
    const hasActiveReturnCase = returnCases.some(isActiveReturnCase);
    const groupKey = getHistoryGroupKey(group, groupIndex);
    const hasTargetReturnLine = group.lines.some((line) => state.targetHistoryReturnLineIds.has(line.id));
    const hasHistoryFocus = historyFocusMatchesGroup(group);
    if (hasTargetReturnLine && !state.autoExpandedHistoryReturnLineGroups.has(groupKey)) {
      state.expandedHistoryGroupIds.add(groupKey);
      state.autoExpandedHistoryReturnLineGroups.add(groupKey);
    }
    if (hasHistoryFocus && !state.autoExpandedHistoryFocusGroups.has(groupKey)) {
      state.expandedHistoryGroupIds.add(groupKey);
      state.autoExpandedHistoryFocusGroups.add(groupKey);
    }
    const isExpanded = state.expandedHistoryGroupIds.has(groupKey);
    const groupQty = getHistoryGroupQuantity(group);
    const customerNames = getHistoryGroupCustomerNames(group);
    const customerText = customerNames.length ? customerNames.slice(0, 2).join(", ") : "";
    const orderNumbers = groupOrders.map((order) => order.order_number).filter(Boolean);
    const receiptCount = getHistoryGroupReceiptCount(group);
    const taskSummary = getHistoryGroupTaskSummary(group);
    const summaryBadges = getHistoryGroupSummaryBadges({
      group,
      primaryStatus,
      statusClass,
      hasAttachedLabel,
      hasReturns,
      hasActiveReturnCase,
      groupPhotos,
      receiptCount,
      taskSummary,
    });
    const groupApiSourceLabel = unique(group.lines.map(getEbayHistoryApiSourceLabel).filter(Boolean))[0] || "";
    const groupFinancials = getHistoryFinancialTotals(group.lines);
    const completedByText = groupApiSourceLabel && !workers.length
      ? `Source: ${groupApiSourceLabel}`
      : `Completed by: ${workers.join(", ") || "Unknown"}`;
    const detailHtml = isExpanded ? `
      <div class="history-order-detail">
        ${renderGroupLabelControl(group, groupOrders)}
        ${renderGroupReturnControl(group)}
        ${renderHistoryOrderTaskStrip(group)}
        ${groupPhotos.length ? `
          <div class="history-evidence-strip">
            <div>
              <span class="eyebrow">Evidence</span>
              <strong>${groupPhotos.length} photo${groupPhotos.length === 1 ? "" : "s"} attached</strong>
            </div>
            <div class="event-photo-grid compact" data-group-evidence-index="${groupIndex}"></div>
          </div>
        ` : ""}
        <div class="history-lines">
          ${group.lines.map((line) => {
            const lineIssue = getHistoryLineReturnIssue(line);
            const lineFinanceStatus = getFinanceStatusBadge(line);
            const lineFocused = historyFocusMatchesLine(line);
            const lineOrderNumber = String(getOrderFromLine(line).order_number || line.order_number || "").trim();
            return `
            <div
              class="history-line-row ${lineIssue ? "has-return-issue" : ""} ${lineIssue?.targeted ? "is-target-return-line" : ""} ${lineFocused ? "is-history-focus" : ""}"
              data-history-line-id="${escapeHtml(line.id || "")}"
              data-history-line-focus="${lineFocused ? "true" : "false"}"
            >
              <div>
                <div class="history-line-order-number${lineOrderNumber ? "" : " is-missing"}">
                  <span>Order number</span>
                  <strong>${escapeHtml(lineOrderNumber || "Not available")}</strong>
                  ${lineOrderNumber ? `<a class="history-direct-order-link" href="${escapeHtml(buildEbayOrderDetailsUrl(lineOrderNumber))}" target="_blank" rel="noopener noreferrer">Open eBay order ↗</a>` : ""}
                  ${line.line_status === "fulfilled" ? `<a class="secondary-btn history-service-link" href="repairs.html?line=${encodeURIComponent(line.id)}" target="_blank" rel="noopener">Return to store for repair or exchange</a>` : ""}
                </div>
                <div class="history-line-title-row">
                  <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
                  <b title="Original line amount before refunds and deductions">Original ${escapeHtml(formatMoney(getLineGross(line)))}</b>
                </div>
                <small>${escapeHtml(line.item_number || "No item #")} - Qty ${Number(line.fulfilled_quantity || line.quantity || 1).toLocaleString()} - ${escapeHtml(getDisplayHistoryNote(line.notes) || "No notes")}</small>
                <div class="history-worker-row">
                  <span>${escapeHtml(getLineStatusLabel(line))}</span>
                  <span>${escapeHtml(isEbayApiHistoryLine(line) ? getEbayHistoryApiSourceLabel(line) : line.fulfilled_by_email || "Unknown worker")}</span>
                  <span>${escapeHtml(getHistoryLineTimelineText(line))}</span>
                </div>
                ${getEbayHistoryApiSourceLabel(line) ? `<span class="history-api-source-pill is-line">${escapeHtml(getEbayHistoryApiSourceLabel(line))}</span>` : ""}
                ${renderFinanceBadgeMarkup(lineFinanceStatus, "history-line-finance-pill")}
                ${renderHistoryLineReturnIssue(line)}
                ${renderHistoryLineTaskStrip(line)}
                ${renderHistoryLineVideoReceiptPhotos(line, group.events)}
                ${renderHistoryLineNoteEvents(line, group.events)}
              </div>
              <div class="history-line-actions">
                ${line.line_status === "fulfilled" ? `<button type="button" class="secondary-btn" data-xs-add="${escapeHtml(line.id)}">Add more items</button>` : ""}
                <span class="xs-history-links" data-xs-for="${escapeHtml(line.id)}"></span>
                <button type="button" class="secondary-btn" data-cf-kind="manual_return" data-cf-context="${escapeHtml(JSON.stringify({channel:'ebay',buyer:getOrderFromLine(line).buyer_username || '',lineId:line.id}))}">Add manual return</button>
                <a class="secondary-btn" href="customer-followups.html?lineId=${encodeURIComponent(line.id)}">Follow-ups for this item</a>
                ${!isEbayApiHistoryLine(line) ? `<button type="button" class="certificate-trigger" data-certificate-line="${escapeHtml(line.id)}" data-certificate-title="${escapeHtml((getOrderFromLine(line).order_number || '') + ' · ' + (line.item_title || 'Order item'))}">CGL certificate</button>` : ""}
                <span class="history-status ${getLineStatusClass(line)}">${escapeHtml(getLineStatusLabel(line))}</span>
                ${canRevertOrders() ? `<button type="button" class="secondary-btn revert-line-btn" data-revert-line="${escapeHtml(line.id)}">Revert Line</button>` : ""}
              </div>
            </div>
          `;
          }).join("")}
        </div>
        ${auditEvents.length ? `
          <details class="history-audit-details">
            <summary>${canRevertOrders() ? "Audit trail" : "Packing proof"} for this group</summary>
            <div class="history-audit-timeline">
              ${auditEvents.map((event) => `
                <article>
                  <strong>${escapeHtml(getEventLabel(event))}</strong>
                  <span>${escapeHtml(formatDateTime(event.created_at))} - ${escapeHtml(event.signed_by_email || "Unknown user")}</span>
                  <p>${escapeHtml(getDisplayHistoryNote(event.notes) || "No note recorded.")}</p>
                </article>
              `).join("")}
            </div>
          </details>
        ` : ""}
      </div>
    ` : "";

    const card = document.createElement("article");
    card.className = `history-order-card ${isExpanded ? "is-expanded" : "is-collapsed"} ${hasHistoryFocus ? "is-history-focus" : ""}`;
    card.dataset.historyGroupKey = groupKey;
    card.dataset.historyGroupFocus = hasHistoryFocus ? "true" : "false";
    card.innerHTML = `
      <div class="history-order-summary" data-history-group-summary>
        <div class="history-order-identity">
          ${renderHistoryShipmentSummary(group)}
          <div class="history-order-title-row">
            <button
              type="button"
              class="buyer-insight-link history-buyer-insight-link"
              data-buyer-insights="${escapeHtml(group.buyer)}"
              data-buyer-context="order-history"
              data-current-order-total="${escapeHtml(group.gross)}"
              data-current-order-count="${escapeHtml(groupOrders.length || 1)}"
              data-current-line-count="${escapeHtml(group.lines.length)}"
              data-current-order-numbers="${escapeHtml(orderNumbers.join(","))}"
              data-current-items="${buyerInsightCurrentItemsAttribute(group.lines)}"
            >${escapeHtml(group.buyer)}</button>
            <a class="buyer-purchase-report-link" href="ebay-buyer-report.html?buyer=${encodeURIComponent(group.buyer)}&scope=all" target="_blank" rel="noopener" title="Customer report with all saved purchases">Full history report</a>
            <a class="buyer-purchase-report-link" href="ebay-buyer-report.html?buyer=${encodeURIComponent(group.buyer)}&scope=pending" target="_blank" rel="noopener" title="Customer report with pending item lines and shipping deadlines">Pending items report</a>
            <span class="history-order-count-pill">${groupOrders.length || 1} order${(groupOrders.length || 1) === 1 ? "" : "s"} - ${group.lines.length} line${group.lines.length === 1 ? "" : "s"} - Qty ${groupQty.toLocaleString()}</span>
          </div>
          <div class="history-order-summary-facts">
            ${customerText ? `<span>Customer ${escapeHtml(customerText)}</span>` : ""}
            <span>${escapeHtml(getHistoryGroupTimelineText(group))}</span>
            ${orderNumbers.length ? `<span>Order ${escapeHtml(orderNumbers.slice(0, 2).join(", "))}${orderNumbers.length > 2 ? ` +${orderNumbers.length - 2}` : ""}</span>` : ""}
            <span>${escapeHtml(completedByText)}</span>
            ${groupApiSourceLabel ? `<span>${escapeHtml(groupApiSourceLabel)}</span>` : ""}
          </div>
        </div>
        <div class="history-order-summary-actions">
          <div class="history-money-row">
            <span title="${escapeHtml(historyFinancialCoverage(groupFinancials, "sales"))}">Net items ${escapeHtml(historyFinancialValue(groupFinancials, "sales"))}</span>
            <span title="${escapeHtml(historyFinancialCoverage(groupFinancials, "earnings"))}">Order earnings ${escapeHtml(historyFinancialValue(groupFinancials, "earnings"))}</span>
            ${groupFinancials.salesKnown < groupFinancials.orders || groupFinancials.earningsKnown < groupFinancials.orders ? '<small>Partial totals · financial verification needed</small>' : ""}
          </div>
          <div class="history-order-badge-row">${summaryBadges}</div>
          <div class="history-order-summary-buttons">
            <button type="button" class="secondary-btn history-task-btn" data-history-order-task="${escapeHtml(groupKey)}">Add Task</button>
            <button type="button" class="secondary-btn history-extra-photo-btn" data-history-extra-photo="${escapeHtml(groupKey)}">Add Evidence</button>
            ${canRevertOrders() ? `<button type="button" class="secondary-btn revert-order-btn" data-revert-lines="${escapeHtml(lineIds.join(","))}">Revert Order</button>` : ""}
            <button type="button" class="secondary-btn history-group-toggle" data-history-group-toggle="${escapeHtml(groupKey)}" aria-expanded="${isExpanded ? "true" : "false"}">${isExpanded ? "Close" : "Open"}</button>
          </div>
        </div>
      </div>
      ${detailHtml}
    `;

    const toggleGroup = () => {
      if (state.expandedHistoryGroupIds.has(groupKey)) {
        state.expandedHistoryGroupIds.delete(groupKey);
      } else {
        state.expandedHistoryGroupIds.add(groupKey);
      }
      renderHistoryList(groups);
      requestAnimationFrame(() => {
        const nextCard = [...list.querySelectorAll("[data-history-group-key]")]
          .find((node) => node.dataset.historyGroupKey === groupKey);
        nextCard?.scrollIntoView({ block: "nearest" });
      });
    };
    card.querySelector("[data-history-group-toggle]")?.addEventListener("click", toggleGroup);
    card.querySelector("[data-history-group-summary]")?.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input, select, textarea, summary, details")) return;
      toggleGroup();
    });
    card.querySelector("[data-revert-lines]")?.addEventListener("click", (event) => {
      const ids = event.currentTarget.dataset.revertLines.split(",").filter(Boolean);
      openRevertModal(ids);
    });
    card.querySelectorAll("[data-history-order-task]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openHistoryOrderTaskModal(group, groupKey);
      });
    });
    card.querySelector("[data-history-extra-photo]")?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openHistoryExtraPhotoModal(group, groupKey);
    });
    card.querySelectorAll("[data-history-label-group]").forEach((button) => {
      button.addEventListener("click", () => handleHistoryLabelButtonClick(button.dataset.historyLabelGroup));
    });
    card.querySelectorAll("[data-history-label-extra-group]").forEach((button) => {
      button.addEventListener("click", () => handleHistoryExtraLabelButtonClick(button.dataset.historyLabelExtraGroup));
    });
    card.querySelectorAll("[data-history-label-open-group]").forEach((button) => {
      button.addEventListener("click", () => handleOpenHistoryLabelButtonClick(button.dataset.historyLabelOpenGroup));
    });
    card.querySelectorAll("[data-history-extra-label-open]").forEach((button) => {
      button.addEventListener("click", () => handleOpenHistoryExtraLabelButtonClick(button.dataset.historyExtraLabelOpen));
    });
    card.querySelectorAll("[data-return-lines]").forEach((button) => {
      button.addEventListener("click", () => openReturnIntakeModal(button.dataset.returnLines.split(",").filter(Boolean)));
    });
    card.querySelectorAll("[data-revert-line]").forEach((button) => {
      button.addEventListener("click", () => openRevertModal([button.dataset.revertLine].filter(Boolean)));
    });
    card.querySelectorAll("[data-delete-history-video-receipt]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        deleteHistoryVideoReceiptCapture(button);
      });
    });
    bindReturnVideoReceiptLinks(card);
    list.appendChild(card);
  });
  requestHistoryFocusScroll();
  void window.OGExtraShipments?.historyLinks();
  hydrateHistoryGroupEvidencePhotos(groups).catch((error) => {
    console.warn("Could not load grouped evidence photos:", error);
  });
  hydrateHistoryVideoReceiptThumbnails().catch((error) => {
    console.warn("Could not load video receipt screenshots:", error);
  });
}

async function hydrateHistoryGroupEvidencePhotos(groups) {
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const container = document.querySelector(`[data-group-evidence-index="${groupIndex}"]`);
    if (!container) continue;
    const photos = getHistoryGroupEvidencePhotos(groups[groupIndex]);
    if (!photos.length) continue;

    container.innerHTML = photos.map(renderHistoryEvidencePhoto).join("");
  }
}

let historyReceiptPhotoObserver = null;
let historyReceiptPhotoQueue = [];
let historyReceiptPhotosLoading = 0;
const historyReceiptPhotoPending = new WeakSet();

function drainHistoryReceiptPhotoQueue() {
  while (historyReceiptPhotosLoading < 4 && historyReceiptPhotoQueue.length) {
    const button = historyReceiptPhotoQueue.shift();
    if (!button.isConnected || !button.getClientRects().length || button.dataset.loaded === "true"
      || historyReceiptPhotoPending.has(button)) continue;
    historyReceiptPhotosLoading += 1;
    historyReceiptPhotoPending.add(button);
    loadHistoryVideoReceiptThumbnail(button)
      .catch((error) => console.warn("Could not load history receipt photo:", error))
      .finally(() => {
        historyReceiptPhotosLoading -= 1;
        historyReceiptPhotoPending.delete(button);
        drainHistoryReceiptPhotoQueue();
      });
  }
}

async function hydrateHistoryVideoReceiptThumbnails() {
  historyReceiptPhotoObserver?.disconnect();
  historyReceiptPhotoQueue = [];
  const buttons = [...document.querySelectorAll("[data-history-video-receipt-photo], [data-history-evidence-photo]")]
    .filter((button) => button.dataset.loaded !== "true" && !historyReceiptPhotoPending.has(button));
  const enqueue = (button) => {
    if (!historyReceiptPhotoQueue.includes(button)) historyReceiptPhotoQueue.push(button);
    drainHistoryReceiptPhotoQueue();
  };
  buttons.forEach((button) => {
    if (button.dataset.bound === "true") return;
    button.dataset.bound = "true";
    button.addEventListener("click", () => {
      if (button.dataset.loaded !== "true") {
        enqueue(button);
        return;
      }
      openEvidencePhotoViewer(button.dataset.evidencePhotoUrl, button.dataset.label,
        button.dataset.meta, button.dataset.evidenceMediaType || "image");
    });
  });
  if (typeof IntersectionObserver === "undefined") {
    buttons.forEach(enqueue);
    return;
  }
  historyReceiptPhotoObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(({ target, isIntersecting }) => {
      if (!isIntersecting) return;
      observer.unobserve(target);
      enqueue(target);
    });
  }, { rootMargin: "200px" });
  buttons.forEach((button) => {
    historyReceiptPhotoObserver.observe(button);
    // Keyboard users can reach a photo before the observer runs.
    if (button.dataset.focusBound !== "true") {
      button.dataset.focusBound = "true";
      button.addEventListener("focus", () => enqueue(button));
    }
  });
}

async function loadHistoryVideoReceiptThumbnail(button) {
  const bucket = button.dataset.bucket || "";
  const path = button.dataset.path || "";
  if (!bucket || !path) return;

  const host = button.querySelector("[data-history-video-receipt-image]");
  if (!host) return;
  host.textContent = "Loading…";
  button.setAttribute("aria-busy", "true");
  const mediaType = button.dataset.evidenceMediaType || "image";
  const photo = { bucket, path, media_type: mediaType,
    thumbnail_bucket: button.dataset.thumbnailBucket, thumbnail_path: button.dataset.thumbnailPath };
  try {
    const [thumbUrl, fullUrl] = await Promise.all([
      signEventEvidencePhoto(photo),
      signEventEvidencePhoto(photo, { thumbnail: false }),
    ]);
    let url = fullUrl || thumbUrl;
    if (!url) throw new Error("Photo link unavailable");
    if (mediaType === "image") {
      const candidates = [...new Set([thumbUrl, fullUrl].filter(Boolean))];
      let image;
      for (const candidate of candidates) {
        const attempt = new Image();
        attempt.alt = button.dataset.label || "Order evidence photo";
        try {
          await historyPhotoTimeout(new Promise((resolve, reject) => {
            attempt.onload = resolve;
            attempt.onerror = () => reject(new Error("Photo could not load"));
            attempt.src = candidate;
          }));
          image = attempt;
          // If the original is unavailable, the working thumbnail can still be opened.
          if (!fullUrl) url = candidate;
          break;
        } catch (_) {}
        finally { attempt.onload = null; attempt.onerror = null; }
      }
      if (!image) throw new Error("Photo could not load");
      if (!button.isConnected) return;
      host.replaceChildren(image);
    } else {
      host.innerHTML = mediaType === "pdf" ? '<span class="event-file-thumb">PDF</span>'
        : `<video src="${escapeHtml(url)}" muted playsinline preload="metadata"></video>`;
    }
    button.dataset.evidencePhotoUrl = url;
    button.dataset.loaded = "true";
    button.removeAttribute("title");
  } catch (_) {
    delete button.dataset.loaded;
    host.textContent = "Retry photo";
    button.title = "Photo could not load. Select to retry.";
  } finally {
    button.removeAttribute("aria-busy");
  }
}

async function deleteHistoryVideoReceiptCapture(button) {
  const eventId = button?.dataset?.eventId || "";
  const bucket = button?.dataset?.bucket || EXTRA_LABEL_EVIDENCE_BUCKET;
  const path = button?.dataset?.path || "";
  const label = button?.dataset?.label || "this video receipt capture";
  if (!eventId || !path) return;
  if (!window.confirm(`Delete ${label}? This removes the mistaken screenshot from OG and order history.`)) return;

  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Deleting...";
  try {
    const { data, error } = await supabase.rpc("delete_ebay_video_receipt_capture", {
      _event_id: eventId,
      _bucket: bucket,
      _path: path,
      _signed_by_email: state.user?.email || state.employee?.display_name || "",
    });
    if (error) throw error;
    if (!Number(data?.removed_count || 0)) {
      throw new Error("Supabase did not remove that capture. The stored path may not match the history photo.");
    }
    const { error: storageError } = await supabase.storage.from(bucket).remove([path]);
    if (storageError) {
      console.warn("History video receipt capture was removed from coordination, but storage cleanup failed:", storageError);
    }
    await loadOrderHistory();
    if (storageError) {
      alert(`Video receipt capture was removed from coordination, but storage cleanup needs admin review: ${storageError.message || "Storage API rejected deletion."}`);
    }
  } catch (error) {
    console.error("Could not delete history video receipt capture:", error);
    button.disabled = false;
    button.textContent = originalText;
    alert(error.message || "Could not delete that video receipt capture.");
  }
}

function getFilteredEvents({ category = "" } = {}) {
  const term = String($("history-search")?.value || "").trim();
  const worker = $("history-worker")?.value || "";
  const status = $("history-status")?.value || "all";
  const lineById = getLineByIdMap(state.lines);
  const events = [
    ...state.adminEvents.map((event) => ({ ...event, category: "admin" })),
    ...state.revertEvents.map((event) => ({ ...event, category: "revert", action: "reverted" })),
    ...state.labelEvents.map((event) => ({ ...event, category: "label" })),
    ...state.returnEvents.map((event) => ({ ...event, category: "return" })),
    ...state.relatedOrderTaskEvents.map((event) => ({ ...event, category: "task" })),
  ];

  return events.filter((event) => {
    // Grouping uses completion events only. Do not build search text for the
    // label and receipt trail until that trail is actually requested.
    if (category && event.category !== category) return false;
    if (status === "fulfilled" && event.action !== "fulfilled_no_inventory") return false;
    if (status === "cancelled" && event.action !== "cancelled") return false;
    if (status === "admin_closeout" && event.category !== "admin") return false;
    if (status === "reverted" && event.category !== "revert") return false;
    if (status === "returns" && event.category !== "return") return false;

    const eventLines = getEventLineIds(event).map((lineId) => lineById.get(lineId)).filter(Boolean);
    if (worker) {
      const completedByWorker = eventLines.some((line) => line.fulfilled_by_email === worker);
      if (!completedByWorker && event.signed_by_email !== worker) return false;
    }

    if (term) {
      const snapshots = Array.isArray(event.payload?.line_snapshots) ? event.payload.line_snapshots : [];
      const haystack = buildHistorySearchText([
        event.action,
        event.notes,
        event.signed_by_email,
        event.label_file_path,
        event.shipment_id,
        event.return_case_id,
        event.task_title,
        event.task_question,
        getLabelMetadataSearchText(event.label_metadata),
        getEventBuyerLabel(event, eventLines),
        ...eventLines.flatMap((line) => [
          line.searchText,
          line.order?.buyer_username,
          line.order?.buyer_name,
          line.order?.order_number,
          line.order?.sales_record_number,
          line.item_title,
          line.item_number,
          line.transaction_id,
          line.fulfilled_by_email,
        ]),
        ...snapshots.flatMap((snapshot) => [
          snapshot.buyer_username,
          snapshot.buyer_name,
          snapshot.order_number,
          snapshot.item_title,
          snapshot.item_number,
          snapshot.transaction_id,
        ]),
        ...(event.order_numbers || []),
        ...(event.order_ids || []),
        ...(event.order_line_ids || []),
        ...(event.return_item_ids || []),
        ...getEventEvidencePhotos(event).flatMap((photo) => [
          photo.label,
          photo.bucket,
          photo.path,
          photo.metadata?.videoReceiptUrl,
        ]),
      ]);
      if (!historySearchTextIncludes(haystack, term)) return false;
    }
    return true;
  });
}

function renderEventList() {
  const list = $("event-list");
  if (!list || !isProofTrailOpen()) return;
  const renderVersion = ++proofTrailRenderVersion;
  proofTrailPhotoObserver?.disconnect();

  const events = getFilteredEvents().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (!events.length) {
    list.innerHTML = `<div class="history-empty">No label, no-inventory, cancellation, or reversal events match this view.</div>`;
    return;
  }

  list.innerHTML = events.map((event, eventIndex) => {
    const label = event.category === "revert"
      ? "Order reverted"
      : event.category === "label"
        ? event.action === "cleared" ? "Shipping label removed" : event.source === "label-restore" ? "Shipping label restored" : event.action === "extra_label" ? "Extra shipping label added" : event.action === "replaced" ? "Shipping label replaced" : "Shipping label attached"
        : event.category === "return"
          ? getEventLabel(event)
          : event.category === "task"
          ? getEventLabel(event)
          : event.action === "fulfilled_no_inventory"
          ? "Packed without inventory removal"
          : isRefundCloseoutEvent(event)
          ? "Refund verified"
          : isAdminUser() ? "Canceled by admin" : "Canceled";
    const units = event.payload?.restored_units ? ` - restored ${Number(event.payload.restored_units).toLocaleString()} unit(s)` : "";
    const gps = getEventGpsLabel(event);
    const store = event.payload?.checkout_store_name || "";
    const evidenceCount = getEventEvidencePhotos(event).length;
    const eventStatusClass = event.category === "return"
      ? "is-returned"
      : event.category === "revert" || event.category === "label" || event.category === "task"
      ? "is-admin"
      : event.action === "cancelled" ? "is-cancelled" : "";
    const removal = event.category === "label" && event.action === "cleared" ? event.label_metadata : null;
    const eventDetail = getDisplayHistoryNote(event.notes) || event.task_question || event.label_metadata?.notes || event.label_file_path || event.payload?.disposition || "No note recorded.";
    return `
      <article class="event-card">
        <span class="history-status ${eventStatusClass}">${escapeHtml(label)}</span>
        <h3>${escapeHtml(removal ? removal.clearedByName || "Recorded in Deleted labels" : event.signed_by_email || "Unknown user")}</h3>
        <div class="event-meta">
          <span>${escapeHtml(formatDateTime(removal?.clearedAt || event.created_at))}</span>
          <span>${Number(event.order_line_ids?.length || event.payload?.reverted_lines || event.order_numbers?.length || 0).toLocaleString()} line(s)${escapeHtml(units)}</span>
          ${gps ? `<span>${escapeHtml(gps)}</span>` : ""}
          ${store ? `<span>${escapeHtml(store)}</span>` : ""}
          ${evidenceCount ? `<span>${evidenceCount} evidence file${evidenceCount === 1 ? "" : "s"}</span>` : ""}
        </div>
        <p>${escapeHtml(eventDetail)}</p>
        ${evidenceCount ? `<div class="event-photo-grid" data-event-evidence-index="${eventIndex}"></div>` : ""}
      </article>
    `;
  }).join("");
  observeEventEvidencePhotos(events, renderVersion);
}

function setHistoryOrderTaskError(message = "") {
  const el = $("history-order-task-error");
  if (el) el.textContent = message || "";
}

function setHistoryOrderTaskStatus(message = "", type = "info") {
  const el = $("history-order-task-status");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
  el.classList.toggle("hidden", !message);
}

function renderHistoryOrderTaskAssigneeSelect() {
  const select = $("history-order-task-assignee");
  if (!select) return;
  const currentValue = select.value || "";
  select.replaceChildren(new Option("Leave unassigned", ""));
  state.historyOrderTaskAssignees.forEach((employee) => {
    const label = `${employee.display_name || employee.email || "Team member"} - ${employee.role || "employee"}`;
    select.appendChild(new Option(label, employee.user_id || ""));
  });
  select.value = state.historyOrderTaskAssignees.some((employee) => employee.user_id === currentValue)
    ? currentValue
    : "";
}

async function loadHistoryOrderTaskAssignees() {
  if (state.historyOrderTaskAssignees.length) {
    renderHistoryOrderTaskAssigneeSelect();
    return state.historyOrderTaskAssignees;
  }

  try {
    const { data, error } = await supabase.rpc("list_ebay_order_task_assignees");
    if (error) throw error;
    state.historyOrderTaskAssignees = Array.isArray(data) ? data : [];
  } catch (rpcError) {
    console.warn("Could not load order history task assignees through RPC:", rpcError);
    try {
      const { data, error } = await supabase
        .from("employees")
        .select("id, user_id, display_name, email, role")
        .eq("active", true)
        .order("display_name", { ascending: true });
      if (error) throw error;
      state.historyOrderTaskAssignees = Array.isArray(data) ? data : [];
    } catch (fallbackError) {
      console.warn("Could not load employee assignee list:", fallbackError);
      state.historyOrderTaskAssignees = state.employee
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

  renderHistoryOrderTaskAssigneeSelect();
  return state.historyOrderTaskAssignees;
}

function renderHistoryOrderTaskOrderSelect(group = {}) {
  const select = $("history-order-task-order");
  const field = $("history-order-task-order-field");
  if (!select) return;
  const options = getHistoryOrderTaskOptionsForGroup(group);
  select.replaceChildren();
  options.forEach((option) => {
    const order = option.order || {};
    const label = [
      order.order_number || "Closed eBay order",
      order.buyer_username || "",
      formatMoney(option.gross),
      `${option.lines.length} line${option.lines.length === 1 ? "" : "s"}`,
    ].filter(Boolean).join(" - ");
    select.appendChild(new Option(label, option.id));
  });
  if (field) field.classList.toggle("hidden", true);
  if (options[0]) select.value = options[0].id;
  if ($("history-order-task-scope")) $("history-order-task-scope").value = "group";
  renderHistoryOrderTaskLineSelect(options[0] || null);
  renderHistoryOrderTaskContext();
}

async function openHistoryOrderTaskModal(group = {}, groupKey = "") {
  const options = getHistoryOrderTaskOptionsForGroup(group);
  if (!options.length) {
    console.warn("Could not open closed-order task modal because this history group has no order id.", group);
    return;
  }

  state.activeHistoryOrderTaskGroup = group;
  state.activeHistoryOrderTaskGroupKey = groupKey;
  setHistoryOrderTaskError("");
  setHistoryOrderTaskStatus("Create a task tied to this closed order. The task will keep the order history source in the audit trail.", "info");
  document.querySelector('[name="history-task-request-kind"][value="work"]').checked = true;
  $("history-order-task-note").value = "";
  $("history-order-task-priority").value = "normal";
  $("history-order-task-due-at").value = "";
  const photoInput = $("history-order-task-photo-file");
  if (photoInput) photoInput.value = "";
  cleanupHistoryOrderTaskPhotoPreviews();
  renderHistoryOrderTaskOrderSelect(group);
  renderHistoryOrderTaskPhotoList();

  await loadHistoryOrderTaskAssignees();
  const assignee = $("history-order-task-assignee");
  if (assignee) {
    const currentUserAssignee = state.historyOrderTaskAssignees.find((employee) => employee.user_id === state.user?.id);
    const defaultAdmin = state.historyOrderTaskAssignees.find((employee) => String(employee.role || "").toLowerCase() === "admin");
    assignee.value = isAdminUser()
      ? currentUserAssignee?.user_id || ""
      : defaultAdmin?.user_id || currentUserAssignee?.user_id || "";
  }

  openModal("history-order-task-modal");
  setTimeout(() => $("history-order-task-note")?.focus(), 80);
}

function closeHistoryOrderTaskModal() {
  state.activeHistoryOrderTaskGroup = null;
  state.activeHistoryOrderTaskGroupKey = "";
  setHistoryOrderTaskError("");
  setHistoryOrderTaskStatus("");
  cleanupHistoryOrderTaskPhotoPreviews();
  closeModal("history-order-task-modal");
}

async function submitHistoryOrderTask() {
  const selection = getHistoryOrderTaskSelection();
  const option = selection.option;
  if (!option?.id) return setHistoryOrderTaskError("Choose a closed order for this task.");

  const note = String($("history-order-task-note")?.value || "").trim();
  if (!note) {
    setHistoryOrderTaskError("Write what needs to be done before creating this task.");
    $("history-order-task-note")?.focus();
    return;
  }

  if (!$("history-order-task-assignee").value) return setHistoryOrderTaskError("Choose who needs to take the next step.");
  const button = $("create-history-order-task");
  const originalText = button?.textContent || "Create Task";
  button?.toggleAttribute("disabled", true);
  if (button) button.textContent = "Creating...";
  setHistoryOrderTaskError("");
  setHistoryOrderTaskStatus("Saving closed-order task...", "info");

  try {
    const dueAt = localDateTimeToIso($("history-order-task-due-at")?.value || "");
    const scopedLines = selection.lines;
    const lineIds = scopedLines.map((line) => line.id).filter(Boolean);
    if (!lineIds.length) {
      setHistoryOrderTaskError("Choose at least one item line for this task.");
      return;
    }
    const files = getHistoryOrderTaskPhotoFiles();
    const linkedEvidencePhotos = getHistoryOrderTaskLinkedEvidenceAttachments(selection);
    let uploadedTaskPhotos = [];
    if (files.length) {
      setHistoryOrderTaskStatus("Uploading task evidence...", "info");
      uploadedTaskPhotos = await uploadHistoryOrderTaskPhotos(files, option, scopedLines);
    }
    const taskPhotos = uniqueHistoryTaskAttachments([...linkedEvidencePhotos, ...uploadedTaskPhotos]);
    setHistoryOrderTaskStatus("Saving closed-order task...", "info");
    const { error } = await supabase.rpc("create_task_request", { _source: "history", _request_kind: document.querySelector('[name="history-task-request-kind"]:checked')?.value || "work", _details: {
      _order_id: option.id,
      _order_line_ids: lineIds,
      _assigned_to_user_id: $("history-order-task-assignee")?.value || null,
      _priority: $("history-order-task-priority")?.value || "normal",
      _question: note,
      _due_at: dueAt,
      _photo_attachments: taskPhotos,
      _signed_by_email: state.user?.email || state.employee?.display_name || "",
      _task_scope: selection.scope,
      _group_order_ids: selection.orderIds,
      _group_order_numbers: selection.orderNumbers,
    }});
    if (error) throw error;

    const groupKey = state.activeHistoryOrderTaskGroupKey;
    if (groupKey) state.expandedHistoryGroupIds.add(groupKey);
    setHistoryOrderTaskStatus("Task created.", "success");
    closeHistoryOrderTaskModal();
    await loadOrderHistory();
  } catch (error) {
    console.error("Could not create closed-order task:", error);
    setHistoryOrderTaskError(error?.message || "Could not create this task.");
    setHistoryOrderTaskStatus("", "info");
  } finally {
    button?.toggleAttribute("disabled", false);
    if (button) button.textContent = originalText;
  }
}

function setHistoryExtraPhotoError(message = "") {
  const el = $("history-extra-photo-error");
  if (el) el.textContent = message || "";
}

function setHistoryExtraPhotoStatus(message = "", type = "info") {
  const el = $("history-extra-photo-status");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
  el.classList.toggle("hidden", !message);
}

function cleanupHistoryExtraPhotoPreviews() {
  (state.historyExtraPhotoPreviewUrls || []).forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch (_) {}
  });
  state.historyExtraPhotoPreviewUrls = [];
}

function clearHistoryExtraEvidencePastedFiles() {
  state.historyExtraEvidencePastedFiles = [];
}

function getHistoryEvidenceTypeLabel(mediaType = "image") {
  if (mediaType === "video") return "video";
  if (mediaType === "pdf") return "PDF";
  return "photo";
}

function getHistoryExtraEvidenceTrackingNumber() {
  return String($("history-extra-photo-tracking")?.value || "").trim();
}

function getHistoryExtraEvidenceProvider() {
  return String($("history-extra-photo-provider")?.value || "").trim();
}

function getHistoryExtraPhotoFiles() {
  const selectedFiles = [...($("history-extra-photo-file")?.files || [])];
  const pastedFiles = Array.isArray(state.historyExtraEvidencePastedFiles)
    ? state.historyExtraEvidencePastedFiles
    : [];
  const bySignature = new Map();
  [...selectedFiles, ...pastedFiles]
    .filter((file) => file && file.size > 0 && isAcceptedHistoryEvidenceFile(file))
    .forEach((file) => {
      const signature = [
        file.name || "",
        file.type || "",
        file.size || 0,
        file.lastModified || 0,
      ].join(":");
      if (!bySignature.has(signature)) bySignature.set(signature, file);
    });
  return [...bySignature.values()];
}

function getHistoryExtraEvidenceFilesFromClipboard(event = {}) {
  const clipboardData = event.clipboardData || window.clipboardData;
  if (!clipboardData) return [];
  const files = [
    ...([...clipboardData.files || []]),
    ...([...clipboardData.items || []]
      .map((item) => (item.kind === "file" ? item.getAsFile() : null))),
  ];
  return files.filter((file) => file && file.size > 0 && isAcceptedHistoryEvidenceFile(file));
}

function handleHistoryExtraEvidencePaste(event) {
  if (!isModalOpen("history-extra-photo-modal")) return;
  const files = getHistoryExtraEvidenceFilesFromClipboard(event);
  if (!files.length) return;
  event.preventDefault();
  state.historyExtraEvidencePastedFiles = [
    ...(state.historyExtraEvidencePastedFiles || []),
    ...files,
  ];
  setHistoryExtraPhotoError("");
  setHistoryExtraPhotoStatus(`${files.length} pasted evidence file${files.length === 1 ? "" : "s"} added.`, "success");
  renderHistoryExtraPhotoFileList();
}

function updateHistoryExtraEvidenceSaveState() {
  const saveButton = $("save-history-extra-photo");
  if (!saveButton) return;
  saveButton.disabled = !(getHistoryExtraPhotoFiles().length || getHistoryExtraEvidenceTrackingNumber());
}

function getSelectedHistoryExtraPhotoOption() {
  const group = state.activeHistoryExtraPhotoGroup;
  const orderId = $("history-extra-photo-order")?.value || "";
  const options = getHistoryOrderTaskOptionsForGroup(group);
  return options.find((option) => option.id === orderId) || options[0] || null;
}

function renderHistoryExtraPhotoOrderSelect(group = {}) {
  const select = $("history-extra-photo-order");
  const field = $("history-extra-photo-order-field");
  if (!select) return;
  const options = getHistoryOrderTaskOptionsForGroup(group);
  select.replaceChildren();
  options.forEach((option) => {
    const order = option.order || {};
    const label = [
      order.order_number || "Closed eBay order",
      order.buyer_username || "",
      order.buyer_name || "",
      formatMoney(option.gross),
      `${option.lines.length} line${option.lines.length === 1 ? "" : "s"}`,
    ].filter(Boolean).join(" - ");
    select.appendChild(new Option(label, option.id));
  });
  if (field) field.classList.toggle("hidden", options.length <= 1);
  if (options[0]) select.value = options[0].id;
  renderHistoryExtraPhotoContext();
}

function renderHistoryExtraPhotoContext() {
  const context = $("history-extra-photo-context");
  if (!context) return;
  const option = getSelectedHistoryExtraPhotoOption();
  if (!option) {
    context.innerHTML = `<div class="history-order-task-empty">No closed order was found for this group.</div>`;
    return;
  }
  const order = option.order || {};
  const existingPhotoCount = getHistoryExtraOrderProofPhotos({
    lines: option.lines,
    events: getHistoryTaskEventsForLineIds(option.lines.map((line) => line.id).filter(Boolean)),
  }).length;
  context.innerHTML = `
    <div class="history-order-task-context-card">
      <span class="eyebrow">Closed Order</span>
      <strong>${escapeHtml(order.order_number || "eBay order")} - ${escapeHtml(order.buyer_username || "unknown buyer")}</strong>
      <span>${escapeHtml(order.buyer_name || "No customer name")} - ${option.lines.length} line${option.lines.length === 1 ? "" : "s"} - ${escapeHtml(formatMoney(option.gross))}</span>
      ${order.ship_by_date ? `<span>Ship by ${escapeHtml(formatDateTime(order.ship_by_date))}</span>` : ""}
    </div>
    <div class="history-order-task-context-card ${existingPhotoCount ? "is-active" : ""}">
      <span class="eyebrow">Post-close evidence</span>
      <strong>${existingPhotoCount ? `${existingPhotoCount} evidence file${existingPhotoCount === 1 ? "" : "s"}` : "No extra evidence yet"}</strong>
      <span>This saves evidence and tracking only. It does not reopen or change the closed order.</span>
    </div>
  `;
}

function renderHistoryExtraPhotoFileList() {
  cleanupHistoryExtraPhotoPreviews();
  const list = $("history-extra-photo-list");
  const files = getHistoryExtraPhotoFiles();
  const trackingNumber = getHistoryExtraEvidenceTrackingNumber();
  updateHistoryExtraEvidenceSaveState();
  if (!list) return;
  if (!files.length) {
    list.innerHTML = trackingNumber
      ? `<div class="history-extra-photo-empty">Tracking ${escapeHtml(trackingNumber)} will be saved to this closed order.</div>`
      : `<div class="history-extra-photo-empty">No evidence file selected yet.</div>`;
    return;
  }
  list.innerHTML = files.map((file, index) => {
    const previewUrl = URL.createObjectURL(file);
    const mediaType = getHistoryEvidenceMediaType(file);
    state.historyExtraPhotoPreviewUrls.push(previewUrl);
    return `
      <article class="history-extra-photo-card">
        ${mediaType === "video"
          ? `<video src="${escapeHtml(previewUrl)}" controls playsinline preload="metadata"></video>`
          : mediaType === "pdf"
            ? `<span class="event-file-thumb history-extra-file-thumb" aria-hidden="true">PDF</span>`
            : `<img src="${escapeHtml(previewUrl)}" alt="${escapeHtml(file.name || `Selected photo ${index + 1}`)}" />`}
        <div>
          <strong>${escapeHtml(file.name || `${getHistoryEvidenceTypeLabel(mediaType)} ${index + 1}`)}</strong>
          <span>${escapeHtml(file.type || "image")} ${formatFileSize(file.size) ? `- ${escapeHtml(formatFileSize(file.size))}` : ""}</span>
        </div>
      </article>
    `;
  }).join("");
}

async function uploadHistoryExtraOrderProofPhotos(files, option = {}, reason = "", extras = {}) {
  const order = option.order || {};
  const orderNumber = normalizeEbayOrderNumber(order.order_number) || "closed-order";
  const cleanOrder = safeStorageSegment(orderNumber, "closed-order");
  const cleanRun = safeStorageSegment(window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Date.now()), "upload");
  const trackingNumber = String(extras.trackingNumber || "").trim();
  const labelProvider = String(extras.labelProvider || "").trim();
  const uploaded = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const mediaType = getHistoryEvidenceMediaType(file);
    const extension = getHistoryEvidenceFileExtension(file.name)
      || (mediaType === "video" ? "mp4" : mediaType === "pdf" ? "pdf" : "jpg");
    const path = [
      "order-history-evidence",
      cleanOrder,
      `${Date.now()}-${cleanRun}-${index + 1}.${extension}`,
    ].join("/");
    const { error } = await supabase.storage
      .from(EXTRA_LABEL_EVIDENCE_BUCKET)
      .upload(path, file, {
        contentType: file.type || (mediaType === "video" ? "video/mp4" : mediaType === "pdf" ? "application/pdf" : "image/jpeg"),
        upsert: false,
      });
    if (error) throw new Error(error.message || "Could not upload the order history evidence.");
    uploaded.push({
      bucket: EXTRA_LABEL_EVIDENCE_BUCKET,
      path,
      label: `Closed-order ${getHistoryEvidenceTypeLabel(mediaType)} evidence ${index + 1}`,
      original_name: file.name || "",
      mime_type: file.type || (mediaType === "video" ? "video/mp4" : mediaType === "pdf" ? "application/pdf" : "image/jpeg"),
      media_type: mediaType,
      size_bytes: file.size || 0,
      uploaded_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      signed_by_email: state.user?.email || state.employee?.display_name || "",
      order_number: orderNumber,
      item_numbers: option.lines.map((line) => line.item_number).filter(Boolean),
      metadata: {
        source: "order_history_media_evidence",
        proof_type: reason || "extra_order_proof",
        evidenceType: reason || "extra_order_proof",
        trackingNumber: trackingNumber || "",
        labelProvider: labelProvider || "",
        orderNumber,
        buyerUsername: order.buyer_username || "",
        buyerName: order.buyer_name || "",
      },
    });
  }

  return uploaded;
}

function openHistoryExtraPhotoModal(group = {}, groupKey = "") {
  const options = getHistoryOrderTaskOptionsForGroup(group);
  if (!options.length) {
    console.warn("Could not open extra photo modal because this history group has no order id.", group);
    return;
  }

  state.activeHistoryExtraPhotoGroup = group;
  state.activeHistoryExtraPhotoGroupKey = groupKey;
  cleanupHistoryExtraPhotoPreviews();
  clearHistoryExtraEvidencePastedFiles();
  setHistoryExtraPhotoError("");
  setHistoryExtraPhotoStatus("Add post-close evidence to this order history record. This is audited and will not reopen the order.", "info");
  if ($("history-extra-photo-note")) $("history-extra-photo-note").value = "";
  if ($("history-extra-photo-reason")) $("history-extra-photo-reason").value = "item_photo";
  if ($("history-extra-photo-tracking")) $("history-extra-photo-tracking").value = "";
  if ($("history-extra-photo-provider")) $("history-extra-photo-provider").value = "";
  const fileInput = $("history-extra-photo-file");
  if (fileInput) fileInput.value = "";
  renderHistoryExtraPhotoOrderSelect(group);
  renderHistoryExtraPhotoFileList();
  openModal("history-extra-photo-modal");
  setTimeout(() => $("history-extra-photo-file")?.focus(), 80);
}

function closeHistoryExtraPhotoModal() {
  state.activeHistoryExtraPhotoGroup = null;
  state.activeHistoryExtraPhotoGroupKey = "";
  setHistoryExtraPhotoError("");
  setHistoryExtraPhotoStatus("");
  cleanupHistoryExtraPhotoPreviews();
  clearHistoryExtraEvidencePastedFiles();
  closeModal("history-extra-photo-modal");
}

async function submitHistoryExtraPhoto() {
  const option = getSelectedHistoryExtraPhotoOption();
  if (!option?.id) return setHistoryExtraPhotoError("Choose a closed order for this evidence.");

  const files = getHistoryExtraPhotoFiles();
  const trackingNumber = getHistoryExtraEvidenceTrackingNumber();
  const labelProvider = getHistoryExtraEvidenceProvider();
  if (!files.length && !trackingNumber) {
    setHistoryExtraPhotoError("Add at least one evidence file or tracking number first.");
    ($("history-extra-photo-file") || $("history-extra-photo-tracking"))?.focus();
    return;
  }

  const reason = $("history-extra-photo-reason")?.value || "item_photo";
  const note = String($("history-extra-photo-note")?.value || "").trim();
  const button = $("save-history-extra-photo");
  const originalText = button?.textContent || "Save Evidence";
  button?.toggleAttribute("disabled", true);
  if (button) button.textContent = "Saving...";
  setHistoryExtraPhotoError("");
  setHistoryExtraPhotoStatus(files.length ? "Uploading evidence..." : "Recording tracking details...", "info");

  try {
    const evidencePhotos = await uploadHistoryExtraOrderProofPhotos(files, option, reason, {
      trackingNumber,
      labelProvider,
    });
    setHistoryExtraPhotoStatus("Recording order-history audit event...", "info");
    const { error } = await supabase.rpc("add_ebay_order_history_media_evidence", {
      _order_id: option.id,
      _order_line_ids: option.lines.map((line) => line.id).filter(Boolean),
      _attachments: evidencePhotos,
      _note: note || null,
      _evidence_type: reason,
      _signed_by_email: state.user?.email || state.employee?.display_name || "",
      _tracking_number: trackingNumber || null,
      _label_provider: labelProvider || null,
    });
    if (error) throw error;

    const groupKey = state.activeHistoryExtraPhotoGroupKey;
    if (groupKey) state.expandedHistoryGroupIds.add(groupKey);
    setHistoryExtraPhotoStatus("Evidence saved.", "success");
    closeHistoryExtraPhotoModal();
    await loadOrderHistory();
  } catch (error) {
    console.error("Could not save order history evidence:", error);
    setHistoryExtraPhotoError(error?.message || "Could not save this evidence.");
    setHistoryExtraPhotoStatus("", "info");
  } finally {
    button?.toggleAttribute("disabled", false);
    if (button) button.textContent = originalText;
  }
}

function openModal(id) {
  $(id)?.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeModal(id) {
  $(id)?.classList.add("hidden");
  document.body.classList.remove("modal-open");
}

function openRevertModal(lineIds) {
  if (state.busy || !canRevertOrders()) return;
  state.selectedRevertLineIds = [...new Set(lineIds)];
  const lines = state.lines.filter((line) => lineIds.includes(line.id));
  const list = $("revert-order-list");
  if (list) {
    list.innerHTML = lines.map((line) => `
      <article>
        <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
        <span>${escapeHtml(line.order?.order_number || "No order")} - ${escapeHtml(getLineStatusLabel(line))} - Qty ${Number(line.fulfilled_quantity || line.quantity || 1).toLocaleString()}</span>
      </article>
    `).join("");
  }
  $("revert-note").value = "";
  $("revert-password").value = "";
  $("revert-error").textContent = "";
  openModal("revert-order-modal");
  setTimeout(() => $("revert-note")?.focus(), 80);
}

function closeRevertModal() {
  if (state.busy) return;
  state.selectedRevertLineIds = [];
  $("revert-password").value = "";
  closeModal("revert-order-modal");
}

async function verifyAdminPassword(password) {
  if (!state.user?.email || !password) return false;
  const { error } = await supabase.auth.signInWithPassword({
    email: state.user.email,
    password,
  });
  return !error;
}

async function confirmRevert() {
  if (state.busy || !canRevertOrders()) return;
  const note = String($("revert-note")?.value || "").trim();
  const password = String($("revert-password")?.value || "");
  const errorEl = $("revert-error");

  if (!state.selectedRevertLineIds.length) {
    if (errorEl) errorEl.textContent = "No order lines were selected.";
    return;
  }
  if (note.length < 3 || note.length > 2000) {
    if (errorEl) errorEl.textContent = "A reversal note is required (3 to 2000 characters).";
    $("revert-note")?.focus();
    return;
  }
  if (!password) {
    if (errorEl) errorEl.textContent = "Your password is required.";
    $("revert-password")?.focus();
    return;
  }

  const selectedIds = [...state.selectedRevertLineIds];
  let saved = false;
  try {
    state.busy = true;
    $("revert-order-modal").querySelectorAll('button,input,textarea').forEach(el => el.disabled = true);
    if (errorEl) errorEl.textContent = "";

    const valid = await verifyAdminPassword(password);
    if (!valid) throw new Error("Incorrect password. Please try again.");

    const { error } = await supabase.rpc("admin_revert_ebay_order_lines", {
      _order_line_ids: selectedIds,
      _notes: note,
      _signed_by_email: state.user.email,
    });
    if (error) throw error;

    saved = true;
  } catch (error) {
    console.error("Could not revert eBay order:", error);
    if (errorEl) errorEl.textContent = error.message || "Could not revert this order.";
  } finally {
    state.busy = false;
    $("revert-order-modal").querySelectorAll('button,input,textarea').forEach(el => el.disabled = false);
  }
  if (saved) {
    closeRevertModal();
    try { await loadOrderHistory(); }
    catch (error) { console.error(error); window.alert('Order reverted and audit saved. Refresh order history to reload the latest status.'); }
  }
}

function setReturnIntakeStatus(message = "", type = "info") {
  const el = $("return-intake-status");
  if (!el) return;
  el.textContent = message || "Select returned lines, attach evidence media, and choose the disposition.";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function getReturnModalLines() {
  const wanted = new Set(state.returnModalLineIds);
  return state.lines.filter((line) => wanted.has(line.id));
}

function getLocationLabel(location) {
  if (!location) return "";
  const role = location.is_tray || location.location_role === "tray"
    ? "Tray"
    : location.parent_location_id ? "Container" : "Location";
  return `${location.location_name || "Unnamed location"}${location.location_code ? ` (${location.location_code})` : ""} - ${role}`;
}

async function loadReturnLocations() {
  if (state.returnLocations.length) return state.returnLocations;
  const { data, error } = await supabase
    .from("locations")
    .select("id,location_name,location_code,type,active,is_tray,location_role,parent_location_id,store_id,tray_current_store_id")
    .eq("active", true)
    .order("location_name", { ascending: true })
    .limit(1200);
  if (error) throw new Error(error.message || "Could not load return locations.");
  state.returnLocations = data || [];
  return state.returnLocations;
}

function renderReturnDestinationSummary() {
  const summary = $("return-destination-summary");
  if (!summary) return;
  summary.textContent = state.returnDestinationLocation
    ? `Restock destination: ${getLocationLabel(state.returnDestinationLocation)}`
    : "No restock destination selected.";
  summary.classList.toggle("is-selected", Boolean(state.returnDestinationLocation));
}

function selectReturnDestinationLocation(location) {
  state.returnDestinationLocation = location || null;
  if ($("return-destination-scan") && location) {
    $("return-destination-scan").value = location.location_code || location.location_name || "";
  }
  $("return-location-results").innerHTML = "";
  renderReturnDestinationSummary();
}

async function searchReturnDestinationLocation() {
  const term = String($("return-destination-scan")?.value || "").trim().toLowerCase();
  const results = $("return-location-results");
  if (!term) {
    setReturnIntakeStatus("Scan or type a return destination location.", "error");
    return;
  }

  try {
    const locations = await loadReturnLocations();
    const matches = locations.filter((location) =>
      String(location.id || "").toLowerCase() === term
      || String(location.location_code || "").toLowerCase() === term
      || String(location.location_name || "").toLowerCase().includes(term)
      || getLocationLabel(location).toLowerCase().includes(term)
    ).slice(0, 12);

    if (matches.length === 1) {
      selectReturnDestinationLocation(matches[0]);
      setReturnIntakeStatus("Restock destination selected.", "success");
      return;
    }

    if (!matches.length) {
      if (results) results.innerHTML = "";
      setReturnIntakeStatus("No active location matched that scan.", "error");
      return;
    }

    if (results) {
      results.innerHTML = matches.map((location, index) => `
        <button type="button" class="return-location-result" data-return-location-index="${index}">
          <strong>${escapeHtml(location.location_name || "Unnamed location")}</strong>
          <span>${escapeHtml(location.location_code || location.id)} - ${escapeHtml(getLocationLabel(location))}</span>
        </button>
      `).join("");
      results.querySelectorAll("[data-return-location-index]").forEach((button) => {
        button.addEventListener("click", () => {
          selectReturnDestinationLocation(matches[Number(button.dataset.returnLocationIndex)]);
          setReturnIntakeStatus("Restock destination selected.", "success");
        });
      });
    }
    setReturnIntakeStatus(`${matches.length} locations match. Choose the restock destination.`, "info");
  } catch (error) {
    console.error("Return destination search failed:", error);
    setReturnIntakeStatus(error.message || "Could not search locations.", "error");
  }
}

function renderReturnEvidencePhotoList() {
  const files = [...($("return-evidence-photo")?.files || [])].filter(isAcceptedHistoryEvidenceFile);
  const list = $("return-evidence-photo-list");
  if (!list) return;
  list.innerHTML = files.length
    ? files.map((file) => `<span>${escapeHtml(file.name)}${file.size ? ` - ${escapeHtml(formatFileSize(file.size))}` : ""}</span>`).join("")
    : `<span>Fallback files optional when phone evidence is attached</span>`;
}

function delayReturnCapture(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPreferredReturnCaptureStationHints() {
  try {
    return {
      stationId: String(window.OG_CAPTURE_STATION_ID || localStorage.getItem("og.captureStationId") || "").trim(),
      stationName: String(window.OG_CAPTURE_STATION_NAME || localStorage.getItem("og.captureStationName") || "").trim(),
    };
  } catch (_) {
    return { stationId: "", stationName: "" };
  }
}

function setReturnPhotoStatus(message = "", type = "info") {
  const el = $("return-photo-status");
  if (!el) return;
  el.textContent = message || "";
  el.classList.toggle("is-error", type === "error");
  el.classList.toggle("is-success", type === "success");
}

function renderReturnCaptureStations() {
  const select = $("return-capture-station");
  if (!select) return;
  const stations = state.returnCaptureStations;

  if (!stations.length) {
    select.innerHTML = '<option value="">No active stations</option>';
    select.disabled = true;
    return;
  }

  select.replaceChildren(new Option("Choose station", ""));
  stations.forEach((station) => {
    select.appendChild(new Option(station.name || station.id, station.id));
  });
  select.value = stations.some((station) => station.id === state.selectedReturnCaptureStationId)
    ? state.selectedReturnCaptureStationId
    : "";
  select.disabled = false;
}

function setSelectedReturnCaptureStation(stationId = "") {
  const station = state.returnCaptureStations.find((entry) => entry.id === stationId) || null;
  state.selectedReturnCaptureStationId = station?.id || "";

  const select = $("return-capture-station");
  if (select && select.value !== state.selectedReturnCaptureStationId) {
    select.value = state.selectedReturnCaptureStationId;
  }

  try {
    if (station) {
      localStorage.setItem("og.captureStationId", station.id);
      localStorage.setItem("og.captureStationName", station.name || "");
    }
  } catch (_) {}

  return station;
}

async function loadReturnCaptureStations({ silent = false } = {}) {
  const select = $("return-capture-station");
  if (select) {
    select.disabled = true;
    select.innerHTML = '<option value="">Loading stations...</option>';
  }

  const { data, error } = await supabase
    .from(RETURN_CAPTURE_STATION_TABLE)
    .select("id, name, active")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message || "Could not load capture stations.");

  state.returnCaptureStations = Array.isArray(data) ? data : [];
  const { stationId, stationName } = getPreferredReturnCaptureStationHints();
  const nextStation = state.returnCaptureStations.find((station) => station.id === state.selectedReturnCaptureStationId)
    || state.returnCaptureStations.find((station) => station.id === stationId)
    || state.returnCaptureStations.find((station) => String(station.name || "").trim().toLowerCase() === stationName.toLowerCase())
    || state.returnCaptureStations[0]
    || null;

  setSelectedReturnCaptureStation(nextStation?.id || "");
  renderReturnCaptureStations();

  if (!silent) {
    setReturnPhotoStatus(nextStation ? `Ready to take return photos on ${nextStation.name || "selected station"}.` : "No active capture stations are available.", nextStation ? "info" : "error");
  }

  return state.returnCaptureStations;
}

function getSelectedReturnCaptureStation() {
  return state.returnCaptureStations.find((station) => station.id === state.selectedReturnCaptureStationId) || null;
}

async function createReturnCaptureJob(stationId) {
  const { data, error } = await supabase
    .from(RETURN_CAPTURE_JOB_TABLE)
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

function returnCaptureJobHasUpload(job) {
  return Boolean(job?.storage_bucket && job?.storage_path)
    || Boolean(job?.upload_completed_at)
    || Boolean(job?.capture_completed_at && job?.storage_path);
}

async function getReturnCaptureJobPhotoCount(jobId) {
  const { count, error } = await supabase
    .from(RETURN_CAPTURE_PHOTO_TABLE)
    .select("id", { count: "exact", head: true })
    .eq("capture_job_id", jobId);

  if (error) {
    console.warn("Could not check return capture photo count:", error);
    return 0;
  }
  return count || 0;
}

async function pollReturnCaptureJob(job, station = {}) {
  const jobId = job?.id || job;
  const stationName = station.name || "";
  const startedAt = Date.now();
  let lastPhotoCount = 0;
  let lastPhotoChangeAt = startedAt;

  while ((Date.now() - startedAt) < RETURN_CAPTURE_POLL_TIMEOUT_MS) {
    const { data, error } = await supabase
      .from(RETURN_CAPTURE_JOB_TABLE)
      .select("id, station_id, status, storage_bucket, storage_path, capture_completed_at, upload_completed_at, mime_type, file_size_bytes, failure_code, failure_message, requested_at")
      .eq("id", jobId)
      .single();

    if (error || !data) throw new Error(error?.message || "Failed to poll capture job.");
    if (data.status === "completed" || data.status === "failed") return data;

    const photoCount = await getReturnCaptureJobPhotoCount(jobId);
    if (photoCount !== lastPhotoCount) {
      lastPhotoCount = photoCount;
      lastPhotoChangeAt = Date.now();
    }
    if (returnCaptureJobHasUpload(data)) return { ...data, status: "completed" };
    if (photoCount > 0 && (Date.now() - lastPhotoChangeAt) >= RETURN_CAPTURE_PHOTO_SETTLE_MS) {
      return { ...data, status: "completed" };
    }

    const label = data.status === "queued"
      ? `Capture queued${stationName ? ` on ${stationName}` : ""}. Waiting for camera...`
      : data.status === "capturing"
        ? `Camera is capturing${stationName ? ` on ${stationName}` : ""}...`
        : data.status === "uploading"
          ? `Camera is uploading${stationName ? ` on ${stationName}` : ""}...`
          : `Capture status: ${data.status || "waiting"}`;
    setReturnPhotoStatus(photoCount > 0 ? `${label} ${photoCount} photo${photoCount === 1 ? "" : "s"} received...` : label, "info");
    await delayReturnCapture(RETURN_CAPTURE_POLL_INTERVAL_MS);
  }

  throw new Error("Timed out waiting for camera capture.");
}

async function loadReturnCaptureJobPhotos(jobId) {
  const { data, error } = await supabase
    .from(RETURN_CAPTURE_PHOTO_TABLE)
    .select("id, capture_job_id, sort_order, is_primary, storage_bucket, storage_path, mime_type, file_size_bytes, label, created_at")
    .eq("capture_job_id", jobId)
    .order("sort_order", { ascending: true });

  if (error) throw new Error(error.message || "Failed to load capture photos.");
  return Array.isArray(data) ? data : [];
}

async function createReturnSignedImageUrl(bucket, path, options = {}) {
  if (!bucket || !path) return "";
  try {
    const { data, error } = options.transform
      ? await supabase.storage.from(bucket).createSignedUrl(path, RETURN_EVIDENCE_SIGNED_URL_TTL_SECONDS, { transform: options.transform })
      : await supabase.storage.from(bucket).createSignedUrl(path, RETURN_EVIDENCE_SIGNED_URL_TTL_SECONDS);
    if (!error && data?.signedUrl) return data.signedUrl;
    if (!options.transform) return "";
  } catch (_) {
    if (!options.transform) return "";
  }
  return createReturnSignedImageUrl(bucket, path);
}

async function returnCaptureRowsToEvidencePhotos(rows) {
  const photos = [];
  for (let index = 0; index < (rows || []).length; index += 1) {
    const row = rows[index];
    const bucket = String(row?.storage_bucket || "").trim();
    const path = String(row?.storage_path || "").trim();
    if (!bucket || !path) continue;
    const mediaType = getHistoryEvidenceMediaType({
      path,
      label: row?.label || "",
      mime_type: row?.mime_type || "",
    });
    const [previewUrl, thumbnailUrl] = await Promise.all([
      createReturnSignedImageUrl(bucket, path),
      mediaType === "video" ? Promise.resolve("") : createReturnSignedImageUrl(bucket, path, { transform: RETURN_THUMBNAIL_TRANSFORM }),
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
      label: row.label || `Return evidence ${index + 1}`,
      mime_type: row.mime_type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
      media_type: mediaType,
      size_bytes: row.file_size_bytes || 0,
      created_at: row.created_at || new Date().toISOString(),
    });
  }
  return photos;
}

function getReturnEvidencePhotoKey(photo) {
  return `${photo?.bucket || ""}:${photo?.path || ""}`;
}

function getSelectedReturnEvidencePhotos() {
  return state.returnEvidencePhotos.filter((photo) => (
    state.returnEvidencePhotoUploadKeys.has(getReturnEvidencePhotoKey(photo))
  ));
}

function setReturnEvidencePhotoSelected(photoKey, selected) {
  if (!photoKey) return;
  if (selected) state.returnEvidencePhotoUploadKeys.add(photoKey);
  else state.returnEvidencePhotoUploadKeys.delete(photoKey);
  renderReturnEvidencePhotos();
}

function setAllReturnEvidencePhotosSelected(selected) {
  state.returnEvidencePhotoUploadKeys.clear();
  if (selected) {
    state.returnEvidencePhotos.forEach((photo) => {
      state.returnEvidencePhotoUploadKeys.add(getReturnEvidencePhotoKey(photo));
    });
  }
  renderReturnEvidencePhotos();
}

function getReturnEvidenceFileExtension(source, blob) {
  const value = `${source?.path || source?.name || ""} ${source?.mime_type || source?.type || ""} ${blob?.type || ""}`.toLowerCase();
  const explicitExtension = getHistoryEvidenceFileExtension(source?.path || source?.name || "");
  if (HISTORY_EVIDENCE_VIDEO_EXTENSIONS.has(explicitExtension)) return explicitExtension;
  if (value.includes("quicktime") || value.includes("mov")) return "mov";
  if (value.includes("mp4") || value.includes("mpeg-4")) return "mp4";
  if (value.includes("webm")) return "webm";
  if (value.includes("ogg")) return "ogg";
  if (value.includes("png")) return "png";
  if (value.includes("webp")) return "webp";
  if (value.includes("heic")) return "heic";
  if (value.includes("heif")) return "heif";
  return "jpg";
}

function getReturnEvidenceSourceLabel(orderNumbers = []) {
  return safeStorageSegment(orderNumbers.join("-") || "return", "return");
}

async function copyCapturedReturnEvidencePhotos(orderNumbers = []) {
  const selectedPhotos = getSelectedReturnEvidencePhotos();
  if (!selectedPhotos.length) return [];

  const dateFolder = new Date().toISOString().slice(0, 10);
  const orderSegment = getReturnEvidenceSourceLabel(orderNumbers);
  const copied = [];

  for (let index = 0; index < selectedPhotos.length; index += 1) {
    const photo = selectedPhotos[index];
    const response = await fetch(photo.previewUrl);
    if (!response.ok) throw new Error(`Could not download return photo ${index + 1} before saving.`);
    const blob = await response.blob();
    const extension = getReturnEvidenceFileExtension(photo, blob);
    const originalName = safeStorageSegment(String(photo.path || "").split("/").pop(), `phone-photo-${index + 1}`);
    const destinationPath = [
      "returns",
      dateFolder,
      orderSegment,
      `${Date.now()}-${crypto.randomUUID()}-${originalName}.${extension}`,
    ].join("/");

    const { error } = await supabase.storage
      .from(EBAY_RETURN_EVIDENCE_BUCKET)
      .upload(destinationPath, blob, {
        contentType: blob.type || photo.mime_type || "image/jpeg",
        upsert: false,
      });

    if (error) throw new Error(error.message || `Could not save return photo ${index + 1}.`);
    copied.push({
      bucket: EBAY_RETURN_EVIDENCE_BUCKET,
      path: destinationPath,
      source_bucket: photo.bucket,
      source_path: photo.path,
      capture_job_id: photo.capture_job_id || null,
      sort_order: index,
      label: photo.label || `Return photo ${index + 1}`,
      mime_type: blob.type || photo.mime_type || null,
      size_bytes: blob.size || photo.size_bytes || 0,
      created_at: new Date().toISOString(),
    });
  }

  return copied;
}

async function uploadReturnEvidenceFiles(files, orderNumbers = [], offset = 0) {
  const orderSegment = getReturnEvidenceSourceLabel(orderNumbers);
  const batchSegment = `${Date.now()}-${crypto.randomUUID()}`;
  const uploaded = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const mediaType = getHistoryEvidenceMediaType(file);
    const extension = getReturnEvidenceFileExtension(file, file);
    const path = [
      "returns",
      orderSegment,
      `${batchSegment}-${index + 1}.${extension}`,
    ].join("/");
    const { error } = await supabase.storage
      .from(EBAY_RETURN_EVIDENCE_BUCKET)
      .upload(path, file, {
        contentType: file.type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
        upsert: false,
      });
    if (error) throw new Error(error.message || `Could not upload return evidence ${index + 1}.`);
    uploaded.push({
      bucket: EBAY_RETURN_EVIDENCE_BUCKET,
      path,
      label: `Return evidence ${offset + index + 1}`,
      original_name: file.name || "",
      mime_type: file.type || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
      media_type: mediaType,
      size_bytes: file.size || 0,
      uploaded_at: new Date().toISOString(),
    });
  }

  return uploaded;
}

async function persistReturnEvidencePhotos(files, orderNumbers = []) {
  const captured = await copyCapturedReturnEvidencePhotos(orderNumbers);
  const uploaded = await uploadReturnEvidenceFiles(files, orderNumbers, captured.length);
  return [...captured, ...uploaded];
}

function renderReturnEvidencePhotos() {
  const grid = $("return-photo-grid");
  if (!grid) return;
  const toolbar = document.querySelector(".return-photo-toolbar");
  toolbar?.classList.toggle("hidden", !state.returnEvidencePhotos.length);
  if (!state.returnEvidencePhotos.length) {
    grid.innerHTML = `<div class="history-empty">No return evidence added.</div>`;
    updateReturnEvidencePhotoSelectionSummary();
    return;
  }

  grid.innerHTML = state.returnEvidencePhotos.map((photo, index) => {
    const key = getReturnEvidencePhotoKey(photo);
    const selected = state.returnEvidencePhotoUploadKeys.has(key);
    return `
      <article class="return-photo-card ${selected ? "is-selected" : ""}">
        <label class="return-photo-select">
          <input
            type="checkbox"
            data-return-photo-select="${escapeHtml(key)}"
            ${selected ? "checked" : ""}
          />
          <span>Upload</span>
        </label>
        <button type="button" data-return-photo-index="${index}" title="Open return photo">
          ${isHistoryEvidenceVideo(photo)
            ? `<video src="${escapeHtml(photo.previewUrl || "")}" muted playsinline preload="metadata"></video>`
            : `<img src="${escapeHtml(photo.thumbnailUrl || photo.previewUrl || "")}" alt="${escapeHtml(photo.label || `Return photo ${index + 1}`)}" />`}
          <span>${escapeHtml(photo.label || `Return evidence ${index + 1}`)}</span>
        </button>
      </article>
    `;
  }).join("");

  grid.querySelectorAll("[data-return-photo-index]").forEach((button) => {
    button.addEventListener("click", () => {
      openReturnEvidencePhotoViewer(Number(button.dataset.returnPhotoIndex || 0));
    });
  });
  grid.querySelectorAll("[data-return-photo-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      setReturnEvidencePhotoSelected(checkbox.dataset.returnPhotoSelect, checkbox.checked);
    });
  });
  updateReturnEvidencePhotoSelectionSummary();
}

function updateReturnEvidencePhotoSelectionSummary() {
  const summary = $("return-photo-selection-summary");
  if (!summary) return;
  const total = state.returnEvidencePhotos.length;
  const selected = getSelectedReturnEvidencePhotos().length;
  summary.textContent = total
    ? `${selected} of ${total} evidence file${total === 1 ? "" : "s"} selected for this return.`
    : "";
}

function openReturnEvidencePhotoViewer(index) {
  const photo = state.returnEvidencePhotos[index];
  if (!photo?.previewUrl) return;
  openEvidencePhotoViewer(
    photo.previewUrl,
    photo.label || `Return evidence ${index + 1}`,
    `${photo.bucket}/${photo.path}`,
    getHistoryEvidenceMediaType(photo)
  );
}

function scrollReturnConfirmIntoView() {
  const actions = $("confirm-return-intake")?.closest(".history-modal-actions");
  if (!actions || $("return-intake-modal")?.classList.contains("hidden")) return;
  actions.scrollIntoView({ behavior: "smooth", block: "end" });
  setTimeout(() => $("confirm-return-intake")?.focus(), 350);
}

async function requestReturnEvidencePhoto() {
  if (state.returnCaptureBusy) return;
  try {
    state.returnCaptureBusy = true;
    $("request-return-photo")?.toggleAttribute("disabled", true);

    if (!state.returnCaptureStations.length) {
      await loadReturnCaptureStations({ silent: true });
    }

    const station = getSelectedReturnCaptureStation();
    if (!station) {
      setReturnPhotoStatus("Choose a camera station before taking return photos.", "error");
      $("return-capture-station")?.focus();
      return;
    }

    const lines = getReturnModalLines();
    const orderNumbers = [...new Set(lines.map((line) => line.order?.order_number).filter(Boolean))];
    setReturnPhotoStatus(`Sending camera request to ${station.name || "selected station"}...`, "info");
    const job = await createReturnCaptureJob(station.id);

    window.dispatchEvent(new CustomEvent("assisted:iphone-capture-requested", {
      detail: {
        source: "ebay-return-intake",
        stationId: station.id,
        stationName: station.name || "",
        jobId: job.id,
        orderLineIds: [...state.returnSelectedLineIds],
        orderNumbers,
      },
    }));

    const completedJob = await pollReturnCaptureJob(job, station);
    if (completedJob.status === "failed") {
      throw new Error(completedJob.failure_message || completedJob.failure_code || "Capture failed.");
    }

    let photoRows = await loadReturnCaptureJobPhotos(completedJob.id);
    if (!photoRows.length && completedJob.storage_bucket && completedJob.storage_path) {
      photoRows = [{
        capture_job_id: completedJob.id,
        storage_bucket: completedJob.storage_bucket,
        storage_path: completedJob.storage_path,
        mime_type: completedJob.mime_type || "image/jpeg",
        file_size_bytes: completedJob.file_size_bytes || 0,
        label: "Return photo",
      }];
    }
    if (!photoRows.length) throw new Error("Camera completed, but no uploaded photos were returned.");

    const photos = await returnCaptureRowsToEvidencePhotos(photoRows);
    const existing = new Set(state.returnEvidencePhotos.map(getReturnEvidencePhotoKey));
    photos.forEach((photo) => {
      const key = getReturnEvidencePhotoKey(photo);
      if (!existing.has(key)) {
        state.returnEvidencePhotos.push(photo);
        state.returnEvidencePhotoUploadKeys.add(key);
      }
    });
    renderReturnEvidencePhotos();
    setReturnPhotoStatus(`${photos.length} return photo${photos.length === 1 ? "" : "s"} added and selected for saving.`, "success");
    scrollReturnConfirmIntoView();
  } catch (error) {
    console.error("Return evidence capture failed:", error);
    setReturnPhotoStatus(error?.message || "Could not take return photo.", "error");
  } finally {
    state.returnCaptureBusy = false;
    $("request-return-photo")?.toggleAttribute("disabled", false);
  }
}

function renderReturnLineList() {
  const list = $("return-line-list");
  if (!list) return;
  const lines = getReturnModalLines();
  if (!lines.length) {
    list.innerHTML = `<div class="history-empty">No shipped lines are available for return intake.</div>`;
    return;
  }

  list.innerHTML = lines.map((line) => {
    const checked = state.returnSelectedLineIds.has(line.id);
    const hasInventoryItem = Boolean(line.internal_item_id);
    const priorReturns = getReturnItemsForLine(line.id);
    const receivedAlready = priorReturns.reduce((sum, item) => sum + Number(item.received_quantity || 0), 0);
    const remainingQuantity = Math.max(0, Number(line.fulfilled_quantity || line.quantity || 1) - receivedAlready);
    const orderNumber = line.order?.order_number || line.order_number || state.returnIntakeOrderNumber || "No order";
    return `
      <article class="return-line-card ${checked ? "is-selected" : ""}" data-return-line-card="${escapeHtml(line.id)}">
        <label class="return-line-check">
          <input type="checkbox" data-return-line-select="${escapeHtml(line.id)}" ${checked ? "checked" : ""} />
          <span>
            <strong>${escapeHtml(line.item_title || "Untitled eBay item")}</strong>
            <small>${escapeHtml(orderNumber)} - Qty shipped ${Number(line.fulfilled_quantity || line.quantity || 1).toLocaleString()}${priorReturns.length ? ` - ${priorReturns.length} prior return record${priorReturns.length === 1 ? "" : "s"}` : ""}</small>
          </span>
        </label>
        ${renderReturnLineVideoReceiptPanel(line)}
        <div class="return-line-fields">
          <label>
            Qty received
            <input type="number" min="0" max="${Number(line.fulfilled_quantity || line.quantity || 1)}" step="1" value="${remainingQuantity}" data-return-qty="${escapeHtml(line.id)}" />
          </label>
          <label>
            Condition
            <select data-return-condition="${escapeHtml(line.id)}">
              <option value="used_good">Good / sellable</option>
              <option value="new">New / unopened</option>
              <option value="damaged">Damaged</option>
              <option value="missing_parts">Missing parts</option>
              <option value="wrong_item">Wrong item</option>
              <option value="unknown" selected>Not inspected yet</option>
            </select>
          </label>
          <label>
            Outcome
            <select data-return-disposition="${escapeHtml(line.id)}">
              <option value="quarantine">Hold for inspection</option>
              <option value="received_no_restock">Received · no restocking</option>
              ${hasInventoryItem ? `<option value="restock">Restock to selected location</option>` : ""}
              <option value="damaged">Damaged / do not restock</option>
              <option value="wrong_item">Wrong item</option>
              <option value="refund_only">Refund only / no item</option>
              <option value="missing">Missing from return package</option>
              <option value="admin_review">Dispute with eBay / admin review</option>
            </select>
          </label>
        </div>
        <p class="return-inventory-notice">${!hasInventoryItem ? "This item is outside inventory. After checking its condition, choose Received · no restocking. Photos and notes stay with this return." : "Receiving does not require restocking. Choose Restock only when the inspected item should go back into sellable stock."}</p>
        <label class="return-line-note">
          Item note
          <input type="text" data-return-line-note="${escapeHtml(line.id)}" placeholder="Condition note for this returned item" />
        </label>
      </article>
    `;
  }).join("");

  list.querySelectorAll("[data-return-line-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.returnSelectedLineIds.add(checkbox.dataset.returnLineSelect);
      else state.returnSelectedLineIds.delete(checkbox.dataset.returnLineSelect);
      checkbox.closest(".return-line-card")?.classList.toggle("is-selected", checkbox.checked);
      updateReturnRestockFields();
    });
  });
  list.querySelectorAll("[data-return-condition]").forEach((select) => {
    select.addEventListener("change", () => {
      const lineId = select.getAttribute("data-return-condition");
      const disposition = getReturnLineField("data-return-disposition", lineId);
      if (!disposition) return;
      if (select.value === "wrong_item") {
        disposition.value = "wrong_item";
      } else if (["damaged", "missing_parts"].includes(select.value) && !["wrong_item", "missing"].includes(disposition.value)) {
        disposition.value = "admin_review";
      }
      updateReturnRestockFields();
    });
  });
  list.querySelectorAll("[data-return-disposition]").forEach(select => select.addEventListener("change", updateReturnRestockFields));
  updateReturnRestockFields();
  bindReturnVideoReceiptLinks(list);
  hydrateHistoryVideoReceiptThumbnails().catch((error) => {
    console.warn("Could not load return intake video receipt screenshots:", error);
  });
}

function updateReturnRestockFields() {
  const needsLocation = $("return-method")?.value !== "expected" && [...state.returnSelectedLineIds].some(id => getReturnLineField("data-return-disposition", id)?.value === "restock");
  const locationField = $("return-destination-scan")?.closest("label");
  if (locationField) locationField.hidden = !needsLocation;
  const actions = $("find-return-destination")?.closest(".return-location-actions");
  if (actions) actions.hidden = !needsLocation;
  if ($("return-location-results")) $("return-location-results").hidden = !needsLocation;
}

function updateReturnMethod() {
  const method = $("return-method").value;
  const planning = method === "expected";
  const tracking = $("return-tracking");
  tracking.disabled = method !== "mail";
  tracking.closest("label").hidden = tracking.disabled;
  $("return-intake-modal").classList.toggle("is-planning", planning);
  $("return-error").textContent = "";
  $("return-intake-subtitle").textContent = planning
    ? "Choose the items the customer will bring to the store."
    : "Verify the items in hand. Add evidence and choose what to do with each item.";
  setReturnIntakeStatus(planning ? "This saves an open return only. Record receipt and photos when the customer arrives."
    : method === "in_person" ? "No label needed. Save only when the customer has handed you the item."
    : "Select returned lines, attach evidence photos, and choose the disposition.");
  $("confirm-return-intake").textContent = planning ? "Save planned drop-off"
    : method === "in_person" ? "Save in-person receipt" : isReturnsWorkbenchPage() ? "Save return & outcome" : "Save Return";
  updateReturnRestockFields();
}

function openReturnIntakeModal(lineIds = [], returnCase = null, initialMethod = "") {
  const uniqueIds = [...new Set(lineIds.filter(Boolean))];
  if (!uniqueIds.length) return;
  state.returnIntakeRequestId = crypto.randomUUID();
  state.returnIntakeCaseId = returnCase?.id || null;
  state.returnModalLineIds = uniqueIds;
  state.returnSelectedLineIds = new Set(uniqueIds);
  state.returnDestinationLocation = null;
  state.returnEvidencePhotos = [];
  state.returnEvidencePhotoUploadKeys.clear();

  const lines = getReturnModalLines();
  state.returnIntakeOrderNumber = returnCase?.order_number || "";
  const orderNumbers = [...new Set(lines.map((line) => line.order?.order_number || line.order_number || state.returnIntakeOrderNumber).filter(Boolean))];
  $("return-intake-title").textContent = orderNumbers.length === 1 ? `Return ${orderNumbers[0]}` : lines.length === 1 ? "Start return" : "Start grouped return";
  const openCases = returnCase ? [returnCase] : getReturnCasesForGroup({lines}).filter(entry => entry.source_lane === "return" && isActiveReturnCase(entry));
  const current = openCases.length === 1 && orderNumbers.length <= 1 ? openCases[0] : null;
  const method = $("return-method");
  method.value = initialMethod || (current?.dropoff_status === "expected" ? "in_person" : "mail");
  method.querySelector('[value="expected"]').disabled = Boolean(returnCase?.received_at || returnCase?.dropoff_status);
  method.onchange = updateReturnMethod;
  $("return-reason").value = "";
  $("return-tracking").value = "";
  $("return-ebay-id").value = "";
  $("return-ebay-id").readOnly = false;
  $("return-destination-scan").value = "";
  $("return-note").value = "";
  $("return-evidence-photo").value = "";
  $("return-error").textContent = "";
  $("return-location-results").innerHTML = "";
  updateReturnMethod();
  setReturnPhotoStatus("Take a photo or add photos and videos below. A camera station is optional.");
  renderReturnDestinationSummary();
  renderReturnCaptureStations();
  renderReturnEvidencePhotos();
  renderReturnEvidencePhotoList();
  renderReturnLineList();
  openModal("return-intake-modal");
  $("return-intake-modal").querySelector(".return-intake-modal-card").scrollTop = 0;
  loadReturnCaptureStations({ silent: true }).catch((error) => {
    console.warn("Could not preload return capture stations:", error);
    setReturnPhotoStatus(error.message || "Could not load capture stations.", "error");
  });
  setTimeout(() => { if (method.value === "mail" && state.returnModalLineIds.length) $("return-tracking")?.focus({preventScroll:true}); }, 80);
}

function closeReturnIntakeModal() {
  state.returnModalLineIds = [];
  state.returnSelectedLineIds = new Set();
  state.returnDestinationLocation = null;
  state.returnEvidencePhotos = [];
  state.returnEvidencePhotoUploadKeys.clear();
  state.activeReturnTransfer = null;
  renderReturnEvidencePhotos();
  closeModal("return-intake-modal");
}

function getReturnTransferInfo(payload = {}) {
  return payload.return || payload.metadata || payload || {};
}

function normalizeReturnLookup(value) {
  return String(value || "").trim().toLowerCase();
}

function mapEbayReturnReasonToValue(reason = "") {
  const text = normalizeReturnLookup(reason);
  if (!text) return "";
  if (/description|photo|not as described|doesn.?t match/.test(text)) return "not_as_described";
  if (/changed|mind|no longer|don.?t want/.test(text)) return "buyer_changed_mind";
  if (/damaged|broken/.test(text)) return "damaged";
  if (/wrong item|incorrect item/.test(text)) return "wrong_item";
  if (/missing|parts|piece/.test(text)) return "missing_parts";
  return "other";
}

function buildReturnTransferNote(info = {}) {
  return [
    info.returnStatus ? `eBay status: ${info.returnStatus}` : "",
    info.returnAction ? `eBay action: ${info.returnAction}` : "",
    info.returnInitiated ? `Requested: ${info.returnInitiated}` : "",
    info.refundText ? `Refund: ${info.refundText}` : "",
    info.requestAmount ? `Request amount: ${info.requestAmount}` : "",
    info.onHoldAmount ? `On hold: ${info.onHoldAmount}` : "",
    info.buyerComment ? `Buyer comment: ${info.buyerComment}` : "",
    info.videoReceiptUrl ? `Video receipt: ${info.videoReceiptUrl}` : "",
    info.detailsUrl ? `Details: ${info.detailsUrl}` : "",
    info.orderDetailsUrl ? `Order details: ${info.orderDetailsUrl}` : "",
    info.pageUrl ? `Captured from: ${info.pageUrl}` : "",
  ].filter(Boolean).join("\n");
}

function returnTransferShowsClosed(info = {}) {
  const detail = info.returnDetails || {};
  const text = [
    info.returnClosed,
    info.returnStatus,
    info.returnState,
    info.returnAction,
    info.primaryText,
    info.closedText,
    detail.returnClosed,
    detail.returnStatus,
    detail.returnState,
    detail.returnAction,
    detail.primaryText,
    detail.closedText,
  ].map((value) => String(value || "")).join(" ").toLowerCase();
  return text.includes("closed");
}

async function closeReturnCaseFromTransfer(payload = {}) {
  const info = getReturnTransferInfo(payload);
  const rpcPayload = {
    ...payload,
    return: info,
    metadata: {
      ...(payload.metadata || {}),
      returnId: info.returnId || payload.metadata?.returnId || "",
      orderNumber: info.orderNumber || payload.metadata?.orderNumber || "",
      buyerUsername: info.buyerUsername || payload.metadata?.buyerUsername || "",
      returnClosed: true,
      returnStatus: info.returnStatus || "CLOSED",
      returnState: info.returnState || "CLOSED",
      returnAction: info.returnAction || "CLOSED_ON_EBAY_PAGE",
      closedAt: info.closedAt || info.returnDetails?.closedAt || "",
      closedText: info.closedText || info.returnDetails?.closedText || "",
      pageUrl: info.pageUrl || payload.metadata?.pageUrl || "",
    },
  };
  const { data, error } = await supabase.rpc("close_ebay_return_case_from_page", {
    _payload: rpcPayload,
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw error;
  return Array.isArray(data) ? data[0] || {} : data || {};
}

function buildUnmatchedReturnTransferNote(info = {}) {
  return [
    "No matching OG fulfilled order history was found for this eBay return/refund. Treat this as a legacy/unmatched review task.",
    buildReturnTransferNote(info),
  ].filter(Boolean).join("\n");
}

function returnTransferMatchesLine(info = {}, line = {}) {
  const itemNumber = normalizeReturnLookup(info.itemNumber);
  const transactionId = normalizeReturnLookup(info.transactionId);
  const orderNumber = normalizeReturnLookup(info.orderNumber);
  const buyer = normalizeReturnLookup(info.buyerUsername);
  const title = normalizeReturnLookup(info.itemTitle);
  if (transactionId && normalizeReturnLookup(line.transaction_id) === transactionId) return true;
  if (orderNumber && normalizeReturnLookup(line.order?.order_number) !== orderNumber) return false;
  if (itemNumber && normalizeReturnLookup(line.item_number) !== itemNumber) return false;
  if (buyer && normalizeReturnLookup(line.order?.buyer_username) !== buyer) return false;
  if (!itemNumber && title && normalizeReturnLookup(line.item_title) !== title) return false;
  return Boolean(itemNumber || title || orderNumber);
}

function mergeHistoryLines(rows = []) {
  const byId = new Map(state.lines.map((line) => [line.id, line]));
  rows.map(normalizeLine).forEach((line) => {
    if (line.id) byId.set(line.id, line);
  });
  state.lines = [...byId.values()];
  rebuildHistoryLineSearchIndex();
}

async function fetchReturnTransferLines(info = {}) {
  const transactionId = String(info.transactionId || "").trim();
  const itemNumber = String(info.itemNumber || "").trim();
  const orderNumber = String(info.orderNumber || "").trim();
  if (!transactionId && !itemNumber && !orderNumber) return [];

  let query = supabase
    .from("ebay_order_lines")
    .select(ORDER_HISTORY_LINE_SELECT)
    .eq("line_status", "fulfilled")
    .order("fulfilled_at", { ascending: false })
    .limit(50);

  if (transactionId) query = query.eq("transaction_id", transactionId);
  else if (itemNumber) query = query.eq("item_number", itemNumber);
  else query = query.eq("ebay_orders.order_number", orderNumber);
  const { data, error } = await query;
  if (error) throw error;
  const normalized = (data || []).map(normalizeLine);
  return normalized.filter((line) => returnTransferMatchesLine(info, line));
}

async function findReturnTransferLines(payload = {}) {
  const info = getReturnTransferInfo(payload);
  let matches = state.lines.filter((line) => returnTransferMatchesLine(info, line));
  if (!matches.length) {
    const fetched = await fetchReturnTransferLines(info);
    if (fetched.length) {
      mergeHistoryLines(fetched);
      matches = fetched;
    }
  }
  if (!matches.length) return [];

  if (info.transactionId) return matches.slice(0, 1);
  const buyer = normalizeReturnLookup(info.buyerUsername);
  const itemNumber = normalizeReturnLookup(info.itemNumber);
  const orderNumber = normalizeReturnLookup(info.orderNumber);
  return matches
    .filter((line) => !buyer || normalizeReturnLookup(line.order?.buyer_username) === buyer)
    .filter((line) => !orderNumber || normalizeReturnLookup(line.order?.order_number) === orderNumber)
    .filter((line) => !itemNumber || normalizeReturnLookup(line.item_number) === itemNumber)
    .sort((a, b) => new Date(b.fulfilled_at || 0) - new Date(a.fulfilled_at || 0))
    .slice(0, 5);
}

function isReturnBatchTransfer(payload = {}) {
  return Array.isArray(payload.returns) && payload.returns.length > 0;
}

function buildReturnBatchItemPayload(payload = {}, returnInfo = {}, index = 0) {
  const metadata = payload.metadata || {};
  const returnId = returnInfo.returnId || "";
  const itemNumber = returnInfo.itemNumber || "";
  return {
    return: {
      ...returnInfo,
      batchTransferId: payload.transferId || "",
      batchIndex: index + 1,
      batchReturnCount: Array.isArray(payload.returns) ? payload.returns.length : 0,
      pageUrl: returnInfo.pageUrl || metadata.pageUrl || "",
      pageTitle: returnInfo.pageTitle || metadata.pageTitle || "",
      capturedAt: returnInfo.capturedAt || metadata.capturedAt || new Date().toISOString(),
    },
    metadata: {
      ...metadata,
      source: metadata.source === "ebay-requests-disputes-page-batch" ? "ebay-requests-disputes-page-batch-item" : "ebay-returns-page-batch-item",
      batchTransferId: payload.transferId || "",
      batchIndex: index + 1,
      returnId,
      itemNumber,
      buyerUsername: returnInfo.buyerUsername || "",
      transactionId: returnInfo.transactionId || "",
      orderNumber: returnInfo.orderNumber || metadata.orderNumber || "",
      caseType: returnInfo.caseType || metadata.caseType || "",
      ebayTotalLabel: metadata.ebayTotalLabel || "",
      sellerHubVisibleTotal: metadata.sellerHubVisibleTotal || null,
      sellerHubVisibleCount: metadata.sellerHubVisibleCount || null,
      pageUrl: returnInfo.pageUrl || metadata.pageUrl || "",
      capturedAt: returnInfo.capturedAt || metadata.capturedAt || new Date().toISOString(),
    },
    transferId: payload.transferId
      ? `${payload.transferId}:${returnId || itemNumber || index + 1}`
      : "",
  };
}

function applyReturnTransferPrefill(payload = {}, lines = []) {
  const info = getReturnTransferInfo(payload);
  state.activeReturnTransfer = payload;
  $("return-ebay-id").value = info.returnId || "";
  $("return-reason").value = mapEbayReturnReasonToValue(info.returnReason);
  const note = buildReturnTransferNote(info);
  $("return-note").value = note;
  const buyer = info.buyerUsername || lines[0]?.order?.buyer_username || "buyer";
  const item = info.itemNumber || lines[0]?.item_number || "item";
  setReturnIntakeStatus(`Matched eBay return ${info.returnId || ""} for ${buyer} / ${item}. Add return photos, inspect the item, then save.`, "success");
  const search = $("history-search");
  if (search) {
    search.value = info.itemNumber || info.buyerUsername || info.returnId || "";
    state.historySearchUserEdited = true;
  }
  if ($("history-status")) $("history-status").value = "all";
  if ($("history-label-filter")) $("history-label-filter").value = "all";
  if (!isReturnsWorkbenchPage() && $("history-list")) applyFilters();
}

function isClosedReturnTask(task = null) {
  return Boolean(task && ["resolved", "cancelled"].includes(task.status));
}

function getReturnTaskPayload(task = {}) {
  const returnCase = getReturnTaskCase(task);
  return {
    ...(task.metadata || {}),
    ...(returnCase.raw_payload || {}),
  };
}

function prettifyApiMoneyText(value = "") {
  const text = String(value || "").trim();
  if (!text) return "";
  const usdMatch = text.match(/^USD\s+(-?\d+(?:\.\d+)?)$/i);
  if (usdMatch) return formatMoney(Number(usdMatch[1]));
  return text;
}

function hasPositiveMoneyText(value = "") {
  return parseMoney(value) > 0;
}

function normalizeEbayWebUrl(value = "") {
  const text = String(value || "").trim();
  if (!text || /^\/?post-order\/v\d+\//i.test(text)) return "";
  try {
    const url = new URL(text, "https://www.ebay.com");
    if (!/(^|\.)ebay\.com$/i.test(url.hostname)) return "";
    return url.toString();
  } catch (_) {
    return "";
  }
}

function buildEbayPostOrderIssueUrl(issueId = "", issueLane = "") {
  const cleanId = String(issueId || "").trim();
  if (!cleanId) return "";
  const lane = String(issueLane || "").toLowerCase();
  if (lane.includes("cancel")) return `https://www.ebay.com/Cancel/Details?cancelId=${encodeURIComponent(cleanId)}`;
  if (lane.includes("return") && !lane.includes("request") && !lane.includes("inquiry")) {
    return `https://www.ebay.com/rtn/Return/ReturnsDetail?returnId=${encodeURIComponent(cleanId)}`;
  }
  return `https://www.ebay.com/res/ItemNotReceived/ViewRequest?id=${encodeURIComponent(cleanId)}`;
}

function getReturnTaskApiDetails(task = {}) {
  const returnCase = getReturnTaskCase(task);
  const metadata = getReturnTaskPayload(task);
  const detail = metadata.returnDetails || {};
  const api = metadata.apiExtractedDetails || detail.apiExtractedDetails || {};
  const financeHoldDetails = metadata.financeHoldDetails
    || detail.financeHoldDetails
    || api.financeHoldDetails
    || {};
  const lines = getReturnTaskLines(task);
  const firstLine = lines[0] || {};
  const firstOrder = lines.map((line) => line.order).find(Boolean) || {};
  const requestId = returnCase.ebay_return_id
    || metadata.ebayRequestId
    || metadata.ebayIssueId
    || metadata.ebayReturnId
    || metadata.returnId
    || api.requestId
    || "";
  const orderNumber = returnCase.order_number
    || metadata.orderNumber
    || metadata.order_number
    || api.orderNumber
    || firstOrder.order_number
    || "";
  const buyerUsername = returnCase.buyer_username
    || metadata.buyerUsername
    || metadata.buyer_username
    || api.buyerUsername
    || firstOrder.buyer_username
    || "";
  const itemNumber = metadata.itemNumber || metadata.item_number || api.itemNumber || firstLine.item_number || "";
  const itemTitle = metadata.itemTitle || metadata.item_title || api.itemTitle || firstLine.item_title || "";
  const requestAmount = prettifyApiMoneyText(metadata.requestAmount || detail.requestAmount || metadata.refundText || api.requestAmount || "");
  const onHoldAmount = [
    metadata.onHoldAmount,
    detail.onHoldAmount,
    api.onHoldAmount,
    financeHoldDetails.onHoldAmount,
    financeHoldDetails.amountText,
  ].map(prettifyApiMoneyText).find(hasPositiveMoneyText) || "";
  const orderDetailsUrl = metadata.orderDetailsUrl
    || detail.orderDetailsUrl
    || api.orderDetailsUrl
    || buildEbayOrderDetailsUrl(orderNumber);
  const issueLane = metadata.postOrderIssueLane || api.issueLane || returnCase.case_type || "return";
  const detailsUrl = normalizeEbayWebUrl(
    metadata.detailsUrl
      || detail.detailsUrl
      || api.detailsUrl
      || financeHoldDetails.requestDetailsUrl
      || financeHoldDetails.detailsUrl
      || "",
  ) || buildEbayPostOrderIssueUrl(requestId, issueLane);
  return {
    requestId,
    issueLane,
    orderNumber,
    orderDetailsUrl,
    buyerUsername,
    itemNumber,
    itemTitle,
    transactionId: metadata.transactionId || metadata.transaction_id || api.transactionId || firstLine.transaction_id || "",
    quantity: Number(metadata.returnQuantity || api.quantity || firstLine.quantity || 1),
    reason: returnCase.return_reason || metadata.returnReason || metadata.return_reason || api.reason || "",
    status: returnCase.ebay_status || metadata.returnStatus || metadata.returnState || api.status || api.state || returnCase.status || "",
    actionDue: metadata.returnAction || api.actionDue || "",
    dueAt: returnCase.ebay_due_at || metadata.returnDueAt || api.dueAt || "",
    requestedAt: metadata.returnInitiated || api.requestedAt || returnCase.opened_at || "",
    buyerComment: metadata.buyerComment || detail.buyerComment || api.buyerComment || "",
    requestAmount,
    onHoldAmount,
    detailsUrl,
    financeHoldDetails,
    apiDetailsText: metadata.apiDetailsText || api.apiDetailsText || "",
  };
}

function parseReturnDateText(value = "", referenceValue = "") {
  const text = String(value || "").trim();
  if (!text) return null;
  const match = text.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:,\s*(\d{4}))?\b/);
  if (!match) return null;

  const monthNames = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
  };
  const month = monthNames[match[1].toLowerCase()];
  const day = Number(match[2]);
  if (month === undefined || !day) return null;

  const reference = referenceValue ? parseReturnDateText(referenceValue) : null;
  let year = match[3] ? Number(match[3]) : reference?.getFullYear?.() || new Date().getFullYear();
  let date = new Date(year, month, day, 23, 59, 59, 999);
  if (!match[3] && reference && date < reference) {
    year += 1;
    date = new Date(year, month, day, 23, 59, 59, 999);
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

function getReturnTaskDueInfo(task = {}) {
  const metadata = getReturnTaskPayload(task);
  const rawDue = task.due_at || metadata.returnDueAt || metadata.return_due_at || "";
  const parsedDue = rawDue ? new Date(rawDue) : parseReturnDateText(metadata.returnAction || metadata.return_action, metadata.returnInitiated || metadata.return_initiated);
  const hasDue = parsedDue && !Number.isNaN(parsedDue.getTime());
  const tracking = getReturnTaskTrackingNumber(task);
  const stage = getReturnTaskLifecycleStage(task);
  const actionText = stage === "delivered"
    ? "Return delivered / ready for inspection"
    : stage === "shipped"
    ? tracking ? `Return shipped - ${tracking}` : "Return shipped back by buyer"
    : stage === "ready_to_ship"
    ? "Return ready for buyer shipment"
    : metadata.returnAction || metadata.return_action || "";
  return {
    date: hasDue ? parsedDue : null,
    iso: hasDue ? parsedDue.toISOString() : "",
    label: hasDue ? formatDateOnly(parsedDue) : "No response deadline captured",
    sourceText: actionText || (task.due_at ? "OG task due date" : ""),
  };
}

function getReturnTaskTrackingNumber(task = {}) {
  const metadata = getReturnTaskPayload(task);
  const detail = metadata.returnDetails || {};
  const returnCase = getReturnTaskCase(task);
  return [
    metadata.returnTrackingNumber,
    metadata.return_tracking_number,
    detail.trackingNumber,
    detail.tracking_number,
    metadata.trackingNumber,
    returnCase.return_tracking_number,
  ].map((value) => String(value || "").trim()).find(Boolean) || "";
}

function normalizeReturnApiToken(value = "") {
  return String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
}

const RETURN_TASK_DELIVERED_MARKERS = [
  "ITEM_DELIVERED",
  "RETURN_DELIVERED",
  "DELIVERED",
  "RECEIVED_BY_SELLER",
  "SELLER_MARK_AS_RECEIVED",
];

const RETURN_TASK_SHIPPED_MARKERS = [
  "BUYER_SHIPPED",
  "RETURN_SHIPPED",
  "ITEM_SHIPPED",
  "SHIPPED",
  "IN_TRANSIT",
  "ON_ITS_WAY",
  "ON ITS WAY",
  "ITEM_ON_THE_WAY",
  "ITEM DELIVERED",
];

const RETURN_TASK_READY_MARKERS = [
  "READY_FOR_SHIPPING",
  "ITEM_READY_TO_SHIP",
  "RETURN_READY_TO_SHIP",
  "READY_TO_SHIP",
];

const RETURN_TASK_DECISION_MARKERS = [
  "SELLER_APPROVE_REQUEST",
  "SELLER_DECLINE_REQUEST",
  "SELLER_OFFER_PARTIAL_REFUND",
  "SELLER_OFFER_REPLACEMENT",
  "SELLER_ACCEPT",
  "SELLER_DECIDE",
  "SELLER_RESPOND",
  "SELLER_UPLOAD",
];

const RETURN_TASK_INTAKE_DUE_MARKERS = [
  "SELLER_MARK_AS_RECEIVED",
  "SELLER_RECEIVE_ITEM",
  "SELLER_CONFIRM_RECEIPT",
];

function getReturnTaskLifecycleText(task = {}) {
  const metadata = getReturnTaskPayload(task);
  return [
    metadata.returnStatus,
    metadata.return_status,
    metadata.returnState,
    metadata.return_state,
    metadata.buyerActionDue,
    metadata.buyer_action_due,
    metadata.returnAction,
    metadata.return_action,
    getReturnTaskTrackingNumber(task),
  ].map((value) => normalizeReturnApiToken(value)).filter(Boolean).join(" ");
}

function getReturnTaskLifecycleStage(task = {}) {
  const metadata = getReturnTaskPayload(task);
  const explicit = normalizeReturnApiToken(metadata.returnLifecycleStage || metadata.return_lifecycle_stage);
  if (explicit) return explicit.toLowerCase();

  const text = getReturnTaskLifecycleText(task);
  if (text.includes("CANCEL")) return "cancelled";
  if (text.includes("CLOSED")) return "closed";
  if (RETURN_TASK_DELIVERED_MARKERS.some((marker) => text.includes(marker))) return "delivered";
  if (getReturnTaskTrackingNumber(task) || RETURN_TASK_SHIPPED_MARKERS.some((marker) => text.includes(marker))) return "shipped";
  if (RETURN_TASK_READY_MARKERS.some((marker) => text.includes(marker))) return "ready_to_ship";

  const sellerDue = normalizeReturnApiToken(metadata.sellerActionDue || metadata.seller_action_due || metadata.returnAction || metadata.return_action);
  if (!sellerDue.includes("SELLER_")) return "requested";
  if (RETURN_TASK_INTAKE_DUE_MARKERS.some((marker) => sellerDue.includes(marker))) return "delivered";
  if (RETURN_TASK_DECISION_MARKERS.some((marker) => sellerDue.includes(marker))) return "decision";
  return "requested";
}

function returnTaskNeedsSellerDecision(task = {}) {
  return getReturnTaskLifecycleStage(task) === "decision";
}

function returnTaskShipmentStarted(task = {}) {
  return ["delivered", "shipped"].includes(getReturnTaskLifecycleStage(task));
}

function returnTaskReadyForShipment(task = {}) {
  return getReturnTaskLifecycleStage(task) === "ready_to_ship";
}

function getReturnTaskDisplayInfo(task = {}) {
  const stage = getReturnTaskLifecycleStage(task);
  if (stage === "decision") {
    return {
      taskType: "return_review",
      title: "Decide eBay return request",
      question: "Open the eBay return and decide how to proceed before intake. Approve, decline, refund, message, or dispute on eBay as needed; keep OG open until the next action is clear.",
    };
  }
  if (stage === "delivered") {
    return {
      taskType: "return_intake",
      title: "Inspect returned eBay item",
      question: "eBay shows the return was delivered or is ready for seller receipt. Inspect the item, attach evidence photos, add condition notes, choose a disposition/location, then refund or dispute on eBay as appropriate.",
    };
  }
  if (stage === "shipped") {
    return {
      taskType: "return_intake",
      title: "Receive returned eBay item",
      question: "eBay shows the buyer has shipped the item back. Keep this open until arrival, then mark it received in eBay, inspect it, attach evidence photos, add condition notes, choose a disposition/location, or route it to dispute/admin review.",
    };
  }
  if (stage === "ready_to_ship") {
    return {
      taskType: "return_intake",
      title: "Monitor eBay return shipment",
      question: "eBay shows the return is approved or ready for buyer shipment. Keep OG open, monitor eBay for tracking/arrival, then inspect and assign location when the item comes back.",
    };
  }
  return {
    taskType: task.task_type,
    title: task.title || "Return task",
    question: task.question || "No question recorded.",
  };
}

function getReturnTaskRequestedLabel(task = {}) {
  const metadata = getReturnTaskPayload(task);
  const requested = metadata.returnInitiated || metadata.return_initiated || "";
  const requestedDate = parseReturnDateText(requested);
  if (requestedDate) return formatDateOnly(requestedDate);
  return requested || formatDateOnly(getReturnTaskCase(task).opened_at);
}

function sanitizeReturnComplaintImageRecord(image = {}) {
  const copy = { ...(image || {}) };
  delete copy.base64;
  delete copy.dataUrl;
  delete copy.blobUrl;
  delete copy.url;
  return copy;
}

function sanitizeReturnTransferForStorage(value) {
  if (Array.isArray(value)) return value.map(sanitizeReturnTransferForStorage);
  if (!value || typeof value !== "object") return value;
  const output = {};
  Object.entries(value).forEach(([key, entry]) => {
    if (key === "base64" || key === "dataUrl") return;
    if (key === "complaintImages" || key === "ebayComplaintImages") {
      output[key] = Array.isArray(entry) ? entry.map(sanitizeReturnComplaintImageRecord) : [];
      return;
    }
    output[key] = sanitizeReturnTransferForStorage(entry);
  });
  return output;
}

function getReturnTransferComplaintImages(payload = {}) {
  const info = getReturnTransferInfo(payload);
  const detail = info.returnDetails || {};
  const images = [
    ...(Array.isArray(info.complaintImages) ? info.complaintImages : []),
    ...(Array.isArray(detail.complaintImages) ? detail.complaintImages : []),
  ].filter((image) => image?.base64);
  const byKey = new Map();
  images.forEach((image, index) => {
    const key = image.returnFileId || image.fileId || `${image.mimeType || ""}:${image.size || ""}:${index}`;
    if (!byKey.has(key)) byKey.set(key, image);
  });
  return [...byKey.values()];
}

function getReturnComplaintImageExtension(image = {}, blob = null) {
  const value = `${image.filename || ""} ${image.mimeType || image.mime_type || ""} ${blob?.type || ""}`.toLowerCase();
  if (value.includes("png")) return "png";
  if (value.includes("webp")) return "webp";
  if (value.includes("gif")) return "gif";
  if (value.includes("heic")) return "heic";
  if (value.includes("heif")) return "heif";
  return "jpg";
}

async function uploadEbayComplaintImagesFromTransfer(payload = {}) {
  const images = getReturnTransferComplaintImages(payload);
  if (!images.length) return [];
  const info = getReturnTransferInfo(payload);
  const returnSegment = safeStorageSegment(info.returnId || info.itemNumber || info.buyerUsername || "return", "return");
  const uploaded = [];

  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    const blob = base64ToBlob(image.base64, image.mimeType || image.mime_type || "image/jpeg");
    const extension = getReturnComplaintImageExtension(image, blob);
    const imageSegment = safeStorageSegment(image.returnFileId || image.fileId || `photo-${index + 1}`, `photo-${index + 1}`);
    const path = [
      "returns",
      "ebay-complaints",
      returnSegment,
      `${imageSegment}.${extension}`,
    ].join("/");

    const { error } = await supabase.storage
      .from(EBAY_RETURN_EVIDENCE_BUCKET)
      .upload(path, blob, {
        contentType: blob.type || image.mimeType || "image/jpeg",
        upsert: false,
      });
    if (error && !/already exists|duplicate|exists/i.test(error.message || "")) {
      throw new Error(error.message || `Could not save eBay complaint photo ${index + 1}.`);
    }
    uploaded.push({
      bucket: EBAY_RETURN_EVIDENCE_BUCKET,
      path,
      source: "ebay_buyer_complaint",
      returnFileId: image.returnFileId || null,
      fileId: image.fileId || null,
      sortOrder: index,
      label: `Buyer complaint photo ${index + 1}`,
      mime_type: blob.type || image.mimeType || "image/jpeg",
      size_bytes: blob.size || image.size || 0,
      uploaded_at: new Date().toISOString(),
    });
  }

  return uploaded;
}

function buildReturnExportMetadataPatch(payload = {}, options = {}) {
  const info = getReturnTransferInfo(payload);
  const detail = sanitizeReturnTransferForStorage(info.returnDetails || {});
  const uploadedComplaintImages = Array.isArray(options.complaintImages) ? options.complaintImages : [];
  const capturedComplaintImages = getReturnTransferComplaintImages(payload).map(sanitizeReturnComplaintImageRecord);
  const complaintImages = uploadedComplaintImages.length ? uploadedComplaintImages : capturedComplaintImages;
  const dueInfo = {
    date: parseReturnDateText(info.returnAction, info.returnInitiated),
  };
  const dueAt = dueInfo.date && !Number.isNaN(dueInfo.date.getTime()) ? dueInfo.date.toISOString() : "";
  const refundAmount = parseMoney(info.refundText);
  return {
    returnDueAt: dueAt || null,
    returnDueText: info.returnAction || null,
    refundAmount: refundAmount || null,
    buyerComment: info.buyerComment || detail.buyerComment || null,
    requestAmount: info.requestAmount || detail.requestAmount || null,
    onHoldAmount: info.onHoldAmount || detail.onHoldAmount || null,
    orderDetailsUrl: info.orderDetailsUrl || detail.orderDetailsUrl || null,
    videoReceiptUrl: info.videoReceiptUrl || detail.videoReceiptUrl || null,
    itemImageUrl: info.itemImageUrl || detail.itemImageUrl || null,
    datePurchased: info.datePurchased || detail.datePurchased || null,
    returnFileIds: info.returnFileIds || detail.returnFileIds || [],
    complaintBlobUrls: info.complaintBlobUrls || detail.complaintBlobUrls || [],
    complaintImages,
    complaintImageCount: complaintImages.length || Number(detail.complaintImageCount || 0) || null,
    returnDetails: {
      ...(detail || {}),
      complaintImages,
      complaintImageCount: complaintImages.length || Number(detail.complaintImageCount || 0) || null,
    },
    exportMetadataUpdatedAt: new Date().toISOString(),
  };
}

async function enrichReturnTaskFromTransfer(taskId, payload = {}) {
  if (!taskId) return null;
  let complaintImages = [];
  try {
    complaintImages = await uploadEbayComplaintImagesFromTransfer(payload);
  } catch (error) {
    console.warn("Could not upload eBay complaint photos:", error);
  }
  const patch = buildReturnExportMetadataPatch(payload, { complaintImages });
  const dueAt = patch.returnDueAt || null;
  const hasPatch = Object.values(patch).some((value) => value !== null && value !== "");
  if (!hasPatch && !dueAt) return null;

  const { data, error } = await supabase.rpc("update_ebay_return_task_export_metadata", {
    _task_id: taskId,
    _due_at: dueAt,
    _metadata_patch: patch,
    _notes: "Return metadata updated from eBay return export.",
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw error;
  return data || null;
}

function findExistingReturnTaskForTransfer(payload = {}, lines = [], taskType = "") {
  const info = getReturnTransferInfo(payload);
  const returnId = normalizeReturnLookup(info.returnId || payload.metadata?.returnId);
  const buyer = normalizeReturnLookup(info.buyerUsername || payload.metadata?.buyerUsername);
  const itemNumber = normalizeReturnLookup(info.itemNumber || payload.metadata?.itemNumber);
  const orderIds = new Set(lines.map((line) => line.order?.id || line.order_id).filter(Boolean));

  return state.returnTasks.find((task) => {
    if (taskType && task.task_type !== taskType) return false;
    const returnCase = getReturnTaskCase(task);
    const metadata = getReturnTaskPayload(task);
    const taskReturnId = normalizeReturnLookup(returnCase.ebay_return_id || metadata.returnId || metadata.ebayReturnId);
    if (returnId && taskReturnId && taskReturnId !== returnId) return false;

    if (taskType === "return_intake") {
      return Boolean(
        returnId && taskReturnId === returnId
        || orderIds.has(task.order_id)
        || orderIds.has(returnCase.order_id)
      );
    }

    if (taskType === "return_review") {
      if (returnCase.case_type !== "unmatched_legacy" && metadata.caseType !== "unmatched_legacy") return false;
      if (returnId && taskReturnId === returnId) return true;
      const taskBuyer = normalizeReturnLookup(returnCase.buyer_username || metadata.buyerUsername);
      const taskItem = normalizeReturnLookup(metadata.itemNumber || metadata.item_number);
      return Boolean(itemNumber && buyer && taskItem === itemNumber && taskBuyer === buyer);
    }

    return Boolean(returnId && taskReturnId === returnId);
  }) || null;
}

async function ensureReturnTaskForTransfer(payload = {}, lines = [], options = {}) {
  const info = getReturnTransferInfo(payload);
  const storedInfo = sanitizeReturnTransferForStorage(info);
  const firstLine = lines[0];
  const order = firstLine?.order || {};
  if (!order.id) return null;
  const lineIds = lines.map((line) => line.id).filter(Boolean);
  const existingTask = findExistingReturnTaskForTransfer(payload, lines, "return_intake");
  if (isClosedReturnTask(existingTask)) {
    return {
      return_case_id: existingTask.return_case_id || getReturnTaskCase(existingTask).id || null,
      task_id: existingTask.id,
      duplicateResolved: true,
      taskStatus: existingTask.status,
    };
  }
  const { data, error } = await supabase.rpc("open_ebay_return_case", {
    _order_id: order.id,
    _order_line_ids: lineIds,
    _order_number: order.order_number || null,
    _ebay_return_id: info.returnId || null,
    _buyer_username: info.buyerUsername || order.buyer_username || null,
    _return_reason: info.returnReason || null,
    _notes: buildReturnTransferNote(info) || null,
    _raw_payload: {
      ...(storedInfo || {}),
      transferId: payload.transferId || null,
      matchedLineIds: lineIds,
      matchedOrderNumber: order.order_number || null,
    },
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] || {} : data || {};
  if (result.task_id) {
    await enrichReturnTaskFromTransfer(result.task_id, payload).catch((metadataError) => {
      console.warn("Could not save parsed eBay return deadline/value metadata:", metadataError);
    });
  }
  if (options.refreshQueue !== false) {
    await loadReturnQueue().catch((queueError) => {
      console.warn("Could not refresh return task queue after opening eBay return:", queueError);
    });
  }
  return result;
}

async function ensureUnmatchedReturnTaskForTransfer(payload = {}, options = {}) {
  const info = getReturnTransferInfo(payload);
  const metadata = payload.metadata || {};
  const existingTask = findExistingReturnTaskForTransfer(payload, [], "return_review");
  if (isClosedReturnTask(existingTask)) {
    return {
      return_case_id: existingTask.return_case_id || getReturnTaskCase(existingTask).id || null,
      task_id: existingTask.id,
      duplicateResolved: true,
      taskStatus: existingTask.status,
    };
  }
  const storedInfo = sanitizeReturnTransferForStorage(info);
  const storedMetadata = sanitizeReturnTransferForStorage(metadata);
  const rawPayload = {
    ...storedMetadata,
    ...storedInfo,
    transferId: payload.transferId || null,
    matchedLineIds: [],
    unmatchedReason: "No matching fulfilled OG order line was found.",
  };
  const { data, error } = await supabase.rpc("open_unmatched_ebay_return_case", {
    _ebay_return_id: info.returnId || metadata.returnId || null,
    _buyer_username: info.buyerUsername || metadata.buyerUsername || null,
    _item_number: info.itemNumber || metadata.itemNumber || null,
    _item_title: info.itemTitle || metadata.itemTitle || null,
    _transaction_id: info.transactionId || metadata.transactionId || null,
    _return_reason: info.returnReason || metadata.returnReason || null,
    _return_status: info.returnStatus || metadata.returnStatus || null,
    _return_action: info.returnAction || metadata.returnAction || null,
    _return_initiated: info.returnInitiated || metadata.returnInitiated || null,
    _refund_text: info.refundText || metadata.refundText || null,
    _details_url: info.detailsUrl || metadata.detailsUrl || null,
    _page_url: info.pageUrl || metadata.pageUrl || null,
    _notes: buildUnmatchedReturnTransferNote(info) || null,
    _raw_payload: rawPayload,
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] || {} : data || {};
  if (result.task_id) {
    await enrichReturnTaskFromTransfer(result.task_id, payload).catch((metadataError) => {
      console.warn("Could not save parsed unmatched eBay return deadline/value metadata:", metadataError);
    });
  }
  if (options.refreshQueue !== false) {
    await loadReturnQueue().catch((queueError) => {
      console.warn("Could not refresh return task queue after opening unmatched eBay return:", queueError);
    });
  }
  return result;
}

function getReturnLineField(attribute, lineId) {
  return [...document.querySelectorAll(`[${attribute}]`)]
    .find((element) => element.getAttribute(attribute) === lineId) || null;
}

async function finishReturnIntake(caseId, message) {
  closeReturnIntakeModal();
  state.busy = false;
  if (isReturnsWorkbenchPage()) await window.OGCustomerIssues?.openReceivedCase(caseId);
  else await loadOrderHistory();
  await loadReturnQueue();
  const notice = $("issues-feedback");
  if (notice) { notice.textContent = message; notice.classList.remove("is-error"); }
}

async function confirmReturnIntake() {
  if (state.busy) return;
  const selectedLines = getReturnModalLines().filter((line) => state.returnSelectedLineIds.has(line.id));
  const errorEl = $("return-error");
  const files = [...($("return-evidence-photo")?.files || [])].filter(isAcceptedHistoryEvidenceFile);
  const selectedPhotos = getSelectedReturnEvidencePhotos();

  if (!selectedLines.length) {
    if (errorEl) errorEl.textContent = "Select at least one returned line.";
    return;
  }
  const method = $("return-method").value;
  const request = {
    _line_ids: selectedLines.map(line => line.id),
    _ebay_id: $("return-ebay-id")?.value || null,
    _reason: $("return-reason")?.value || null,
  };
  if (method === "expected") {
    try {
      state.busy = true;
      $("confirm-return-intake").disabled = $("return-method").disabled = true;
      $("return-error").textContent = "";
      setReturnIntakeStatus("Saving planned drop-off...");
      const { data, error } = await supabase.rpc("plan_customer_dropoff", { ...request, _case_id: state.returnIntakeCaseId });
      if (error) throw error;
      if (!data?.id) throw new Error("Check Returns before trying again.");
      await finishReturnIntake(data.id, "Awaiting in-person drop-off. Receive the items when the customer arrives.");
    } catch (error) {
      setReturnIntakeStatus(error.message || "Could not save this drop-off.", "error");
    } finally {
      state.busy = false;
      $("confirm-return-intake").disabled = $("return-method").disabled = false;
    }
    return;
  }
  const inPerson = method === "in_person";
  if (!files.length && !selectedPhotos.length) {
    if (errorEl) errorEl.textContent = "Attach at least one return evidence photo or video.";
    return;
  }

  const returnItems = selectedLines.map((line) => {
    const disposition = getReturnLineField("data-return-disposition", line.id)?.value || "admin_review";
    return {
      order_line_id: line.id,
      ...(inPerson ? {return_method: "in_person"} : {}),
      received_quantity: Number(getReturnLineField("data-return-qty", line.id)?.value || 0),
      condition_received: getReturnLineField("data-return-condition", line.id)?.value || "unknown",
      disposition,
      destination_location_id: disposition === "restock" ? state.returnDestinationLocation?.id || null : null,
      notes: getReturnLineField("data-return-line-note", line.id)?.value || "",
    };
  });

  if (inPerson && !returnItems.some(item => item.received_quantity > 0 && !["missing","refund_only"].includes(item.disposition))) {
    errorEl.textContent = "Enter the quantity handed to you, or choose In person · expected later.";
    return;
  }
  const generalNote = $("return-note")?.value.trim();
  if (returnItems.some(item => (item.received_quantity === 0 || ["damaged","wrong_item","missing","admin_review","refund_only"].includes(item.disposition) || ["damaged","missing_parts","wrong_item"].includes(item.condition_received)) && !item.notes.trim() && !generalNote)) {
    if (errorEl) errorEl.textContent = "Explain what is missing, damaged, incorrect or needs a decision in the item or package notes.";
    $("return-note")?.focus(); return;
  }
  if (returnItems.some(item => ["restock","received_no_restock"].includes(item.disposition) && !["new","used_good"].includes(item.condition_received))) {
    if (errorEl) errorEl.textContent = "Confirm Good / sellable or New / unopened for inspected items. If you have not checked the item yet, choose Hold for inspection."; return;
  }
  const needsRestockDestination = returnItems.some((item) => item.disposition === "restock");
  if (needsRestockDestination && !state.returnDestinationLocation?.id) {
    if (errorEl) errorEl.textContent = "Choose a restock destination before saving restocked items.";
    $("return-destination-scan")?.focus();
    return;
  }

  try {
    state.busy = true;
    $("confirm-return-intake").disabled = $("return-method").disabled = true;
    if (errorEl) errorEl.textContent = "";
    setReturnIntakeStatus("Uploading return evidence...");

    const orderNumbers = [...new Set(selectedLines.map((line) => line.order?.order_number).filter(Boolean))];
    const evidencePhotos = await persistReturnEvidencePhotos(files, orderNumbers);

    setReturnIntakeStatus("Saving return and inventory audit...");
    if (!state.returnIntakeCaseId) {
      const prepared = await supabase.rpc("prepare_customer_return", request);
      if (prepared.error) throw prepared.error;
      state.returnIntakeCaseId = prepared.data;
    }
    const { data, error } = await supabase.rpc("receive_customer_return", {
      _request_id: state.returnIntakeRequestId, _case_id: state.returnIntakeCaseId,
      _items: returnItems, _evidence: evidencePhotos, _notes: [$("return-reason")?.value ? `Intake reason: ${$("return-reason").selectedOptions[0].textContent}` : "", generalNote].filter(Boolean).join("\n") || null, _tracking: inPerson ? null : $("return-tracking")?.value || null,
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] || {} : data || {};
    setReturnIntakeStatus(`Return saved. ${Number(result.restocked_units || 0).toLocaleString()} unit${Number(result.restocked_units || 0) === 1 ? "" : "s"} restocked.`, "success");
    await finishReturnIntake(state.returnIntakeCaseId, `${inPerson ? "In-person return" : "Return"} and evidence saved. ${Number(result.restocked_units || 0) ? `${Number(result.restocked_units)} units restocked.` : "Inventory unchanged."} Create a task below if someone needs to act, or scan the next package.`);
  } catch (error) {
    console.error("Return intake failed:", error);
    if (errorEl) errorEl.textContent = error.message || "Could not save this return.";
    setReturnIntakeStatus(error.message || "Could not save this return.", "error");
  } finally {
    state.busy = false;
    $("confirm-return-intake").disabled = $("return-method").disabled = false;
  }
}

function normalizeEbayOrderNumber(value) {
  const match = String(value || "").match(/\b\d{2}-\d{5}-\d{5}\b/);
  return match ? match[0] : "";
}

function base64ToBlob(base64, mimeType = "application/pdf") {
  const binary = atob(String(base64 || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType || "application/pdf" });
}

function safeStorageSegment(value, fallback = "value") {
  const cleaned = String(value || "")
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
  return cleaned || fallback;
}

function parseHistoryOrderNumbers(value) {
  const values = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(values
    .map((entry) => normalizeEbayOrderNumber(entry))
    .filter(Boolean))];
}

function getHistoryOrdersByNumbers(orderNumbers) {
  const wanted = new Set(parseHistoryOrderNumbers(orderNumbers));
  const orders = new Map();
  state.lines.forEach((line) => {
    const order = line.order || {};
    const orderNumber = normalizeEbayOrderNumber(order.order_number);
    if (!wanted.has(orderNumber)) return;
    const key = order.id || orderNumber;
    if (!orders.has(key)) orders.set(key, order);
  });
  return [...orders.values()];
}

function getHistoryLinesByOrderNumbers(orderNumbers) {
  const wanted = new Set(parseHistoryOrderNumbers(orderNumbers));
  return state.lines.filter((line) => wanted.has(normalizeEbayOrderNumber(line.order?.order_number)));
}

function getHistoryLabelOrderDetails(orderNumbers = []) {
  const wanted = parseHistoryOrderNumbers(orderNumbers);
  const lineGroups = new Map();
  getHistoryLinesByOrderNumbers(wanted).forEach((line) => {
    const orderNumber = normalizeEbayOrderNumber(line.order?.order_number);
    if (!orderNumber) return;
    if (!lineGroups.has(orderNumber)) {
      lineGroups.set(orderNumber, {
        orderNumber,
        buyerUsername: line.order?.buyer_username || "",
        salesRecordNumber: line.order?.sales_record_number || "",
        itemNumbers: new Set(),
        transactionIds: new Set(),
      });
    }
    const group = lineGroups.get(orderNumber);
    if (!group.buyerUsername && line.order?.buyer_username) group.buyerUsername = line.order.buyer_username;
    if (!group.salesRecordNumber && line.order?.sales_record_number) group.salesRecordNumber = line.order.sales_record_number;
    if (line.item_number) group.itemNumbers.add(line.item_number);
    if (line.transaction_id) group.transactionIds.add(line.transaction_id);
  });

  return wanted.map((orderNumber) => lineGroups.get(orderNumber) || {
    orderNumber,
    buyerUsername: "",
    salesRecordNumber: "",
    itemNumbers: new Set(),
    transactionIds: new Set(),
  });
}

function renderHistoryLabelOrderList(orderNumbers = []) {
  const details = getHistoryLabelOrderDetails(orderNumbers);
  if (!details.length) return "";

  return `
    <div class="history-label-order-list" aria-label="Orders covered by this shipping label">
      ${details.map((entry) => {
        const itemNumbers = [...entry.itemNumbers].filter(Boolean);
        const transactionIds = [...entry.transactionIds].filter(Boolean);
        return `
          <article>
            <strong>${escapeHtml(entry.buyerUsername || "No buyer username")}</strong>
            <span>Order: ${escapeHtml(entry.orderNumber || "-")}</span>
            <span>Action #: ${escapeHtml(itemNumbers.join(", ") || transactionIds.join(", ") || "-")}</span>
            ${entry.salesRecordNumber ? `<span>Sales record: ${escapeHtml(entry.salesRecordNumber)}</span>` : ""}
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function getHistoryLabelTarget(orderNumbers) {
  const normalized = parseHistoryOrderNumbers(orderNumbers);
  const orders = getHistoryOrdersByNumbers(normalized);
  if (!orders.length) return null;
  const targetOrderNumbers = normalized.length ? normalized : getOrderNumbersFromOrders(orders);
  return {
    orderNumbers: targetOrderNumbers,
    orders,
    primaryOrder: getAttachedHistoryOrder(orders) || orders[0],
  };
}

function getAwaitingHistoryLabelOrder(target = state.awaitingLabelGroup) {
  if (!target) return null;
  return getAttachedHistoryOrder(target.orders || []) || target.primaryOrder || target.orders?.[0] || null;
}

function setHistoryLabelStatus(message = "", type = "info") {
  const status = $("history-label-status");
  if (!status) return;
  status.textContent = message || "Waiting for an eBay label transfer...";
  status.classList.toggle("is-error", type === "error");
  status.classList.toggle("is-success", type === "success");
}

function setHistoryReplaceButtonVisible(visible) {
  const button = $("replace-history-label");
  if (!button) return;
  button.classList.toggle("hidden", !visible);
  button.toggleAttribute("disabled", !visible);
}

function setHistoryExtraLabelButtonVisible(visible) {
  const button = $("add-extra-history-label");
  if (!button) return;
  button.classList.toggle("hidden", !visible);
  button.toggleAttribute("disabled", !visible || !getHistoryExtraLabelPhotoFiles().length);
}

function getHistoryExtraLabelPhotoFiles() {
  return [...($("history-extra-label-photo")?.files || [])].filter((file) => file?.type?.startsWith("image/"));
}

function resetHistoryExtraLabelPhotoPanel() {
  const input = $("history-extra-label-photo");
  if (input) input.value = "";
  const list = $("history-extra-label-photo-list");
  if (list) list.innerHTML = "";
  $("history-extra-label-photo-panel")?.classList.add("hidden");
  setHistoryExtraLabelButtonVisible(false);
}

function showHistoryExtraLabelPhotoPanel() {
  $("history-extra-label-photo-panel")?.classList.remove("hidden");
  renderHistoryExtraLabelPhotoList();
}

function renderHistoryExtraLabelPhotoList() {
  const files = getHistoryExtraLabelPhotoFiles();
  const list = $("history-extra-label-photo-list");
  if (list) {
    list.innerHTML = files.length
      ? files.map((file) => `<span>${escapeHtml(file.name || "Missing item photo")}</span>`).join("")
      : `<span>Photo required before saving extra label</span>`;
  }
  setHistoryExtraLabelButtonVisible(Boolean(state.pendingHistoryExtraLabelTransfer));
}

function renderHistoryLabelDetails(target = state.awaitingLabelGroup) {
  const details = $("history-label-details");
  const preview = $("preview-history-label");
  if (!details) return;
  const order = getAwaitingHistoryLabelOrder(target);
  const metadata = order?.label_metadata || {};
  const size = formatFileSize(metadata.size);
  const trackingText = getLabelTrackingDisplay(metadata);
  const labelPath = order?.label_file_path || "";
  const orderNumbers = target?.orderNumbers?.length ? target.orderNumbers : parseHistoryOrderNumbers(order?.order_number);
  const orderCount = orderNumbers.length || 1;
  const orderWord = orderCount === 1 ? "order" : "orders";
  preview?.classList.toggle("hidden", !labelPath);
  preview?.toggleAttribute("disabled", !labelPath);
  $('print-history-label')?.classList.toggle('hidden', !labelPath);
  $('print-history-label')?.toggleAttribute('disabled', !labelPath);
  details.innerHTML = labelPath
    ? `
      <span><strong>Orders:</strong> ${escapeHtml(orderNumbers.join(", ") || order?.order_number || "-")}</span>
      ${renderHistoryLabelOrderList(orderNumbers)}
      ${renderExtraLabelEvents(orderNumbers)}
      <span><strong>Label:</strong> Attached ${escapeHtml(formatDateTime(order.label_uploaded_at))} - covers ${orderCount} ${orderWord}${size ? ` - ${escapeHtml(size)}` : ""}</span>
      <div class="label-tracking-confirmation">
        <small>Extracted barcode / tracking number</small>
        <strong>${escapeHtml(trackingText || "Not captured yet")}</strong>
      </div>
      <span><strong>Shipment:</strong> ${escapeHtml(metadata.shipmentId || order.ebay_shipment_id || "-")}</span>
      <span><strong>Carrier:</strong> ${escapeHtml(metadata.carrier || "-")}</span>
      <span><strong>Service:</strong> ${escapeHtml(metadata.service || "-")}</span>
    `
    : `
      <span><strong>Orders:</strong> ${escapeHtml(orderNumbers.join(", ") || "-")}</span>
      ${renderHistoryLabelOrderList(orderNumbers)}
      ${renderExtraLabelEvents(orderNumbers)}
      <span>Waiting for one eBay label PDF for this grouped completion.</span>
    `;
  bindHistoryExtraLabelOpenButtons(details);
}

function openHistoryLabelModal(orderNumbers) {
  const target = getHistoryLabelTarget(orderNumbers);
  if (!target?.orders?.length) {
    window.alert("Could not find those orders in the current history view.");
    return;
  }

  state.awaitingLabelGroup = target;
  state.pendingHistoryLabelReplacement = null;
  state.pendingHistoryExtraLabelTransfer = null;
  setHistoryReplaceButtonVisible(false);
  resetHistoryExtraLabelPhotoPanel();
  if ($("done-history-label")) $("done-history-label").textContent = "Done";
  const attachedOrder = getAttachedHistoryOrder(target.orders);
  const orderCount = target.orderNumbers.length || target.orders.length;
  const orderWord = orderCount === 1 ? "order" : "orders";
  $("history-label-title").textContent = attachedOrder?.label_file_path ? "Shipping label" : "Add shipping label";
  $("history-label-subtitle").textContent = `Receiver armed for this grouped completion (${orderCount} ${orderWord}). Open the matching eBay label-ready page and click Send Label to OG.`;
  setHistoryLabelStatus(attachedOrder?.label_file_path ? "A shipping label is already attached to this group. You can replace it by sending a new label from eBay." : "Waiting for an eBay label transfer...");
  renderHistoryLabelDetails(target);
  openModal("history-label-modal");
  setTimeout(() => $("close-history-label-modal")?.focus(), 80);
}

function getRequestedHistoryLabelOrderNumbers() {
  const params = new URLSearchParams(window.location.search);
  return parseHistoryOrderNumbers([
    params.get("orderId"),
    params.get("order"),
    params.get("ebayOrder"),
    ...(params.get("orderIds") || "").split(","),
  ]);
}

function getLabelTransferOrderNumbers(payload = {}) {
  const metadata = payload.metadata || {};
  return parseHistoryOrderNumbers([
    metadata.orderId,
    ...(Array.isArray(metadata.orderIds) ? metadata.orderIds : []),
    ...(Array.isArray(metadata.orderNumbers) ? metadata.orderNumbers : []),
  ]);
}

function getHistoryGroupOrderNumbersForOrder(orderNumber) {
  const normalized = normalizeEbayOrderNumber(orderNumber);
  if (!normalized) return [];
  const groups = buildHistoryGroups(state.lines);
  const group = groups.find((entry) =>
    entry.lines.some((line) => normalizeEbayOrderNumber(line.order?.order_number) === normalized)
  );
  if (!group) return [];
  return getOrderNumbersFromOrders(getUniqueOrdersFromLines(group.lines));
}

function openHistoryLabelReceiverForOrders(orderNumbers) {
  const normalized = parseHistoryOrderNumbers(orderNumbers);
  if (!normalized.length) return false;
  const groupOrderNumbers = normalized.flatMap(getHistoryGroupOrderNumbersForOrder);
  const targetNumbers = groupOrderNumbers.length ? [...new Set(groupOrderNumbers)] : normalized;
  const target = getHistoryLabelTarget(targetNumbers);
  if (!target?.orders?.length) return false;
  openHistoryLabelModal(target.orderNumbers);
  return true;
}

function applyHistoryLabelLaunchSelection() {
  const params = new URLSearchParams(window.location.search);
  if (!params.get("labelTransferId")) return;
  const orderNumbers = getRequestedHistoryLabelOrderNumbers();
  if (!orderNumbers.length) return;
  openHistoryLabelReceiverForOrders(orderNumbers);
}

function clearOneTimeReturnTransferParams(paramNames = []) {
  if (!paramNames.length || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    paramNames.forEach((paramName) => {
      if (!url.searchParams.has(paramName)) return;
      url.searchParams.delete(paramName);
      changed = true;
    });
    if (changed) {
      window.history.replaceState(window.history.state, document.title, `${url.pathname}${url.search}${url.hash}`);
    }
  } catch (_) {}
}

function rememberReturnExternalNavigation(link) {
  if (!link) return;
  const marker = {
    taskId: link.dataset.returnExternalLink || "",
    returnId: link.dataset.returnExternalReturnId || "",
    orderNumber: link.dataset.returnExternalOrderNumber || "",
    buyer: link.dataset.returnExternalBuyer || "",
    itemNumber: link.dataset.returnExternalItemNumber || "",
    searchValue: $("return-task-search")?.value || "",
    createdAt: Date.now(),
  };
  try {
    sessionStorage.setItem(RETURN_EXTERNAL_NAV_RESTORE_KEY, JSON.stringify(marker));
  } catch (_) {}
  clearOneTimeReturnTransferParams(["returnTaskId"]);
}

function maybeRestoreReturnQueueAfterExternalNavigation() {
  let marker = null;
  try {
    marker = JSON.parse(sessionStorage.getItem(RETURN_EXTERNAL_NAV_RESTORE_KEY) || "null");
  } catch (_) {
    marker = null;
  }
  if (!marker) return;

  const tooOld = Date.now() - Number(marker.createdAt || 0) > 10 * 60 * 1000;
  try {
    sessionStorage.removeItem(RETURN_EXTERNAL_NAV_RESTORE_KEY);
  } catch (_) {}
  if (tooOld || !$("return-task-search")) return;

  const currentSearch = String($("return-task-search").value || "").trim().toLowerCase();
  const transientTerms = [
    marker.searchValue,
    marker.returnId,
    marker.orderNumber,
    marker.itemNumber,
    marker.buyer,
  ].map((value) => String(value || "").trim().toLowerCase()).filter(Boolean);
  if (currentSearch && transientTerms.includes(currentSearch)) {
    $("return-task-search").value = "";
    renderReturnQueue();
  }
}

function applyHistoryBuyerLaunchSearch() {
  const params = new URLSearchParams(window.location.search);
  const buyer = String(params.get("buyer") || "").trim();
  if (!buyer || state.historyBuyerSearchApplied) return;
  const search = $("history-search");
  if (!search) return;
  search.value = buyer;
  state.historySearchUserEdited = true;
  state.historyBuyerSearchApplied = true;
}

function getInitialHistoryFocusFromParams(params) {
  const orderNumber = normalizeEbayOrderNumber(
    params.get("focusOrder") ||
    params.get("orderNumber") ||
    params.get("orderId") ||
    params.get("order") ||
    params.get("ebayOrder")
  );
  const lineId = String(
    params.get("focusLineId") ||
    params.get("orderLineId") ||
    params.get("lineId") ||
    ""
  ).trim();
  const itemNumber = String(params.get("focusItemNumber") || params.get("itemNumber") || "").trim();
  const transactionId = String(params.get("focusTransactionId") || params.get("transactionId") || "").trim();
  if (!orderNumber && !lineId && !itemNumber && !transactionId) return null;
  return { orderNumber, lineId, itemNumber, transactionId };
}

function applyInitialHistorySearchParams() {
  if (isReturnsWorkbenchPage()) return;
  const params = new URLSearchParams(window.location.search);
  const focus = getInitialHistoryFocusFromParams(params);
  state.targetHistoryFocus = focus;
  state.autoExpandedHistoryFocusGroups = new Set();
  state.historyFocusScrolled = false;
  const searchValue = String(
    params.get("historySearch") ||
    params.get("orderHistorySearch") ||
    focus?.orderNumber ||
    focus?.itemNumber ||
    focus?.transactionId ||
    ""
  ).trim();
  state.targetHistoryReturnLineIds = new Set(String(params.get("returnLineIds") || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean));
  state.autoExpandedHistoryReturnLineGroups = new Set();
  if (!searchValue) return;
  const search = $("history-search");
  if (search) {
    search.value = searchValue;
    state.historySearchUserEdited = true;
  }
  const allDates = String(params.get("allDates") || params.get("historyAllDates") || "").toLowerCase();
  if (["1", "true", "yes"].includes(allDates)) {
    const allDatesToggle = $("history-buyer-all-dates");
    if (allDatesToggle) allDatesToggle.checked = true;
  }
}

async function getHistoryLabelSignedUrl(order) {
  const bucket = order?.label_storage_bucket || EBAY_LABEL_BUCKET;
  const path = order?.label_file_path || "";
  if (!path) throw new Error("No shipping label is attached yet.");
  const key = `${bucket}/${path}`;
  if (state.labelPreviewUrls.has(key)) return state.labelPreviewUrls.get(key);

  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (error) throw new Error(error.message || "Could not create a label preview link.");
  const url = data?.signedUrl || "";
  if (!url) throw new Error("Could not create a label preview link.");
  state.labelPreviewUrls.set(key, url);
  return url;
}

async function getHistoryLabelPdfObjectUrl(order) {
  const signedUrl = await getHistoryLabelSignedUrl(order);
  const response = await fetch(signedUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read the label PDF (${response.status}).`);
  const blob = await response.blob();
  const pdfBlob = blob.type === "application/pdf"
    ? blob
    : new Blob([await blob.arrayBuffer()], { type: "application/pdf" });
  return URL.createObjectURL(pdfBlob);
}

async function getHistoryLabelPdfObjectUrlFromPath(bucket, path) {
  if (!path) throw new Error("No shipping label file path is available.");
  const { data, error } = await supabase.storage.from(bucket || EBAY_LABEL_BUCKET).createSignedUrl(path, 60 * 60);
  if (error) throw new Error(error.message || "Could not create a label preview link.");
  const signedUrl = data?.signedUrl || "";
  if (!signedUrl) throw new Error("Could not create a label preview link.");
  const response = await fetch(signedUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read the label PDF (${response.status}).`);
  const blob = await response.blob();
  const pdfBlob = blob.type === "application/pdf"
    ? blob
    : new Blob([await blob.arrayBuffer()], { type: "application/pdf" });
  return URL.createObjectURL(pdfBlob);
}

function writeHistoryLabelPreviewWindow(previewWindow, objectUrl, title = "Shipping label") {
  if (!previewWindow || previewWindow.closed) {
    window.open(objectUrl, "_blank", "noopener,noreferrer");
    return;
  }

  const safeTitle = escapeHtml(title || "Shipping label");
  previewWindow.document.open();
  previewWindow.document.write(`<!doctype html>
    <html>
      <head>
        <title>${safeTitle}</title>
        <style>
          html, body { margin: 0; height: 100%; background: #111; }
          iframe { border: 0; width: 100%; height: 100%; display: block; }
        </style>
      </head>
      <body>
        <iframe src="${objectUrl}" title="${safeTitle}"></iframe>
      </body>
    </html>`);
  previewWindow.document.close();
}

async function openHistoryLabelWindow(order, targetWindow = null) {
  let previewWindow = targetWindow;
  try {
    if (!previewWindow || previewWindow.closed) {
      previewWindow = window.open("about:blank", "_blank");
    }
    if (previewWindow) previewWindow.opener = null;
    if (previewWindow && !previewWindow.closed) {
      previewWindow.document.body.innerHTML = "<p style=\"font: 16px sans-serif; padding: 24px;\">Loading shipping label...</p>";
    }
    const objectUrl = await getHistoryLabelPdfObjectUrl(order);
    writeHistoryLabelPreviewWindow(previewWindow, objectUrl, `Shipping label ${order?.order_number || ""}`.trim());
  } catch (error) {
    if (previewWindow && !previewWindow.closed) previewWindow.close();
    throw error;
  }
}

function handleHistoryLabelButtonClick(orderNumber) {
  openHistoryLabelModal(orderNumber);
}

function handleHistoryExtraLabelButtonClick(orderNumber) {
  openHistoryLabelModal(orderNumber);
  $("history-label-title").textContent = "Add extra shipping label";
  $("history-label-subtitle").textContent = "Use this when a closed order needs a second label because articles were forgotten. Send the new eBay label, then attach a proof photo of the missing items.";
}

function handleOpenHistoryLabelButtonClick(orderNumber) {
  const target = getHistoryLabelTarget(orderNumber);
  const order = getAttachedHistoryOrder(target?.orders || []);
  if (!order?.id) {
    window.alert("No shipping label is attached to this grouped completion yet.");
    return;
  }
  const previewWindow = window.open("about:blank", "_blank");
  if (previewWindow) previewWindow.opener = null;
  openHistoryLabelWindow(order, previewWindow).catch((error) => {
    window.alert(error.message || "Could not open the shipping label.");
  });
}

function closeHistoryLabelModal() {
  cancelPendingHistoryExtraLabel();
  cancelPendingHistoryLabelReplacement();
  state.awaitingLabelGroup = null;
  setHistoryReplaceButtonVisible(false);
  resetHistoryExtraLabelPhotoPanel();
  if ($("done-history-label")) $("done-history-label").textContent = "Done";
  closeModal("history-label-modal");
}

function postHistoryLabelTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_LABEL_TRANSFER_STATUS",
    payload,
  }, window.location.origin);
}

function clearExtensionPendingHistoryLabel(transferId) {
  if (!transferId || !window.chrome?.runtime?.sendMessage) return;
  chrome.runtime.sendMessage({
    type: "OG_EBAY_CLEAR_PENDING_LABEL",
    transferId,
  }).catch(() => null);
}

function postHistoryLabelExitStatus(pending, reason = "history-label-exit") {
  const transferId = pending?.transferId || "";
  if (!transferId) return false;
  const orderNumbers = state.awaitingLabelGroup?.orderNumbers || getLabelTransferOrderNumbers(pending);
  postHistoryLabelTransferStatus({
    transferId,
    ok: true,
    canceled: true,
    returnToAwaiting: true,
    reason,
    orderNumber: orderNumbers[0] || "",
    orderNumbers,
    message: "Existing OG label was kept. Returning to eBay awaiting shipments.",
  });
  clearExtensionPendingHistoryLabel(transferId);
  return true;
}

function cancelPendingHistoryLabelReplacement() {
  const pending = state.pendingHistoryLabelReplacement;
  if (!pending) return;
  const transferId = pending.transferId || "";
  postHistoryLabelExitStatus(pending, "history-label-replacement-exit");
  state.pendingHistoryLabelReplacement = null;
}

function cancelPendingHistoryExtraLabel() {
  const pending = state.pendingHistoryExtraLabelTransfer;
  if (!pending) return;
  const transferId = pending.transferId || "";
  postHistoryLabelExitStatus(pending, "history-extra-label-exit");
  state.pendingHistoryExtraLabelTransfer = null;
  if (state.pendingHistoryLabelReplacement?.transferId === transferId) {
    state.pendingHistoryLabelReplacement = null;
  }
}

function promptHistoryLabelReplacement(transferPayload) {
  state.pendingHistoryLabelReplacement = transferPayload;
  state.pendingHistoryExtraLabelTransfer = transferPayload;
  const transferId = transferPayload?.transferId || "";
  const attachedOrder = getAttachedHistoryOrder(state.awaitingLabelGroup?.orders || []);
  $("history-label-title").textContent = "Shipping label already attached";
  $("history-label-subtitle").textContent = "This completed order group already has a shipping label. Replace the existing label, or add this as an extra label when items were forgotten.";
  setHistoryLabelStatus("Existing label found. To save this as an extra label, take a photo of the forgotten items first.", "error");
  setHistoryReplaceButtonVisible(true);
  showHistoryExtraLabelPhotoPanel();
  setHistoryExtraLabelButtonVisible(true);
  if ($("done-history-label")) $("done-history-label").textContent = "Exit";
  renderHistoryLabelDetails(state.awaitingLabelGroup);
  openModal("history-label-modal");
  postHistoryLabelTransferStatus({
    transferId,
    phase: "started",
    message: `Order ${attachedOrder?.order_number || "group"} already has a label. Waiting for replace confirmation in OG.`,
  });
}

async function uploadHistoryExtraLabelEvidencePhotos(files, orderNumbers = [], transferId = "") {
  const cleanOrder = safeStorageSegment(orderNumbers.join("-") || "extra-label", "extra-label");
  const cleanTransfer = safeStorageSegment(transferId || crypto.randomUUID(), "transfer");
  const uploaded = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const extension = String(file.name || "").split(".").pop()?.toLowerCase()?.replace(/[^a-z0-9]/g, "") || "jpg";
    const path = [
      "extra-labels",
      cleanOrder,
      `${Date.now()}-${cleanTransfer}-${index + 1}.${extension}`,
    ].join("/");
    const { error } = await supabase.storage
      .from(EXTRA_LABEL_EVIDENCE_BUCKET)
      .upload(path, file, {
        contentType: file.type || "image/jpeg",
        upsert: false,
      });
    if (error) throw new Error(error.message || "Could not upload the forgotten-items photo.");
    uploaded.push({
      bucket: EXTRA_LABEL_EVIDENCE_BUCKET,
      path,
      label: `Forgotten items photo ${index + 1}`,
      original_name: file.name || "",
      mime_type: file.type || "image/jpeg",
      size_bytes: file.size || 0,
      uploaded_at: new Date().toISOString(),
    });
  }

  return uploaded;
}

async function attachHistoryLabelToOrder(transferPayload) {
  const awaiting = state.awaitingLabelGroup;
  if (!awaiting?.orders?.length) {
    throw new Error("Open a history group's Add Label modal before sending the eBay label.");
  }

  const metadata = transferPayload?.metadata || {};
  const label = transferPayload?.label || {};
  const labelOrderNumbers = getLabelTransferOrderNumbers(transferPayload);
  if (!labelOrderNumbers.length) throw new Error("The label transfer did not include a usable eBay order number.");
  const unexpectedOrderNumbers = labelOrderNumbers.filter((orderNumber) => !awaiting.orderNumbers.includes(orderNumber));
  if (unexpectedOrderNumbers.length) {
    throw new Error(`This eBay label is for ${labelOrderNumbers.join(", ")}, but this grouped history receiver is waiting for: ${awaiting.orderNumbers.join(", ")}.`);
  }
  if (!label.base64) throw new Error("The extension did not send a readable PDF payload.");

  const blob = base64ToBlob(label.base64, label.mimeType || "application/pdf");
  await window.shippingLabelPrint.assertComplete(blob);
  const shipmentSegment = safeStorageSegment(metadata.shipmentId || transferPayload.transferId || crypto.randomUUID(), "shipment");
  const destinationPath = awaiting.orderNumbers.length > 1
    ? [
      "bulk-labels",
      `${safeStorageSegment(metadata.labelId || metadata.shipmentId || transferPayload.transferId || crypto.randomUUID(), "bulk-label")}-${crypto.randomUUID()}.pdf`,
    ].join("/")
    : [
      safeStorageSegment(awaiting.orderNumbers[0], "order"),
      `${shipmentSegment}-${crypto.randomUUID()}.pdf`,
    ].join("/");

  const { error: uploadError } = await supabase.storage
    .from(EBAY_LABEL_BUCKET)
    .upload(destinationPath, blob, {
      contentType: "application/pdf",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message || "Could not upload the eBay label PDF.");

  const now = new Date().toISOString();
  const labelMetadata = {
    ...normalizeLabelMetadata(metadata, { orderNumbers: awaiting.orderNumbers }),
    coveredOrderNumbers: awaiting.orderNumbers,
    transferId: transferPayload.transferId || null,
    captureSource: label.source || null,
    labelUrl: label.url || null,
    mimeType: label.mimeType || "application/pdf",
    size: label.size || blob.size,
    capturedAt: label.capturedAt || metadata.capturedAt || new Date().toISOString(),
  };
  const orderIds = [...new Set(awaiting.orders.map((order) => order.id).filter(Boolean))];
  const historyLabelLines = getHistoryLinesByOrderNumbers(awaiting.orderNumbers);

  const { error: orderError } = await supabase.rpc("attach_ebay_shipping_label", {
    _order_ids: orderIds,
    _order_line_ids: historyLabelLines.map((line) => line.id).filter(Boolean),
    _order_numbers: awaiting.orderNumbers,
    _shipment_id: metadata.shipmentId || null,
    _label_storage_bucket: EBAY_LABEL_BUCKET,
    _label_file_path: destinationPath,
    _label_metadata: labelMetadata,
    _signed_by_email: state.user?.email || null,
  });
  if (orderError) throw new Error(orderError.message || "Could not update and audit the eBay order label status.");

  const updatedOrderFields = {
    ebay_shipment_id: metadata.shipmentId || null,
    label_status: "label_uploaded",
    label_storage_bucket: EBAY_LABEL_BUCKET,
    label_file_path: destinationPath,
    label_uploaded_at: now,
    label_uploaded_by: state.user?.id || null,
    label_metadata: labelMetadata,
  };

  state.awaitingLabelGroup.orders = awaiting.orders.map((order) => ({
    ...order,
    ...updatedOrderFields,
  }));
  state.awaitingLabelGroup.primaryOrder = getAttachedHistoryOrder(state.awaitingLabelGroup.orders) || state.awaitingLabelGroup.orders[0];

  historyLabelLines.forEach((line) => {
    line.order = { ...line.order, ...updatedOrderFields };
    if (line.ebay_orders && !Array.isArray(line.ebay_orders)) line.ebay_orders = line.order;
    line.searchText = normalizeLine(line).searchText;
  });
  rebuildHistoryLineSearchIndex();

  if (transferPayload.transferId && window.chrome?.runtime?.sendMessage) {
    clearExtensionPendingHistoryLabel(transferPayload.transferId);
  }

  const orderCount = awaiting.orderNumbers.length;
  const trackingText = getLabelTrackingDisplay(labelMetadata);
  const trackingClause = trackingText ? ` Tracker: ${trackingText}.` : " Tracker was not captured.";
  state.pendingHistoryLabelReplacement = null;
  setHistoryReplaceButtonVisible(false);
  if ($("done-history-label")) $("done-history-label").textContent = "Done";
  setHistoryLabelStatus(`Shipping label attached to this grouped completion (${orderCount} order${orderCount === 1 ? "" : "s"}).${trackingClause}`, "success");
  renderHistoryLabelDetails(state.awaitingLabelGroup);
  const visibleGroups = getVisibleHistoryGroups();
  renderSummary(visibleGroups);
  renderHistoryList(visibleGroups);
  return {
    orderNumber: awaiting.orderNumbers[0] || "",
    orderNumbers: awaiting.orderNumbers,
    storagePath: destinationPath,
    uploadedAt: now,
  };
}

async function attachHistoryExtraLabelToOrder(transferPayload) {
  const awaiting = state.awaitingLabelGroup;
  if (!awaiting?.orders?.length) {
    throw new Error("Open a history group's label modal before adding an extra label.");
  }

  const files = getHistoryExtraLabelPhotoFiles();
  if (!files.length) {
    throw new Error("Take or choose a photo of the forgotten items before saving the extra label.");
  }

  const metadata = transferPayload?.metadata || {};
  const label = transferPayload?.label || {};
  const labelOrderNumbers = getLabelTransferOrderNumbers(transferPayload);
  if (!labelOrderNumbers.length) throw new Error("The label transfer did not include a usable eBay order number.");
  const unexpectedOrderNumbers = labelOrderNumbers.filter((orderNumber) => !awaiting.orderNumbers.includes(orderNumber));
  if (unexpectedOrderNumbers.length) {
    throw new Error(`This eBay label is for ${labelOrderNumbers.join(", ")}, but this grouped history receiver is waiting for: ${awaiting.orderNumbers.join(", ")}.`);
  }
  if (!label.base64) throw new Error("The extension did not send a readable PDF payload.");

  const evidencePhotos = await uploadHistoryExtraLabelEvidencePhotos(files, awaiting.orderNumbers, transferPayload.transferId || "");
  const blob = base64ToBlob(label.base64, label.mimeType || "application/pdf");
  await window.shippingLabelPrint.assertComplete(blob);
  const destinationPath = [
    "extra-labels",
    `${safeStorageSegment(metadata.labelId || metadata.shipmentId || transferPayload.transferId || crypto.randomUUID(), "extra-label")}-${crypto.randomUUID()}.pdf`,
  ].join("/");

  const { error: uploadError } = await supabase.storage
    .from(EBAY_LABEL_BUCKET)
    .upload(destinationPath, blob, {
      contentType: "application/pdf",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message || "Could not upload the extra eBay label PDF.");

  const labelMetadata = {
    ...normalizeLabelMetadata(metadata, { orderNumbers: awaiting.orderNumbers }),
    coveredOrderNumbers: awaiting.orderNumbers,
    extraLabelReason: "forgotten_items_after_closeout",
    requiresMissingItemsPhoto: true,
    evidence_photos: evidencePhotos,
    transferId: transferPayload.transferId || null,
    captureSource: label.source || null,
    labelUrl: label.url || null,
    mimeType: label.mimeType || "application/pdf",
    size: label.size || blob.size,
    capturedAt: label.capturedAt || metadata.capturedAt || new Date().toISOString(),
  };
  const orderIds = [...new Set(awaiting.orders.map((order) => order.id).filter(Boolean))];
  const historyLabelLines = getHistoryLinesByOrderNumbers(awaiting.orderNumbers);

  const { data, error: orderError } = await supabase.rpc("attach_ebay_extra_shipping_label", {
    _order_ids: orderIds,
    _order_line_ids: historyLabelLines.map((line) => line.id).filter(Boolean),
    _order_numbers: awaiting.orderNumbers,
    _shipment_id: metadata.shipmentId || null,
    _label_storage_bucket: EBAY_LABEL_BUCKET,
    _label_file_path: destinationPath,
    _label_metadata: labelMetadata,
    _evidence_photos: evidencePhotos,
    _notes: "Extra shipping label added because items were forgotten after the order was closed.",
    _signed_by_email: state.user?.email || null,
  });
  if (orderError) throw new Error(orderError.message || "Could not audit the extra eBay label.");

  const eventId = data?.[0]?.audit_event_id || crypto.randomUUID();
  const now = new Date().toISOString();
  state.labelEvents.unshift({
    id: eventId,
    action: "extra_label",
    order_ids: orderIds,
    order_line_ids: historyLabelLines.map((line) => line.id).filter(Boolean),
    order_numbers: awaiting.orderNumbers,
    shipment_id: metadata.shipmentId || null,
    label_storage_bucket: EBAY_LABEL_BUCKET,
    label_file_path: destinationPath,
    previous_label_file_paths: awaiting.orders.map((order) => order.label_file_path).filter(Boolean),
    label_metadata: labelMetadata,
    signed_by_email: state.user?.email || null,
    source: "extension",
    created_at: now,
  });

  clearExtensionPendingHistoryLabel(transferPayload.transferId);
  state.pendingHistoryExtraLabelTransfer = null;
  state.pendingHistoryLabelReplacement = null;
  setHistoryReplaceButtonVisible(false);
  resetHistoryExtraLabelPhotoPanel();
  if ($("done-history-label")) $("done-history-label").textContent = "Done";
  const trackingText = getLabelTrackingDisplay(labelMetadata);
  const trackingClause = trackingText ? ` Tracker: ${trackingText}.` : " Tracker was not captured.";
  setHistoryLabelStatus(`Extra label saved for forgotten items, and the proof photo was attached.${trackingClause}`, "success");
  renderHistoryLabelDetails(state.awaitingLabelGroup);
  const visibleGroups = getVisibleHistoryGroups();
  renderSummary(visibleGroups);
  renderHistoryList(visibleGroups);
  return {
    orderNumber: awaiting.orderNumbers[0] || "",
    orderNumbers: awaiting.orderNumbers,
    storagePath: destinationPath,
    uploadedAt: now,
    extraLabel: true,
    evidencePhotoCount: evidencePhotos.length,
  };
}

function queueHistoryLabelTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (transferId && state.queuedHistoryLabelTransfers.some((entry) => entry?.transferId === transferId)) return;
  state.queuedHistoryLabelTransfers.push(payload);
}

function drainQueuedHistoryLabelTransfers() {
  if (!state.historyLoaded || !state.queuedHistoryLabelTransfers.length) return;
  const queued = [...state.queuedHistoryLabelTransfers];
  state.queuedHistoryLabelTransfers = [];
  queued.forEach((payload) => handleHistoryLabelTransfer(payload));
}

async function completeHistoryLabelTransfer(payload) {
  const transferId = payload?.transferId || "";
  state.labelBusy = true;
  setHistoryLabelStatus("Uploading eBay shipping label to OG...");
  postHistoryLabelTransferStatus({
    transferId,
    phase: "started",
    message: "History label modal accepted the eBay label transfer.",
  });
  try {
    const attached = await attachHistoryLabelToOrder(payload);
    postHistoryLabelTransferStatus({
      transferId,
      ok: true,
      message: `Shipping label attached to history group for ${attached.orderNumbers.join(", ")}.`,
      ...attached,
    });
  } catch (error) {
    console.error("Past order label transfer failed:", error);
    const message = error.message || "Could not attach the eBay label.";
    setHistoryLabelStatus(message, "error");
    postHistoryLabelTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
  } finally {
    state.labelBusy = false;
  }
}

async function handleHistoryLabelTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (transferId && state.handledLabelTransferIds.has(transferId)) return;
  if (state.labelBusy) return;
  if (!state.awaitingLabelGroup) {
    const orderNumbers = getLabelTransferOrderNumbers(payload);
    if (!state.historyLoaded) {
      queueHistoryLabelTransfer(payload);
      return;
    }
    if (!openHistoryLabelReceiverForOrders(orderNumbers)) {
      postHistoryLabelTransferStatus({
        transferId,
        ok: false,
        error: `Order ${orderNumbers.join(", ") || "from the label"} was not found in the current order history range. Adjust the history date filter or open the matching completed order group, then send the label again.`,
      });
      return;
    }
  }

  if (getAttachedHistoryOrder(state.awaitingLabelGroup?.orders || [])) {
    if (transferId) state.handledLabelTransferIds.add(transferId);
    promptHistoryLabelReplacement(payload);
    return;
  }

  if (transferId) state.handledLabelTransferIds.add(transferId);
  await completeHistoryLabelTransfer(payload);
}

async function confirmHistoryLabelReplacement() {
  const payload = state.pendingHistoryLabelReplacement;
  if (!payload || state.labelBusy) return;
  state.pendingHistoryLabelReplacement = null;
  state.pendingHistoryExtraLabelTransfer = null;
  resetHistoryExtraLabelPhotoPanel();
  setHistoryReplaceButtonVisible(false);
  if ($("done-history-label")) $("done-history-label").textContent = "Done";
  await completeHistoryLabelTransfer(payload);
}

async function confirmHistoryExtraLabel() {
  const payload = state.pendingHistoryExtraLabelTransfer;
  const transferId = payload?.transferId || "";
  if (!payload || state.labelBusy) return;

  state.labelBusy = true;
  setHistoryLabelStatus("Uploading extra label and forgotten-items photo...");
  postHistoryLabelTransferStatus({
    transferId,
    phase: "started",
    message: "History label modal accepted the extra eBay label transfer.",
  });
  try {
    const attached = await attachHistoryExtraLabelToOrder(payload);
    postHistoryLabelTransferStatus({
      transferId,
      ok: true,
      message: `Extra shipping label attached to history group for ${attached.orderNumbers.join(", ")}.`,
      ...attached,
    });
  } catch (error) {
    console.error("Extra past order label transfer failed:", error);
    const message = error.message || "Could not attach the extra eBay label.";
    setHistoryLabelStatus(message, "error");
    postHistoryLabelTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
  } finally {
    state.labelBusy = false;
  }
}

function postHistoryReturnTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_RETURN_TRANSFER_STATUS",
    payload: {
      ...payload,
      tabId: null,
    },
  }, window.location.origin);
}

function postHistoryReturnMessageTransferStatus(payload = {}) {
  window.postMessage({
    type: "OG_EBAY_RETURN_MESSAGE_LOG_STATUS",
    payload: {
      ...payload,
      tabId: null,
    },
  }, window.location.origin);
}

function queueHistoryReturnMessageTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (transferId && state.queuedHistoryReturnMessageTransfers.some((entry) => entry?.transferId === transferId)) return;
  state.queuedHistoryReturnMessageTransfers.push(payload);
}

function drainQueuedHistoryReturnMessageTransfers() {
  if (!state.historyLoaded || !state.queuedHistoryReturnMessageTransfers.length) return;
  const queued = state.queuedHistoryReturnMessageTransfers.splice(0);
  queued.forEach((payload) => handleHistoryReturnMessageTransfer(payload));
}

async function recordEbayReturnMessageLog(payload = {}) {
  const message = payload.message || payload.metadata || {};
  const transferId = payload.transferId || "";
  const messageBody = String(message.messageBody || message.message || "").trim();
  if (!messageBody) throw new Error("The eBay return message was empty.");

  const rpcPayload = {
    ...message,
    messageBody,
    transferId,
    source: payload.source || message.source || "ebay_return_message_page",
    pageUrl: message.pageUrl || payload.pageUrl || "",
  };
  const duplicateLookup = String(rpcPayload.returnId || rpcPayload.ebayReturnId || rpcPayload.orderNumber || rpcPayload.orderId || "").trim();
  if (duplicateLookup) {
    let query = supabase
      .from("ebay_return_messages")
      .select("*")
      .eq("direction", rpcPayload.direction || "outbound")
      .order("logged_at", { ascending: false })
      .limit(50);
    if (rpcPayload.returnId || rpcPayload.ebayReturnId) {
      query = query.eq("ebay_return_id", rpcPayload.returnId || rpcPayload.ebayReturnId);
    } else {
      query = query.eq("order_number", rpcPayload.orderNumber || rpcPayload.orderId);
    }
    const { data: existingRows, error: duplicateError } = await query;
    if (duplicateError) {
      console.warn("Could not check for duplicate eBay return message log:", duplicateError);
    } else {
      const duplicate = (existingRows || []).find((row) => {
        return normalizeReturnMessageText(row.message_body || "") === normalizeReturnMessageText(messageBody);
      });
      if (duplicate) return duplicate;
    }
  }
  const { data, error } = await supabase.rpc("record_ebay_return_message_log", {
    _payload: rpcPayload,
    _signed_by_email: state.user?.email || null,
  });
  if (error) throw error;
  return data || null;
}

async function handleHistoryReturnMessageTransfer(payload = {}) {
  const transferId = payload?.transferId || "";
  if (transferId) clearOneTimeReturnTransferParams(["returnMessageTransferId"]);
  if (transferId && state.handledReturnMessageTransferIds.has(transferId)) {
    postHistoryReturnMessageTransferStatus({
      transferId,
      ok: true,
      message: "Return message was already logged in OG.",
    });
    return;
  }

  if (!state.historyLoaded) {
    queueHistoryReturnMessageTransfer(payload);
    return;
  }

  postHistoryReturnMessageTransferStatus({
    transferId,
    phase: "started",
    message: "OG Returns is logging the eBay buyer message.",
  });

  try {
    const recorded = await recordEbayReturnMessageLog(payload);
    if (transferId) state.handledReturnMessageTransferIds.add(transferId);
    await loadReturnQueue().catch((queueError) => {
      console.warn("Could not refresh return queue after message log:", queueError);
    });
    const message = payload.message || {};
    if ($("return-task-search") && (message.returnId || message.orderNumber || message.buyerUsername)) {
      $("return-task-search").value = message.returnId || message.orderNumber || message.buyerUsername || "";
      renderReturnQueue();
    }
    window.setTimeout(() => {
      $("return-work-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    postHistoryReturnMessageTransferStatus({
      transferId,
      ok: true,
      opened: true,
      returnMessageId: recorded?.id || null,
      returnCaseId: recorded?.return_case_id || null,
      orderNumber: recorded?.order_number || message.orderNumber || "",
      ebayReturnId: recorded?.ebay_return_id || message.returnId || "",
      message: "Logged eBay buyer message in OG.",
    });
  } catch (error) {
    const message = error.message || "Could not log the eBay buyer message in OG.";
    console.error("eBay return message log failed:", error);
    postHistoryReturnMessageTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
    alert(message);
  }
}

function getCleanupStoragePaths(result = {}) {
  return [...new Set(
    (Array.isArray(result.complaint_storage_paths) ? result.complaint_storage_paths : [])
      .map((path) => String(path || "").trim())
      .filter((path) => path && path.startsWith("returns/ebay-complaints/"))
  )];
}

async function removeReturnImportStorageObjects(paths = []) {
  if (!paths.length) return 0;
  let removed = 0;
  const storage = supabase.storage.from(EBAY_RETURN_EVIDENCE_BUCKET);
  for (let index = 0; index < paths.length; index += 100) {
    const batch = paths.slice(index, index + 100);
    const { error } = await storage.remove(batch);
    if (error) throw error;
    removed += batch.length;
  }
  return removed;
}

async function clearReturnImportTestData() {
  if (!isAdminUser()) {
    alert("Only admins can clear return import test data.");
    return;
  }

  const button = $("clear-return-test-imports");
  if (button?.disabled) return;
  if (button) button.disabled = true;

  try {
    const { data: previewData, error: previewError } = await supabase.rpc("admin_clear_ebay_return_import_test_data", {
      _dry_run: true,
    });
    if (previewError) throw previewError;
    const preview = Array.isArray(previewData) ? previewData[0] || {} : previewData || {};
    const caseCount = Number(preview.return_cases || 0);
    const taskCount = Number(preview.return_tasks || 0);
    const storageCount = Number(preview.complaint_storage_objects || 0);
    const storagePaths = getCleanupStoragePaths(preview);
    if (!caseCount && !taskCount && !storageCount) {
      alert("No eBay return import test data was found to clear.");
      return;
    }
    if (storageCount && !storagePaths.length) {
      throw new Error("Push the latest return cleanup migration first, then try clearing return imports again.");
    }

    const confirmed = window.confirm(
      [
        "Clear current eBay return import test data?",
        "",
        `Return cases: ${caseCount.toLocaleString()}`,
        `Return tasks: ${taskCount.toLocaleString()}`,
        `Imported complaint photos: ${storageCount.toLocaleString()}`,
        "",
        "This will not delete eBay order history, shipping labels, inventory, or saved return intake records.",
      ].join("\n")
    );
    if (!confirmed) return;

    const removedStorageCount = await removeReturnImportStorageObjects(storagePaths);
    const { data, error } = await supabase.rpc("admin_clear_ebay_return_import_test_data", {
      _dry_run: false,
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] || {} : data || {};
    setLastReturnImportSummary({
      ok: true,
      requestedCount: 0,
      processedCount: 0,
      importedCount: 0,
      importedCreatedCount: 0,
      unmatchedCount: 0,
      unmatchedCreated: 0,
      failedCount: 0,
      duplicateResolvedCount: 0,
      importedReturns: [],
      unmatchedReturns: [],
      failedReturns: [],
      message: `Cleared ${Number(result.return_cases || caseCount || 0).toLocaleString()} return import case${Number(result.return_cases || caseCount || 0) === 1 ? "" : "s"}, ${Number(result.return_tasks || taskCount || 0).toLocaleString()} task${Number(result.return_tasks || taskCount || 0) === 1 ? "" : "s"}, and ${removedStorageCount.toLocaleString()} imported complaint photo${removedStorageCount === 1 ? "" : "s"}.`,
    });
    await loadReturnQueue();
  } catch (error) {
    console.error("Could not clear eBay return import test data:", error);
    alert(error?.message || "Could not clear return import test data. Push the latest return cleanup migration first.");
  } finally {
    if (button) button.disabled = false;
  }
}

function getReturnSyncTotalsWarning(warnings = []) {
  if (!Array.isArray(warnings)) return {};
  return warnings.find((entry) => entry?.reason === "ebay_return_search_totals") || {};
}

function buildReturnSyncRunSummary(row = {}) {
  const totals = getReturnSyncTotalsWarning(row.warnings);
  const hasStoredEbayTotal = totals.ebayTotalEntries !== undefined || totals.ebayFetchedEntries !== undefined;
  const ebayTotal = Number(hasStoredEbayTotal ? totals.ebayTotalEntries ?? row.returns_seen ?? 0 : 0);
  const fetched = Number(totals.ebayFetchedEntries ?? row.returns_seen ?? 0);
  const prepared = Number(totals.ebayPreparedEntries ?? row.returns_seen ?? 0);
  const returnsSeen = Number(row.returns_seen || 0);
  const errors = Number(row.errors || 0);
  return {
    ok: row.status === "completed" && !errors,
    runId: row.id || null,
    dryRun: row.dry_run === true,
    source: "ebay-return-api",
    ebayTotalLabel: "API issues",
    hasEbayTotal: hasStoredEbayTotal,
    ebayTotalEntries: hasStoredEbayTotal && Number.isFinite(ebayTotal) ? ebayTotal : 0,
    fetchedCount: Number.isFinite(fetched) ? fetched : 0,
    preparedCount: Number.isFinite(prepared) ? prepared : returnsSeen,
    requestedCount: hasStoredEbayTotal && Number.isFinite(ebayTotal) ? ebayTotal : 0,
    processedCount: Math.max(0, returnsSeen - errors),
    importedCreatedCount: Number(row.cases_matched || 0),
    unmatchedCreated: Number(row.cases_unmatched || 0),
    failedCount: errors,
    duplicateResolvedCount: Number(totals.taskSkippedCount || 0),
    messagesImported: Number(row.messages_imported || 0),
    filesSeen: Number(row.files_seen || 0),
    ebayTruncated: totals.ebayTruncated === true,
    requestedFrom: totals.requestedFrom || "",
    requestedTo: totals.requestedTo || "",
    laneCounts: totals.laneCounts || {},
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
    startedAt: row.started_at || "",
    finishedAt: row.finished_at || "",
    importedReturns: [],
    unmatchedReturns: [],
    failedReturns: [],
    message: hasStoredEbayTotal
      ? `Latest eBay issue sync extracted ${returnsSeen.toLocaleString()} record${returnsSeen === 1 ? "" : "s"} from ${Number.isFinite(ebayTotal) && ebayTotal ? ebayTotal.toLocaleString() : "the"} visible eBay result${Number.isFinite(ebayTotal) && ebayTotal === 1 ? "" : "s"}.`
      : "Latest eBay issue sync did not store the eBay visible count. Run Check eBay Issues or Sync eBay Issues to refresh the reconciliation.",
  };
}

async function loadLatestReturnSyncSummary() {
  if (!isReturnsWorkbenchPage()) return;
  try {
    const { data, error } = await supabase
      .from("ebay_return_sync_runs")
      .select("id,dry_run,status,returns_seen,cases_matched,cases_unmatched,tasks_created,tasks_updated,messages_imported,files_seen,errors,warnings,started_at,finished_at")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data) setLastReturnImportSummary(buildReturnSyncRunSummary(data));
  } catch (error) {
    console.warn("Could not load latest eBay return sync summary:", error);
    renderReturnQueueReconciliation();
  }
}

function renderReturnImportSummary(summary = state.lastReturnImportSummary) {
  const panel = $("return-import-summary");
  const count = $("return-import-count");
  const details = $("return-import-details");
  if (!panel || !details) return;

  if (!summary) {
    panel.classList.add("hidden");
    details.innerHTML = "";
    if (count) count.textContent = "0 imported";
    return;
  }

  const requested = Number(summary.ebayTotalEntries ?? summary.requestedCount ?? summary.total ?? 0);
  const hasEbayTotal = summary.hasEbayTotal !== false && requested > 0;
  const fetched = Number(summary.fetchedCount ?? summary.ebayFetchedEntries ?? requested);
  const prepared = Number(summary.preparedCount ?? summary.ebayPreparedEntries ?? summary.processedCount ?? 0);
  const matched = Number(summary.importedCreatedCount ?? summary.importedCount ?? 0);
  const unmatched = Number(summary.unmatchedCreated ?? summary.unmatchedCount ?? 0);
  const failed = Number(summary.failedCount || 0);
  const duplicate = Number(summary.duplicateResolvedCount || 0);
  const heldOpen = Number(summary.staleCasesHeldOpen || 0);
  const processed = Number(summary.processedCount || matched + unmatched + duplicate + heldOpen);
  const missing = hasEbayTotal ? Math.max(0, requested - processed - failed) : 0;
  const notFetched = hasEbayTotal && fetched ? Math.max(0, requested - fetched) : 0;
  const notExtracted = hasEbayTotal && fetched && prepared ? Math.max(0, fetched - prepared) : 0;
  const localStats = getReturnLocalQueueStats();
  const activeGap = hasEbayTotal ? Math.max(0, requested - localStats.active) : 0;
  const failedReturns = Array.isArray(summary.failedReturns) ? summary.failedReturns : [];
  const unmatchedReturns = Array.isArray(summary.unmatchedReturns) ? summary.unmatchedReturns : [];
  const financeStats = summary.financeStats || {};
  const financeChecked = Number(financeStats.financeOrdersChecked || 0);
  const financeFound = Number(financeStats.financeOrdersWithTransactions || 0);
  const ebayLabel = getReturnSummaryEbayLabel(summary);
  const laneCountsText = formatReturnLaneCounts(summary.laneCounts);

  panel.classList.remove("hidden");
  panel.classList.toggle("is-error", Boolean(failed || missing));
  if (count) {
    count.textContent = hasEbayTotal
      ? `${localStats.active.toLocaleString()} OG / ${requested.toLocaleString()} eBay`
      : failed || missing
      ? `${failed + missing} issue${failed + missing === 1 ? "" : "s"}`
      : `${processed} imported`;
  }

  const messagesImported = Number(summary.messagesImported || 0);
  const filesSeen = Number(summary.filesSeen || 0);

  details.innerHTML = `
    <div class="return-import-grid">
      <span><small>${escapeHtml(ebayLabel)}</small><b>${hasEbayTotal ? requested.toLocaleString() : "Check needed"}</b></span>
      <span><small>OG pending now</small><b>${localStats.active.toLocaleString()}</b></span>
      <span><small>Gap vs pending</small><b>${activeGap.toLocaleString()}</b></span>
      <span><small>Matched to OG</small><b>${matched.toLocaleString()}</b></span>
      <span><small>Missing OG match</small><b>${unmatched.toLocaleString()}</b></span>
      <span><small>Rejected / failed</small><b>${failed.toLocaleString()}</b></span>
      <span><small>Already resolved</small><b>${duplicate.toLocaleString()}</b></span>
      ${heldOpen ? `<span><small>Needs local action</small><b>${heldOpen.toLocaleString()}</b></span>` : ""}
      ${notFetched ? `<span><small>Not fetched yet</small><b>${notFetched.toLocaleString()}</b></span>` : ""}
      ${notExtracted ? `<span><small>Fetched not extracted</small><b>${notExtracted.toLocaleString()}</b></span>` : ""}
      <span><small>Not accounted for</small><b>${missing.toLocaleString()}</b></span>
      ${messagesImported ? `<span><small>Messages imported</small><b>${messagesImported.toLocaleString()}</b></span>` : ""}
      ${filesSeen ? `<span><small>eBay files/photos</small><b>${filesSeen.toLocaleString()}</b></span>` : ""}
      ${financeChecked ? `<span><small>Payout checked</small><b>${financeFound.toLocaleString()} / ${financeChecked.toLocaleString()}</b></span>` : ""}
      ${laneCountsText ? `<span><small>API split</small><b>${escapeHtml(laneCountsText)}</b></span>` : ""}
    </div>
    ${summary.message ? `<p class="return-import-message">${escapeHtml(summary.message)}</p>` : ""}
    ${unmatchedReturns.length ? `
      <div class="return-import-list">
        <strong>Missing OG matches</strong>
        ${unmatchedReturns.slice(0, 8).map((entry) => `
          <p>
            <strong>Request ${escapeHtml(entry.returnId || "No request ID")}</strong>
            - ${escapeHtml(entry.orderNumber ? `Order ${entry.orderNumber}` : "No order number")}
            - ${escapeHtml(entry.buyerUsername || "No buyer")}
            - ${escapeHtml([entry.itemNumber, entry.itemTitle].filter(Boolean).join(" - ") || "No item captured")}
            ${entry.requestAmount ? `- ${escapeHtml(prettifyApiMoneyText(entry.requestAmount))}` : ""}
            - ${escapeHtml(entry.reason || "Review task opened")}
          </p>
        `).join("")}
      </div>
    ` : ""}
    ${failedReturns.length ? `
      <div class="return-import-list is-error">
        <strong>Rejected by OG</strong>
        ${failedReturns.slice(0, 8).map((entry) => `
          <p>
            <strong>Request ${escapeHtml(entry.returnId || "No request ID")}</strong>
            - ${escapeHtml(entry.orderNumber ? `Order ${entry.orderNumber}` : "No order number")}
            - ${escapeHtml(entry.buyerUsername || "No buyer")}
            - ${escapeHtml([entry.itemNumber, entry.itemTitle].filter(Boolean).join(" - ") || "No item captured")}
            - ${escapeHtml(entry.error || "Import failed")}
          </p>
        `).join("")}
      </div>
    ` : ""}
  `;
}

function setLastReturnImportSummary(summary) {
  state.lastReturnImportSummary = summary || null;
  renderReturnImportSummary(state.lastReturnImportSummary);
  renderReturnQueueReconciliation();
}

function getEbayBuyerHistorySyncUrl() {
  const projectRef = String(window.SUPABASE_URL || "")
    .match(/^https:\/\/([^.]+)\.supabase\.co/i)?.[1] || "byhytmarmigalvawkedi";
  return `https://${projectRef}.functions.supabase.co/ebay-buyer-history-sync`;
}

function setAccountHistorySyncStatus(message, tone = "info") {
  const panel = $("account-history-sync-status");
  if (!panel) return;
  panel.classList.remove("hidden", "is-error", "is-success");
  if (tone === "error") panel.classList.add("is-error");
  if (tone === "success") panel.classList.add("is-success");
  panel.textContent = message || "";
  if (!message) panel.classList.add("hidden");
}

function setAccountHistorySyncBusy(isBusy) {
  state.accountHistorySyncBusy = isBusy;
  const button = $("sync-ebay-account-history");
  if (button) button.disabled = isBusy;
}

async function postEbayBuyerHistorySyncPayload(payload) {
  const response = await fetch(getEbayBuyerHistorySyncUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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

function formatAccountHistorySyncSummary(response = {}) {
  const financeStats = response.financeStats || {};
  const financeText = financeStats.financeOrdersChecked
    ? `, finance ${Number(financeStats.financeOrdersWithTransactions || 0).toLocaleString()}/${Number(financeStats.financeOrdersChecked || 0).toLocaleString()}`
    : "";
  const financeWarnings = Array.isArray(response.financeWarnings) && response.financeWarnings.length
    ? `, finance warning: ${response.financeWarnings[0]?.message || response.financeWarnings[0]?.reason || "lookup failed"}`
    : "";
  return [
    `${Number(response.scannedOrders || 0).toLocaleString()} scanned`,
    `${Number(response.matchedOrders || 0).toLocaleString()} eligible orders`,
    `${Number(response.buyersSeen || 0).toLocaleString()} buyers`,
    `${Number(response.lineCount || response.linesUpserted || 0).toLocaleString()} lines`,
    `${Number(response.skippedNewOpenOrders || 0).toLocaleString()} active pending skipped`,
  ].join(" - ") + financeText + financeWarnings;
}

const EBAY_ORDER_ARCHIVE_DAYS = 720;

function createAccountHistoryArchiveChunks(daysBack = EBAY_ORDER_ARCHIVE_DAYS, chunkDays = 30) {
  const dayMs = 24 * 60 * 60 * 1000;
  const chunkMs = chunkDays * dayMs;
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysBack));
  const chunks = [];
  for (let chunkStart = new Date(start); chunkStart < end;) {
    const nextBucketBoundary = Math.ceil((chunkStart.getTime() + 1) / chunkMs) * chunkMs;
    const chunkEnd = new Date(Math.min(end.getTime(), nextBucketBoundary));
    chunks.push({
      from: chunkStart.toISOString(),
      to: chunkEnd.toISOString(),
      key: `${chunkStart.toISOString().slice(0, 10)}_${chunkEnd.toISOString().slice(0, 10)}`,
    });
    chunkStart = chunkEnd;
  }
  return chunks;
}

function isArchiveChunkCovered(chunk, completedRanges = []) {
  const chunkFrom = new Date(chunk.from).getTime();
  const chunkTo = new Date(chunk.to).getTime();
  if (!Number.isFinite(chunkFrom) || !Number.isFinite(chunkTo)) return false;
  return completedRanges.some((range) => {
    if (range.key && chunk.key && range.key === chunk.key) return true;
    const rangeFrom = new Date(range.from).getTime();
    const rangeTo = new Date(range.to).getTime();
    return Number.isFinite(rangeFrom)
      && Number.isFinite(rangeTo)
      && rangeFrom <= chunkFrom
      && rangeTo >= chunkTo;
  });
}

async function loadCompletedAccountHistoryArchiveRanges() {
  try {
    const { data, error } = await supabase
      .from("ebay_account_history_sync_runs")
      .select("raw_payload,finished_at")
      .eq("status", "completed")
      .order("finished_at", { ascending: false })
      .limit(1000);
    if (error) throw error;
    return (data || []).map((row) => ({
      key: row?.raw_payload?.chunkKey || "",
      from: row?.raw_payload?.requestedFrom || "",
      to: row?.raw_payload?.requestedTo || "",
    })).filter((range) => range.key || (range.from && range.to));
  } catch (error) {
    console.warn("Could not load completed eBay archive sync ranges:", error);
    return [];
  }
}

function mergeAccountHistorySyncTotals(total = {}, next = {}) {
  const buyerKeys = new Set([
    ...(Array.isArray(total.buyerKeys) ? total.buyerKeys : []),
    ...(Array.isArray(next.buyerKeys) ? next.buyerKeys : []),
  ]);
  return {
    scannedOrders: Number(total.scannedOrders || 0) + Number(next.scannedOrders || 0),
    matchedOrders: Number(total.matchedOrders || 0) + Number(next.matchedOrders || 0),
    buyersSeen: buyerKeys.size || Math.max(Number(total.buyersSeen || 0), Number(next.buyersSeen || 0)),
    buyerKeys: [...buyerKeys],
    lineCount: Number(total.lineCount || 0) + Number(next.lineCount || 0),
    linesUpserted: Number(total.linesUpserted || 0) + Number(next.linesUpserted || 0),
    ordersUpserted: Number(total.ordersUpserted || 0) + Number(next.ordersUpserted || 0),
    skippedNewOpenOrders: Number(total.skippedNewOpenOrders || 0) + Number(next.skippedNewOpenOrders || 0),
    fulfilledLines: Number(total.fulfilledLines || 0) + Number(next.fulfilledLines || 0),
    cancelledLines: Number(total.cancelledLines || 0) + Number(next.cancelledLines || 0),
    financeStats: {
      financeSyncEnabled: total.financeStats?.financeSyncEnabled || next.financeStats?.financeSyncEnabled || false,
      financeOrdersChecked: Number(total.financeStats?.financeOrdersChecked || 0) + Number(next.financeStats?.financeOrdersChecked || 0),
      financeOrdersWithTransactions: Number(total.financeStats?.financeOrdersWithTransactions || 0) + Number(next.financeStats?.financeOrdersWithTransactions || 0),
      financeOrdersWithoutTransactions: Number(total.financeStats?.financeOrdersWithoutTransactions || 0) + Number(next.financeStats?.financeOrdersWithoutTransactions || 0),
    },
    financeWarnings: [
      ...(Array.isArray(total.financeWarnings) ? total.financeWarnings : []),
      ...(Array.isArray(next.financeWarnings) ? next.financeWarnings : []),
    ],
  };
}

async function runAccountHistorySyncChunks(chunks, dryRun, completedRanges = []) {
  let totals = {};
  const label = dryRun ? "Checking" : "Importing";
  let skippedCompleted = 0;
  const syncFinance = !dryRun;
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    if (!dryRun && !syncFinance && isArchiveChunkCovered(chunk, completedRanges)) {
      skippedCompleted += 1;
      setAccountHistorySyncStatus(
        `Skipping already imported eBay archive window ${index + 1} of ${chunks.length} (${formatDateOnly(chunk.from)} to ${formatDateOnly(chunk.to)}).`,
        "info"
      );
      continue;
    }
    setAccountHistorySyncStatus(
      `${label} eBay archive window ${index + 1} of ${chunks.length} (${formatDateOnly(chunk.from)} to ${formatDateOnly(chunk.to)})...`,
      "info"
    );
    const response = await postEbayBuyerHistorySyncPayload({
      scanAllBuyers: true,
      dryRun,
      from: chunk.from,
      to: chunk.to,
      chunkKey: chunk.key,
      daysBack: EBAY_ORDER_ARCHIVE_DAYS,
      windowDays: 14,
      maxScannedOrders: 2500,
      syncFinance,
    });
    if (!response.ok) {
      throw new Error(response.error || `eBay archive ${dryRun ? "check" : "import"} failed for window ${index + 1}.`);
    }
    totals = mergeAccountHistorySyncTotals(totals, response);
    setAccountHistorySyncStatus(
      `${label} eBay archive window ${index + 1} of ${chunks.length}: ${formatAccountHistorySyncSummary(totals)}`,
      "info"
    );
  }
  totals.skippedCompletedWindows = skippedCompleted;
  return totals;
}

function mergeReturnApiSyncTotals(total = {}, next = {}) {
  return {
    ok: total.ok !== false && next.ok !== false,
    runId: next.runId || total.runId || null,
    dryRun: next.dryRun === true,
    ebayTotalEntries: Number(total.ebayTotalEntries || 0) + Number(next.ebayTotalEntries || next.totalEntries || 0),
    fetchedCount: Number(total.fetchedCount || 0) + Number(next.fetchedCount || next.ebayFetchedEntries || 0),
    preparedCount: Number(total.preparedCount || 0) + Number(next.preparedCount || next.ebayPreparedEntries || next.total || 0),
    ebayTruncated: total.ebayTruncated === true || next.ebayTruncated === true,
    total: Number(total.total || 0) + Number(next.total || 0),
    matched: Number(total.matched || 0) + Number(next.matched || 0),
    unmatched: Number(total.unmatched || 0) + Number(next.unmatched || 0),
    tasksCreated: Number(total.tasksCreated || 0) + Number(next.tasksCreated || 0),
    tasksUpdated: Number(total.tasksUpdated || 0) + Number(next.tasksUpdated || 0),
    messagesImported: Number(total.messagesImported || 0) + Number(next.messagesImported || 0),
    filesSeen: Number(total.filesSeen || 0) + Number(next.filesSeen || 0),
    errors: Number(total.errors || 0) + Number(next.errors || 0),
    warnings: [
      ...(Array.isArray(total.warnings) ? total.warnings : []),
      ...(Array.isArray(next.warnings) ? next.warnings : []),
    ],
    financeStats: {
      financeSyncEnabled: total.financeStats?.financeSyncEnabled || next.financeStats?.financeSyncEnabled || false,
      financeOrdersChecked: Number(total.financeStats?.financeOrdersChecked || 0) + Number(next.financeStats?.financeOrdersChecked || 0),
      financeOrdersWithTransactions: Number(total.financeStats?.financeOrdersWithTransactions || 0) + Number(next.financeStats?.financeOrdersWithTransactions || 0),
      financeOrdersWithoutTransactions: Number(total.financeStats?.financeOrdersWithoutTransactions || 0) + Number(next.financeStats?.financeOrdersWithoutTransactions || 0),
    },
    financeWarnings: [
      ...(Array.isArray(total.financeWarnings) ? total.financeWarnings : []),
      ...(Array.isArray(next.financeWarnings) ? next.financeWarnings : []),
    ],
    results: [
      ...(Array.isArray(total.results) ? total.results : []),
      ...(Array.isArray(next.results) ? next.results : []),
    ],
  };
}

function formatReturnArchiveSyncSummary(response = {}) {
  const financeStats = response.financeStats || {};
  const financeText = financeStats.financeOrdersChecked
    ? ` - finance ${Number(financeStats.financeOrdersWithTransactions || 0).toLocaleString()}/${Number(financeStats.financeOrdersChecked || 0).toLocaleString()}`
    : "";
  const financeWarnings = Array.isArray(response.financeWarnings) && response.financeWarnings.length
    ? ` - finance warning: ${response.financeWarnings[0]?.message || response.financeWarnings[0]?.reason || "lookup failed"}`
    : "";
  return [
    `${Number(response.total || 0).toLocaleString()} returns checked`,
    `${Number(response.tasksCreated || 0).toLocaleString()} tasks created`,
    `${Number(response.tasksUpdated || 0).toLocaleString()} refreshed`,
    `${Number(response.messagesImported || 0).toLocaleString()} messages`,
    `${Number(response.filesSeen || 0).toLocaleString()} files seen`,
    `${Number(response.errors || 0).toLocaleString()} errors`,
  ].join(" - ") + financeText + financeWarnings;
}

async function runReturnArchiveSyncChunks(chunks) {
  let totals = { ok: true };
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    setAccountHistorySyncStatus(
      `Syncing eBay returns window ${index + 1} of ${chunks.length} (${formatDateOnly(chunk.from)} to ${formatDateOnly(chunk.to)})...`,
      "info"
    );
    const response = await postEbayReturnSyncPayload({
      dryRun: false,
      limit: 100,
      from: chunk.from,
      to: chunk.to,
      daysBack: EBAY_ORDER_ARCHIVE_DAYS,
      includeClosed: true,
    });
    if (response.error) {
      throw new Error(`Return sync failed for window ${index + 1} (${formatDateOnly(chunk.from)} to ${formatDateOnly(chunk.to)}): ${response.error}`);
    }
    totals = mergeReturnApiSyncTotals(totals, response);
    setAccountHistorySyncStatus(
      `Syncing eBay returns window ${index + 1} of ${chunks.length}: ${formatReturnArchiveSyncSummary(totals)}`,
      "info"
    );
  }
  totals.ok = Number(totals.errors || 0) === 0;
  return totals;
}

async function runEbayAccountHistoryArchiveSync() {
  if (!isAdminUser()) {
    alert("Only admins can sync the 2-year eBay archive.");
    return;
  }
  if (state.accountHistorySyncBusy) return;

  const chunks = createAccountHistoryArchiveChunks(EBAY_ORDER_ARCHIVE_DAYS, 14);

  setAccountHistorySyncBusy(true);
  setAccountHistorySyncStatus(`Checking the last 2 years of eBay order history in ${chunks.length} smaller windows...`, "info");
  try {
    const completedRanges = await loadCompletedAccountHistoryArchiveRanges();
    const dryRun = await runAccountHistorySyncChunks(chunks, true);

    const drySummary = formatAccountHistorySyncSummary(dryRun);
    const confirmed = window.confirm(
      `2-year eBay archive check complete:\n\n${drySummary}\n\nAlready imported windows found: ${completedRanges.length.toLocaleString()}.\n\nRefresh the archive now and backfill eBay finance payout/hold status? Active pending orders that are not already in OG will stay out of the packing queue.`
    );
    if (!confirmed) {
      setAccountHistorySyncStatus(`Archive check only: ${drySummary}`, "success");
      return;
    }

    setAccountHistorySyncStatus(`Importing the 2-year eBay order archive in ${chunks.length} smaller windows...`, "info");
    const orderSync = await runAccountHistorySyncChunks(chunks, false, completedRanges);

    setAccountHistorySyncStatus("Orders imported. Syncing eBay returns in smaller archive windows...", "info");
    const returnSync = await runReturnArchiveSyncChunks(chunks);
    const returnSummary = buildReturnApiSyncSummary(returnSync);
    setLastReturnImportSummary(returnSummary);
    if (Number(returnSync.errors || 0) > 0) {
      throw new Error(`Orders imported, but ${Number(returnSync.errors || 0).toLocaleString()} return record${Number(returnSync.errors || 0) === 1 ? "" : "s"} had an issue. Open the return sync report for details.`);
    }

    await loadOrderHistory();
    setAccountHistorySyncStatus(
      `2-year archive saved: ${formatAccountHistorySyncSummary(orderSync)}. ${formatReturnArchiveSyncSummary(returnSync)}.`,
      "success"
    );
  } catch (error) {
    console.error("eBay account history archive sync failed:", error);
    setAccountHistorySyncStatus(error.message || "Could not sync the 2-year eBay archive.", "error");
  } finally {
    setAccountHistorySyncBusy(false);
  }
}

function getEbayReturnSyncUrl() {
  const projectRef = String(window.SUPABASE_URL || "")
    .match(/^https:\/\/([^.]+)\.supabase\.co/i)?.[1] || "byhytmarmigalvawkedi";
  return `https://${projectRef}.functions.supabase.co/ebay-return-sync`;
}

function setReturnApiSyncButtonsDisabled(disabled) {
  ["check-ebay-return-api-sync", "run-ebay-return-api-sync", "clean-ebay-return-api-sync"].forEach((id) => {
    const button = $(id);
    if (button) button.disabled = disabled;
  });
}

async function postEbayReturnSyncPayload(payload) {
  const response = await fetch(getEbayReturnSyncUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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

function buildReturnApiSyncSummary(response = {}) {
  const results = Array.isArray(response.results) ? response.results : [];
  const financeStats = response.financeStats || {};
  const financeChecked = Number(financeStats.financeOrdersChecked || 0);
  const financeFound = Number(financeStats.financeOrdersWithTransactions || 0);
  const financeWarnings = Array.isArray(response.financeWarnings) ? response.financeWarnings : [];
  const laneCounts = response.laneCounts || {};
  const financeSummaryText = financeChecked
    ? ` Payout lookup checked ${financeChecked.toLocaleString()} order${financeChecked === 1 ? "" : "s"} and found transaction data for ${financeFound.toLocaleString()}.`
    : "";
  const financeWarningText = financeWarnings.length
    ? ` Finance warning: ${financeWarnings[0]?.message || financeWarnings[0]?.reason || "lookup failed"}.`
    : "";
  const skippedAlreadyProcessed = results.filter((entry) => entry?.taskSkipped).length;
  const ebayTotalEntries = Number(response.ebayTotalEntries ?? response.totalEntries ?? response.total ?? results.length ?? 0);
  const fetchedCount = Number(response.fetchedCount ?? response.ebayFetchedEntries ?? response.total ?? results.length ?? 0);
  const preparedCount = Number(response.preparedCount ?? response.ebayPreparedEntries ?? response.total ?? results.length ?? 0);
  const failedReturns = results
    .filter((entry) => entry?.error)
    .map((entry) => ({
      returnId: entry.returnId,
      orderNumber: entry.orderNumber,
      orderDetailsUrl: entry.orderDetailsUrl,
      buyerUsername: entry.buyerUsername,
      itemNumber: entry.itemNumber,
      itemTitle: entry.itemTitle,
      requestAmount: entry.requestAmount,
      error: entry.error,
    }));
  const unmatchedReturns = results
    .filter((entry) => entry && entry.matched === false && !entry.error)
    .map((entry) => ({
      returnId: entry.returnId,
      orderNumber: entry.orderNumber,
      orderDetailsUrl: entry.orderDetailsUrl,
      buyerUsername: entry.buyerUsername,
      itemNumber: entry.itemNumber,
      itemTitle: entry.itemTitle,
      requestAmount: entry.requestAmount,
      issueLane: entry.issueLane,
      apiDetailsText: entry.apiDetailsText,
      reason: entry.reason || entry.status || "No OG match",
    }));
  return {
    ok: response.ok === true,
    runId: response.runId || null,
    source: "ebay-return-api",
    ebayTotalLabel: "API issues",
    hasEbayTotal: true,
    ebayTotalEntries,
    fetchedCount,
    preparedCount,
    ebayTruncated: response.ebayTruncated === true,
    requestedFrom: response.requestedFrom || "",
    requestedTo: response.requestedTo || "",
    laneCounts,
    requestedCount: ebayTotalEntries,
    processedCount: Math.max(0, Number(response.total || results.length || 0) - Number(response.errors || 0)),
    importedCreatedCount: Number(response.matched || 0),
    unmatchedCreated: Number(response.unmatched || 0),
    failedCount: Number(response.errors || 0),
    duplicateResolvedCount: skippedAlreadyProcessed,
    taskSkippedCount: skippedAlreadyProcessed,
    messagesImported: Number(response.messagesImported || 0),
    filesSeen: Number(response.filesSeen || 0),
    staleCasesClosed: Number(response.staleCasesClosed || 0),
    staleTasksResolved: Number(response.staleTasksResolved || 0),
    staleCasesHeldOpen: Number(response.staleCasesHeldOpen || 0),
    staleCasesRemaining: Number(response.staleCasesRemaining || 0),
    financeStats: response.financeStats || null,
    financeWarnings,
    importedReturns: results.filter((entry) => entry?.matched === true),
    unmatchedReturns,
    failedReturns,
    message: response.error
      ? response.error
      : response.cleanupClosed
        ? (response.cleanupOnly
          ? (response.dryRun
          ? `Cleaner dry check complete. ${Number(response.staleCasesClosed || 0).toLocaleString()} return${Number(response.staleCasesClosed || 0) === 1 ? "" : "s"} would close, ${Number(response.staleCasesHeldOpen || 0).toLocaleString()} would stay open, and ${Number(response.staleCasesRemaining || 0).toLocaleString()} remain for another pass.${financeSummaryText}${financeWarningText}`
          : `Cleaner complete. Closed ${Number(response.staleCasesClosed || 0).toLocaleString()} stale return${Number(response.staleCasesClosed || 0) === 1 ? "" : "s"}, kept ${Number(response.staleCasesHeldOpen || 0).toLocaleString()} open for local action, and ${Number(response.staleCasesRemaining || 0).toLocaleString()} remain for another pass.${financeSummaryText}${financeWarningText}`)
          : `eBay return sync complete. Created ${Number(response.tasksCreated || 0).toLocaleString()} task${Number(response.tasksCreated || 0) === 1 ? "" : "s"}, refreshed ${Number(response.tasksUpdated || 0).toLocaleString()}, closed ${Number(response.staleCasesClosed || 0).toLocaleString()} stale return${Number(response.staleCasesClosed || 0) === 1 ? "" : "s"}, kept ${Number(response.staleCasesHeldOpen || 0).toLocaleString()} open, and ${Number(response.staleCasesRemaining || 0).toLocaleString()} remain for cleaner passes.${financeSummaryText}${financeWarningText}`)
      : response.dryRun
        ? `Dry check complete. ${Number(response.matched || 0).toLocaleString()} return${Number(response.matched || 0) === 1 ? "" : "s"} match OG orders, ${Number(response.unmatched || 0).toLocaleString()} need review.${financeSummaryText}${financeWarningText}`
        : `eBay return sync complete. Created ${Number(response.tasksCreated || 0).toLocaleString()} task${Number(response.tasksCreated || 0) === 1 ? "" : "s"}, refreshed ${Number(response.tasksUpdated || 0).toLocaleString()}, imported ${Number(response.messagesImported || 0).toLocaleString()} message${Number(response.messagesImported || 0) === 1 ? "" : "s"}.${financeSummaryText}${financeWarningText}`,
  };
}

async function runEbayReturnApiSync(dryRun = true) {
  if (!isAdminUser()) {
    alert("Only admins can sync eBay returns from the API.");
    return;
  }
  if (!dryRun) {
    const confirmed = window.confirm("Sync open eBay returns into the OG return queue? This will create or refresh return tasks, but it will not change local intake/restock records.");
    if (!confirmed) return;
  }

  setReturnApiSyncButtonsDisabled(true);
  setReturnTaskSaveStatus(dryRun ? "Checking eBay returns..." : "Syncing eBay returns...", "info");
  try {
    const response = await postEbayReturnSyncPayload({
      dryRun,
      limit: 200,
      daysBack: 90,
      cleanupClosed: !dryRun,
      cleanupLimit: 10,
    });
    const summary = buildReturnApiSyncSummary(response);
    setLastReturnImportSummary(summary);
    if (!response.ok && response.error) throw new Error(response.error);
    if (!dryRun) await loadReturnQueue();
    setReturnTaskSaveStatus(
      response.ok
        ? (dryRun ? "eBay return dry check finished." : "eBay returns synced into the work queue.")
        : "eBay return sync finished with issues. Review the audit panel.",
      response.ok ? "success" : "error"
    );
  } catch (error) {
    console.error("eBay return API sync failed:", error);
    setLastReturnImportSummary(buildReturnApiSyncSummary({ ok: false, error: error.message || "Return sync failed.", errors: 1 }));
    setReturnTaskSaveStatus(error.message || "Could not sync eBay returns.", "error");
  } finally {
    setReturnApiSyncButtonsDisabled(false);
  }
}

async function runEbayReturnApiCleanup() {
  if (!isAdminUser()) {
    alert("Only admins can clean eBay returns from the API.");
    return;
  }
  const confirmed = window.confirm("Check eBay for returns that are no longer open, store the eBay closure details, and close local cases only when no local action is still open?");
  if (!confirmed) return;

  setReturnApiSyncButtonsDisabled(true);
  setReturnTaskSaveStatus("Cleaning closed eBay returns...", "info");
  try {
    const response = await postEbayReturnSyncPayload({
      dryRun: false,
      limit: 500,
      daysBack: 540,
      cleanupClosed: true,
      cleanupOnly: true,
      cleanupLimit: 75,
    });
    const summary = buildReturnApiSyncSummary(response);
    setLastReturnImportSummary(summary);
    if (!response.ok && response.error) throw new Error(response.error);
    await loadReturnQueue();
    setReturnTaskSaveStatus(
      response.ok
        ? "eBay closure details synced; local-action cases stayed open."
        : "Cleaner finished with issues. Review the audit panel.",
      response.ok ? "success" : "error"
    );
  } catch (error) {
    console.error("eBay return cleaner failed:", error);
    setLastReturnImportSummary(buildReturnApiSyncSummary({ ok: false, error: error.message || "Return cleaner failed.", errors: 1, cleanupClosed: true }));
    setReturnTaskSaveStatus(error.message || "Could not clean closed eBay returns.", "error");
  } finally {
    setReturnApiSyncButtonsDisabled(false);
  }
}

function queueHistoryReturnTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (transferId && state.queuedHistoryReturnTransfers.some((entry) => entry?.transferId === transferId)) return;
  state.queuedHistoryReturnTransfers.push(payload);
}

function drainQueuedHistoryReturnTransfers() {
  if (!state.historyLoaded || !state.queuedHistoryReturnTransfers.length) return;
  const queued = state.queuedHistoryReturnTransfers.splice(0);
  queued.forEach((payload) => handleHistoryReturnTransfer(payload));
}

async function openReturnIntakeForTransfer(payload = {}) {
  const transferId = payload?.transferId || "";
  const info = getReturnTransferInfo(payload);
  if (returnTransferShowsClosed(info)) {
    const closed = await closeReturnCaseFromTransfer(payload);
    if ($("return-task-status-filter")) $("return-task-status-filter").value = "all";
    if ($("return-task-assignee-filter")) $("return-task-assignee-filter").value = "";
    if ($("return-task-search")) $("return-task-search").value = info.returnId || info.orderNumber || info.buyerUsername || "";
    await loadReturnQueue().catch((queueError) => {
      console.warn("Could not refresh return queue after closing eBay return:", queueError);
    });
    renderReturnQueue();
    setLastReturnImportSummary({
      transferId,
      ok: true,
      requestedCount: 1,
      processedCount: 1,
      importedCount: 0,
      importedCreatedCount: 0,
      unmatchedCount: 0,
      unmatchedCreated: 0,
      failedCount: 0,
      duplicateResolvedCount: Number(closed.closed_task_count || 0),
      importedReturns: [],
      unmatchedReturns: [],
      failedReturns: [],
      message: `Closed eBay return ${info.returnId || info.orderNumber || ""} in OG from the live eBay detail page.`,
    });
    postHistoryReturnTransferStatus({
      transferId,
      ok: true,
      opened: false,
      closed: true,
      returnCaseId: closed.return_case_id || null,
      resolvedTaskCount: Number(closed.closed_task_count || 0),
      message: `Closed eBay return ${info.returnId || info.orderNumber || ""} in OG.`,
    });
    return;
  }
  const lines = await findReturnTransferLines(payload);
  if (!lines.length) {
    const opened = await ensureUnmatchedReturnTaskForTransfer(payload);
    if ($("return-task-status-filter")) $("return-task-status-filter").value = opened?.duplicateResolved ? "all" : "pending";
    if ($("return-task-assignee-filter")) $("return-task-assignee-filter").value = "";
    if ($("return-task-search")) $("return-task-search").value = info.returnId || info.itemNumber || info.buyerUsername || "";
    renderReturnQueue();
    window.setTimeout(() => {
      $("return-work-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    setLastReturnImportSummary({
      transferId,
      ok: true,
      requestedCount: 1,
      processedCount: 1,
      importedCount: 0,
      importedCreatedCount: 0,
      unmatchedCount: 1,
      unmatchedCreated: opened?.duplicateResolved ? 0 : 1,
      failedCount: 0,
      duplicateResolvedCount: opened?.duplicateResolved ? 1 : 0,
      importedReturns: [],
      unmatchedReturns: [{
        returnId: info.returnId || "",
        itemNumber: info.itemNumber || "",
        buyerUsername: info.buyerUsername || "",
        returnCaseId: opened?.return_case_id || null,
        taskId: opened?.task_id || null,
        duplicateResolved: Boolean(opened?.duplicateResolved),
        reason: opened?.duplicateResolved
          ? "Already resolved in OG; no duplicate review task was opened."
          : "No matching fulfilled OG order line was found.",
      }],
      failedReturns: [],
      message: opened?.duplicateResolved
        ? "This unmatched eBay return was already resolved in OG, so no duplicate task was opened."
        : "Created an unmatched eBay return review task because no fulfilled OG order history match was found.",
    });
    postHistoryReturnTransferStatus({
      transferId,
      ok: true,
      opened: true,
      unmatched: true,
      routedTo: "return_queue",
      returnCaseId: opened?.return_case_id || null,
      taskId: opened?.task_id || null,
      duplicateResolved: Boolean(opened?.duplicateResolved),
      message: opened?.duplicateResolved
        ? "This unmatched eBay return was already resolved in OG, so no duplicate task was opened."
        : "Created an unmatched eBay return review task because no fulfilled OG order history match was found.",
    });
    return;
  }

  const lineIds = lines.map((line) => line.id).filter(Boolean);
  const opened = await ensureReturnTaskForTransfer(payload, lines);
  if (opened?.duplicateResolved) {
    if ($("return-task-status-filter")) $("return-task-status-filter").value = "all";
    if ($("return-task-assignee-filter")) $("return-task-assignee-filter").value = "";
    if ($("return-task-search")) $("return-task-search").value = info.returnId || info.itemNumber || info.buyerUsername || "";
    renderReturnQueue();
    window.setTimeout(() => {
      $("return-work-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    setLastReturnImportSummary({
      transferId,
      ok: true,
      requestedCount: 1,
      processedCount: 1,
      importedCount: 1,
      importedCreatedCount: 0,
      unmatchedCount: 0,
      unmatchedCreated: 0,
      failedCount: 0,
      duplicateResolvedCount: 1,
      importedReturns: [{
        returnId: info.returnId || "",
        itemNumber: info.itemNumber || "",
        buyerUsername: info.buyerUsername || "",
        returnCaseId: opened.return_case_id || null,
        taskId: opened.task_id || null,
        duplicateResolved: true,
        matchedLineIds: lineIds,
        orderNumbers: [...new Set(lines.map((line) => line.order?.order_number).filter(Boolean))],
      }],
      unmatchedReturns: [],
      failedReturns: [],
      message: "This eBay return was already resolved in OG, so no duplicate task was opened.",
    });
    postHistoryReturnTransferStatus({
      transferId,
      ok: true,
      opened: true,
      duplicateResolved: true,
      returnCaseId: opened.return_case_id || null,
      taskId: opened.task_id || null,
      matchedLineIds: lineIds,
      orderNumbers: [...new Set(lines.map((line) => line.order?.order_number).filter(Boolean))],
      message: "This eBay return was already resolved in OG, so no duplicate task was opened.",
    });
    return;
  }
  openReturnIntakeModal(lineIds);
  applyReturnTransferPrefill(payload, lines);
  setLastReturnImportSummary({
    transferId,
    ok: true,
    requestedCount: 1,
    processedCount: 1,
    importedCount: 1,
    importedCreatedCount: 1,
    unmatchedCount: 0,
    unmatchedCreated: 0,
    failedCount: 0,
    duplicateResolvedCount: 0,
    importedReturns: [{
      returnId: info.returnId || "",
      itemNumber: info.itemNumber || "",
      buyerUsername: info.buyerUsername || "",
      returnCaseId: opened?.return_case_id || null,
      taskId: opened?.task_id || null,
      duplicateResolved: false,
      matchedLineIds: lineIds,
      orderNumbers: [...new Set(lines.map((line) => line.order?.order_number).filter(Boolean))],
    }],
    unmatchedReturns: [],
    failedReturns: [],
    message: "OG return intake modal opened for the eBay return.",
  });
  postHistoryReturnTransferStatus({
    transferId,
    ok: true,
    opened: true,
    returnCaseId: opened?.return_case_id || null,
    taskId: opened?.task_id || null,
    matchedLineIds: lineIds,
    orderNumbers: [...new Set(lines.map((line) => line.order?.order_number).filter(Boolean))],
    message: "OG return intake modal opened for the eBay return.",
  });
}

async function importReturnBatchTransfer(payload = {}) {
  const transferId = payload?.transferId || "";
  const returns = Array.isArray(payload.returns) ? payload.returns.filter(Boolean) : [];
  const metadata = payload.metadata || {};
  const visibleTotal = Number(metadata.sellerHubVisibleTotal || metadata.ebayTotalEntries || returns.length || 0);
  const visibleCount = Number(metadata.sellerHubVisibleCount || returns.length || 0);
  const ebayTotalLabel = metadata.ebayTotalLabel || (metadata.source === "ebay-requests-disputes-page-batch" ? "Seller Hub visible" : "Visible on eBay");
  const importedReturns = [];
  const unmatchedReturns = [];
  const failedReturns = [];

  for (const [index, returnInfo] of returns.entries()) {
    const itemPayload = buildReturnBatchItemPayload(payload, returnInfo, index);
    const info = getReturnTransferInfo(itemPayload);
    try {
      if (returnTransferShowsClosed(info)) {
        const closed = await closeReturnCaseFromTransfer(itemPayload);
        importedReturns.push({
          returnId: info.returnId || "",
          itemNumber: info.itemNumber || "",
          buyerUsername: info.buyerUsername || "",
          returnCaseId: closed.return_case_id || null,
          taskId: null,
          duplicateResolved: true,
          closedFromEbayPage: true,
          resolvedTaskCount: Number(closed.closed_task_count || 0),
          orderNumbers: [info.orderNumber].filter(Boolean),
        });
        continue;
      }
      const lines = await findReturnTransferLines(itemPayload);
      if (!lines.length) {
        const opened = await ensureUnmatchedReturnTaskForTransfer(itemPayload, { refreshQueue: false });
        unmatchedReturns.push({
          returnId: info.returnId || "",
          itemNumber: info.itemNumber || "",
          buyerUsername: info.buyerUsername || "",
          returnCaseId: opened?.return_case_id || null,
          taskId: opened?.task_id || null,
          duplicateResolved: Boolean(opened?.duplicateResolved),
          reason: opened?.duplicateResolved
            ? "Already resolved in OG; no duplicate review task was opened."
            : "Created a legacy/unmatched return review task because no matching fulfilled OG order line was found.",
        });
        continue;
      }

      const opened = await ensureReturnTaskForTransfer(itemPayload, lines, { refreshQueue: false });
      importedReturns.push({
        returnId: info.returnId || "",
        itemNumber: info.itemNumber || "",
        buyerUsername: info.buyerUsername || "",
        returnCaseId: opened?.return_case_id || null,
        taskId: opened?.task_id || null,
        duplicateResolved: Boolean(opened?.duplicateResolved),
        matchedLineIds: lines.map((line) => line.id).filter(Boolean),
        orderNumbers: [...new Set(lines.map((line) => line.order?.order_number).filter(Boolean))],
      });
    } catch (error) {
      failedReturns.push({
        returnId: info.returnId || "",
        itemNumber: info.itemNumber || "",
        buyerUsername: info.buyerUsername || "",
        error: error.message || "Could not import this return.",
      });
    }
  }

  await loadReturnQueue().catch((queueError) => {
    console.warn("Could not refresh return task queue after importing eBay returns:", queueError);
  });

  const processedReturnEntries = [...importedReturns, ...unmatchedReturns];
  const onlyResolvedDuplicates = Boolean(
    processedReturnEntries.length && processedReturnEntries.every((entry) => entry.duplicateResolved)
  );
  if ($("return-task-status-filter")) $("return-task-status-filter").value = onlyResolvedDuplicates ? "all" : "pending";
  if ($("return-task-assignee-filter")) $("return-task-assignee-filter").value = "";
  if ($("return-task-search")) $("return-task-search").value = "";
  renderReturnQueue();
  window.setTimeout(() => {
    $("return-work-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 80);

  const importedCount = importedReturns.length;
  const unmatchedCount = unmatchedReturns.length;
  const failedCount = failedReturns.length;
  const duplicateResolvedCount = processedReturnEntries
    .filter((entry) => entry.duplicateResolved).length;
  const importedCreatedCount = importedReturns.filter((entry) => !entry.duplicateResolved).length;
  const unmatchedCreatedCount = unmatchedReturns.filter((entry) => !entry.duplicateResolved).length;
  const processedCount = importedCount + unmatchedCount;
  const ok = processedCount > 0;
  const error = ok
    ? ""
    : failedReturns[0]?.error || "None of the eBay returns could be imported into the OG return queue.";
  const createdMessage = [
    importedCreatedCount ? `${importedCreatedCount} matched return${importedCreatedCount === 1 ? "" : "s"}` : "",
    unmatchedCreatedCount ? `${unmatchedCreatedCount} legacy/unmatched review task${unmatchedCreatedCount === 1 ? "" : "s"}` : "",
  ].filter(Boolean).join(" and ");
  const duplicateMessage = duplicateResolvedCount
    ? `${duplicateResolvedCount} already resolved duplicate${duplicateResolvedCount === 1 ? "" : "s"} ignored`
    : "";
  const message = ok
    ? [
      createdMessage ? `${createdMessage} imported into the OG return queue` : "",
      duplicateMessage,
    ].filter(Boolean).join("; ") + "."
    : error;

  const summary = {
    transferId,
    ok,
    source: metadata.source || "ebay-returns-page-batch",
    ebayTotalLabel,
    hasEbayTotal: true,
    ebayTotalEntries: Number.isFinite(visibleTotal) && visibleTotal > 0 ? visibleTotal : returns.length,
    fetchedCount: Number.isFinite(visibleCount) && visibleCount > 0 ? visibleCount : returns.length,
    preparedCount: returns.length,
    requestedCount: Number.isFinite(visibleTotal) && visibleTotal > 0 ? visibleTotal : returns.length,
    opened: true,
    imported: processedCount,
    importedCount,
    importedCreatedCount,
    unmatched: unmatchedCount,
    unmatchedCount,
    unmatchedCreated: unmatchedCreatedCount,
    failed: failedCount,
    failedCount,
    duplicateResolvedCount,
    importedReturns,
    unmatchedReturns,
    failedReturns,
    error,
    message: [
      ebayTotalLabel ? `${ebayTotalLabel}: ${(Number.isFinite(visibleTotal) && visibleTotal > 0 ? visibleTotal : returns.length).toLocaleString()}` : "",
      visibleCount && visibleCount !== visibleTotal ? `${visibleCount.toLocaleString()} loaded from the visible page` : "",
      message,
    ].filter(Boolean).join(". "),
  };

  setLastReturnImportSummary(summary);
  postHistoryReturnTransferStatus(summary);
  return summary;
}

async function handleHistoryReturnTransfer(payload) {
  const transferId = payload?.transferId || "";
  if (transferId) clearOneTimeReturnTransferParams(["returnTransferId"]);
  if (transferId && state.handledReturnTransferIds.has(transferId)) {
    postHistoryReturnTransferStatus({
      transferId,
      ok: true,
      opened: true,
      message: "Return transfer is already open in OG.",
    });
    return;
  }
  if (transferId && state.processingReturnTransferIds.has(transferId)) return;

  if (!state.historyLoaded) {
    queueHistoryReturnTransfer(payload);
    return;
  }

  postHistoryReturnTransferStatus({
    transferId,
    phase: "started",
    message: isReturnBatchTransfer(payload)
      ? "OG Returns is importing the eBay returns."
      : "OG Returns is matching the eBay return.",
  });

  try {
    if (transferId) state.processingReturnTransferIds.add(transferId);
    if (isReturnBatchTransfer(payload)) {
      const summary = await importReturnBatchTransfer(payload);
      if (!summary.ok && summary.error) alert(summary.error);
    } else {
      await openReturnIntakeForTransfer(payload);
    }
    if (transferId) state.handledReturnTransferIds.add(transferId);
  } catch (error) {
    const message = error.message || "Could not open the OG return workflow.";
    console.error("eBay return transfer failed:", error);
    if (transferId) state.handledReturnTransferIds.add(transferId);
    const failedReturnInfos = isReturnBatchTransfer(payload)
      ? payload.returns.map((info) => ({
        returnId: info.returnId || "",
        itemNumber: info.itemNumber || "",
        buyerUsername: info.buyerUsername || "",
        error: message,
      }))
      : [{
        returnId: getReturnTransferInfo(payload).returnId || "",
        itemNumber: getReturnTransferInfo(payload).itemNumber || "",
        buyerUsername: getReturnTransferInfo(payload).buyerUsername || "",
        error: message,
      }];
    const metadata = payload.metadata || {};
    const failedRequestedCount = Number(metadata.sellerHubVisibleTotal || failedReturnInfos.length || 0);
    setLastReturnImportSummary({
      transferId,
      ok: false,
      source: metadata.source || "",
      ebayTotalLabel: metadata.ebayTotalLabel || (metadata.source === "ebay-requests-disputes-page-batch" ? "Seller Hub visible" : "eBay visible"),
      hasEbayTotal: Boolean(failedRequestedCount),
      ebayTotalEntries: failedRequestedCount,
      requestedCount: failedRequestedCount || failedReturnInfos.length,
      processedCount: 0,
      importedCount: 0,
      importedCreatedCount: 0,
      unmatchedCount: 0,
      unmatchedCreated: 0,
      failedCount: failedReturnInfos.length,
      duplicateResolvedCount: 0,
      importedReturns: [],
      unmatchedReturns: [],
      failedReturns: failedReturnInfos,
      error: message,
      message,
    });
    postHistoryReturnTransferStatus({
      transferId,
      ok: false,
      error: message,
    });
    alert(message);
  } finally {
    if (transferId) state.processingReturnTransferIds.delete(transferId);
  }
}

function setupHistoryLabelReceiver() {
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === "OG_EBAY_LABEL_RECEIVER_STATE_REQUEST") {
      window.postMessage({
        type: "OG_EBAY_LABEL_RECEIVER_STATE_RESPONSE",
        requestId: event.data.requestId,
        payload: {
          pageType: isReturnsWorkbenchPage() ? "returns" : "order-history",
          labelModalOpen: Boolean($("history-label-modal") && !$("history-label-modal").classList.contains("hidden")),
          awaitingOrderNumbers: state.awaitingLabelGroup?.orderNumbers || [],
          canAutoRoute: false,
        },
      }, window.location.origin);
      return;
    }
    if (event.data?.type === "OG_EBAY_LABEL_TRANSFER") {
      handleHistoryLabelTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_RETURN_TRANSFER") {
      handleHistoryReturnTransfer(event.data.payload);
      return;
    }
    if (event.data?.type === "OG_EBAY_RETURN_MESSAGE_LOG") {
      handleHistoryReturnMessageTransfer(event.data.payload);
    }
  });
}

async function previewHistoryLabel() {
  const order = getAwaitingHistoryLabelOrder();
  const previewWindow = window.open("about:blank", "_blank");
  if (previewWindow) previewWindow.opener = null;
  try {
    await openHistoryLabelWindow(order, previewWindow);
  } catch (error) {
    setHistoryLabelStatus(error.message || "Could not create a label preview link.", "error");
  }
}

function getExplicitTrackingFromMetadata(metadata = {}) {
  if (!metadata || typeof metadata !== "object") return [];
  return getTrackingNumbersFromText([
    metadata.trackingNumber,
    metadata.shippingBarcodeNumber,
    ...(Array.isArray(metadata.trackingNumbers) ? metadata.trackingNumbers : []),
    ...(Array.isArray(metadata.shippingBarcodeNumbers) ? metadata.shippingBarcodeNumbers : []),
    ...(Array.isArray(metadata.labelRows)
      ? metadata.labelRows.flatMap((row) => [
        row?.trackingNumber,
        row?.shippingBarcodeNumber,
        ...(Array.isArray(row?.trackingNumbers) ? row.trackingNumbers : []),
        ...(Array.isArray(row?.shippingBarcodeNumbers) ? row.shippingBarcodeNumbers : []),
      ])
      : []),
  ].filter(Boolean).join(" "));
}

function configurePdfTrackingReader() {
  if (!window.pdfjsLib?.getDocument) {
    throw new Error("PDF reader is not available on this page.");
  }
  if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "pdf.worker.min.js";
  }
}

async function extractTrackingNumbersFromPdfBlob(blob) {
  configurePdfTrackingReader();
  const data = await blob.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data }).promise;
  const chunks = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    chunks.push(content.items.map((item) => item.str || "").join(" "));
  }
  return getTrackingNumbersFromText(chunks.join("\n"));
}

function setLabelBackfillStatus(message, tone = "") {
  const status = $("label-backfill-status");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-success", tone === "success");
  status.classList.toggle("is-error", tone === "error");
}

function appendLabelBackfillResult(title, detail, tone = "") {
  const results = $("label-backfill-results");
  if (!results) return;
  results.insertAdjacentHTML("beforeend", `
    <article class="${tone ? `is-${escapeHtml(tone)}` : ""}">
      <strong>${escapeHtml(title)}</strong>
      <span>${escapeHtml(detail)}</span>
    </article>
  `);
}

function openLabelBackfillModal() {
  if (!isAdminUser()) {
    alert("Only admins can backfill shipping label tracking numbers.");
    return;
  }
  $("label-backfill-results").innerHTML = "";
  setLabelBackfillStatus("Ready to scan stored shipping labels.");
  $("start-label-backfill").disabled = false;
  openModal("label-backfill-modal");
}

function closeLabelBackfillModal() {
  if (state.labelBackfillBusy) return;
  closeModal("label-backfill-modal");
}

async function fetchLabelBackfillCandidates() {
  const pageSize = 1000;
  const maxRows = 5000;
  const orders = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from("ebay_orders")
      .select("id, order_number, ebay_shipment_id, label_storage_bucket, label_file_path, label_uploaded_at, label_metadata")
      .not("label_file_path", "is", null)
      .order("label_uploaded_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    orders.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  const missingTracking = orders.filter((order) =>
    order?.id
    && order?.label_file_path
    && !getExplicitTrackingFromMetadata(order.label_metadata).length
  );

  const groups = new Map();
  missingTracking.forEach((order) => {
    const bucket = order.label_storage_bucket || EBAY_LABEL_BUCKET;
    const key = `${bucket}::${order.label_file_path}`;
    if (!groups.has(key)) groups.set(key, { bucket, path: order.label_file_path, orders: [] });
    groups.get(key).orders.push(order);
  });

  return [...groups.values()];
}

function buildTrackingBackfillPatch(group, trackingNumbers) {
  const metadataObjects = group.orders.map((order) => order.label_metadata || {});
  const orderNumbers = unique(group.orders.map((order) => order.order_number));
  const shipmentIds = unique([
    ...group.orders.map((order) => order.ebay_shipment_id),
    ...metadataObjects.flatMap((metadata) => [
      metadata.shipmentId,
      ...(Array.isArray(metadata.shipmentIds) ? metadata.shipmentIds : []),
    ]),
  ]);
  const labelIds = unique(metadataObjects.flatMap((metadata) => [
    metadata.labelId,
    ...(Array.isArray(metadata.labelIds) ? metadata.labelIds : []),
  ]));
  const lookupKeys = unique([
    ...metadataObjects.flatMap((metadata) => Array.isArray(metadata.lookupKeys) ? metadata.lookupKeys : []),
    ...orderNumbers,
    ...shipmentIds,
    ...labelIds,
    ...trackingNumbers,
  ]);

  return {
    trackingNumber: trackingNumbers[0] || "",
    trackingNumbers,
    shippingBarcodeNumber: trackingNumbers[0] || "",
    shippingBarcodeNumbers: trackingNumbers,
    shipmentId: shipmentIds[0] || "",
    shipmentIds,
    labelIds,
    lookupKeys,
    trackingBackfilledAt: new Date().toISOString(),
    trackingBackfillSource: "stored-label-pdf",
  };
}

function mergeBackfilledTrackingIntoLoadedState(group, patch) {
  const orderIds = new Set(group.orders.map((order) => order.id).filter(Boolean));
  state.lines.forEach((line) => {
    const order = getOrderFromLine(line);
    if (!orderIds.has(order?.id)) return;
    const updatedOrder = {
      ...order,
      label_metadata: {
        ...(order.label_metadata || {}),
        ...patch,
      },
    };
    line.order = updatedOrder;
    if (line.ebay_orders && !Array.isArray(line.ebay_orders)) line.ebay_orders = updatedOrder;
    line.searchText = normalizeLine(line).searchText;
  });
  rebuildHistoryLineSearchIndex();
}

function handleOpenHistoryExtraLabelButtonClick(eventId) {
  const event = [...state.labelEvents,...state.relatedLabelEvents].find((entry) => entry.id === eventId);
  if (!event?.label_file_path) {
    window.alert("Could not find that extra label file.");
    return;
  }
  const previewWindow = window.open("about:blank", "_blank");
  if (previewWindow) previewWindow.opener = null;
  getHistoryLabelPdfObjectUrlFromPath(event.label_storage_bucket || EBAY_LABEL_BUCKET, event.label_file_path)
    .then((objectUrl) => writeHistoryLabelPreviewWindow(previewWindow, objectUrl, "Extra shipping label"))
    .catch((error) => {
      if (previewWindow && !previewWindow.closed) previewWindow.close();
      window.alert(error.message || "Could not open the extra shipping label.");
    });
}

async function backfillOneLabelTrackingGroup(group) {
  const { data: blob, error: downloadError } = await supabase.storage
    .from(group.bucket || EBAY_LABEL_BUCKET)
    .download(group.path);
  if (downloadError) throw new Error(downloadError.message || "Could not download stored label PDF.");

  const trackingNumbers = await extractTrackingNumbersFromPdfBlob(blob);
  if (!trackingNumbers.length) {
    throw new Error("No tracking number was readable in this label PDF.");
  }

  const patch = buildTrackingBackfillPatch(group, trackingNumbers);
  const orderIds = unique(group.orders.map((order) => order.id));
  const { error: rpcError } = await supabase.rpc("backfill_ebay_label_tracking_metadata", {
    _order_ids: orderIds,
    _label_file_path: group.path,
    _label_metadata_patch: patch,
    _signed_by_email: state.user?.email || null,
  });
  if (rpcError) throw new Error(rpcError.message || "Could not save tracking metadata.");

  mergeBackfilledTrackingIntoLoadedState(group, patch);
  return trackingNumbers;
}

async function startLabelTrackingBackfill() {
  if (state.labelBackfillBusy) return;
  state.labelBackfillBusy = true;
  $("start-label-backfill").disabled = true;
  $("done-label-backfill").disabled = true;
  $("label-backfill-results").innerHTML = "";
  setLabelBackfillStatus("Finding uploaded labels that are missing tracking numbers...");

  let updated = 0;
  let failed = 0;
  try {
    const groups = await fetchLabelBackfillCandidates();
    if (!groups.length) {
      setLabelBackfillStatus("All uploaded labels already have tracking metadata.", "success");
      appendLabelBackfillResult("Nothing to backfill", "Every stored label already has a tracker number saved.", "success");
      return;
    }

    setLabelBackfillStatus(`Scanning ${groups.length.toLocaleString()} stored label file${groups.length === 1 ? "" : "s"}...`);
    for (const [index, group] of groups.entries()) {
      const orderNumbers = unique(group.orders.map((order) => order.order_number)).join(", ");
      setLabelBackfillStatus(`Scanning ${index + 1} of ${groups.length}: ${orderNumbers || group.path}`);
      try {
        const trackingNumbers = await backfillOneLabelTrackingGroup(group);
        updated += group.orders.length;
        appendLabelBackfillResult(
          `Saved ${trackingNumbers.join(", ")}`,
          `${orderNumbers || group.path} - ${group.orders.length} order${group.orders.length === 1 ? "" : "s"}`,
          "success"
        );
      } catch (error) {
        failed += 1;
        appendLabelBackfillResult(
          `Could not read ${orderNumbers || group.path}`,
          error.message || "Tracking number extraction failed.",
          "error"
        );
      }
    }

    applyFilters();
    setLabelBackfillStatus(
      failed
        ? `Backfill finished: ${updated.toLocaleString()} order${updated === 1 ? "" : "s"} updated, ${failed.toLocaleString()} label file${failed === 1 ? "" : "s"} need review.`
        : `Backfill finished: ${updated.toLocaleString()} order${updated === 1 ? "" : "s"} updated.`,
      failed ? "error" : "success"
    );
  } catch (error) {
    console.error("Label tracking backfill failed:", error);
    setLabelBackfillStatus(error.message || "Could not backfill label tracking numbers.", "error");
  } finally {
    state.labelBackfillBusy = false;
    $("start-label-backfill").disabled = false;
    $("done-label-backfill").disabled = false;
  }
}

function setupListeners() {
  if (state.employee?.active === true && !isReturnsWorkbenchPage()) {
    window.OGHistoryLabelArchive?.start({client: supabase, admin: isAdminUser(), esc: escapeHtml,
      tracking: getLabelTrackingDisplay, refresh: loadOrderHistory});
  }
  setupHistorySearchAutofillGuard();
  $("refresh-history")?.addEventListener("click", refreshHistoryAndReturns);
  $("refresh-return-queue")?.addEventListener("click", loadReturnQueue);
  $("check-ebay-return-api-sync")?.addEventListener("click", () => runEbayReturnApiSync(true));
  $("run-ebay-return-api-sync")?.addEventListener("click", () => runEbayReturnApiSync(false));
  $("clean-ebay-return-api-sync")?.addEventListener("click", runEbayReturnApiCleanup);
  $("open-proof-trail")?.addEventListener("click", openProofTrailModal);
  $("backfill-label-tracking")?.addEventListener("click", openLabelBackfillModal);
  $("sync-ebay-account-history")?.addEventListener("click", runEbayAccountHistoryArchiveSync);
  $("clear-return-test-imports")?.addEventListener("click", clearReturnImportTestData);
  $("start-label-backfill")?.addEventListener("click", startLabelTrackingBackfill);
  $("done-label-backfill")?.addEventListener("click", closeLabelBackfillModal);
  $("close-label-backfill-modal")?.addEventListener("click", closeLabelBackfillModal);
  $("label-backfill-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "label-backfill-modal") closeLabelBackfillModal();
  });
  $("close-proof-trail-modal")?.addEventListener("click", closeProofTrailModal);
  $("proof-trail-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "proof-trail-modal") closeProofTrailModal();
  });
  ["history-from", "history-to"].forEach((id) => {
    $(id)?.addEventListener("change", loadOrderHistory);
  });
  ["history-worker", "history-status", "history-label-filter", "history-proof-filter", "history-sort"].forEach((id) => {
    $(id)?.addEventListener("input", applyFilters);
    $(id)?.addEventListener("change", applyFilters);
  });
  $("history-search")?.addEventListener("beforeinput", prepareHistorySearchForReplacementInput);
  $("history-search")?.addEventListener("keydown", prepareHistorySearchForReplacementInput);
  $("history-search")?.addEventListener("blur", () => clearHistoryNextScanReady());
  $("history-search")?.addEventListener("input", () => {
    const value = $("history-search")?.value || "";
    window.clearTimeout(historyTargetedSearchTimer);
    clearHistoryNextScanReady();
    if (shouldReloadHistoryForSearchInput(value)) {
      const delay = state.historyLoadedTargetedSearch || state.historyLoadedAllDatesSearch ? 250 : 450;
      historyTargetedSearchTimer = window.setTimeout(loadOrderHistory, delay);
      return;
    }
    applyFilters();
  });
  $("history-search")?.addEventListener("change", () => {
    const value = $("history-search")?.value || "";
    window.clearTimeout(historyTargetedSearchTimer);
    clearHistoryNextScanReady();
    if (shouldReloadHistoryForSearchInput(value)) {
      loadOrderHistory();
      return;
    }
    applyFilters();
  });
  $("history-buyer-all-dates")?.addEventListener("change", () => {
    window.clearTimeout(historyTargetedSearchTimer);
    const value = String($("history-search")?.value || "").trim();
    if (value || state.historyLoadedAllDatesSearch) {
      loadOrderHistory();
      return;
    }
    applyFilters();
  });
  $("history-title-check")?.addEventListener("input", () => renderHistoryTitleCheck(state.filteredLines));
  $("history-title-check")?.addEventListener("change", () => renderHistoryTitleCheck(state.filteredLines));
  ["return-task-status-filter", "return-task-issue-filter", "return-task-assignee-filter", "return-task-sort", "return-task-search"].forEach((id) => {
    $(id)?.addEventListener("input", renderReturnQueue);
    $(id)?.addEventListener("change", renderReturnQueue);
  });
  window.addEventListener("pageshow", () => {
    if (isReturnsWorkbenchPage()) maybeRestoreReturnQueueAfterExternalNavigation();
  });

  $("close-revert-modal")?.addEventListener("click", closeRevertModal);
  $("cancel-revert")?.addEventListener("click", closeRevertModal);
  $("confirm-revert")?.addEventListener("click", confirmRevert);
  $("revert-order-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "revert-order-modal") closeRevertModal();
  });
  $("close-return-intake-modal")?.addEventListener("click", closeReturnIntakeModal);
  $("cancel-return-intake")?.addEventListener("click", closeReturnIntakeModal);
  $("confirm-return-intake")?.addEventListener("click", confirmReturnIntake);
  $("find-return-destination")?.addEventListener("click", searchReturnDestinationLocation);
  $("return-evidence-photo")?.addEventListener("change", renderReturnEvidencePhotoList);
  $("return-phone-camera")?.addEventListener("click", () => $("return-camera-file")?.click());
  $("return-camera-file")?.addEventListener("change", () => {
    const collected = new DataTransfer();
    [...($("return-evidence-photo")?.files || []), ...($("return-camera-file")?.files || [])].forEach(file => collected.items.add(file));
    $("return-evidence-photo").files = collected.files; $("return-camera-file").value = ""; renderReturnEvidencePhotoList();
  });
  $("return-capture-station")?.addEventListener("change", (event) => {
    setSelectedReturnCaptureStation(event.target.value);
  });
  $("refresh-return-stations")?.addEventListener("click", () => loadReturnCaptureStations());
  $("request-return-photo")?.addEventListener("click", requestReturnEvidencePhoto);
  $("select-all-return-photos")?.addEventListener("click", () => setAllReturnEvidencePhotosSelected(true));
  $("deselect-all-return-photos")?.addEventListener("click", () => setAllReturnEvidencePhotosSelected(false));
  $("return-destination-scan")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      searchReturnDestinationLocation();
    }
  });
  $("return-intake-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "return-intake-modal") closeReturnIntakeModal();
  });
  $("close-history-label-modal")?.addEventListener("click", closeHistoryLabelModal);
  $("done-history-label")?.addEventListener("click", closeHistoryLabelModal);
  $("replace-history-label")?.addEventListener("click", confirmHistoryLabelReplacement);
  $("add-extra-history-label")?.addEventListener("click", confirmHistoryExtraLabel);
  $("history-extra-label-photo")?.addEventListener("change", renderHistoryExtraLabelPhotoList);
  $("preview-history-label")?.addEventListener("click", previewHistoryLabel);
  document.addEventListener('click', event => {
    const button=event.target.closest('[data-history-label-print-group],[data-history-extra-label-print],#print-history-label');
    if(!button)return;
    let order;
    if(button.dataset.historyExtraLabelPrint)order=[...state.labelEvents,...state.relatedLabelEvents].find(row=>row.id===button.dataset.historyExtraLabelPrint);
    else if(button.id==='print-history-label')order=getAwaitingHistoryLabelOrder(state.awaitingLabelGroup);
    else order=getAttachedHistoryOrder(getHistoryLabelTarget(button.dataset.historyLabelPrintGroup)?.orders||[]);
    if(!order?.label_file_path){window.alert('No saved shipping PDF is attached.');return;}
    void window.shippingLabelPrint.run(button,{bucket:order.label_storage_bucket||EBAY_LABEL_BUCKET,path:order.label_file_path,title:`Shipping label ${order.order_number||''}`});
  });
  $("history-label-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "history-label-modal") closeHistoryLabelModal();
  });
  $("close-history-order-task-modal")?.addEventListener("click", closeHistoryOrderTaskModal);
  $("cancel-history-order-task")?.addEventListener("click", closeHistoryOrderTaskModal);
  $("create-history-order-task")?.addEventListener("click", submitHistoryOrderTask);
  $("history-order-task-order")?.addEventListener("change", renderHistoryOrderTaskContext);
  $("history-order-task-scope")?.addEventListener("change", renderHistoryOrderTaskContext);
  $("history-order-task-line")?.addEventListener("change", renderHistoryOrderTaskContext);
  $("history-order-task-photo-file")?.addEventListener("change", renderHistoryOrderTaskPhotoList);
  $("history-order-task-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "history-order-task-modal") closeHistoryOrderTaskModal();
  });
  $("close-history-extra-photo-modal")?.addEventListener("click", closeHistoryExtraPhotoModal);
  $("cancel-history-extra-photo")?.addEventListener("click", closeHistoryExtraPhotoModal);
  $("save-history-extra-photo")?.addEventListener("click", submitHistoryExtraPhoto);
  $("history-extra-photo-order")?.addEventListener("change", renderHistoryExtraPhotoContext);
  $("history-extra-photo-file")?.addEventListener("change", renderHistoryExtraPhotoFileList);
  $("history-extra-photo-tracking")?.addEventListener("input", renderHistoryExtraPhotoFileList);
  $("history-extra-photo-provider")?.addEventListener("input", updateHistoryExtraEvidenceSaveState);
  $("history-extra-photo-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "history-extra-photo-modal") closeHistoryExtraPhotoModal();
  });
  $("history-extra-photo-modal")?.addEventListener("paste", handleHistoryExtraEvidencePaste);
  $("evidence-photo-viewer-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "evidence-photo-viewer-modal") closeEvidencePhotoViewer();
  });
  $("close-evidence-photo-viewer")?.addEventListener("click", closeEvidencePhotoViewer);
  $("dismiss-evidence-photo-viewer")?.addEventListener("click", closeEvidencePhotoViewer);
  $("evidence-photo-zoom-out")?.addEventListener("click", () => adjustEvidencePhotoViewerZoom(-0.25));
  $("evidence-photo-reset")?.addEventListener("click", resetEvidencePhotoViewerTransform);
  $("evidence-photo-zoom-in")?.addEventListener("click", () => adjustEvidencePhotoViewerZoom(0.25));
  $("evidence-photo-viewer-image")?.addEventListener("pointerdown", startEvidencePhotoViewerPan);
  $("evidence-photo-viewer-image")?.addEventListener("pointermove", moveEvidencePhotoViewerPan);
  $("evidence-photo-viewer-image")?.addEventListener("pointerup", endEvidencePhotoViewerPan);
  $("evidence-photo-viewer-image")?.addEventListener("pointercancel", endEvidencePhotoViewerPan);
  $("evidence-photo-viewer-frame")?.addEventListener("wheel", (event) => {
    if (!isModalOpen("evidence-photo-viewer-modal")) return;
    event.preventDefault();
    adjustEvidencePhotoViewerZoom(event.deltaY < 0 ? 0.25 : -0.25);
  }, { passive: false });
  $("revert-password")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      confirmRevert();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (isModalOpen("evidence-photo-viewer-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeEvidencePhotoViewer();
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        adjustEvidencePhotoViewerZoom(0.25);
      } else if (event.key === "-") {
        event.preventDefault();
        adjustEvidencePhotoViewerZoom(-0.25);
      } else if (event.key === "0") {
        event.preventDefault();
        resetEvidencePhotoViewerTransform();
      }
      return;
    }
    if (isModalOpen("proof-trail-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeProofTrailModal();
      }
      return;
    }
    if (isModalOpen("label-backfill-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeLabelBackfillModal();
      }
      return;
    }
    if (isModalOpen("history-label-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHistoryLabelModal();
      }
      return;
    }
    if (isModalOpen("history-order-task-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHistoryOrderTaskModal();
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        submitHistoryOrderTask();
      }
      return;
    }
    if (isModalOpen("history-extra-photo-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHistoryExtraPhotoModal();
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        submitHistoryExtraPhoto();
      }
      return;
    }
    if (isModalOpen("return-intake-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeReturnIntakeModal();
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        confirmReturnIntake();
      }
      return;
    }
    if (isModalOpen("revert-order-modal")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRevertModal();
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        confirmRevert();
      }
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await waitForSupabaseReady();
  const ok = await checkHistoryAuth();
  if (!ok) return;
  setupDashboardShell();
  setupDefaultDates();
  applyInitialHistorySearchParams();
  setupHistoryLabelReceiver();
  if (!isReturnsWorkbenchPage()) window.OGExtraShipments?.init(supabase,state.user);
  setupListeners();
  if (isReturnsWorkbenchPage()) {
    state.historyLoaded = true;
    if (window.OGCustomerIssues) await window.OGCustomerIssues.init({supabase, user: state.user, employee: state.employee, state,
      lineSelect: ORDER_HISTORY_LINE_SELECT, normalizeLine, mergeLines: mergeHistoryLines, loadOrderEvents: loadOrderTaskEventsForLines,
      financeBadge: task => renderFinanceBadgeMarkup(getLinesFinanceStatus(getReturnTaskLines(task))),
      renderReceipt: renderReturnTaskVideoReceiptPanel, renderComplaint: renderReturnComplaintDetails, renderMessages: renderReturnMessageLog,
      evidenceReceipts: lines => lines.flatMap(line => getHistoryLineVideoReceiptPhotos(line, getReturnVideoReceiptEventsForLine(line))),
      bindReceipt: bindReturnVideoReceiptLinks, hydrateReceipts: hydrateHistoryVideoReceiptThumbnails,
      loadMessages: loadReturnMessagesForTask, hydrateComplaint: hydrateReturnComplaintImageUrls,
      signEvidence: signEventEvidencePhoto, openEvidence: openEvidencePhotoViewer, openIntake: openReturnIntakeModal, uploadEvidence: uploadReturnEvidenceFiles, isEvidenceFile: isAcceptedHistoryEvidenceFile});
    else { await loadReturnQueue(); await loadLatestReturnSyncSummary(); }
    drainQueuedHistoryReturnTransfers();
    drainQueuedHistoryReturnMessageTransfers();
  } else {
    await loadOrderHistory();
    if ($("return-task-list")) await loadReturnQueue();
  }
  if (window.lucide) window.lucide.createIcons();
});
