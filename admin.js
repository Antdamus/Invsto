// admin.js — Overview + Drawer/Edit/Audit + Payroll Weekly + Period Lock/Unlock (Phase 3.3)
let supabaseClient = null;
let drawerOnlyAnoms = false;
let lastDrawerShifts = []; // keep latest list to re-render on toggle



/* =========================================================
   Phase 3.5 — Clamp long anomaly chip lists in drawer cards
   - Shows first N chips + "+X more" toggle
   ========================================================= */

function applyChipClamp(root, limit = 2) {
  if (!root) return;

  const cards = Array.from(root.querySelectorAll(".shift"));
  cards.forEach((card) => {
    const chipsWrap = card.querySelector(".shift-chips");
    if (!chipsWrap) return;

    // Only clamp anomaly chips (the badges inside the chips row)
    const badges = Array.from(chipsWrap.querySelectorAll(".badge"));
    if (badges.length <= limit) return;

    // If we already clamped once, do nothing
    if (chipsWrap.querySelector(".chip-more-btn")) return;

    // Hide extras
    badges.forEach((b, idx) => {
      if (idx >= limit) b.classList.add("chip-hidden");
    });

    const hiddenCount = badges.length - limit;

    // Create "+N more" toggle chip
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "badge chip-more-btn";
    btn.setAttribute("data-chip-toggle", "1");
    btn.textContent = `+${hiddenCount} more`;
    chipsWrap.appendChild(btn);
  });
}

function toggleChipClamp(btn) {
  const chipsWrap = btn.closest(".shift-chips");
  if (!chipsWrap) return;

  const isOpen = chipsWrap.classList.toggle("chips-expanded");

  const hidden = Array.from(chipsWrap.querySelectorAll(".badge.chip-hidden"));
  hidden.forEach((b) => {
    b.style.display = isOpen ? "inline-flex" : "";
  });

  // Update button label
  if (isOpen) {
    btn.textContent = "Show less";
  } else {
    // Recompute count (in case flags changed)
    const all = Array.from(chipsWrap.querySelectorAll(".badge"));
    const limit = +chipsWrap.getAttribute("data-chip-limit") || 2;
    const nHidden = Math.max(0, all.length - 1 - limit); // -1 excludes the button badge itself
    btn.textContent = `+${nHidden} more`;
  }
}


// ===== Global calendar state =====
// =========================================================
// Minimal Toast Helper (admin.js needs this)
// =========================================================


function toast(message, kind = "ok") {
  try {
    // Create container once
    let wrap = document.getElementById("og-toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "og-toast-wrap";
      wrap.style.position = "fixed";
      wrap.style.right = "18px";
      wrap.style.bottom = "18px";
      wrap.style.zIndex = "99999";
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "10px";
      document.body.appendChild(wrap);
    }

    const t = document.createElement("div");
    t.textContent = message || "";
    t.style.padding = "10px 12px";
    t.style.borderRadius = "12px";
    t.style.fontSize = "13px";
    t.style.maxWidth = "360px";
    t.style.backdropFilter = "blur(14px)";
    t.style.webkitBackdropFilter = "blur(14px)";
    t.style.border = "1px solid rgba(255,255,255,0.08)";
    t.style.boxShadow = "0 18px 50px rgba(0,0,0,0.45)";
    t.style.background =
      kind === "err" || kind === "warn"
        ? "rgba(140, 60, 60, 0.55)"
        : "rgba(25, 25, 28, 0.70)";
    t.style.color = "rgba(255,255,255,0.92)";
    t.style.transform = "translateY(8px)";
    t.style.opacity = "0";
    t.style.transition = "all 220ms ease";

    wrap.appendChild(t);

    requestAnimationFrame(() => {
      t.style.transform = "translateY(0)";
      t.style.opacity = "1";
    });

    setTimeout(() => {
      t.style.opacity = "0";
      t.style.transform = "translateY(8px)";
      setTimeout(() => t.remove(), 220);
    }, 2600);
  } catch {
    // fallback
    alert(message);
  }
}

function applyDirectionsLinkFromStoreId(a, b) {
  // Accept both call styles:
  // 1) (linkEl, storeId)  [older code]
  // 2) (storeId, linkEl)  [newer code / modules]
  let linkEl, storeId;

  if (a && typeof a === "object" && ("href" in a || a.tagName)) {
    linkEl = a;
    storeId = b;
  } else {
    storeId = a;
    linkEl = b;
  }

  if (!linkEl || typeof storeId !== "string") return;

  // storesById is a Map, so use .get()
  const store = (typeof storesById?.get === "function")
    ? storesById.get(storeId)
    : null;

  if (!store || store.lat == null || store.lng == null) {
    linkEl.href = "#";
    linkEl.classList.add("disabled");
    return;
  }

  linkEl.href = `https://www.google.com/maps/dir/?api=1&destination=${store.lat},${store.lng}`;
  linkEl.classList.remove("disabled");
}


function storeOptionsHTML(selectedId = null){
  let html = `<option value="">— Select store —</option>`;

  for (const s of storesCache){
    const sel = s.id === selectedId ? 'selected' : '';
    html += `<option value="${s.id}" ${sel}>${s.name}</option>`;
  }

  return html;
}

// helpers
const pad2 = n => String(n).padStart(2,'0');
const toISODate = d => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const yyyymm = d => `${d.getFullYear()}-${pad2(d.getMonth()+1)}`;
function getMonthStart(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }
function nextMonth(d){ return new Date(d.getFullYear(), d.getMonth()+1, 1); }
function prevMonth(d){ return new Date(d.getFullYear(), d.getMonth()-1, 1); }

// First visible cell in a month-view calendar (the Sunday before/at the 1st)
function startOfMonthGrid(d){
  const x = new Date(d.getFullYear(), d.getMonth(), 1);
  const dow = x.getDay(); // 0=Sun
  return new Date(x.getFullYear(), x.getMonth(), 1 - dow);
}

// Week helpers (Schedule + Payroll)
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];


function fromISO(yyyyMmDd){
  if (!yyyyMmDd) return new Date(NaN);
  const [y,m,dd] = yyyyMmDd.split('-').map(Number);
  return new Date(y, (m||1)-1, dd||1);
}

function weekLabel(weekStart){
  const a = new Date(weekStart);
  const b = addDays(a, 6);
  return `${a.getMonth()+1}/${a.getDate()}–${b.getMonth()+1}/${b.getDate()}`;
}

function addDays(d,n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
function fmtHM(ts){ if(!ts) return ''; const dd=new Date(ts); return dd.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}); }


function show(el, v){ el.classList.toggle('hidden', !v); }
function fmtHours(n){ if (n == null || Number.isNaN(n)) return '—'; const s = Number(n).toFixed(2); return s.replace(/\.00$/, ''); }
function fmtDurationHM(ms){ if (ms == null || !Number.isFinite(ms)) return '—'; const m=Math.round(ms/60000), h=Math.floor(m/60), r=m%60; return `${h}h ${String(r).padStart(2,'0')}m`; }
function debounce(fn, ms=300){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a), ms); }; }
function monthInputToStart(){ const v=qs('monthInput')?.value; if(!v||!/^\d{4}-\d{2}$/.test(v)){ const now=new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`; } return `${v}-01`; }
function monthLabel(yyyyMm01){ const d=new Date(yyyyMm01+'T00:00:00'); return d.toLocaleString(undefined,{month:'long',year:'numeric'}); }
function toDatetimeLocalValue(iso){ if(!iso) return ''; const d=new Date(iso); const p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function localInputToOffsetISO(localStr){ const d=new Date(localStr); if(Number.isNaN(d.getTime())) return null; const p=n=>String(n).padStart(2,'0'); const tzMin=-d.getTimezoneOffset(); const sign=tzMin>=0?'+':'-'; const offH=p(Math.floor(Math.abs(tzMin)/60)); const offM=p(Math.abs(tzMin)%60); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00${sign}${offH}:${offM}`; }
function fmtLocal(iso){ if(!iso) return '—'; return new Date(iso).toLocaleString(); }
function showToast(msg, type='ok'){ let t=document.querySelector('.toast'); if(!t){ t=document.createElement('div'); t.className='toast'; document.body.appendChild(t); } t.textContent=msg; t.classList.remove('ok','err'); t.classList.add(type); t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2200); }



// ✅ REPLACE the whole inviteWorkerByEmail(email) with this:
// Uses Edge Function "admin-user" which runs with service role on the server.
async function inviteWorkerByEmail(email) {
  try {
    email = (email || '').trim().toLowerCase();
    if (!email) throw new Error('Email is required.');

    // Minimal defaults for quick testing (you can upgrade UI later)
    const display_name = email.split('@')[0] || 'New Worker';
    const role = 'employee';

    const { data, error } = await supabaseClient.functions.invoke('admin-user', {
      body: { action: 'invite', email, display_name, role }
    });

    if (error) throw error;
    if (!data?.ok) throw new Error(data?.error || 'Invite failed.');

    showToast(`Invite sent to ${email}`, 'ok');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Failed to invite worker', 'err');
  }
}

// --- RAW invoke so we can read JSON even on 400/403/etc ---
// --- RAW invoke so we can read JSON even on 400/403/etc ---
// Works WITHOUT window.SUPABASE_URL / window.SUPABASE_ANON_KEY
async function invokeEdgeJson(functionName, payload) {
  const { data: sessionData, error: sessErr } = await supabaseClient.auth.getSession();
  if (sessErr) throw sessErr;

  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) throw new Error("Missing session access token.");

  // Pull these from the already-initialized client (no globals needed)
  const supaUrl =
    supabaseClient?.supabaseUrl ||
    supabaseClient?.rest?.url?.replace(/\/rest\/v1\/?$/, '') ||
    "";

  const anonKey =
    supabaseClient?.supabaseKey ||
    supabaseClient?.headers?.apikey ||
    supabaseClient?.global?.headers?.apikey ||
    "";

  if (!supaUrl || !anonKey) {
    throw new Error("Supabase client is missing URL/key (initSupabase.js didn’t expose them).");
  }

  const url = `${supaUrl}/functions/v1/${functionName}`;

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": anonKey,
      "Authorization": `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  let json;
  try { json = await resp.json(); } catch { json = null; }

  if (!resp.ok) {
    const msg = json?.error || json?.message || `Edge Function error (${resp.status})`;
    const detail = json?.detail ? ` — ${json.detail}` : "";
    throw new Error(msg + detail);
  }

  return json;
}

// expose once (optional)
if (!window.invokeEdgeJson) {
  window.invokeEdgeJson = invokeEdgeJson;
}


async function resendInvite(reference){
  // The user drawer passes an email; older table actions pass their row.
  const employee_id = typeof reference === 'string' ? undefined : reference?.dataset?.employeeId;
  const email = (typeof reference === 'string'
    ? reference
    : reference?.querySelector?.('td.mono')?.textContent || '').trim().toLowerCase();

  if (!employee_id && !email) throw new Error('Missing employee reference.');

  const { data, error } = await supabaseClient.functions.invoke('admin-user', {
    body: { action: 'resend', employee_id: employee_id || undefined, email: email || undefined }
  });

  if (error) throw error;
  if (!data?.ok) throw new Error(data?.error || 'Resend failed.');

  showToast(data.method === 'recovery' ? 'Password setup email sent ✉️' : 'Invite resent ✉️', 'ok');
  await loadUsers();
  return data;
}

function escapeHtml(s){
  return (s ?? '').toString()
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'","&#039;");
}



function wireUsersPanel() {
  const btn = document.getElementById('userAddBtn');
  if (!btn) return;

  // Open the premium invite modal (not the old prompt)
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    openUserModal();
  });
}




async function waitForSupabaseReady(timeoutMs = 8000) {
  const start = Date.now();
  while (!window.supabase) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Supabase client not initialized (window.supabase is undefined)");
    }
    await new Promise(r => setTimeout(r, 50));
  }
  return window.supabase;
}

/* ============== Admin Guard ============== */
/* ============== Admin Guard (table-based, most reliable) ============== */
async function ensureAdmin() {
  // session guard
  const { data: { session }, error: sessErr } = await supabaseClient.auth.getSession();
  if (sessErr) console.warn(sessErr);
  if (!session) {
    window.location.href = "index.html?next=" + encodeURIComponent("admin.html");
    return false;
  }

  // user -> employees row guard
  const { data: { user }, error: userErr } = await supabaseClient.auth.getUser();
  if (userErr || !user) {
    window.location.href = "index.html?next=" + encodeURIComponent("admin.html");
    return false;
  }

  const { data: emp, error: empErr } = await supabaseClient
    .from("employees")
    .select("role, active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (empErr) {
    console.error("Admin guard failed to read employees:", empErr);
    window.location.href = `index.html?reason=${encodeURIComponent("Admin only")}`;
    return false;
  }

  const ok = !!emp && emp.active === true && String(emp.role || "").toLowerCase() === "admin";
  if (!ok) {
    window.location.href = `index.html?reason=${encodeURIComponent("Admin only")}`;
    return false;
  }

  return true;
}



function wireHeaderActions() {
  qs('signOutBtn').addEventListener('click', async () => { await supabaseClient.auth.signOut(); window.location.href = 'index.html'; });
  qs('printBtn').addEventListener('click', () => window.print());
}

function dateStrAddDays(yyyyMmDd, days){
  const d = new Date(yyyyMmDd + 'T00:00:00');
  d.setDate(d.getDate() + days);
  const p = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}

async function signPath(path, expiresSec = 180){
  if (!path) return null;
  try {
    const { data } = await supabaseClient
      .storage.from('timeclock-photos')
      .createSignedUrl(path, expiresSec);
    return data?.signedUrl || null;
  } catch { return null; }
}

// Cache active employees for joins in Overview/Payroll
let _activeEmployees = null;
async function getActiveEmployees(){
  if (_activeEmployees) return _activeEmployees;
  const { data, error } = await supabaseClient
    .from('employees')
    .select('id, display_name')
    .eq('active', true)
    .order('display_name', { ascending: true });
  if (error) throw error;
  _activeEmployees = data || [];
  return _activeEmployees;
}

/* ============== Overview (monthly) ============== */
// Return ALL active employees for the month, filling zeros when no rows exist
async function fetchMonthlySummary(monthStart){
  const [emps, viewResp] = await Promise.all([
    getActiveEmployees(),
    supabaseClient.from('v_monthly_hours')
      .select('employee_id, month_start, shifts_count, total_hours')
      .eq('month_start', monthStart)
  ]);
  const byId = new Map((viewResp.data || []).map(r => [r.employee_id, r]));
  const rows = emps.map(e => {
    const v = byId.get(e.id) || {};
    return {
      employee_id: e.id,
      display_name: e.display_name,
      month_start: monthStart,
      shifts_count: v.shifts_count || 0,
      total_hours: v.total_hours || 0
    };
  });
  return { rows, source: 'view' };
}

// Pending shift review counts for Overview month (approval_status = 'pending')
// Pending shift review counts for Overview month
// "Pending" = completed time_entry in month with NO row in shift_approvals
async function fetchMonthlyPendingReviewCounts(monthStartStr){
  const start = new Date(`${monthStartStr}T00:00:00`);
  const end = new Date(start);
  end.setMonth(start.getMonth() + 1);

  // 1) get completed shifts in the month
  const { data: entries, error: teErr } = await supabaseClient
    .from('time_entries')
    .select('id, employee_id, clock_out')
    .gte('clock_in', start.toISOString())
    .lt('clock_in', end.toISOString())
    .not('clock_out', 'is', null); // only finished shifts

  if (teErr) throw teErr;

  const rows = entries || [];
  if (!rows.length) return new Map();

  const ids = rows.map(r => r.id);
  const idToEmp = new Map(rows.map(r => [r.id, r.employee_id]));

  // 2) fetch approvals that exist for those shifts
  const { data: approvals, error: apErr } = await supabaseClient
    .from('shift_approvals')
    .select('time_entry_id')
    .in('time_entry_id', ids);

  if (apErr) throw apErr;

  const approvedSet = new Set((approvals || []).map(a => a.time_entry_id));

  // 3) anything NOT in shift_approvals is pending
  const counts = new Map();
  for (const id of ids){
    if (approvedSet.has(id)) continue;
    const empId = idToEmp.get(id);
    if (!empId) continue;
    counts.set(empId, (counts.get(empId) || 0) + 1);
  }

  return counts;
}


function fmtTimeHM(ts){
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
}



// --- Stores cache (for schedule store assignment) ---
let storesCache = [];
let storesById = new Map();
let _storesCacheLoaded = false;

async function ensureStoresCache(force = false){
  if (_storesCacheLoaded && !force) return;
  await loadStoresCache();
  _storesCacheLoaded = true;
}

async function loadStoresCache(){
  const { data, error } = await supabaseClient
    .from('store_locations')
    .select('id, name, lat, lng, radius_m, active, timezone, schedule_enforce, paid_break_cap_min, schedule_grace_in_m, schedule_grace_out_m')
    .order('active', { ascending: false })
    .order('name', { ascending: true });

  if (error) throw error;

  storesCache = data || [];
  storesById = new Map(storesCache.map(s => [s.id, s]));
}


// Re-render support (so resize doesn't refetch)
let schedLastResolvedByDate = null;
let schedLastOverridesByDate = null;
let schedLastIsMobile = null;



function showPanel(id){
  // Back-compat wrapper (older code used showPanel). Prefer activateTab().
  const map = {
    panelOverview: 'overview',
    panelPayroll: 'payroll',
    panelSchedule: 'schedule',
    panelStores: 'stores',
    panelChanges: 'changes'
  };
  const key = map[id];
  if (key) activateTab(key);
}




/* ============== Drawer + Edit/Audit ============== */
async function fetchPeriodSummary(periodId){
  const [emps, viewResp] = await Promise.all([
    getActiveEmployees(),
    supabaseClient.from('v_payroll_period_hours')
      .select('employee_id, regular_hours, overtime_hours, total_hours, shifts_count')
      .eq('period_id', periodId)
  ]);
  const byId = new Map((viewResp.data || []).map(r => [r.employee_id, r]));
  return emps.map(e => {
    const v = byId.get(e.id) || {};
    return {
      employee_id: e.id,
      display_name: e.display_name,
      regular_hours: v.regular_hours || 0,
      overtime_hours: v.overtime_hours || 0,
      total_hours: v.total_hours || 0,
      shifts_count: v.shifts_count || 0
    };
  });
}

let currentShiftsById = new Map(), drawerContext = { employeeId:null, displayName:null, monthStart:null }, auditCache = new Map();

async function fetchWorkerShifts(employeeId, monthStartStr){
  const start = new Date(`${monthStartStr}T00:00:00`);
  const end   = new Date(start); end.setMonth(start.getMonth()+1);

  // 1) Fetch ALL shifts (closed + OPEN)
  const { data: entries, error } = await supabaseClient.from('time_entries')
    .select('id, clock_in, clock_out, store_id, device_info, note, created_at, schedule_note, schedule_codes, photo_in_path, photo_out_path')
    .eq('employee_id', employeeId)
    .gte('clock_in', start.toISOString())
    .lt('clock_in', end.toISOString())
    .order('clock_in', { ascending: true });
  if (error) throw error;

  const rows = entries || [];
  const ids = rows.map(r => r.id);

  let deletedAuditRows = [];
  try{
    const { data: deletions, error: deletionErr } = await supabaseClient
      .from('time_entry_admin_audits')
      .select('id, time_entry_id, employee_id, action, edited_at, reason, old_value')
      .eq('employee_id', employeeId)
      .eq('action', 'manual_delete')
      .order('edited_at', { ascending: false });

    if (deletionErr) console.warn('Deleted shift audits unavailable', deletionErr);
    else deletedAuditRows = deletions || [];
  }catch(err){
    console.warn('Deleted shift audits unavailable', err);
  }

  // 2) Anomalies + approvals
  let anomalyById = new Map();
  if (ids.length){
    const { data: anoms } = await supabaseClient.from('v_shift_anomalies')
      .select('time_entry_id, anomalies, has_anomaly, approval_status, approval_note, approved_at, expected_start_ts, expected_end_ts')
      .in('time_entry_id', ids);
    anomalyById = new Map((anoms||[]).map(a => [a.time_entry_id, a]));
  }

  // 2b) Approval records, including manager identity when available.
  let approvalById = new Map();
  if (ids.length){
    const { data: approvals, error: approvalErr } = await supabaseClient
      .from('shift_approvals')
      .select('time_entry_id, status, note, approved_by, approved_at')
      .in('time_entry_id', ids);

    if (approvalErr) throw approvalErr;

    const approverIds = Array.from(new Set((approvals || []).map(a => a.approved_by).filter(Boolean)));
    let approverNames = new Map();

    if (approverIds.length){
      const { data: approvers } = await supabaseClient
        .from('employees')
        .select('user_id, display_name')
        .in('user_id', approverIds);

      approverNames = new Map((approvers || []).map(a => [a.user_id, a.display_name]));
    }

    approvalById = new Map((approvals || []).map(a => [
      a.time_entry_id,
      { ...a, approved_by_name: approverNames.get(a.approved_by) || null }
    ]));
  }

  // 3) Breaks (with photo paths)
  let breaksByEntry = new Map();
  if (ids.length){
    const { data: breaks } = await supabaseClient.from('time_breaks')
      .select('id, time_entry_id, started_at, ended_at, photo_start_path, photo_end_path')
      .in('time_entry_id', ids)
      .order('started_at', { ascending: true });

    for (const b of (breaks||[])){
      // prepare signed URLs now (thumbnails + links)
      const photo_start_url = await signPath(b.photo_start_path);
      const photo_end_url   = await signPath(b.photo_end_path);
      const list = breaksByEntry.get(b.time_entry_id) || [];
      list.push({ ...b, photo_start_url, photo_end_url });
      breaksByEntry.set(b.time_entry_id, list);
    }
  }

  // 4) Build final records (+ signed shift photos)
  const map = new Map(), out = [];
  for (const r of rows){
    const isOpen = !r.clock_out;
    const durMs  = (isOpen ? Date.now() : new Date(r.clock_out).getTime()) - new Date(r.clock_in).getTime();

    // Break summary
    const bks = breaksByEntry.get(r.id) || [];
    const breakMs = bks.reduce((sum, b) => {
      const done = b.ended_at ? (new Date(b.ended_at) - new Date(b.started_at)) : 0;
      return sum + Math.max(0, done);
    }, 0);

    let inUrl=null, outUrl=null;
    if (r.photo_in_path)  inUrl  = await signPath(r.photo_in_path);
    if (r.photo_out_path) outUrl = await signPath(r.photo_out_path);

    const a = anomalyById.get(r.id) || {};
    const ap = approvalById.get(r.id) || {};
    const rec = {
      id: r.id,
      employee_id: employeeId,
      clock_in: r.clock_in,
      clock_out: r.clock_out,
      duration_ms: durMs,
      store_id: r.store_id || null,
      device_info: r.device_info || null,
      note: r.note || null,
      created_at: r.created_at || null,
      schedule_note: r.schedule_note || null,
      photo_in_url: inUrl,
      photo_out_url: outUrl,
      // anomalies + approvals
      anomalies: [...new Set([...(Array.isArray(a.anomalies) ? a.anomalies : []),...(r.schedule_codes||[]).filter(c=>c.startsWith('OFFSITE_'))])],
      has_anomaly: !!a.has_anomaly || (r.schedule_codes||[]).some(c=>c.startsWith('OFFSITE_')),
      approval_status: ap.status || a.approval_status || null,
      approval_note: ap.note ?? a.approval_note ?? null,
      approved_at: ap.approved_at || a.approved_at || null,
      approved_by: ap.approved_by || null,
      approved_by_name: ap.approved_by_name || null,
      expected_start_ts: a.expected_start_ts || null,
      expected_end_ts: a.expected_end_ts || null,
      // breaks (with signed URLs)
      breaks: bks,                 // [{ id, started_at, ended_at, photo_start_url, photo_end_url, ... }]
      break_count: bks.length,
      break_ms: breakMs,
      is_open: isOpen
    };
    map.set(r.id, rec); out.push(rec);
  }

  for (const audit of deletedAuditRows){
    const oldEntry = audit?.old_value?.time_entry || {};
    if (!oldEntry?.clock_in) continue;

    const inMs = new Date(oldEntry.clock_in).getTime();
    if (!Number.isFinite(inMs) || inMs < start.getTime() || inMs >= end.getTime()) continue;

    const outMs = oldEntry.clock_out ? new Date(oldEntry.clock_out).getTime() : inMs;
    let inUrl = null, outUrl = null;
    if (oldEntry.photo_in_path) inUrl = await signPath(oldEntry.photo_in_path);
    if (oldEntry.photo_out_path) outUrl = await signPath(oldEntry.photo_out_path);

    const deletedBreaks = [];
    for (const b of (Array.isArray(audit.old_value?.breaks) ? audit.old_value.breaks : [])){
      deletedBreaks.push({
        ...b,
        photo_start_url: b.photo_start_path ? await signPath(b.photo_start_path) : null,
        photo_end_url: b.photo_end_path ? await signPath(b.photo_end_path) : null
      });
    }
    const deletedBreakMs = deletedBreaks.reduce((sum, b) => {
      const done = b.ended_at ? (new Date(b.ended_at) - new Date(b.started_at)) : 0;
      return sum + Math.max(0, done);
    }, 0);

    const deletedRec = {
      id: oldEntry.id || audit.time_entry_id,
      clock_in: oldEntry.clock_in,
      clock_out: oldEntry.clock_out,
      duration_ms: Math.max(0, outMs - inMs),
      store_id: oldEntry.store_id || null,
      device_info: oldEntry.device_info || null,
      note: oldEntry.note || null,
      created_at: oldEntry.created_at || null,
      schedule_note: oldEntry.schedule_note || null,
      photo_in_url: inUrl,
      photo_out_url: outUrl,
      anomalies: [],
      has_anomaly: false,
      approval_status: 'deleted',
      approval_note: audit.reason || null,
      approved_at: audit.edited_at || null,
      approved_by: null,
      approved_by_name: null,
      expected_start_ts: oldEntry.expected_start_ts || null,
      expected_end_ts: oldEntry.expected_end_ts || null,
      breaks: deletedBreaks,
      break_count: deletedBreaks.length,
      break_ms: deletedBreakMs,
      is_open: false,
      is_deleted: true,
      deleted_at: audit.edited_at || null,
      delete_reason: audit.reason || ''
    };

    if (!map.has(deletedRec.id)){
      map.set(deletedRec.id, deletedRec);
      out.push(deletedRec);
    }
  }

  out.sort((a, b) => new Date(a.clock_in).getTime() - new Date(b.clock_in).getTime());
  currentShiftsById = map;
  lastDrawerShifts = out;
  return out;
}



function openDrawer(){ qs('drawer').classList.add('open'); qs('drawer').classList.remove('hidden'); qs('drawerBackdrop').classList.add('show'); qs('drawerBackdrop').classList.remove('hidden'); }
function closeDrawer(){ qs('drawer').classList.remove('open'); qs('drawerBackdrop').classList.remove('show'); setTimeout(()=>{ qs('drawer').classList.add('hidden'); qs('drawerBackdrop').classList.add('hidden'); },250); }

function initialsFromName(name = ""){
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || 'W') + (parts[1]?.[0] || '')).toUpperCase();
}
function setDrawerMetric(valueId, labelId, label, value){
  const labelEl = qs(labelId);
  const valueEl = qs(valueId);
  if (labelEl) labelEl.textContent = label;
  if (valueEl) valueEl.textContent = value;
}
function shiftApprovalState(s = {}){
  if (s.is_deleted) return 'deleted';
  if (s.is_open) return 'open';
  return String(s.approval_status || 'pending').toLowerCase();
}
function shiftNeedsReview(s = {}){
  return !s.is_open && shiftApprovalState(s) === 'pending';
}
function renderDrawerHeader(name,monthStartStr){
  const title = name || '-';
  qs('drawerTitle').textContent = title;
  qs('drawerSubtitle').textContent = `${monthLabel(monthStartStr)} / shift audit`;
  const avatar = qs('drawerAvatar');
  if (avatar) avatar.textContent = initialsFromName(title);
}
function resetDrawerMetrics(value = '...'){
  setDrawerMetric('dsShifts', 'dsShiftsLabel', 'Closed shifts', value);
  setDrawerMetric('dsHours', 'dsHoursLabel', 'Closed hours', value);
  setDrawerMetric('dsAvg', 'dsAvgLabel', 'Needs review', value);
  setDrawerMetric('dsOpen', 'dsOpenLabel', 'Open now', value);
  const meta = qs('drawerAuditMeta');
  if (meta) meta.textContent = 'Review closed shifts before payroll.';
}
function renderDrawerSummary(shifts){
  const rows = Array.isArray(shifts) ? shifts : [];
  const closed = rows.filter(s => !s.is_open && !s._placeholder && !s.is_deleted);
  const open = rows.filter(s => s.is_open);
  const deleted = rows.filter(s => s.is_deleted);
  const review = closed.filter(shiftNeedsReview);
  const waived = closed.filter(s => shiftApprovalState(s) === 'waived');
  const closedHours = closed.reduce((a,s)=>a+(s.duration_ms||0),0)/3600000;
  const openMs = open.reduce((a,s)=>a+(s.duration_ms||0),0);

  setDrawerMetric('dsShifts', 'dsShiftsLabel', 'Closed shifts', String(closed.length));
  setDrawerMetric('dsHours', 'dsHoursLabel', 'Closed hours', fmtHours(closedHours));
  setDrawerMetric('dsAvg', 'dsAvgLabel', 'Needs review', String(review.length));
  setDrawerMetric('dsOpen', 'dsOpenLabel', 'Open now', open.length ? `${open.length} / ${fmtDurationHM(openMs)}` : '0');

  const meta = qs('drawerAuditMeta');
  if (meta) {
    meta.textContent = [
      `${closed.length} closed`,
      `${review.length} pending`,
      `${waived.length} waived`,
      `${open.length} open`,
      `${deleted.length} deleted audit`
    ].join(' / ');
  }
}

function renderDrawerList(shifts){
  const host = qs('drawerList');
  host.innerHTML = '';

  const src = drawerOnlyAnoms ? shifts.filter(shiftNeedsReview) : shifts;
  if (!src.length){
    host.innerHTML = `<div class="drawer-empty">${drawerOnlyAnoms ? 'No shifts need review.' : 'No shifts in this month.'}</div>`;
    return;
  }

  const storeName = (storeId) => {
    const n = storeNameById(storeId);
    return n ? n : '—';
  };

  const statusBadgeHTML = (s) => {
    const st = shiftApprovalState(s);
    if (st === 'open') return `<span class="badge warn">OPEN</span>`;
    if (st === 'deleted') return `<span class="badge locked">DELETED</span>`;
    if (st === 'approved') return `<span class="badge open">APPROVED</span>`;
    if (st === 'waived') return `<span class="badge warn">WAIVED</span>`;
    if (st === 'scheduled') return `<span class="badge">SCHEDULED</span>`;
    if (st === 'missed') return `<span class="badge locked">MISSED</span>`;
    return `<span class="badge">PENDING</span>`;
  };

  const anomBadgesHTML = (s) => {
    const arr = Array.isArray(s.anomalies) ? s.anomalies : [];
    if (!arr.length) return '';
    return arr.map(code => `<span class="badge warn">${escapeHtml(TimeCorrection.label(code))}</span>`).join('');
  };

  const photoThumb = (url, label) => {
    if (!url) return '';
    const safeUrl = escapeHtml(url);
    const safeLabel = escapeHtml(label || 'Photo');
    return `
      <a href="${safeUrl}" data-photo-url="${safeUrl}" aria-label="${safeLabel}">
        <img class="thumb" src="${safeUrl}" alt="${safeLabel}">
      </a>
    `;
  };

  const breakPhotosBlock = (b) => {
    const start = b.photo_start_url ? photoThumb(b.photo_start_url, 'Break start photo') : `<span class="muted">No start photo</span>`;
    const end   = b.photo_end_url   ? photoThumb(b.photo_end_url,   'Break end photo')   : `<span class="muted">No end photo</span>`;
    return `<div class="br-photos">${start}${end}</div>`;
  };

  const fmtDateShort = (isoOrDate) => {
    const d = new Date(isoOrDate);
    return d.toLocaleDateString([], { weekday:'short', month:'short', day:'numeric' });
  };

  const timeOnly = (iso) => iso ? new Date(iso).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' }) : '-';

  const expectedWindowText = (s) => {
    if (!s.expected_start_ts || !s.expected_end_ts) return '-';
    return `${timeOnly(s.expected_start_ts)} - ${timeOnly(s.expected_end_ts)}`;
  };

  const adminNoteHTML = (s) => {
    const bits = [];
    if (s.is_deleted) bits.push(`Deleted by admin: ${(s.delete_reason || 'reason recorded in audit').trim()}`);
    if (String(s.device_info || '') === 'admin_manual_entry') bits.push('Manual entry');
    if ((s.note || '').trim()) bits.push(s.note.trim());
    if ((s.schedule_note || '').trim()) bits.push(s.schedule_note.trim());
    if (!bits.length) return '';
    return `
      <div class="shift-admin-note">
        <div class="shift-admin-note-label">Audit note</div>
        <div class="shift-admin-note-text">${escapeHtml(bits.join(' / '))}</div>
      </div>
    `;
  };

  const groupPriority = (s) => {
    const state = shiftApprovalState(s);
    if (shiftNeedsReview(s) || state === 'missed') return 0;
    if (state === 'open') return 1;
    if (state === 'waived') return 2;
    if (state === 'scheduled') return 3;
    if (state === 'deleted') return 5;
    return 4;
  };

  const groupTitle = (s) => {
    const state = shiftApprovalState(s);
    if (shiftNeedsReview(s) || state === 'missed') return 'Needs review';
    if (state === 'open') return 'Open now';
    if (state === 'waived') return 'Waived exceptions';
    if (state === 'scheduled') return 'Scheduled';
    if (state === 'deleted') return 'Deleted audit';
    return 'Reviewed';
  };

  const ordered = src.slice().sort((a, b) => {
    const p = groupPriority(a) - groupPriority(b);
    if (p) return p;
    return new Date(a.clock_in).getTime() - new Date(b.clock_in).getTime();
  });

  let activeGroup = '';

  for (const s of ordered){
    const sectionTitle = groupTitle(s);
    if (sectionTitle !== activeGroup) {
      activeGroup = sectionTitle;
      const group = document.createElement('div');
      group.className = 'shift-group-heading';
      group.textContent = sectionTitle;
      host.appendChild(group);
    }

    const inStr  = timeOnly(s.clock_in);
    const outStr = s.is_open ? 'OPEN' : timeOnly(s.clock_out);
    const durStr = fmtDurationHM(s.duration_ms);

    const auditBreaksText = s.break_count ? `${s.break_count} break(s) / ${fmtDurationHM(s.break_ms)}` : 'No breaks';
    const storeLabel = storeName(s.store_id);
    const dirHref = s.store_id ? (storeDirectionsHref(s.store_id) || '#') : '#';
    const store = s.store_id && typeof storesById?.get === 'function' ? storesById.get(s.store_id) : null;
    const breakCapText = store?.paid_break_cap_min != null ? `${store.paid_break_cap_min}m cap` : '-';
    const reviewText = (() => {
      const state = shiftApprovalState(s);
      if (state === 'open') return 'Open shift';
      if (state === 'deleted') return `Deleted${s.deleted_at ? ` / ${fmtLocal(s.deleted_at)}` : ''}`;
      if (state === 'approved') return `Approved${s.approved_by_name ? ` by ${s.approved_by_name}` : ''}${s.approved_at ? ` / ${fmtLocal(s.approved_at)}` : ''}`;
      if (state === 'waived') return `Waived${s.approved_by_name ? ` by ${s.approved_by_name}` : ''}${s.approved_at ? ` / ${fmtLocal(s.approved_at)}` : ''}`;
      if (state === 'scheduled') return 'Scheduled';
      if (state === 'missed') return 'No clock-in found';
      return 'Pending manager review';
    })();

    const st = shiftApprovalState(s);
    const approvalBtns = (!s.is_open && !s.is_deleted) ? `
      ${st === 'pending' ? `
        <button class="btn small primary-action" type="button" data-approve-id="${s.id}">Approve</button>
        <button class="btn small ghost" type="button" data-waive-id="${s.id}">Waive with note</button>
      ` : ``}

      ${(st === 'approved' || st === 'waived') ? `
        <button class="btn small ghost" type="button" data-unapprove-id="${s.id}">Return to review</button>
      ` : ``}
    ` : ``;

    const editBtn = s.is_deleted ? ``
      : `<button class="btn small ghost" type="button" data-edit-id="${s.id}">Correct time</button>`;

    const closeBtn = (s.is_open && !s.is_deleted)
      ? `<button class="btn small primary-action" type="button" data-close-id="${s.id}">Close shift</button>`
      : ``;

    const deleteBtn = s.is_deleted ? `` : `<button class="btn small ghost danger-action" type="button" data-delete-id="${s.id}">Delete</button>`;


    // Shift-level photo strip (clock in/out)
    const shiftPhotos = (s.photo_in_url || s.photo_out_url) ? `
      <div class="br-photos" aria-label="Shift photos">
        ${photoThumb(s.photo_in_url, 'Clock-in photo')}
        ${photoThumb(s.photo_out_url, 'Clock-out photo')}
      </div>
    ` : '';

    // Waive note block (computed OUTSIDE the HTML string)
    const waiveNoteBlock =
      (String(s.approval_status || '').toLowerCase() === 'waived' && (s.approval_note || '').trim().length)
        ? `<div class="shift-waive-note">
             <div class="wn-label">Waived note</div>
             <div class="wn-text">${escapeHtml(s.approval_note)}</div>
           </div>`
        : ``;

    // Breaks block
    let breaksBlock = '';
    if (s.break_count){
      const blocks = (s.breaks || []).map(b => {
        const open = !b.ended_at;
        const dur = open ? 0 : (new Date(b.ended_at) - new Date(b.started_at));
        const durStrB = open ? '—' : fmtDurationHM(dur);

        return `
          <div class="break">
            <div class="br-times">
              <strong>${new Date(b.started_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</strong>
              → ${open ? 'OPEN' : new Date(b.ended_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
            </div>
            <div class="br-dur">${open ? 'Break is still open' : `Duration: ${durStrB}`}</div>
            ${breakPhotosBlock(b)}
          </div>
        `;
      }).join('');

      breaksBlock = `<div class="breaks">${blocks}</div>`;
    }

    const dateLine = fmtDateShort(s.clock_in);

    const card = document.createElement('div');
    card.className = 'shift';
    card.dataset.shiftId = s.id || '';
    card.dataset.employeeId = s._employee_id || '';
    card.dataset.monthStart = s._month_start || '';
    card.dataset.displayName = s._display_name || '';
    card.dataset.placeholder = s._placeholder ? '1' : '0';
    card.innerHTML = `
      <div class="shift-top">
        <div class="shift-title">
          <div class="shift-date"><strong>${dateLine}</strong></div>
          <div class="shift-range">${inStr} → ${outStr}</div>
        </div>

        <div class="shift-status">
          ${statusBadgeHTML(s)}
          ${s.is_open
            ? `<span class="badge">In progress</span>`
            : s.is_deleted
              ? `<span class="badge locked">Audit only</span>`
            : shiftNeedsReview(s)
              ? `<span class="badge warn">Needs review</span>`
              : `<span class="badge">Audit ready</span>`}

        </div>
      </div>

      <div class="shift-meta-grid">
        <div class="shift-meta-line">
          <span class="shift-meta-label">Duration</span>
          <span class="shift-meta-value">${durStr}</span>
        </div>

        <div class="shift-meta-line">
          <span class="shift-meta-label">Breaks</span>
          <span class="shift-meta-value">${auditBreaksText}</span>
        </div>

        <div class="shift-meta-line shift-meta-store">
          <span class="shift-meta-label">Store</span>
          <span class="shift-meta-value">${escapeHtml(storeLabel)}</span>
        </div>

        <div class="shift-meta-line">
          <span class="shift-meta-label">Expected</span>
          <span class="shift-meta-value">${expectedWindowText(s)}</span>
        </div>

        <div class="shift-meta-line">
          <span class="shift-meta-label">Break policy</span>
          <span class="shift-meta-value">${breakCapText}</span>
        </div>

        <div class="shift-meta-line shift-meta-review">
          <span class="shift-meta-label">Review</span>
          <span class="shift-meta-value">${escapeHtml(reviewText)}</span>
        </div>
      </div>

      <div class="shift-chips-row">
        <div class="shift-chips" data-chip-limit="2">
          ${anomBadgesHTML(s)}
        </div>

        <div class="shift-chip-actions">
          ${s.store_id ? `<a class="btn small ghost" href="${escapeHtml(dirHref)}" target="_blank" rel="noopener">Directions</a>` : ``}
        </div>
      </div>

      ${waiveNoteBlock}

      ${adminNoteHTML(s)}

      ${shiftPhotos ? `<div class="shift-photos">${shiftPhotos}</div>` : ``}

      <div class="shift-actions">
        ${!s.is_deleted && !s._placeholder ? `<button class="btn small ghost" type="button" data-work-shift-id="${s.id}" data-work-employee="${escapeHtml(s.employee_id || s._employee_id || drawerContext.employeeId)}" data-work-clock-in="${escapeHtml(s.clock_in)}">View work</button>` : ''}
        <button class="btn small ghost" type="button" data-audit-id="${s.id}">Audit trail</button>
        ${editBtn}
        ${closeBtn}
        ${approvalBtns}
        ${deleteBtn}
      </div>

      <div class="audit hidden" id="audit-${s.id}"></div>

      ${breaksBlock}
    `;

    host.appendChild(card);
  }

  // ✅ Clamp after everything renders (once)
  applyChipClamp(host, 2);
}



async function fetchAuditsForShift(shiftId){
  const { data, error } = await supabaseClient.from('v_shift_adjustments')
    .select('id, time_entry_id, editor_name, editor_user_id, edited_at, reason, fields_changed, old_value, new_value')
    .eq('time_entry_id', shiftId).order('edited_at',{ascending:false});
  if (error) throw error; return data||[];
}
async function toggleAudit(shiftId){
  const c=document.getElementById(`audit-${shiftId}`); if(!c) return;
  if (!c.classList.contains('hidden')){ c.classList.add('hidden'); return; }
  c.classList.remove('hidden'); c.innerHTML=`<div class="drawer-empty">Loading…</div>`;
  try{ const audits = auditCache.get(shiftId) || await fetchAuditsForShift(shiftId); auditCache.set(shiftId,audits); renderAuditList(c,audits,shiftId); }
  catch(err){ console.error(err); c.innerHTML=`<div class="drawer-empty">Error loading audit trail.</div>`; }
}
function renderReviewAuditRecord(shiftId){
  const s = currentShiftsById.get(shiftId);
  if (!s) return '';

  const state = shiftApprovalState(s);
  const statusLabel = state === 'pending'
    ? 'Pending manager review'
    : state === 'open'
      ? 'Open shift'
      : state.toUpperCase();
  const reviewedBy = s.approved_by_name || 'Not recorded';
  const reviewedAt = s.approved_at ? fmtLocal(s.approved_at) : '-';
  const note = s.approval_note ? `<div class="audit-note">${escapeHtml(s.approval_note)}</div>` : '';

  return `
    <div class="audit-review-record">
      <div class="audit-review-top">
        <span class="badge ${state === 'approved' ? 'open' : state === 'waived' ? 'warn' : ''}">${escapeHtml(statusLabel)}</span>
        <span class="audit-review-time">${escapeHtml(reviewedAt)}</span>
      </div>
      <div class="audit-review-grid">
        <div>
          <span>Reviewed by</span>
          <strong>${escapeHtml(reviewedBy)}</strong>
        </div>
        <div>
          <span>Clock window</span>
          <strong>${timeRangeForAudit(s)}</strong>
        </div>
      </div>
      ${note}
    </div>
  `;
}

function timeRangeForAudit(s){
  const start = s?.clock_in ? fmtLocal(s.clock_in) : '-';
  const end = s?.clock_out ? fmtLocal(s.clock_out) : 'OPEN';
  return `${escapeHtml(start)} / ${escapeHtml(end)}`;
}

function renderAuditList(container, audits, shiftId){
  const reviewRecord = renderReviewAuditRecord(shiftId);
  const rows = Array.isArray(audits) ? audits : [];

  const adjustmentHtml = rows.length ? rows.map(a=>{
    const who=escapeHtml(a.editor_name||'(unknown)');
    const when=escapeHtml(fmtLocal(a.edited_at));
    const why=escapeHtml(a.reason||'');
    const fields=Array.isArray(a.fields_changed)?a.fields_changed:[];
    const oldIn=a.old_value?.clock_in, oldOut=a.old_value?.clock_out, newIn=a.new_value?.clock_in, newOut=a.new_value?.clock_out;
    const diffs=[];
    if(fields.includes('clock_in')) diffs.push(`<div>Clock-in · Before <code>${escapeHtml(fmtLocal(oldIn))}</code> → After <code>${escapeHtml(fmtLocal(newIn))}</code></div>`);
    if(fields.includes('clock_out')) diffs.push(`<div>Clock-out · Before <code>${escapeHtml(oldOut ? fmtLocal(oldOut) : 'Open')}</code> → After <code>${escapeHtml(newOut ? fmtLocal(newOut) : 'Open')}</code></div>`);
    if(fields.includes('breaks')) for(const b of a.new_value?.breaks||[]){
      const old=(a.old_value?.breaks||[]).find(o=>o.id===b.id);
      if(old && (old.started_at!==b.started_at || old.ended_at!==b.ended_at)) diffs.push(`<div>Break · Before <code>${escapeHtml(fmtLocal(old.started_at))} – ${escapeHtml(old.ended_at ? fmtLocal(old.ended_at) : 'Open')}</code> → After <code>${escapeHtml(fmtLocal(b.started_at))} – ${escapeHtml(b.ended_at ? fmtLocal(b.ended_at) : 'Open')}</code></div>`);
    }
    const canRevert = !fields.includes('breaks') && !!(oldIn && oldOut && (fields.includes('clock_in') || fields.includes('clock_out')));
    const actionLabel = fields.find(f => String(f || '').startsWith('manual_')) || 'time_edit';
    return `
      <div class="ai" data-adjustment-id="${escapeHtml(a.id)}">
        <div class="row ai-hd">
          <div class="who">${who}</div>
          <div class="audit-action-label">${escapeHtml(actionLabel.replaceAll('_', ' '))}</div>
          <div class="when">${when}</div>
          ${canRevert ? `<div class="acts"><button class="btn small" data-revert="${escapeHtml(a.id)}" title="Revert to previous values">Revert</button></div>` : ``}
        </div>
        <div class="why">${why}</div>
        ${diffs.length?`<div class="chg">${diffs.join('')}</div>`:''}
      </div>`;
  }).join('') : `<div class="drawer-empty audit-empty">No time edits recorded for this shift.</div>`;

  container.innerHTML = `
    <div class="audit-panel">
      <div class="audit-panel-title">Review record</div>
      ${reviewRecord}
      <div class="audit-panel-title">Time adjustment trail</div>
      <div class="ai-list">${adjustmentHtml}</div>
    </div>
  `;

  container.querySelectorAll('button[data-revert]').forEach(btn=>btn.addEventListener('click',()=>onRevertClick(shiftId, btn.getAttribute('data-revert'))));
}

async function onRevertClick(shiftId, adjustmentId){
  const audits=auditCache.get(shiftId)||[]; const a=audits.find(x=>x.id===adjustmentId); if(!a) return;
  const oldIn=a.old_value?.clock_in, oldOut=a.old_value?.clock_out; if(!oldIn||!oldOut){ showToast('Cannot revert: missing old values','err'); return; }
  const reason=window.prompt('Reason for revert (required):', `Revert to ${fmtLocal(oldIn)} – ${fmtLocal(oldOut)}`); if(!reason||reason.trim().length<3){ showToast('Revert cancelled (reason required)','err'); return; }
  try{
    const { error } = await supabaseClient.rpc('admin_update_shift_time', { _time_entry_id: shiftId, _new_clock_in: oldIn, _new_clock_out: oldOut, _reason: reason.trim() });
    if (error) throw error;
    showToast('Shift reverted','ok'); auditCache.delete(shiftId);
    const { employeeId, monthStart } = drawerContext;
    const shifts=await fetchWorkerShifts(employeeId, monthStart); renderDrawerSummary(shifts); renderDrawerList(shifts);
    await toggleAudit(shiftId); await refreshOverviewSummary();
  }catch(err){ console.error(err); showToast(err?.message||'Failed to revert','err'); }
}
let editingShiftId=null, saving=false;

let waivingShiftId = null;
let waiveSaving = false;

function openWaiveModal(shiftId, presetNote){
  waivingShiftId = shiftId;
  qs('waiveNote').value = (presetNote || '').trim();
  qs('waiveError').textContent = '';
  show(qs('waiveError'), false);
  updateWaiveCount();

  qs('waiveModal').classList.add('open');
  qs('waiveModal').classList.remove('hidden');
  qs('waiveModalBackdrop').classList.add('show');
  qs('waiveModalBackdrop').classList.remove('hidden');

  // focus
  setTimeout(()=>qs('waiveNote')?.focus(), 0);
}

function closeWaiveModal(){
  waivingShiftId = null;
  waiveSaving = false;

  qs('waiveModal')?.classList.remove('open');
  qs('waiveModal')?.classList.add('hidden');
  qs('waiveModalBackdrop')?.classList.remove('show');
  qs('waiveModalBackdrop')?.classList.add('hidden');
}

function updateWaiveCount(){
  const v = (qs('waiveNote')?.value || '');
  const c = qs('waiveCount');
  if (c) c.textContent = String(v.length);
}

async function saveWaiveNote(){
  if (waiveSaving) return;
  if (!waivingShiftId) return;

  const noteRaw = (qs('waiveNote')?.value || '').trim();
  if (noteRaw.length < 3){
    qs('waiveError').textContent = 'Waive reason is required (minimum 3 characters).';
    show(qs('waiveError'), true);
    return;
  }

  waiveSaving = true;
  try{
    // Uses your existing approval RPC (same as approve/unapprove flow)
    const { error } = await supabaseClient.rpc('approve_shift', {
      _time_entry_id: waivingShiftId,
      _status: 'waived',
      _note: noteRaw
    });
    if (error) throw error;

    showToast('Waived (saved with note)', 'ok');
    const changedId = waivingShiftId;
    closeWaiveModal();

    // refresh drawer + overview counts so "Needs review" disappears
    if (typeof refreshDrawerAfterApprovalChange === 'function'){
      await refreshDrawerAfterApprovalChange(changedId);
    }else{
      // fallback: reload current drawer
      const { employeeId, monthStart } = drawerContext;
      const shifts = await fetchWorkerShifts(employeeId, monthStart);
      renderDrawerSummary(shifts);
      renderDrawerList(shifts);
      await refreshOverviewSummary();
    }
  }catch(err){
    console.error(err);
    qs('waiveError').textContent = err?.message || 'Failed to save waive note.';
    show(qs('waiveError'), true);
  }finally{
    waiveSaving = false;
  }
}



let editingShift = null, editTimeZone = 'America/New_York', editReturnFocus = null;
async function openShiftCorrection(entryId, displayName){
  try {
    await ensureStoresCache();
    const {data, error} = await supabaseClient.from('time_entries').select('id,employee_id,store_id,clock_in,clock_out').eq('id',entryId).single();
    if (error) throw error;
    const {data:breaks,error:breakError}=await supabaseClient.from('time_breaks').select('id,started_at,ended_at').eq('time_entry_id',entryId).order('started_at');
    if(breakError) throw breakError;
    openEditModal({...data, breaks:breaks||[], display_name:displayName});
  } catch(err){ showToast(err?.message || 'Could not load this shift.', 'err'); }
}
function openEditModal(shift){
  editingShiftId=shift.id; editingShift={...shift}; editReturnFocus=document.activeElement;
  document.body.classList.add('time-correction-open');
  editTimeZone=storesById.get(shift.store_id)?.timezone || 'America/New_York';
  qs('editWorker').textContent=shift.display_name || drawerContext.displayName || 'Employee';
  qs('editZone').textContent=`${storeNameById(shift.store_id) || 'Store'} · Times in ${editTimeZone.replaceAll('_',' ')}`;
  qs('editOriginal').textContent=`${formatCorrectionTime(shift.clock_in)} → ${shift.clock_out ? formatCorrectionTime(shift.clock_out) : 'Still clocked in'}`;
  qs('editIn').value=TimeCorrection.localValue(shift.clock_in,editTimeZone);
  qs('editOut').value=TimeCorrection.localValue(shift.clock_out,editTimeZone);
  qs('editOut').disabled=!shift.clock_out;
  qs('editOut').required=!!shift.clock_out;
  show(qs('editOutField'),!!shift.clock_out); show(qs('editOpenNotice'),!shift.clock_out);
  qs('editBreaks').innerHTML=shift.breaks.length ? shift.breaks.map((b,i)=>`<fieldset class="correction-break"><legend>Break ${i+1}</legend><div class="form-row"><label><span>Break start</span><input id="editBreakStart${i}" type="datetime-local" required value="${TimeCorrection.localValue(b.started_at,editTimeZone)}" /></label><label><span>Break end</span><input id="editBreakEnd${i}" type="datetime-local" ${shift.clock_out ? 'required' : ''} value="${TimeCorrection.localValue(b.ended_at,editTimeZone)}" /></label></div><p>Recorded: ${escapeHtml(formatCorrectionTime(b.started_at))} → ${b.ended_at ? escapeHtml(formatCorrectionTime(b.ended_at)) : 'Still on break'}</p></fieldset>`).join('') : '<p>No breaks recorded for this shift.</p>';
  qs('editReason').value=''; setEditError(''); updateEditDuration();
  qs('editModal').classList.add('open'); qs('editModal').classList.remove('hidden');
  qs('editModalBackdrop').classList.add('show'); qs('editModalBackdrop').classList.remove('hidden');
  qs('editIn').focus();
}
function formatCorrectionTime(value){
  return new Date(value).toLocaleString([], {timeZone:editTimeZone, month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
}
function closeEditModal(){
  if(saving) return;
  editingShiftId=null; editingShift=null;
  document.body.classList.remove('time-correction-open');
  qs('editModal').classList.remove('open'); qs('editModalBackdrop').classList.remove('show');
  qs('editModal').classList.add('hidden'); qs('editModalBackdrop').classList.add('hidden');
  editReturnFocus?.focus();
}
function correctionISO(value,original){
  return original && TimeCorrection.localValue(original,editTimeZone)===value ? original : TimeCorrection.toISO(value,editTimeZone,original);
}
function correctionValues(){
  return {
    start:correctionISO(qs('editIn').value,editingShift.clock_in),
    end:editingShift.clock_out ? correctionISO(qs('editOut').value,editingShift.clock_out) : null,
    breaks:editingShift.breaks.map((b,i)=>({id:b.id,
      started_at:correctionISO(qs(`editBreakStart${i}`).value,b.started_at),
      ended_at:qs(`editBreakEnd${i}`).value ? correctionISO(qs(`editBreakEnd${i}`).value,b.ended_at) : null}))
  };
}
function breakTimesChanged(next,previous){
  return next.some((b,i)=>['started_at','ended_at'].some(k=>(b[k] ? Date.parse(b[k]) : null)!==(previous[i][k] ? Date.parse(previous[i][k]) : null)));
}
function validateCorrectionBreaks(breaks,start,end){
  const sorted=[...breaks].sort((a,b)=>Date.parse(a.started_at)-Date.parse(b.started_at));
  sorted.forEach((b,i)=>{
    const from=Date.parse(b.started_at),to=b.ended_at ? Date.parse(b.ended_at) : null;
    if(from<Date.parse(start) || from>Date.now() || (to!==null && (to<=from || to>Date.now())) || (end && (to===null || to>Date.parse(end)))) throw new Error('Each break must end after it starts and stay within the shift, without future times.');
    if(i && (!sorted[i-1].ended_at || Date.parse(sorted[i-1].ended_at)>from)) throw new Error('Breaks cannot overlap.');
  });
}
function updateEditDuration(){
  if(!editingShift) return;
  try {
    const {start,end,breaks}=correctionValues();
    validateCorrectionBreaks(breaks,start,end);
    const endMs=end ? Date.parse(end) : Date.now();
    const diff=endMs-Date.parse(start);
    const before=(editingShift.clock_out ? Date.parse(editingShift.clock_out) : endMs)-Date.parse(editingShift.clock_in);
    qs('editDuration').textContent=diff>0 ? `${fmtDurationHM(diff)}${end ? '' : ' so far'}` : 'Check the times';
    const delta=Math.round((diff-before)/60000);
    qs('editDifference').textContent=delta ? `${delta>0 ? '+' : '−'}${fmtDurationHM(Math.abs(delta)*60000)} compared with the recorded shift` : (breakTimesChanged(breaks,editingShift.breaks) ? 'Break times changed' : 'No time change');
  } catch(err){ qs('editDuration').textContent='Check the times'; qs('editDifference').textContent=err.message; }
}
function setEditError(msg){ const el=qs('editError'); el.textContent=msg||''; show(el,!!msg); }
async function saveEdit(){
  if(saving||!editingShift) return;
  const shift={...editingShift};
  const reason=qs('editReason').value.trim();
  let values;
  try { values=correctionValues(); validateCorrectionBreaks(values.breaks,values.start,values.end); } catch(err){ return setEditError(err.message); }
  const {start,end}=values;
  if(Date.parse(start)>Date.now() || (end && Date.parse(end)>Date.now())) return setEditError('Worked times cannot be in the future.');
  if(end && Date.parse(end)<=Date.parse(start)) return setEditError('Clock-out must be after clock-in.');
  if(reason.length<3) { setEditError('Please explain why this time is being corrected.'); qs('editReason').focus(); return; }
  if(!breakTimesChanged(values.breaks,shift.breaks) && Date.parse(start)===Date.parse(shift.clock_in) && (!end || Date.parse(end)===Date.parse(shift.clock_out))) return setEditError('Change a time before saving a correction.');
  setEditError(''); saving=true;
  ['editSaveBtn','editCloseBtn','editCancelBtn','editIn','editOut','editReason'].forEach(id=>qs(id).disabled=true);
  qs('editBreaks').querySelectorAll('input').forEach(el=>el.disabled=true);
  qs('editSaveBtn').textContent='Saving…';
  let saved=false;
  try {
    const {error}=await supabaseClient.rpc('admin_correct_shift_with_breaks', {
      _time_entry_id:shift.id, _expected_clock_in:shift.clock_in, _expected_clock_out:shift.clock_out,
      _new_clock_in:start, _new_clock_out:end, _reason:reason,
      _expected_breaks:shift.breaks, _new_breaks:values.breaks
    });
    if(error) throw error;
    saved=true; auditCache.delete(shift.id);
  } catch(err){ setEditError(err?.message || 'The correction could not be saved. Please try again.'); }
  finally {
    saving=false;
    ['editSaveBtn','editCloseBtn','editCancelBtn','editIn','editReason'].forEach(id=>qs(id).disabled=false);
    qs('editBreaks').querySelectorAll('input').forEach(el=>el.disabled=false);
    qs('editOut').disabled=!shift.clock_out; qs('editSaveBtn').textContent='Save correction';
  }
  if(!saved) return;
  closeEditModal(); showToast('Time corrected. The reason and original times are saved in the audit trail.','ok');
  try {
    const refreshDrawer = async () => {
      if (drawerContext.employeeId !== shift.employee_id || !qs('drawer').classList.contains('open')) return;
      const shifts = await fetchWorkerShifts(drawerContext.employeeId, drawerContext.monthStart);
      renderDrawerSummary(shifts); renderDrawerList(shifts);
    };
    await Promise.all([refreshOverviewSummary(), overviewApi?.loadLiveNow(), refreshDrawer()]);
  } catch(err){ console.warn(err); showToast('Correction saved. Refresh to reload the latest totals.','ok'); }
}
function wireEditModal(){
  qs('editCloseBtn').addEventListener('click',closeEditModal);
  qs('editCancelBtn').addEventListener('click',closeEditModal);
  qs('editModalBackdrop').addEventListener('click',closeEditModal);
  qs('editIn').addEventListener('input',updateEditDuration);
  qs('editOut').addEventListener('input',updateEditDuration);
  qs('editBreaks').addEventListener('input',updateEditDuration);
  qs('editSaveBtn').addEventListener('click',saveEdit);
  document.addEventListener('keydown',e=>{
    if(qs('editModal').classList.contains('hidden')) return;
    if(e.key==='Escape'){ e.preventDefault(); e.stopImmediatePropagation(); closeEditModal(); }
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){ e.preventDefault(); saveEdit(); }
    if(e.key==='Tab'){
      const items=[...qs('editModal').querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')].filter(el=>el.getClientRects().length);
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey && document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus();}
    }
  },true);
}

let shiftAdminMode = null;
let shiftAdminShiftId = null;
let shiftAdminSaving = false;
let shiftAdminShift = null, shiftAdminContext = null, shiftAdminReturnFocus = null;
let liveDeleteLoading = false;

async function openLiveShiftDeletion(entryId, displayName){
  if (liveDeleteLoading || shiftAdminSaving || shiftAdminMode) return;
  liveDeleteLoading = true;
  const returnFocus = document.activeElement;
  try{
    const { data, error } = await supabaseClient.from('time_entries')
      .select('id,employee_id,store_id,clock_in,clock_out').eq('id', entryId).single();
    if (error) throw error;
    if (!data || data.clock_out) throw new Error('This shift is no longer open. Refresh the live list or use the timesheet.');
    await openShiftAdminModal('delete', data, { employeeId: data.employee_id, displayName });
    shiftAdminReturnFocus = returnFocus;
  }catch(err){
    showToast(err?.message || 'Could not load this shift. Refresh the live list and try again.', 'err');
  }finally{
    liveDeleteLoading = false;
  }
}

function shiftAdminEl(id){
  return document.getElementById(id);
}

function setShiftAdminError(msg){
  const el = shiftAdminEl('shiftAdminError');
  if (!el) return;
  el.textContent = msg || '';
  show(el, !!msg);
}

function setShiftAdminVisible(id, visible){
  const el = shiftAdminEl(id);
  if (el) show(el, visible);
}

function dateToLocalInput(d){
  return toDatetimeLocalValue(d instanceof Date ? d.toISOString() : d);
}

function defaultManualShiftWindow(){
  const now = new Date();
  const monthStart = drawerContext?.monthStart
    ? new Date(`${drawerContext.monthStart}T00:00:00`)
    : getMonthStart(now);

  const start = new Date(now);
  if (start.getFullYear() !== monthStart.getFullYear() || start.getMonth() !== monthStart.getMonth()){
    start.setFullYear(monthStart.getFullYear(), monthStart.getMonth(), 1);
    start.setHours(9, 0, 0, 0);
  } else {
    start.setSeconds(0, 0);
  }

  const end = new Date(start);
  end.setHours(end.getHours() + 4);
  return { start, end };
}

function shiftAdminInputISO(value) {
  return shiftAdminContext?.periodStart
    ? TimeCorrection.toISO(value, 'America/New_York') : localInputToOffsetISO(value);
}

function updateShiftAdminDuration(){
  const el = shiftAdminEl('shiftAdminDuration');
  if (!el) return;

  if (shiftAdminMode === 'delete'){
    el.textContent = 'Your name, date, reason, original shift, photos, breaks, and history are kept in the timesheet audit trail.';
    return;
  }

  let startVal = shiftAdminEl('shiftAdminIn')?.value || '';
  let endVal = shiftAdminEl('shiftAdminOut')?.value || '';

  if (shiftAdminMode === 'close'){
    const shift = shiftAdminShift;
    startVal = shift?.clock_in || '';
    endVal = shiftAdminEl('shiftAdminOutOnly')?.value || '';
  }

  try {
    const start = shiftAdminMode === 'manual' ? shiftAdminInputISO(startVal) : startVal;
    const end = shiftAdminInputISO(endVal);
    const diff = Date.parse(end) - Date.parse(start);
    el.textContent = Number.isFinite(diff) && diff > 0 ? `Duration: ${fmtDurationHM(diff)}` : 'Duration: -';
  } catch (err) { el.textContent = err.message; }
}

async function openShiftAdminModal(mode, shift = null, context = drawerContext){
  if (shiftAdminSaving) return;
  if (!context?.employeeId){
    showToast('Open a worker first, then add a manual shift.', 'err');
    return;
  }

  if (mode === 'manual') await ensureStoresCache().catch(console.warn);

  shiftAdminMode = mode;
  shiftAdminShiftId = shift?.id || null;
  shiftAdminShift = shift ? { ...shift } : null;
  shiftAdminContext = { ...context };
  shiftAdminReturnFocus = document.activeElement;
  shiftAdminSaving = false;
  setShiftAdminError('');

  const workerName = context.displayName || 'Worker';
  const periodText = context.periodLabel || (context.monthStart ? monthLabel(context.monthStart) : '');
  const workerEl = shiftAdminEl('shiftAdminWorker');
  if (workerEl) workerEl.textContent = periodText ? `${workerName} / ${periodText}` : workerName;

  const title = shiftAdminEl('shiftAdminTitle');
  const subtitle = shiftAdminEl('shiftAdminSubtitle');
  const warning = shiftAdminEl('shiftAdminWarning');
  const saveBtn = shiftAdminEl('shiftAdminSaveBtn');
  const reason = shiftAdminEl('shiftAdminReason');
  const store = shiftAdminEl('shiftAdminStore');

  if (reason){
    reason.value = '';
    reason.placeholder = mode === 'delete' ? 'Example: Opened by mistake; no work was performed.' : 'Example: Worker forgot to clock out; verified with manager.';
  }
  saveBtn?.classList.toggle('delete-confirm', mode === 'delete');
  if (store) store.innerHTML = storeOptionsHTML(shift?.store_id || null);

  setShiftAdminVisible('shiftAdminClockInRow', mode === 'manual');
  setShiftAdminVisible('shiftAdminOutOnlyRow', mode === 'close');
  setShiftAdminVisible('shiftAdminStoreRow', mode === 'manual');
  setShiftAdminVisible('shiftAdminWarning', mode === 'delete');

  if (mode === 'manual'){
    if (context.periodStart) {
      const today = TimeCorrection.localValue(Date.now(), 'America/New_York').slice(0, 10);
      const day = today >= context.periodStart && today <= context.periodEnd ? today : context.periodStart;
      shiftAdminEl('shiftAdminIn').value = day + 'T09:00';
      shiftAdminEl('shiftAdminOut').value = day + 'T13:00';
    } else {
      const defaults = defaultManualShiftWindow();
      shiftAdminEl('shiftAdminIn').value = dateToLocalInput(defaults.start);
      shiftAdminEl('shiftAdminOut').value = dateToLocalInput(defaults.end);
    }
    if (title) title.textContent = 'Add manual shift';
    if (subtitle) subtitle.textContent = context.periodStart
      ? 'Enter times in Eastern time. Your name and reason are saved with the shift.'
      : 'Creates a closed time entry and records who made it, when, and why.';
    if (saveBtn) saveBtn.textContent = 'Create shift';
  }

  if (mode === 'close'){
    const out = new Date();
    out.setSeconds(0, 0);
    shiftAdminEl('shiftAdminOutOnly').value = context.periodStart
      ? TimeCorrection.localValue(out, 'America/New_York') : dateToLocalInput(out);
    if (title) title.textContent = 'Close open shift';
    if (subtitle) subtitle.textContent = context.periodStart
      ? 'Enter the clock-out in Eastern time. Your name and reason are saved with the shift.'
      : 'Sets the clock-out time, clears prior review, and writes an audit entry.';
    if (saveBtn) saveBtn.textContent = 'Close shift';
  }

  if (mode === 'delete'){
    const range = shift ? `${fmtLocal(shift.clock_in)} to ${shift.clock_out ? fmtLocal(shift.clock_out) : 'OPEN'}` : 'this shift';
    if (title) title.textContent = 'Delete shift';
    if (subtitle) subtitle.textContent = 'Use only when the time entry should not exist.';
    if (warning) warning.textContent = `Delete the shift from ${range}? It will be removed from worked hours and payroll totals.`;
    if (saveBtn) saveBtn.textContent = 'Delete shift';
  }

  updateShiftAdminDuration();

  shiftAdminEl('shiftAdminModal')?.classList.add('open');
  shiftAdminEl('shiftAdminModal')?.classList.remove('hidden');
  shiftAdminEl('shiftAdminModalBackdrop')?.classList.add('show');
  shiftAdminEl('shiftAdminModalBackdrop')?.classList.remove('hidden');
  document.body.classList.add('shift-admin-open');

  const focusTarget = mode === 'manual'
    ? shiftAdminEl('shiftAdminIn')
    : mode === 'close'
      ? shiftAdminEl('shiftAdminOutOnly')
      : reason;
  setTimeout(()=>focusTarget?.focus(), 0);
}

function closeShiftAdminModal(){
  if (shiftAdminSaving) return;
  shiftAdminMode = null;
  shiftAdminShiftId = null;
  shiftAdminShift = null;
  shiftAdminContext = null;
  shiftAdminEl('shiftAdminModal')?.classList.remove('open');
  shiftAdminEl('shiftAdminModalBackdrop')?.classList.remove('show');
  shiftAdminEl('shiftAdminModal')?.classList.add('hidden');
  shiftAdminEl('shiftAdminModalBackdrop')?.classList.add('hidden');
  document.body.classList.remove('shift-admin-open');
  shiftAdminReturnFocus?.focus();
}

async function refreshOverviewLiveNow(){
  const api = overviewApi || window.overviewApi;
  if (typeof api?.loadLiveNow === 'function') await api.loadLiveNow();
}

async function refreshOverviewSurfaces(){
  await Promise.all([refreshOverviewSummary(), refreshOverviewLiveNow()]);
}

async function refreshDrawerAfterAdminShiftAction(reopenAuditId = null){
  await Promise.all([
    (async () => {
      if (drawerContext?.employeeId && drawerContext?.monthStart){
        const shifts = await fetchWorkerShifts(drawerContext.employeeId, drawerContext.monthStart);
        renderDrawerSummary(shifts);
        renderDrawerList(shifts);
      }
      if (reopenAuditId && currentShiftsById.has(reopenAuditId)){
        auditCache.delete(reopenAuditId);
        await toggleAudit(reopenAuditId);
      }
    })(),
    refreshOverviewSurfaces()
  ]);
}

async function saveShiftAdminAction(){
  if (shiftAdminSaving || !shiftAdminMode) return;

  const reason = (shiftAdminEl('shiftAdminReason')?.value || '').trim();
  if (reason.length < 3 || reason.length > 2000){
    setShiftAdminError('Audit reason is required (3 to 2000 characters).');
    shiftAdminEl('shiftAdminReason')?.focus();
    return;
  }

  const saveBtn = shiftAdminEl('shiftAdminSaveBtn');
  const mode = shiftAdminMode;
  let changedShiftId = shiftAdminShiftId;
  let saved = false;
  setShiftAdminError('');
  shiftAdminSaving = true;
  shiftAdminEl('shiftAdminModal').querySelectorAll('button, input, textarea, select').forEach(el => el.disabled = true);
  if (saveBtn){
    saveBtn.disabled = true;
    saveBtn.textContent = shiftAdminMode === 'delete' ? 'Deleting...' : 'Saving...';
  }

  try{
    if (shiftAdminMode === 'manual'){
      const inValue = shiftAdminEl('shiftAdminIn')?.value || '';
      const outValue = shiftAdminEl('shiftAdminOut')?.value || '';
      const clockIn = shiftAdminInputISO(inValue), clockOut = shiftAdminInputISO(outValue);
      if (!clockIn || !clockOut){
        throw new Error('Clock-in and clock-out are required.');
      }
      if (Date.parse(clockOut) <= Date.parse(clockIn)) throw new Error('Clock-out must be after clock-in.');

      const { data, error } = await supabaseClient.rpc('admin_create_manual_shift', {
        _employee_id: shiftAdminContext.employeeId,
        _clock_in: clockIn,
        _clock_out: clockOut,
        _store_id: shiftAdminEl('shiftAdminStore')?.value || null,
        _reason: reason
      });
      if (error) throw error;
      changedShiftId = data?.id || null;
      showToast('Manual shift created', 'ok');
    }

    if (shiftAdminMode === 'close'){
      const shift = shiftAdminShift;
      const outValue = shiftAdminEl('shiftAdminOutOnly')?.value || '';
      if (!shift) throw new Error('Shift not found.');
      const clockOut = shiftAdminInputISO(outValue);
      if (!clockOut) throw new Error('Clock-out is required.');
      if (Date.parse(clockOut) <= Date.parse(shift.clock_in)) throw new Error('Clock-out must be after clock-in.');

      const { data, error } = await supabaseClient.rpc('admin_close_open_shift', {
        _time_entry_id: shiftAdminShiftId,
        _clock_out: clockOut,
        _reason: reason
      });
      if (error) throw error;
      changedShiftId = data?.id || shiftAdminShiftId;
      auditCache.delete(changedShiftId);
      showToast('Shift closed', 'ok');
    }

    if (shiftAdminMode === 'delete'){
      if (!shiftAdminShiftId) throw new Error('Shift not found.');
      const { error } = await supabaseClient.rpc('admin_delete_shift_entry', {
        _time_entry_id: shiftAdminShiftId,
        _reason: reason,
        _expected_clock_in: shiftAdminShift.clock_in,
        _expected_clock_out: shiftAdminShift.clock_out
      });
      if (error) throw error;
      auditCache.delete(shiftAdminShiftId);
      currentShiftsById.delete(shiftAdminShiftId);
      changedShiftId = null;
      showToast('Shift deleted with audit snapshot', 'ok');
    }

    saved = true;
  }catch(err){
    console.error(err);
    setShiftAdminError(err?.message || 'Failed to save shift action.');
  }finally{
    shiftAdminSaving = false;
    shiftAdminEl('shiftAdminModal').querySelectorAll('button, input, textarea, select').forEach(el => el.disabled = false);
    if (saveBtn){
      saveBtn.disabled = false;
      saveBtn.textContent = shiftAdminMode === 'delete'
        ? 'Delete shift'
        : shiftAdminMode === 'manual'
          ? 'Create shift'
          : 'Close shift';
    }
  }
  if (!saved) return;
  closeShiftAdminModal();
  try{
    // Refresh the live list even if the monthly drawer cannot be reloaded.
    await refreshDrawerAfterAdminShiftAction(mode !== 'delete' ? changedShiftId : null);
  }catch(err){
    console.warn(err);
    showToast('Shift action saved. Refresh the page to reload the latest shifts and totals.', 'ok');
  }
}

function wireShiftAdminModal(){
  shiftAdminEl('shiftAdminCloseBtn')?.addEventListener('click', closeShiftAdminModal);
  shiftAdminEl('shiftAdminCancelBtn')?.addEventListener('click', closeShiftAdminModal);
  shiftAdminEl('shiftAdminModalBackdrop')?.addEventListener('click', closeShiftAdminModal);
  shiftAdminEl('shiftAdminSaveBtn')?.addEventListener('click', saveShiftAdminAction);
  shiftAdminEl('shiftAdminIn')?.addEventListener('input', updateShiftAdminDuration);
  shiftAdminEl('shiftAdminOut')?.addEventListener('input', updateShiftAdminDuration);
  shiftAdminEl('shiftAdminOutOnly')?.addEventListener('input', updateShiftAdminDuration);
  document.addEventListener('keydown',(e)=>{
    const open = !shiftAdminEl('shiftAdminModal')?.classList.contains('hidden');
    if (!open) return;
    if (e.key === 'Escape'){
      e.preventDefault();
      e.stopImmediatePropagation();
      closeShiftAdminModal();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter'){
      e.preventDefault();
      const b = shiftAdminEl('shiftAdminSaveBtn');
      if (b && !b.disabled) b.click();
    }
    if (e.key === 'Tab'){
      const items = [...shiftAdminEl('shiftAdminModal').querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)')].filter(el => el.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (!first){ e.preventDefault(); return; }
      if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    }
  }, true);
}
async function fetchLiveNow(){
  // 1) open shifts
  const { data: entries, error } = await supabaseClient
    .from('time_entries')
    .select('id, employee_id, clock_in, photo_in_path, schedule_codes')
    .is('clock_out', null)
    .order('clock_in', { ascending: true });
  if (error) throw error;
  const rows = entries || [];
  const ids = rows.map(r => r.id);
  const correctedIds=new Set();
  if(ids.length){
    const {data:corrections}=await supabaseClient.from('shift_adjustments').select('time_entry_id').in('time_entry_id',ids);
    (corrections || []).forEach(a=>correctedIds.add(a.time_entry_id));
  }

  // 2) open breaks for those shifts
  let openBreaks = [];
  if (ids.length){
    const { data: b, error: bErr } = await supabaseClient
      .from('time_breaks')
      .select('id, time_entry_id, started_at, photo_start_path')
      .in('time_entry_id', ids)
      .is('ended_at', null);
    if (bErr) throw bErr;
    openBreaks = b || [];
  }
  const breakByEntry = new Map(openBreaks.map(b => [b.time_entry_id, b]));
  let outingByEntry = new Map();
  if(ids.length){
    const {data:outings,error:outingError}=await supabaseClient.from('work_outings').select('id,time_entry_id,purpose,started_at,expected_return_at').in('time_entry_id',ids).is('ended_at',null);
    if(outingError) throw outingError;
    outingByEntry=new Map((outings||[]).map(w=>[w.time_entry_id,w]));
  }

  // 3) names
  const emps = await getActiveEmployees();
  const nameById = new Map(emps.map(e => [e.id, e.display_name]));

  // 4) shape + sign photo links + anomaly flags
  const out = [];
  for (const r of rows){
    const now = Date.now();
    const bk = breakByEntry.get(r.id) || null;
    const codes = Array.isArray(r.schedule_codes) ? r.schedule_codes : [];
    out.push({
      entry_id: r.id,
      corrected: correctedIds.has(r.id),
      outing: outingByEntry.get(r.id)||null,
      employee_id: r.employee_id,
      display_name: nameById.get(r.employee_id) || '(unknown)',
      clock_in: r.clock_in,
      duration_ms: now - new Date(r.clock_in).getTime(),
      status: bk ? 'break' : 'work',
      break_started_at: bk?.started_at || null,
      break_ms: bk ? (now - new Date(bk.started_at).getTime()) : 0,
      photo_in_url: r.photo_in_path ? await signPath(r.photo_in_path) : null,
      break_photo_url: bk?.photo_start_path ? await signPath(bk.photo_start_path) : null,
      has_anomaly: codes.length > 0,
      anomalies: codes
    });
  }
  return out;
}



function ensurePhotoViewer(){
  if (document.getElementById('og-imgv')) return;

  const bd = document.createElement('div');
  bd.id = 'og-imgv-backdrop';
  bd.className = 'og-imgv-backdrop';
  bd.setAttribute('aria-hidden','true');

  const wrap = document.createElement('div');
  wrap.id = 'og-imgv';
  wrap.className = 'og-imgv';
  wrap.setAttribute('role','dialog');
  wrap.setAttribute('aria-modal','true');

  wrap.innerHTML = `
    <div class="og-imgv-top">
      <button type="button" class="og-imgv-close" id="og-imgv-close" aria-label="Close">✕</button>
    </div>
    <div class="og-imgv-stage">
      <img id="og-imgv-img" alt="Photo preview" />
    </div>
  `;

  document.body.appendChild(bd);
  document.body.appendChild(wrap);

  const close = () => closePhotoViewer();
  bd.addEventListener('click', close);
  wrap.querySelector('#og-imgv-close')?.addEventListener('click', close);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePhotoViewer();
  });
}

function openPhotoViewer(url){
  try{
    ensurePhotoViewer();
    const bd = document.getElementById('og-imgv-backdrop');
    const wrap = document.getElementById('og-imgv');
    const img = document.getElementById('og-imgv-img');
    if (!bd || !wrap || !img) return;

    img.src = url;
    bd.classList.add('show');
    wrap.classList.add('show');
  }catch(e){
    console.warn(e);
    window.open(url, '_blank', 'noopener');
  }
}

function closePhotoViewer(){
  const bd = document.getElementById('og-imgv-backdrop');
  const wrap = document.getElementById('og-imgv');
  const img = document.getElementById('og-imgv-img');
  if (img) img.src = '';
  bd?.classList.remove('show');
  wrap?.classList.remove('show');
}

/* =========================================================
   Drawer approvals — required by wireDrawer()
   - Approve: sets status=approved
   - Waive: opens your waive modal (already implemented)
   - Remove: clears approval back to pending (or deletes row)
   ========================================================= */

async function refreshDrawerAfterApprovalChange(changedShiftId) {
  // Re-fetch and re-render the drawer so chips/buttons update
  if (!drawerContext?.employeeId || !drawerContext?.monthStart) return;

  const shifts = await fetchWorkerShifts(drawerContext.employeeId, drawerContext.monthStart);
  renderDrawerSummary(shifts);
  renderDrawerList(shifts);

  // Optional: also reopen the audit panel if it was open
  if (changedShiftId) {
    const auditEl = document.getElementById(`audit-${changedShiftId}`);
    if (auditEl && !auditEl.classList.contains('hidden')) {
      auditCache.delete(changedShiftId);
      await toggleAudit(changedShiftId);
    }
  }
}

async function refreshOverviewSummary(){
  if (typeof overviewApi?.loadSummary === 'function') {
    await overviewApi.loadSummary();
    return;
  }
  if (typeof window.overviewApi?.loadSummary === 'function') {
    await window.overviewApi.loadSummary();
  }
}

async function setShiftApprovalStatus(timeEntryId, status, note = null) {
  // status: 'approved' | 'waived' | 'pending'
  if (!timeEntryId) throw new Error("Missing time entry id.");

  // "pending" means: remove the approval row (back to default state)
if (String(status).toLowerCase() === "pending") {
  const { error } = await supabaseClient.rpc("unapprove_shift", {
    _time_entry_id: timeEntryId
  });
  if (error) throw error;
  return;
}


  // Approved / waived go through the RPC
  const { error } = await supabaseClient.rpc("approve_shift", {
    _time_entry_id: timeEntryId,
    _status: status,
    _note: note,
  });
  if (error) throw error;
}

async function onApproveClick(shiftId) {
  if (!shiftId) return;

  const s = currentShiftsById.get(shiftId);
const st = String(s?.approval_status || 'pending').toLowerCase();
if (st === 'waived') {
  showToast("This shift was waived. Use Remove to return to pending first.", "warn");
  return;
}

  const ok = window.confirm('Approve this shift?');
  if (!ok) return;

  try {
    await setShiftApprovalStatus(shiftId, 'approved', null);
    showToast('Approved ✅', 'ok');

    await refreshDrawerAfterApprovalChange(shiftId);
    await refreshOverviewSummary();
  } catch (err) {
    console.error(err);
    showToast(err?.message || 'Failed to approve shift', 'err');
  }
}

function onWaiveClick(shiftId) {
  if (!shiftId) return;

  // Open your existing waive modal (already wired to saveWaiveNote())
  // Prefill with existing waive note if present
  const s = currentShiftsById.get(shiftId);
  const preset = (s?.approval_note || '').trim();
  openWaiveModal(shiftId, preset);
}

async function onUnapproveClick(shiftId) {
  if (!shiftId) return;

  const ok = window.confirm(
    'Remove approval/waive and return this shift to PENDING?\n\n' +
    'This will make it show as “Needs review” again if there are anomalies.'
  );
  if (!ok) return;

  try {
    await setShiftApprovalStatus(shiftId, 'pending', null);
    showToast('Removed (back to pending)', 'ok');

    await refreshDrawerAfterApprovalChange(shiftId);
    await refreshOverviewSummary();
} catch (err) {
  console.error(err);
  const msg = err?.message || "Failed to remove approval";
  if (msg.toLowerCase().includes("locked pay period")) {
    showToast("Locked pay period: you can’t remove review for this shift.", "err");
  } else {
    showToast(msg, "err");
  }
}

}


function wireDrawer(){
  ensurePhotoViewer();
  wireShiftAdminModal();

  // Close actions
  const closeBtn = qs('drawerCloseBtn');
  if (closeBtn) closeBtn.addEventListener('click', closeDrawer);

  // ---- Waive modal wiring ----
  const wb = qs('waiveModalBackdrop');
  if (wb) wb.addEventListener('click', closeWaiveModal);

  const wc = qs('waiveCloseBtn');
  if (wc) wc.addEventListener('click', closeWaiveModal);

  const wcan = qs('waiveCancelBtn');
  if (wcan) wcan.addEventListener('click', closeWaiveModal);

  const wn = qs('waiveNote');
  if (wn) wn.addEventListener('input', updateWaiveCount);

  const ws = qs('waiveSaveBtn');
  if (ws) ws.addEventListener('click', saveWaiveNote);


  const backdrop = qs('drawerBackdrop');
  if (backdrop) backdrop.addEventListener('click', closeDrawer);

  const manualBtn = qs('manualShiftBtn');
  if (manualBtn) {
    manualBtn.addEventListener('click', async () => {
      await openShiftAdminModal('manual');
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modalOpen =
        !qs('editModal')?.classList.contains('hidden') ||
        !qs('waiveModal')?.classList.contains('hidden') ||
        !shiftAdminEl('shiftAdminModal')?.classList.contains('hidden');
      if (!modalOpen) closeDrawer();
    }
  });

  // Delegated actions inside the drawer list
  const list = qs('drawerList');
  if (list) {
    list.addEventListener('click', async (e) => {
      const t = e.target;

      const globalSaveBtn = t.closest('button[data-global-schedule-save]');
      if (globalSaveBtn) {
        const panel = globalSaveBtn.closest('[data-global-schedule-editor]');
        await saveGlobalScheduleEditor(panel, false);
        return;
      }

      const globalOffBtn = t.closest('button[data-global-schedule-off]');
      if (globalOffBtn) {
        const panel = globalOffBtn.closest('[data-global-schedule-editor]');
        const ok = window.confirm('Mark this worker off for this date? This creates an audited schedule override.');
        if (!ok) return;
        await saveGlobalScheduleEditor(panel, true);
        return;
      }

// If this click happened inside a global-day shift card,
// switch drawer context + shift map to the correct employee before acting.
const shiftCard = t.closest('.shift');
if (shiftCard?.dataset?.employeeId && shiftCard?.dataset?.monthStart) {
  const empId = shiftCard.dataset.employeeId;
  const monthStart = shiftCard.dataset.monthStart;

  // Only switch if different
  if (drawerContext.employeeId !== empId || drawerContext.monthStart !== monthStart) {
    drawerContext.employeeId = empId;
    drawerContext.monthStart = monthStart;
    drawerContext.displayName = shiftCard.dataset.displayName || drawerContext.displayName;

    // Rebuild currentShiftsById for THIS employee/month so Edit works
    // (This is required because currentShiftsById is global.)
    await fetchWorkerShifts(empId, monthStart).catch(console.warn);
  }

  // Prevent actions on placeholders
  if (shiftCard.dataset.placeholder === '1' && !t.closest('[data-global-schedule-editor]')) {
    e.preventDefault();
    return;
  }
}
  

      // ✅ Photo viewer (thumbnails)
      const photoLink = t.closest('a[data-photo-url]');
      if (photoLink) {
        e.preventDefault();
        const url = photoLink.getAttribute('data-photo-url');
        if (url) openPhotoViewer(url);
        return;
      }

      // Phase 3.5: "+N more" anomaly chip toggle
        const moreBtn = t.closest(".chip-more-btn");
        if (moreBtn) {
          toggleChipClamp(moreBtn);
          return;
        }


      const workButton = t.closest('button[data-work-shift-id]');
      if (workButton) {
        closeDrawer();
        await window.AdminWorkReport.openShift(workButton.dataset.workEmployee, workButton.dataset.workShiftId, workButton.dataset.workClockIn);
        return;
      }

      // Edit shift
      const editBtn = t.closest('button[data-edit-id]');
      if (editBtn) {
        await openShiftCorrection(editBtn.dataset.editId, drawerContext.displayName);
        return;
      }

      const closeShiftBtn = t.closest('button[data-close-id]');
      if (closeShiftBtn) {
        const id = closeShiftBtn.getAttribute('data-close-id');
        let shift = currentShiftsById.get(id);
        if (!shift && drawerContext?.employeeId && drawerContext?.monthStart) {
          await fetchWorkerShifts(drawerContext.employeeId, drawerContext.monthStart);
          shift = currentShiftsById.get(id);
        }
        if (shift) await openShiftAdminModal('close', shift);
        return;
      }

      const deleteShiftBtn = t.closest('button[data-delete-id]');
      if (deleteShiftBtn) {
        const id = deleteShiftBtn.getAttribute('data-delete-id');
        let shift = currentShiftsById.get(id);
        if (!shift && drawerContext?.employeeId && drawerContext?.monthStart) {
          await fetchWorkerShifts(drawerContext.employeeId, drawerContext.monthStart);
          shift = currentShiftsById.get(id);
        }
        if (shift) await openShiftAdminModal('delete', shift);
        return;
      }

      // Audit toggle
      const auditBtn = t.closest('button[data-audit-id]');
      if (auditBtn) {
        toggleAudit(auditBtn.getAttribute('data-audit-id'));
        return;
      }

      // Approvals
      const approveBtn = t.closest('button[data-approve-id]');
      if (approveBtn) {
        onApproveClick(approveBtn.getAttribute('data-approve-id'));
        return;
      }

      const waiveBtn = t.closest('button[data-waive-id]');
      if (waiveBtn) {
        onWaiveClick(waiveBtn.getAttribute('data-waive-id'));
        return;
      }

      const unapproveBtn = t.closest('button[data-unapprove-id]');
      if (unapproveBtn) {
        onUnapproveClick(unapproveBtn.getAttribute('data-unapprove-id'));
        return;
      }
    });

    list.addEventListener('change', (e) => {
      const target = e.target;
      if (target?.matches?.('[data-global-any-in], [data-global-any-out]')) {
        syncGlobalRouteAnyState(target.closest('[data-global-schedule-editor]'));
      }
    });
  }

  // Toggle: only anomalies
  const toggle = qs('toggleAnoms');
  if (toggle) {
    toggle.addEventListener('change', () => {
      drawerOnlyAnoms = !!toggle.checked;
      renderDrawerList(lastDrawerShifts); // re-render with current cache
    });
  }


}


/* ============== Tabs ============== */
function activateTab(which){
  const tabs = [
    { key:'overview', btn:'tabOverview', panel:'panelOverview' },
    { key:'workreport', btn:'tabWorkReport', panel:'panelWorkReport' },
    { key:'payroll',  btn:'tabPayroll',  panel:'panelPayroll' },
    { key:'schedule', btn:'tabSchedule', panel:'panelSchedule' },
    { key:'stores',   btn:'tabStores',   panel:'panelStores' },
    { key:'changes', btn:'tabChanges', panel:'panelChanges' },
    { key:'users',    btn:'tabUsers',    panel:'panelUsers' }, // ✅ NEW
    { key:'taxdocs',  btn:'tabTaxDocs',  panel:'panelTaxDocs' },
    { key:'agreements', btn:'tabAgreements', panel:'panelAgreements' },
  ];

  for (const t of tabs){
    const b = qs(t.btn);
    const p = qs(t.panel);
    const active = t.key === which;
    if (b){
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    }
    if (p) show(p, active);
  }
}

let _payrollInitialized = false;
let _changesInitialized = false;
function wireTabs(){
  qs('tabOverview')?.addEventListener('click', ()=> activateTab('overview'));
  qs('tabWorkReport')?.addEventListener('click', ()=> {
    activateTab('workreport');
    window.AdminWorkReport?.init();
  });
  qs('tabPayroll')?.addEventListener('click', async ()=>{
    activateTab('payroll');
    if (!_payrollInitialized && typeof window.initPayrollTab === 'function') {
      _payrollInitialized = true;
      try { await window.initPayrollTab(); } catch (e) { console.error(e); }
    }
  });
  qs('tabSchedule')?.addEventListener('click', ()=> activateTab('schedule'));
  qs('tabStores')?.addEventListener('click',   ()=> activateTab('stores'));
  qs('tabChanges')?.addEventListener('click', async () => {
    activateTab('changes');
    if (_changesInitialized) return;
    _changesInitialized = true;
    try { await window.initChangesTab?.(); }
    catch (e) { console.error(e); showToast('Failed to load Changes','err'); }
  });
  qs('tabAgreements')?.addEventListener('click', ()=> activateTab('agreements'));
  qs('tabUsers')?.addEventListener('click',    ()=> activateTab('users')); // ✅ NEW
  let _taxDocsInitialized = false;
  qs('tabTaxDocs')?.addEventListener('click', async () => {
    activateTab('taxdocs');
    if (_taxDocsInitialized) return;
    _taxDocsInitialized = true;
    try { await window.initTaxDocsTab(); }
    catch (e) { console.error(e); showToast('Failed to load Tax Docs','err'); }
  });

}



let rtChannel = null;
const onRealtimeChange = debounce(async () => {
  try {
    // Refresh Overview
    await refreshOverviewSummary();


    // If drawer is open for a worker/month, refresh it too
    const isOpen = !qs('drawer').classList.contains('hidden') && qs('drawer').classList.contains('open');
    if (isOpen && drawerContext?.employeeId && drawerContext?.monthStart){
      const shifts = await fetchWorkerShifts(drawerContext.employeeId, drawerContext.monthStart);
      renderDrawerSummary(shifts);
      renderDrawerList(shifts);
    }
    if (overviewApi?.loadLiveNow) await overviewApi.loadLiveNow();
  } catch {}
}, 400);

function bootRealtime(){
  try{
rtChannel = supabaseClient.channel('admin-live')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'time_entries' }, onRealtimeChange)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'time_breaks'  }, onRealtimeChange)
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'employees' }, async (payload) => {
    // Only refresh Users if the users panel is initialized (and optionally if visible)
    try {
      if (typeof loadUsers === 'function') {
        await loadUsers();
      }
    } catch {}
  })
  .subscribe();
  }catch(err){ console.error('Realtime subscribe failed', err); }
}

window.addEventListener('beforeunload', () => {
  try { if (rtChannel) supabaseClient.removeChannel(rtChannel); } catch {}
});


/* ============== Users (Invite + Roles) ============== */
let _usersInitialized = false;
let _usersRows = []; // cached for filtering

function setUserError(msg){
  const el = qs('userError');
  if (!el) return;
  el.textContent = msg || '';
  show(el, !!msg);
}

function setInviteRole(roleValue = 'employee') {
  const role = ['employee', 'seller', 'manager', 'admin'].includes(String(roleValue).toLowerCase())
    ? String(roleValue).toLowerCase()
    : 'employee';
  const select = qs('userRole');
  if (select) select.value = role;
  document.querySelectorAll('#userModal .role-card').forEach(card => {
    const active = (card.dataset.role || '').toLowerCase() === role;
    card.classList.toggle('active', active);
    card.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function wireInviteRoleCards() {
  const cards = document.querySelector('#userModal .role-cards');
  if (!cards || cards.dataset.wired === 'true') return;
  cards.dataset.wired = 'true';

  cards.querySelectorAll('.role-card').forEach(card => {
    card.setAttribute('aria-pressed', card.classList.contains('active') ? 'true' : 'false');
  });

  cards.addEventListener('click', (event) => {
    const card = event.target.closest('.role-card');
    if (!card || !cards.contains(card)) return;
    setInviteRole(card.dataset.role || 'employee');
    setUserError('');
  });

  cards.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('.role-card');
    if (!card || !cards.contains(card)) return;
    event.preventDefault();
    setInviteRole(card.dataset.role || 'employee');
    setUserError('');
  });
}

function openUserModal() {
  const bd = qs('userModalBackdrop');
  const md = qs('userModal');

  // Reset fields
  const email = qs('userEmail');
  const name = qs('userDisplayName');
  const hourly = qs('userHourlyRate');
  const workerType = qs('userWorkerType');
  if (email) email.value = '';
  if (name) name.value = '';
  if (hourly) hourly.value = '';
  if (workerType) workerType.value = 'employee';
  setUserError('');

  // Default role = employee (if present)
  setInviteRole('employee');

  // Make visible with the classes your CSS expects
  bd?.classList.remove('hidden');
  md?.classList.remove('hidden');

  // Force a frame so transitions apply nicely
  requestAnimationFrame(() => {
    bd?.classList.add('show');
    md?.classList.add('open');
  });

  // Optional: focus email for a premium feel
  setTimeout(() => email?.focus(), 50);
}

function closeUserModal() {
  const bd = qs('userModalBackdrop');
  const md = qs('userModal');

  bd?.classList.remove('show');
  md?.classList.remove('open');

  // Wait for transition before hiding (matches your CSS ~180-200ms)
  setTimeout(() => {
    bd?.classList.add('hidden');
    md?.classList.add('hidden');
  }, 220);
}

function getUsersFilters(){
  const q = (qs('userSearchInput')?.value || '').trim().toLowerCase();
  const showInactive = !!qs('userShowInactive')?.checked;
  return { q, showInactive };
}

function applyUsersFilterAndRender(){
  const { q, showInactive } = getUsersFilters();

  let rows = _usersRows.slice();
  if (!showInactive) rows = rows.filter(r => !!r.active);

  if (q){
    rows = rows.filter(r => {
      const name = (r.display_name || '').toLowerCase();
      const email = (r.email || '').toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }

  // NEW: cards renderer can live in admin-users.js
  if (typeof window.renderUsers === "function") {
    window.renderUsers(rows);
  } 
}

async function loadUsers(){
  const { data, error } = await supabaseClient
    .from('employees')
    .select('id, user_id, display_name, email, role, worker_type, hourly_rate, active, created_at, invited_at, accepted_at, email_triage_access, post_order_issue_access')
    .order('display_name', { ascending: true });

  if (error) throw error;

  _usersRows = (data || []).map(r => {
    const role = (r.role || 'employee').toLowerCase();
    const worker_type = (r.worker_type || 'employee').toLowerCase();

    return {
      ...r,
      role: ['employee','seller','manager','admin'].includes(role) ? role : 'employee',
      worker_type: ['employee','contractor'].includes(worker_type) ? worker_type : 'employee',
      active: !!r.active,
      email: r.email || '',
      display_name: r.display_name || '',
      invited_at: r.invited_at || null,
      accepted_at: r.accepted_at || null,
      email_triage_access: r.email_triage_access === true,
      post_order_issue_access: r.post_order_issue_access === true,
    };
  });

  applyUsersFilterAndRender();
}

async function inviteUser(){
  try{
    const email = (qs('userEmail')?.value || '').trim().toLowerCase();
    const display_name = (qs('userDisplayName')?.value || '').trim();
    const role = (qs('userRole')?.value || 'employee').toLowerCase();

    // NEW: worker_type (must exist in admin.html as <select id="userWorkerType">)
    const worker_type = (qs('userWorkerType')?.value || 'employee').trim().toLowerCase();

    const hrRaw = (qs('userHourlyRate')?.value || '').trim();
    const hourly_rate = hrRaw === '' ? null : Number(hrRaw);

    if (!email) throw new Error('Email is required.');
    if (!display_name) throw new Error('Display name is required.');
    if (!['employee','seller','manager','admin'].includes(role)) throw new Error('Invalid role.');
    if (!['employee','contractor'].includes(worker_type)) throw new Error('Invalid worker type.');
    if (hrRaw !== '' && (!Number.isFinite(hourly_rate) || hourly_rate < 0)) {
      throw new Error('Hourly rate must be a non-negative number.');
    }

    const btn = qs('userInviteBtn');
    if (btn){
      btn.disabled = true;
      btn.classList.add('loading');
    }

    // IMPORTANT: use raw invoke so 400 shows real message
    const data = await invokeEdgeJson('admin-user', {
      action: 'invite',
      email,
      display_name,
      role,
      worker_type,
      hourly_rate
    });


    if (!data?.ok) throw new Error(data?.error || 'Invite failed.');

    closeUserModal();
    await loadUsers();
    showToast('Invite sent ✉️', 'ok');
  } catch (err) {
    console.error(err);
    setUserError(err?.message || 'Invite failed');
    throw err;
  } finally {
    const btn = qs('userInviteBtn');
    if (btn){
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }
}

async function saveUserRow(tr, options = {}){
  const employee_id = tr?.dataset?.employeeId;

  const display_name = (tr.querySelector('.user-name')?.value || '').trim();
  const role = (tr.querySelector('.user-role')?.value || 'employee').toLowerCase();
  const worker_type = (tr.querySelector('.user-worker-type, .user-type')?.value || 'employee').toLowerCase();
  const active = !!tr.querySelector('.user-active')?.checked;

  // hourly_rate: blank -> null, number -> number
  const hrRaw = (tr.querySelector('.user-hourly-rate')?.value || '').trim();
  const hourly_rate = hrRaw === '' ? null : Number(hrRaw);

  if (!employee_id) throw new Error('Missing employee id.');
  if (!display_name) throw new Error('Display name is required.');
  if (!['employee','seller','manager','admin'].includes(role)) throw new Error('Invalid role.');
  if (!['employee','contractor'].includes(worker_type)) throw new Error('Invalid worker type.');
  if (hrRaw !== '' && (!Number.isFinite(hourly_rate) || hourly_rate < 0)) {
    throw new Error('Hourly rate must be a non-negative number.');
  }

  const { data, error } = await supabaseClient.functions.invoke('admin-user', {
    body: { action: 'update', employee_id, role, worker_type, active, display_name, hourly_rate }
  });

  if (error) throw error;
  if (!data?.ok) throw new Error(data?.error || 'Update failed.');

  if (!options?.quiet) showToast('Saved', 'ok');
  await loadUsers();
}

function wireScheduleTab(){
  qs('tabSchedule')?.addEventListener('click', async () => {
    activateTab('schedule');

    // lazy init once
    if (!qs('schedEmpSelect').options.length){
      try {
        await initSchedulePanel();
      } catch (e){
        console.error(e);
        const body = qs('schedBody');
        if (body){
          body.innerHTML = `<tr><td colspan="4" class="muted">Failed to load schedule. Check console for details.</td></tr>`;
        }
      }
    }
  });
}

function globalScheduleTimeValue(ts){
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-CA', { hour:'2-digit', minute:'2-digit', hour12:false });
}

function globalScheduleIdList(value){
  if (Array.isArray(value)) return [...new Set(value.filter(Boolean).map(String))];
  if (typeof value === 'string') {
    const raw = value.trim();
    if (!raw) return [];
    const trimmed = raw.startsWith('{') && raw.endsWith('}') ? raw.slice(1, -1) : raw;
    return [...new Set(trimmed.split(',').map((part) => part.trim().replace(/^"|"$/g, '')).filter(Boolean))];
  }
  return [];
}

function normalizeGlobalScheduleSource(value){
  const source = String(value || '').toLowerCase();
  return source === 'regular' ? 'recurring' : source;
}

function globalScheduleRouteIds(item, direction){
  const schedule = item?._schedule_row || {};
  const key = direction === 'out' ? 'allowed_clock_out_store_ids' : 'allowed_clock_in_store_ids';
  const directKey = direction === 'out' ? '_allowed_clock_out_store_ids' : '_allowed_clock_in_store_ids';
  const ids = globalScheduleIdList(item?.[directKey]).length
    ? globalScheduleIdList(item?.[directKey])
    : globalScheduleIdList(schedule?.[key]);
  if (ids.length) return ids;
  const fallback = item?._schedule_store_id || schedule?.store_id || item?.store_id || '';
  return fallback ? [String(fallback)] : [];
}

function globalScheduleRouteLabel(ids, anyStore = false){
  if (anyStore) return 'Any active store';
  const names = [...new Set((ids || []).filter(Boolean).map((id) => storeNameById(id)).filter(Boolean))];
  return names.length ? names.join(', ') : 'No stores selected';
}

function renderGlobalScheduleStoreChecklist(field, selectedIds = [], disabled = false){
  const selected = new Set((selectedIds || []).filter(Boolean).map(String));
  const stores = (storesCache || []).filter((s) => s && s.active !== false);
  if (!stores.length) return `<div class="global-route-empty">No active stores loaded.</div>`;

  return stores.map((store) => {
    const id = String(store.id || '');
    const checked = selected.has(id) ? 'checked' : '';
    const dis = disabled ? 'disabled' : '';
    return `
      <label class="global-route-chip">
        <input type="checkbox" data-global-route-field="${field}" value="${escapeHtml(id)}" ${checked} ${dis}>
        <span>${escapeHtml(store.name || 'Store')}</span>
      </label>
    `;
  }).join('');
}

function getCheckedGlobalScheduleStoreIds(panel, field){
  return Array.from(panel.querySelectorAll(`input[data-global-route-field="${field}"]:checked`))
    .map((input) => input.value)
    .filter(Boolean);
}

function setGlobalScheduleError(panel, message = ''){
  const box = panel?.querySelector('[data-global-schedule-error]');
  if (!box) return;
  box.textContent = message || '';
  box.classList.toggle('hidden', !message);
}

function isMissingScheduleRpc(error, name){
  const message = String(error?.message || '').toLowerCase();
  return error?.code === 'PGRST202' || message.includes(String(name || '').toLowerCase()) || message.includes('could not find');
}

async function patchGlobalDayException(empId, workISO, draft){
  if (draft.off){
    const { error } = await supabaseClient
      .from('timeclock_day_exceptions')
      .delete()
      .eq('employee_id', empId)
      .eq('work_date', workISO);
    if (error) throw error;
    return;
  }

  const firstInStore = draft.anyIn ? null : (draft.inStores[0] || draft.storeId || null);
  const firstOutStore = draft.anyOut ? null : (draft.outStores[0] || draft.storeId || null);
  const { error } = await supabaseClient
    .from('timeclock_day_exceptions')
    .upsert({
      employee_id: empId,
      work_date: workISO,
      allow_clock_in_any_store: !!draft.anyIn,
      allow_clock_out_any_store: !!draft.anyOut,
      clock_in_store_id: firstInStore,
      clock_out_store_id: firstOutStore,
      allowed_clock_in_store_ids: draft.anyIn ? [] : draft.inStores,
      allowed_clock_out_store_ids: draft.anyOut ? [] : draft.outStores,
      note: 'Admin global schedule route edit'
    }, { onConflict: 'employee_id,work_date' });
  if (error) throw error;
}

async function saveGlobalOverrideWithRoute(draft){
  const routePayload = {
    _employee_id: draft.empId,
    _work_date: draft.workISO,
    _off: !!draft.off,
    _start_local: draft.off ? null : draft.start,
    _end_local: draft.off ? null : draft.end,
    _store_id: draft.off ? null : draft.storeId,
    _note: draft.off ? 'Marked off from global schedule drawer' : 'Admin global schedule edit',
    _allow_clock_in_any_store: draft.off ? false : draft.anyIn,
    _allow_clock_out_any_store: draft.off ? false : draft.anyOut,
    _allowed_clock_in_store_ids: draft.off || draft.anyIn ? [] : draft.inStores,
    _allowed_clock_out_store_ids: draft.off || draft.anyOut ? [] : draft.outStores
  };
  const { error } = await supabaseClient.rpc('admin_set_override_with_route', routePayload);
  if (!error) return;
  if (!isMissingScheduleRpc(error, 'admin_set_override_with_route')) throw error;

  const { error: legacyError } = await supabaseClient.rpc('admin_set_override', {
    _employee_id: draft.empId,
    _work_date: draft.workISO,
    _off: !!draft.off,
    _start_local: draft.off ? null : draft.start,
    _end_local: draft.off ? null : draft.end,
    _store_id: draft.off ? null : draft.storeId,
    _note: draft.off ? 'Marked off from global schedule drawer' : 'Admin global schedule edit'
  });
  if (legacyError) throw legacyError;
  await patchGlobalDayException(draft.empId, draft.workISO, draft);
}

function syncGlobalRouteAnyState(panel){
  if (!panel) return;
  for (const field of ['in', 'out']){
    const anyBox = panel.querySelector(`[data-global-any-${field}]`);
    const disabled = !!anyBox?.checked;
    panel.querySelectorAll(`input[data-global-route-field="${field}"]`).forEach((input) => {
      input.disabled = disabled;
    });
    const group = panel.querySelector(`[data-global-route-group="${field}"]`);
    if (group) group.classList.toggle('is-disabled', disabled);
  }
}

function renderGlobalScheduleEditor(item, workISO){
  const schedule = item?._schedule_row || {};
  const empId = item?._employee_id || schedule?.employee_id || '';
  const primaryStoreId = item?._schedule_store_id || schedule?.store_id || item?.store_id || '';
  const startValue = globalScheduleTimeValue(schedule?.start_ts || item?.clock_in);
  const endValue = globalScheduleTimeValue(schedule?.end_ts || item?.clock_out);
  const source = normalizeGlobalScheduleSource(schedule?.source || item?._schedule_source || '');
  const anyIn = !!(item?._allow_clock_in_any_store ?? schedule?.allow_clock_in_any_store);
  const anyOut = !!(item?._allow_clock_out_any_store ?? schedule?.allow_clock_out_any_store);
  const inIds = globalScheduleRouteIds(item, 'in');
  const outIds = globalScheduleRouteIds(item, 'out');
  const sourceText = source === 'override'
    ? 'This date has a one-day schedule override.'
    : source === 'seller_sale'
      ? 'This visible slot comes from a seller sale booking.'
      : 'This visible slot comes from the repeating weekly schedule.';

  return `
    <div class="global-schedule-editor"
      data-global-schedule-editor
      data-employee-id="${escapeHtml(empId)}"
      data-work-date="${escapeHtml(workISO)}"
      data-schedule-source="${escapeHtml(source)}">
      <div class="global-schedule-editor-head">
        <div>
          <div class="global-schedule-kicker">Admin schedule controls</div>
          <div class="global-schedule-title">${escapeHtml(sourceText)}</div>
        </div>
        <div class="global-schedule-source">${escapeHtml(source || 'schedule')}</div>
      </div>

      <div class="global-schedule-form-grid">
        <label>
          <span>Start</span>
          <input type="time" data-global-start value="${escapeHtml(startValue)}">
        </label>
        <label>
          <span>End</span>
          <input type="time" data-global-end value="${escapeHtml(endValue)}">
        </label>
        <label>
          <span>Primary store</span>
          <select data-global-store>${storeOptionsHTML(primaryStoreId)}</select>
        </label>
        <label>
          <span>Apply change</span>
          <select data-global-scope>
            <option value="this">This date only</option>
            <option value="future">Weekly from this date forward</option>
          </select>
        </label>
      </div>

      <div class="global-route-grid">
        <section class="global-route-panel">
          <div class="global-route-head">
            <strong>Allowed clock-in stores</strong>
            <span>${escapeHtml(globalScheduleRouteLabel(inIds, anyIn))}</span>
          </div>
          <label class="global-route-any">
            <input type="checkbox" data-global-any-in ${anyIn ? 'checked' : ''}>
            <span>Any active store</span>
          </label>
          <div class="global-route-list ${anyIn ? 'is-disabled' : ''}" data-global-route-group="in">
            ${renderGlobalScheduleStoreChecklist('in', inIds, anyIn)}
          </div>
        </section>

        <section class="global-route-panel">
          <div class="global-route-head">
            <strong>Allowed clock-out stores</strong>
            <span>${escapeHtml(globalScheduleRouteLabel(outIds, anyOut))}</span>
          </div>
          <label class="global-route-any">
            <input type="checkbox" data-global-any-out ${anyOut ? 'checked' : ''}>
            <span>Any active store</span>
          </label>
          <div class="global-route-list ${anyOut ? 'is-disabled' : ''}" data-global-route-group="out">
            ${renderGlobalScheduleStoreChecklist('out', outIds, anyOut)}
          </div>
        </section>
      </div>

      <div class="global-schedule-actions">
        <button class="btn small primary-action" type="button" data-global-schedule-save>Save schedule</button>
        <button class="btn small ghost" type="button" data-global-schedule-off>Mark off this date</button>
      </div>

      <div class="global-schedule-error hidden" data-global-schedule-error></div>
    </div>
  `;
}

function globalScheduleDraftFromPanel(panel, markOff = false){
  const empId = panel?.dataset?.employeeId || '';
  const workISO = panel?.dataset?.workDate || '';
  const start = panel?.querySelector('[data-global-start]')?.value || '';
  const end = panel?.querySelector('[data-global-end]')?.value || '';
  const storeId = panel?.querySelector('[data-global-store]')?.value || '';
  const scope = panel?.querySelector('[data-global-scope]')?.value || 'this';
  const anyIn = !!panel?.querySelector('[data-global-any-in]')?.checked;
  const anyOut = !!panel?.querySelector('[data-global-any-out]')?.checked;
  const inStores = anyIn ? [] : getCheckedGlobalScheduleStoreIds(panel, 'in');
  const outStores = anyOut ? [] : getCheckedGlobalScheduleStoreIds(panel, 'out');
  return { empId, workISO, start, end, storeId, scope, anyIn, anyOut, inStores, outStores, off: markOff };
}

function validateGlobalScheduleDraft(draft){
  if (!draft.empId || !draft.workISO) return 'Missing worker or date.';
  if (draft.off) return '';
  if (!draft.start || !draft.end) return 'Start and end time are required.';
  if (draft.end <= draft.start) return 'End must be after start.';
  if (!draft.storeId) return 'Pick a primary store.';
  if (!draft.anyIn && !draft.inStores.length) return 'Pick at least one clock-in store, or choose any active store.';
  if (!draft.anyOut && !draft.outStores.length) return 'Pick at least one clock-out store, or choose any active store.';
  return '';
}

async function refreshGlobalDayDrawer(workISO, employeeId = null){
  let rows = Array.isArray(window.__gcCache?.rows) ? window.__gcCache.rows : null;
  if (!rows){
    const gridStart = startOfMonthGrid(gcMonthStart || getMonthStart(fromISO(workISO)));
    const gridEnd = addDays(gridStart, 41);
    rows = await fetchGlobalScheduleRange(gridStart, gridEnd);
  }
  const q = (qs('gcSearch')?.value || '').trim().toLowerCase();
  let dayRows = (rows || []).filter((r) => String(r.work_date || '').slice(0,10) === workISO);
  if (q) dayRows = dayRows.filter((r) => String(r.display_name || '').toLowerCase().includes(q));
  if (employeeId) dayRows = dayRows.filter((r) => String(r.employee_id || '') === String(employeeId));
  await openGlobalDayDrawer(workISO, dayRows);
}

async function saveGlobalScheduleEditor(panel, markOff = false){
  if (!panel) return;
  const draft = globalScheduleDraftFromPanel(panel, markOff);
  const validation = validateGlobalScheduleDraft(draft);
  if (validation) {
    setGlobalScheduleError(panel, validation);
    return;
  }

  const buttons = Array.from(panel.querySelectorAll('button'));
  buttons.forEach((button) => { button.disabled = true; });
  setGlobalScheduleError(panel, '');

  try{
    let successMessage = 'Schedule updated';

    if (draft.off){
      await saveGlobalOverrideWithRoute(draft);
      successMessage = 'Worker marked off for this date';
    } else if (draft.scope === 'future') {
      const weekday = fromISO(draft.workISO).getDay();
      const { error } = await supabaseClient.rpc('admin_set_weekday_slot_with_route', {
        _employee_id: draft.empId,
        _weekday: weekday,
        _start_local: draft.start,
        _end_local: draft.end,
        _effective_from: draft.workISO,
        _effective_to: null,
        _store_id: draft.storeId,
        _note: 'Admin global schedule edit',
        _allow_clock_in_any_store: draft.anyIn,
        _allow_clock_out_any_store: draft.anyOut,
        _allowed_clock_in_store_ids: draft.anyIn ? [] : draft.inStores,
        _allowed_clock_out_store_ids: draft.anyOut ? [] : draft.outStores
      });
      if (error) throw error;

      const { error: overrideDeleteError } = await supabaseClient
        .from('work_schedule_overrides')
        .delete()
        .eq('employee_id', draft.empId)
        .eq('work_date', draft.workISO);
      if (overrideDeleteError) throw overrideDeleteError;
      const { error: exceptionDeleteError } = await supabaseClient
        .from('timeclock_day_exceptions')
        .delete()
        .eq('employee_id', draft.empId)
        .eq('work_date', draft.workISO);
      if (exceptionDeleteError) throw exceptionDeleteError;
      successMessage = 'Repeating schedule updated from this date forward';
    } else {
      await saveGlobalOverrideWithRoute(draft);
      successMessage = 'Schedule updated for this date';
    }

    if (typeof loadGlobalCalendar === 'function') await loadGlobalCalendar();
    await refreshOverviewSummary().catch(console.warn);
    if (overviewApi?.loadLiveNow) await overviewApi.loadLiveNow().catch(console.warn);
    closeDrawer();
    showToast(successMessage, 'ok');
  } catch (err) {
    console.error(err);
    setGlobalScheduleError(panel, err?.message || 'Schedule update failed.');
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function openGlobalDayDrawer(workISO, scheduledRowsForDay){
  await ensureStoresCache().catch(console.warn);

  // Title/subtitle (don’t use monthLabel here)
  qs('drawerTitle').textContent = 'Global schedule';
  qs('drawerSubtitle').textContent = workISO;

  // Day window (used for overlap + KPI slicing)
  const dayStart = new Date(`${workISO}T00:00:00`);
  const dayEnd   = new Date(`${workISO}T23:59:59.999`);

  // Build a quick lookup of scheduled rows (by employee_id)
  const schedByEmp = new Map();
  for (const r of (scheduledRowsForDay || [])){
    schedByEmp.set(r.employee_id, r);
  }

  // For performance: only fetch month once per employee (few employees per day)
  const monthStartISO = (() => {
    const d = new Date(`${workISO}T00:00:00`);
    const ms = new Date(d.getFullYear(), d.getMonth(), 1);
    return ms.toISOString().slice(0,10);
  })();

  // Fetch actual shifts (Overview-style objects) for each scheduled employee
  const empIds = Array.from(schedByEmp.keys());
  const actualByEmp = new Map();

  await Promise.all(empIds.map(async (empId) => {
    try{
      const monthShifts = await fetchWorkerShifts(empId, monthStartISO); // existing Overview loader

      // Show a shift on this day if it overlaps the day window
      const sameDay = (monthShifts || []).filter(s => {
        const a = s.clock_in ? new Date(s.clock_in) : null;
        const b = s.clock_out ? new Date(s.clock_out) : null;

        // open shift: include if it started before day end
        if (a && !b) return a <= dayEnd;

        if (!a || !b) return false;

        // overlap test
        return (a <= dayEnd) && (b >= dayStart);
      });

      actualByEmp.set(empId, sameDay);
    } catch (e){
      console.warn('openGlobalDayDrawer fetchWorkerShifts failed', empId, e);
      actualByEmp.set(empId, []);
    }
  }));

  // Build a unified list to render
  const nowISO = new Date().toISOString().slice(0,10);
  const isFuture = workISO > nowISO;

  // helper: compute how many ms of a shift fall inside this day
  const daySliceMs = (clockInISO, clockOutISO) => {
    const a = clockInISO ? new Date(clockInISO) : null;
    const b = clockOutISO ? new Date(clockOutISO) : null;

    if (!a) return 0;

    // open shift: slice up to now (but not beyond dayEnd)
    const endMs = b ? b.getTime() : Math.min(Date.now(), dayEnd.getTime());

    const start = Math.max(a.getTime(), dayStart.getTime());
    const end   = Math.min(endMs, dayEnd.getTime());

    return Math.max(0, end - start);
  };

  const rendered = [];

  for (const [empId, sched] of schedByEmp.entries()){
    const displayName = sched.display_name || '—';
    const actualList = actualByEmp.get(empId) || [];

    if (actualList.length){
      for (const s of actualList){
        rendered.push({
          ...s,

          // ✅ for KPIs only (how much of this shift belongs to this clicked day)
          _day_ms: daySliceMs(s.clock_in, s.clock_out),

          _display_name: displayName,
          _employee_id: empId,
          _month_start: monthStartISO,
          _schedule_row: sched,
          _schedule_source: normalizeGlobalScheduleSource(sched.source),
          _schedule_store_id: sched.store_id || null,
          _allow_clock_in_any_store: !!sched.allow_clock_in_any_store,
          _allow_clock_out_any_store: !!sched.allow_clock_out_any_store,
          _allowed_clock_in_store_ids: globalScheduleIdList(sched.allowed_clock_in_store_ids),
          _allowed_clock_out_store_ids: globalScheduleIdList(sched.allowed_clock_out_store_ids)
        });
      }
    } else {
      // Placeholder “shift not done” card (still show it on both days via overlap logic above)
      const schedHoursMs = (() => {
        const a = new Date(sched.start_ts).getTime();
        const b = new Date(sched.end_ts).getTime();
        const ms = b - a;
        return Number.isFinite(ms) ? Math.max(0, ms) : 0;
      })();

      rendered.push({
        id: `sched:${empId}:${workISO}`, // ✅ unique fake id so audit-* ids aren't duplicated
        clock_in: sched.start_ts,
        clock_out: sched.end_ts,

        // keep full scheduled duration on the card (you said leave in/out as-is)
        duration_ms: schedHoursMs,

        // ✅ KPI slice for this day only
        _day_ms: daySliceMs(sched.start_ts, sched.end_ts),

        store_id: sched.store_id || null,
        photo_in_url: null,
        photo_out_url: null,
        anomalies: [],
        has_anomaly: false,
        approval_status: isFuture ? 'scheduled' : 'missed',
        approval_note: isFuture
          ? 'Shift has not happened yet.'
          : 'No timesheet entry found for this scheduled shift.',
        approved_at: null,
        breaks: [],
        break_count: 0,
        break_ms: 0,
        is_open: false,

        _display_name: displayName,
        _employee_id: empId,
        _month_start: monthStartISO,
        _schedule_row: sched,
        _schedule_source: normalizeGlobalScheduleSource(sched.source),
        _schedule_store_id: sched.store_id || null,
        _allow_clock_in_any_store: !!sched.allow_clock_in_any_store,
        _allow_clock_out_any_store: !!sched.allow_clock_out_any_store,
        _allowed_clock_in_store_ids: globalScheduleIdList(sched.allowed_clock_in_store_ids),
        _allowed_clock_out_store_ids: globalScheduleIdList(sched.allowed_clock_out_store_ids),
        _placeholder: true
      });
    }
  }

  // ✅ Summary KPIs (ONLY hours inside this clicked day)
  const totalHours = rendered.reduce((sum, s) => sum + ((s._day_ms || 0) / 3600000), 0);
  setDrawerMetric('dsShifts', 'dsShiftsLabel', 'Visible shifts', String(rendered.length));
  setDrawerMetric('dsHours', 'dsHoursLabel', 'Day hours', totalHours.toFixed(2));
  setDrawerMetric('dsAvg', 'dsAvgLabel', 'Avg / shift', (rendered.length ? (totalHours / rendered.length) : 0).toFixed(2));
  setDrawerMetric('dsOpen', 'dsOpenLabel', 'Missing', String(rendered.filter(s => s._placeholder && shiftApprovalState(s) === 'missed').length));
  const meta = qs('drawerAuditMeta');
  if (meta) meta.textContent = `${rendered.length} visible / ${workISO}`;

  // Render using your existing drawer host
  qs('drawerList').innerHTML = '';
  openDrawer();

  // Save a dedicated “global-day” drawer mode
  drawerContext = {
    employeeId: null,
    displayName: 'Global schedule',
    monthStart: monthStartISO
  };

  // Render normally (uses your existing card UI)
  renderDrawerList(rendered);

  // Prepend a worker name header above each card + attach context
  const cards = Array.from(qs('drawerList').querySelectorAll('.shift'));

  for (let i = 0; i < cards.length; i++){
    const card = cards[i];
    const item = rendered.find(r => String(r.id || '') === String(card.dataset.shiftId || ''));
    if (!item) continue;

    card.dataset.employeeId = item._employee_id || '';
    card.dataset.monthStart = item._month_start || '';
    card.dataset.displayName = item._display_name || '';
    card.dataset.placeholder = item._placeholder ? '1' : '0';

    const nameRow = document.createElement('div');
    nameRow.className = 'drawer-day-name';
    nameRow.style.margin = '10px 0 6px';
    nameRow.style.fontWeight = '900';
    nameRow.style.fontSize = '18px';
    nameRow.textContent = item._display_name || '—';

    card.parentNode.insertBefore(nameRow, card);

    if (item._placeholder){
      card.querySelector('.shift-actions')?.remove();

      const note = document.createElement('div');
      note.className = 'drawer-empty';
      note.style.marginTop = '8px';
      note.textContent = item.approval_note || 'Scheduled';
      card.appendChild(note);
    }

    card.insertAdjacentHTML('beforeend', renderGlobalScheduleEditor(item, workISO));
  }
}


function wireGlobalCalendar(){
  // toggle sections
  const emBtn = qs('modeEmp'), glBtn = qs('modeGlobal');
  const empSec = qs('schedEmpSection'), glbSec = qs('schedGlobalSection');
  emBtn?.addEventListener('click', () => {
    emBtn.classList.add('active'); glBtn.classList.remove('active');
    empSec.classList.remove('hidden'); glbSec.classList.add('hidden');
  });
  glBtn?.addEventListener('click', async () => {
    glBtn.classList.add('active'); emBtn.classList.remove('active');
    glbSec.classList.remove('hidden'); empSec.classList.add('hidden');
    if (!gcMonthStart) gcMonthStart = getMonthStart(new Date());
    await loadGlobalCalendar();
  });

  // controls
  qs('gcPrev')?.addEventListener('click', async () => { gcMonthStart = prevMonth(gcMonthStart); await loadGlobalCalendar(); });
  qs('gcNext')?.addEventListener('click', async () => { gcMonthStart = nextMonth(gcMonthStart); await loadGlobalCalendar(); });
  qs('gcToday')?.addEventListener('click', async () => { gcMonthStart = getMonthStart(new Date()); await loadGlobalCalendar(); });
  qs('gcMonth')?.addEventListener('change', async () => {
    const v = qs('gcMonth').value; // "YYYY-MM"
    if (!v) return;
    const [y,m] = v.split('-').map(Number);
    gcMonthStart = new Date(y, m-1, 1);
    await loadGlobalCalendar();
  });
  qs('gcSearch')?.addEventListener('input', async () => { await loadGlobalCalendar(); });

qs('globalCalGrid')?.addEventListener('click', async (e) => {
  const slot = e.target.closest('.cal-slot');      // click on a worker row
  const dayCell = e.target.closest('.cal-day');    // click anywhere in day
  if (!dayCell) return;

  const workISO = dayCell.dataset.workDate;
  if (!workISO) return;

  const clickedEmpId = slot?.dataset?.employeeId || null;

  try{
    // ✅ Use the exact same rows that were rendered (prevents mobile/desktop divergence)
    const cache = window.__gcCache;
    let rows = Array.isArray(cache?.rows) ? cache.rows : null;

    // Fallback only if cache is missing
    if (!rows){
      const gridStart = startOfMonthGrid(gcMonthStart);
      const gridEnd = addDays(gridStart, 41);
      rows = await fetchGlobalScheduleRange(gridStart, gridEnd);
    }

    // Respect the current search filter (same as renderGlobalCalendar)
    const q = (qs('gcSearch')?.value || '').trim().toLowerCase();

    let dayRows = (rows || []).filter(r => String(r.work_date || '').slice(0,10) === workISO);

    if (q){
      dayRows = dayRows.filter(r => (String(r.display_name || '').toLowerCase().includes(q)));
    }

    // If they tapped a specific worker slot, open only that worker for the day
    if (clickedEmpId){
      dayRows = dayRows.filter(r => String(r.employee_id || '') === String(clickedEmpId));
    }

    await openGlobalDayDrawer(workISO, dayRows);
  } catch (err){
    console.error(err);
    qs('drawerTitle').textContent = 'Global schedule';
    qs('drawerSubtitle').textContent = workISO;
    qs('drawerList').innerHTML = `<div class="drawer-empty">Error loading date.</div>`;
    openDrawer();
  }
});

}

// =========================================================
// Expose Users helpers for non-module scripts (admin-users.js)
// =========================================================
window.loadUsers = loadUsers;
window.saveUserRow = saveUserRow;
window.resendInvite = resendInvite;
window.showToast = showToast;


function wireUsersTab(){
  // tab click: activate + lazy init
  qs('tabUsers')?.addEventListener('click', async () => {
    activateTab('users');

    if (_usersInitialized) return;
    _usersInitialized = true;
  // NEW: initialize cards renderer (admin-users.js)
  // (safe: does nothing if admin-users.js not loaded)
  if (typeof window.initUsersCardsTab === 'function') {
    await window.initUsersCardsTab();
  }



    // modal controls
    wireInviteRoleCards();
    qs('userAddBtn')?.addEventListener('click', openUserModal);
    qs('userCloseBtn')?.addEventListener('click', closeUserModal);
    qs('userCancelBtn')?.addEventListener('click', closeUserModal);
    qs('userModalBackdrop')?.addEventListener('click', closeUserModal);

    // invite
    qs('userInviteBtn')?.addEventListener('click', () => {
      inviteUser().catch(err => {
        console.error(err);
        setUserError(err?.message || 'Invite failed');
      });
    });

    // filters
    qs('userSearchInput')?.addEventListener('input', debounce(() => {
      applyUsersFilterAndRender();
    }, 150));

    qs('userShowInactive')?.addEventListener('change', () => {
      applyUsersFilterAndRender();
    });

    // initial load
    loadUsers().catch(err => {
      console.error(err);
      const cards = qs('usersCards');
      if (cards) cards.innerHTML = `<div class="muted">Failed to load users.</div>`;

    });
  });
}

let overviewApi = null;

let storesApi = null;

function setupStores() {
  storesApi = initStores({
    qs,
    show,
    showToast,

    // give the module access to the current supabase client
    getSupabase: () => supabaseClient,

    // shared utils it needs
    activateTab,
    toISODate,
    storeOptionsHTML,

    // IMPORTANT: your admin.js calls are inconsistent (sometimes (linkEl, storeId), sometimes (storeId, linkEl)).
    // We'll pass the same function after we make it tolerant in Step 3B.
    applyDirectionsLinkFromStoreId,
  });
}

// =========================================================
// Stores bridge (admin.js -> admin-stores.js module)
// - keeps legacy calls working (drawer, schedule, etc.)
// =========================================================

function storeNameById(storeId) {
  // Prefer module cache (best)
  try {
    if (storesApi?.storeNameById) return storesApi.storeNameById(storeId);
  } catch {}

  // Fallback: schedule store cache (Map)
  if (!storeId) return "";
  const s = (typeof storesById?.get === "function") ? storesById.get(storeId) : null;
  return s?.name || "";
}

function storeDirectionsHref(storeId) {
  try {
    if (storesApi?.storeDirectionsHref) return storesApi.storeDirectionsHref(storeId);
  } catch {}

  // Fallback: build from storesById
  if (!storeId) return null;
  const s = (typeof storesById?.get === "function") ? storesById.get(storeId) : null;
  if (!s || s.lat == null || s.lng == null) return null;

  const q = `${Number(s.lat)},${Number(s.lng)}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

// Optional back-compat (some older code may still call this name)
async function ensureStoreNameCache() {
  if (storesApi?.ensureStoreNameCache) return storesApi.ensureStoreNameCache();
  if (typeof ensureStoresCache === "function") return ensureStoresCache();
}



function setupOverview() {
  overviewApi = initOverview({
    qs,
    debounce,
    fmtHours,


        // ✅ add these two
    fmtDurationHM,
    fetchLiveNow,

    monthLabel,
    monthInputToStart,
    fetchMonthlySummary,
    fetchMonthlyPendingReviewCounts,
    weeklyHours: initWeeklyHours({
      client: supabaseClient, getActiveEmployees, storeNameById,
      correctShift: openShiftCorrection,
      manageShift: openShiftAdminModal,
    }),

    // This is the bridge into your existing drawer system:
    correctLiveTime: openShiftCorrection,
    deleteLiveShift: openLiveShiftDeletion,
    openWorkerDrawer: ({ employeeId, monthStart, displayName }) => {
      // Reuse the exact drawer open flow you already have
      drawerContext = { employeeId, monthStart, displayName };
      renderDrawerHeader(displayName, monthStart);
      resetDrawerMetrics();

      qs("dsShifts").textContent = qs("dsHours").textContent = qs("dsAvg").textContent = "…";
      qs("drawerList").innerHTML = `<div class="drawer-empty">Loading shifts…</div>`;
      openDrawer();

      fetchWorkerShifts(employeeId, monthStart)
        .then((shifts) => {
          renderDrawerSummary(shifts);
          renderDrawerList(shifts);
        })
        .catch((err) => {
          console.error(err);
          qs("drawerList").innerHTML = `<div class="drawer-empty">Error loading shifts.</div>`;
      });
    },
  });
  window.overviewApi = overviewApi;
}

//* ============== Boot ============== */
let adminBootStarted = false;

function clearAdminBootWatchdog() {
  if (window.__adminBootWatchdog) {
    clearTimeout(window.__adminBootWatchdog);
    window.__adminBootWatchdog = null;
  }
}

function withAdminTimeout(promise, timeoutMs, message) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

function showAdminBootError(err) {
  clearAdminBootWatchdog();
  console.error("Admin boot failed:", err);
  const denied = qs("guardDenied");
  const title = denied?.querySelector("h2");
  const copy = denied?.querySelector("p");
  if (title) title.textContent = "Admin page error";
  if (copy) copy.textContent = err?.message || "The admin page could not finish loading. Please refresh and try again.";
  show(qs("guardLoading"), false);
  show(denied, true);
  show(qs("adminApp"), false);
}

async function bootAdmin() {
  if (adminBootStarted) return;
  adminBootStarted = true;

  try {
  supabaseClient = window.supabase;
  if (!supabaseClient?.auth) throw new Error("Supabase client not initialized.");

  // =========================
// Global bridge for non-module scripts (admin-schedule.js)
// =========================
window.supabaseClient = supabaseClient;

// expose shared helpers schedule relies on
window.getActiveEmployees = getActiveEmployees;

window.toISODate = toISODate;
window.fromISO = fromISO;
window.addDays = addDays;
window.weekLabel = weekLabel;
window.yyyymm = yyyymm;
window.getMonthStart = getMonthStart;
window.nextMonth = nextMonth;
window.prevMonth = prevMonth;
window.startOfMonthGrid = startOfMonthGrid;
window.fmtHM = fmtHM;
window.fmtTimeHM = fmtTimeHM;
window.DOW = DOW;

// store helpers (use your existing bridge funcs)
window.ensureStoresCache = ensureStoresCache;
window.storeOptionsHTML = storeOptionsHTML;
window.storeNameById = storeNameById;
window.storeDirectionsHref = storeDirectionsHref;
window.applyDirectionsLinkFromStoreId = applyDirectionsLinkFromStoreId;

// toast if schedule uses it anywhere later
window.showToast = window.showToast || showToast;


  // Guard UI
  show(qs("guardLoading"), true);
  show(qs("guardDenied"), false);
  show(qs("adminApp"), false);

  const ok = await withAdminTimeout(
    ensureAdmin(),
    12000,
    "Timed out checking admin permissions. Please check your connection and refresh."
  );

  show(qs("guardLoading"), false);
  show(qs("guardDenied"), !ok);
  show(qs("adminApp"), ok);
  clearAdminBootWatchdog();

  if (!ok) return;

setupStores();

// ✅ Preload store names for Overview drawer + anywhere
try { await storesApi.ensureStoreNameCache(); }
catch(e){ console.warn("ensureStoreNameCache failed:", e); }

  // Header + tabs
  wireHeaderActions();
  wireTabs();
  activateTab("overview");
  try { await window.bootAdminPayroll?.(); }
  catch (e) { console.warn("Payroll failed to initialize; continuing admin boot:", e); }

  // Prefill month for Overview
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthInput = qs("monthInput");
  if (monthInput) monthInput.value = ym;

  // ✅ Overview (desktop table + mobile cards)
  setupOverview();
  wireDrawer();
  wireEditModal();
  try { await overviewApi.bootOverview(); }
  catch (e) { console.warn("Overview failed to load; continuing admin boot:", e); }



  // The rest of the dashboard
  bootRealtime();
  wireScheduleTab();
 storesApi.bootStores();


  wireUsersTab();
  wireUsersPanel();
  wireGlobalCalendar();
  if (!gcMonthStart) gcMonthStart = getMonthStart(new Date());
  } catch (err) {
    showAdminBootError(err);
  }
}

function scheduleAdminBoot() {
  waitForSupabaseReady(12000)
    .then(() => bootAdmin())
    .catch(showAdminBootError);
}

document.addEventListener("supabase-ready", scheduleAdminBoot);
document.addEventListener("supabase-init-error", (event) => {
  showAdminBootError(new Error(event?.detail?.message || "Supabase failed to initialize."));
});


// Kickoff if init already ran
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", scheduleAdminBoot);
} else {
  scheduleAdminBoot();
}
