// Unpaid commitments and their private review records stay outside fulfillment.
window.PendingPayments = (() => {
  const el = id => document.getElementById(id);
  const esc = value => escapeHtml(String(value ?? ""));
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone:"America/New_York", month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit", second:"2-digit"
  });
  const dateText = value => value ? clock.format(new Date(value)) + " ET" : "";
  const amount = order => Number.isFinite(order.total) && /^[A-Z]{3}$/.test(order.currency)
    ? new Intl.NumberFormat("en-US", {style:"currency", currency:order.currency}).format(order.total) : "";
  const extensions = {"image/png":"png","image/jpeg":"jpg","image/webp":"webp","video/mp4":"mp4","video/quicktime":"mov","video/webm":"webm"};
  const receipt = r => itemReplay(r, r.entries.map(e => normalizeVideoReceiptUrlForLine(e.receipt_url,r)).find(Boolean));

  function controls(r) {
    if (!r) return "";
    const notes = r.entries.filter(e => e.note);
    const receipts = r.entries.length - notes.length;
    const video = receipt(r);
    return `<div class="payment-actions" data-ref="${esc(r.ref)}">
        <button type="button" class="secondary-btn" data-action="notes">Notes (${notes.length})</button>
        <button type="button" class="secondary-btn" data-action="open">${video.byTime ? "Try video replay ↗" : "Video receipt"}</button>
        <button type="button" class="secondary-btn" data-action="receipts">${receipts ? `Receipts (${receipts})` : "Upload receipt"}</button>
        <button type="button" class="secondary-btn" data-action="tag" aria-pressed="${r.tagged}">${r.tagged ? "✓ In PDF" : "Include in PDF"}</button>
      </div>
      ${replayHint(video)}
      ${notes.length ? `<div class="payment-last-note">${esc(notes.at(-1).note)}</div>` : ""}`;
  }

  function card(order, reviews) {
    const url = "https://www.ebay.com/mesh/ord/details?orderid=" + encodeURIComponent(order.number);
    const items = order.items.map(item => `<li>
      <span class="payment-qty">${esc(item.quantity)} ×</span>
      <div><strong>${esc(item.title)}</strong>
        ${item.soldAt && item.soldAt !== order.soldAt ? `<small>Item sold ${dateText(item.soldAt)}</small>` : ""}
        <small>${[item.itemNumber && "Item " + item.itemNumber, item.sku && "SKU " + item.sku].filter(Boolean).map(esc).join(" · ")}</small>
        ${controls(reviews.get(item.ref))}
      </div>
    </li>`).join("");
    const disputes = renderOpenDisputes(order.items.map(item => ({
      item_title:item.title,item_number:item.itemNumber,order:{order_number:order.number,raw_payload:reviews.get(item.ref)}
    })));
    return `<article class="payment-order">
      ${disputes}
      <div class="payment-buyer"><strong>${esc(order.buyer || "eBay buyer")}</strong>
        <time datetime="${esc(order.soldAt)}">Sold ${dateText(order.soldAt)}</time>
        <small>Order ${esc(order.number)}</small>
        ${order.paidAt ? `<time class="payment-paid">Paid ${dateText(order.paidAt)}</time>` : ""}
      </div>
      <ul>${items}</ul>
      <div class="payment-value"><strong>${esc(amount(order))}</strong>
        <span>${esc(order.status)}</span>
      </div>
      <a class="secondary-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">View on eBay ↗</a>
    </article>`;
  }

  function init(client) {
    const tab = el("payment-tab"), pack = el("shipment-tab"), panel = el("payment-view");
    if (!panel || tab.dataset.ready) return;
    tab.dataset.ready = "true";
    const search = el("payment-search"), sort = el("payment-sort"), refresh = el("payment-refresh");
    const status = el("payment-status"), count = el("payment-count"), list = el("payment-orders");
    const date = el("payment-date"), night = el("payment-night"), all = el("payment-clear");
    const tagged = el("payment-tagged"), download = el("payment-export"), action = el("payment-action-status");
    const editor = el("payment-editor"), note = el("payment-note"), file = el("payment-file");
    const history = el("payment-history"), feedback = el("payment-feedback");
    const bucket = () => client.storage.from("order-evidence-photos");
    let orders = null, timer = null, version = 0, reviews = new Map(), report = [];
    let showTagged = false, overnight = false, saving = false, exporting = false, editing = "";
    const drafts = new Map();

    function taggedOrders() {
      const active = new Map(orders.flatMap(o => o.items.map(i => [i.ref, o])));
      const groups = new Map();
      for (const r of reviews.values()) {
        if (!r.tagged) continue;
        const original = active.get(r.ref);
        const number = r.paid_order || r.unpaid_order;
        const status = r.paid_order ? "Paid" : original?.status || "No longer listed · verify on eBay";
        const key = r.unpaid_order + "/" + number;
        if (!groups.has(key)) groups.set(key, {number, buyer:r.buyer, soldAt:r.sold_at, paidAt:r.paid_at,
          total:r.amount, currency:r.currency, status, items:[]});
        groups.get(key).items.push({ref:r.ref, itemNumber:r.item_number, title:r.title, sku:r.sku, quantity:r.quantity, soldAt:r.sold_at});
      }
      return [...groups.values()];
    }

    function render() {
      const day = readQueueDate("payment-date");
      const range = overnight ? getOvernightSaleWindow(day) : null;
      night.setAttribute("aria-pressed", String(overnight));
      night.querySelector("span").textContent = day ? "Overnight" : "Since last night";
      el("payment-date-label").textContent = overnight ? "Ending date · ET" : "Sale date · ET";
      all.setAttribute("aria-pressed", String(!day && !overnight));
      date.classList.toggle("is-active", Boolean(day));
      el("payment-range").textContent = range ? "Sold · " + range.label : day ? "Sold · " + day + " ET" : "";
      tagged.setAttribute("aria-pressed", String(showTagged));
      const selected = orders ? taggedOrders() : [];
      const selectedCount = selected.reduce((sum,o) => sum + o.items.length, 0);
      tagged.textContent = `Tagged for PDF (${selectedCount})`;
      const query = search.value.trim().toLowerCase().split(/\s+/);
      const filter = order => {
        if ((day || range) && !matchesQueueDate(order.soldAt, day, range)) return false;
        const text = [order.buyer,order.number,...order.items.flatMap(i => [i.title,i.itemNumber,i.sku,i.ref])].join(" ").toLowerCase();
        return query.every(word => text.includes(word));
      };
      const matches = (showTagged ? selected : orders || []).filter(filter);
      if (sort.value === "newest") matches.reverse();
      else if (sort.value.startsWith("price_")) {
        matches.sort((a,b) => compareQueuePrices(a.total,b.total,sort.value));
      }
      report = showTagged ? matches : selected;
      download.disabled = exporting || !report.length;
      el("payment-scope").textContent = showTagged ? "Showing tagged items, including paid orders. PDF uses these results."
        : selectedCount ? "PDF includes all tagged items. Select Tagged for PDF to filter the report." : "";
      if (!orders) {
        count.textContent = "";
        list.replaceChildren();
        updateDisputeJump(el("payment-dispute-jump"),list);
        return;
      }
      const qty = matches.reduce((n, order) => order.items.reduce((sum, i) => sum + i.quantity, n), 0);
      count.textContent = `${matches.length} ${matches.length === 1 ? "order" : "orders"} · ${qty} ${qty === 1 ? "item" : "items"}`;
      list.innerHTML = matches.length ? matches.map(o => card(o,reviews)).join("") :
        `<p class="empty-state">${showTagged ? "No tagged items match these filters." : orders.length ? "No unpaid orders match these filters." : "No eBay orders are awaiting payment."}</p>`;
      updateDisputeJump(el("payment-dispute-jump"),list);
    }

    async function readReviews(rows) {
      const refs = rows.flatMap(o => o.items.map(i => i.ref).filter(Boolean));
      const {data,error} = await client.rpc("payment_reviews", {_refs:refs});
      if (error || !Array.isArray(data)) throw Error("Could not load notes and receipts. Refresh to try again.");
      await loadReceiptShows(client,data,true);
      return new Map(data.map(r => [r.ref,r]));
    }

    async function load() {
      if (panel.hidden || refresh.disabled || document.hidden || editor.open || saving || exporting) return;
      const run = ++version;
      refresh.disabled = true;
      status.classList.remove("is-error");
      status.textContent = "Checking eBay…";
      try {
        const {data, error} = await client.functions.invoke("ebay-pending-payment", {body:{}});
        if (run !== version) return;
        if (error || !Array.isArray(data?.orders) || !Number.isFinite(Date.parse(data.checkedAt))) throw Error();
        const rows = data.orders.map(o => ({...o,status:o.processing ? "Processing" : "Awaiting payment"}));
        let records = new Map(), warning = "";
        try { records = await readReviews(rows); }
        catch (err) { warning = err.message; }
        if (run !== version) return;
        reviews = records;
        orders = rows;
        render();
        status.classList.toggle("is-error", Boolean(warning));
        status.textContent = warning || `Last 90 days · Checked ${dateText(data.checkedAt)}`;
      } catch {
        if (run !== version) return;
        orders = null;
        reviews.clear();
        render();
        status.classList.add("is-error");
        status.textContent = "Could not verify payments with eBay. Refresh to try again.";
      } finally {
        if (run === version) refresh.disabled = false;
      }
    }

    function renderHistory(r) {
      history.replaceChildren();
      for (const entry of r.entries) {
        const block = document.createElement("div");
        block.innerHTML = `<small>${esc(entry.email)} · ${dateText(entry.created_at)}</small>`;
        if (entry.note) {
          const body = document.createElement("p");
          body.textContent = entry.note;
          block.append(body);
        }
        if (entry.media_path) {
          const link = document.createElement("a");
          link.textContent = "Loading receipt…";
          block.append(link);
          bucket().createSignedUrl(entry.media_path, 3600).then(({data,error}) => {
            if (error || !data?.signedUrl) throw Error();
            if (!link.isConnected) return;
            const video = entry.mime.startsWith("video/");
            const media = document.createElement(video ? "video" : "img");
            if (video) { media.controls = true; media.preload = "metadata"; }
            else media.alt = "Video receipt for " + r.title;
            media.src = data.signedUrl;
            link.before(media);
            link.textContent = "Open full receipt ↗";
            link.href = data.signedUrl;
            link.rel = "noopener noreferrer";
            link.target = "_blank";
          }).catch(() => {link.textContent = "Receipt unavailable. Reopen to retry.";});
        }
        history.append(block);
      }
      if (!r.entries.length) history.textContent = "No notes or receipts yet.";
      history.scrollTop = history.scrollHeight;
    }

    function edit(r, upload) {
      editing = r.ref;
      note.value = drafts.get(editing) || "";
      feedback.textContent = "";
      el("payment-editor-item").textContent = `${r.title} · ${r.buyer} · ${r.paid_order || r.unpaid_order}`;
      el("payment-form").hidden = Boolean(r.paid_order);
      editor.showModal();
      renderHistory(r);
      if (r.paid_order) feedback.textContent = "Paid. Add new notes in Awaiting shipment.";
      else if (upload) file.click();
      else note.focus();
    }

    async function save(r, {blob, message, tag, url}) {
      if (!r || saving) throw Error("Wait for the current save to finish.");
      const output = editor.open ? feedback : action;
      const params = {_ref:r.ref};
      const run = ++version;
      saving = true;
      refresh.disabled = true;
      for (const id of ["payment-close","payment-save","payment-upload"]) el(id).disabled = true;
      output.textContent = blob ? "Uploading receipt…" : "Saving…";
      try {
        if (tag !== undefined) params._tagged = tag;
        else {
          params._id = crypto.randomUUID();
          if (message) params._note = message;
          if (blob) {
            const ext = extensions[blob.type];
            if (!ext || !blob.size || blob.size > 500*1024*1024) throw Error("Choose a supported image or video up to 500 MB.");
            const path = `payment-reviews/${r.ref}/${state.user.id}/${params._id}.${ext}`;
            const {error} = await bucket().upload(path,blob,{contentType:blob.type,upsert:false});
            if (error) throw Error("Receipt upload failed. Please retry.");
            params._media_path = path;
            const replay = receipt(r);
            params._receipt_url = url || (!replay.byTime && replay.url) || null;
          }
        }
        const {error} = await client.rpc("save_payment_review",params);
        if (error) throw Error(error.message || "Could not save. Please retry.");
        if (message) { drafts.delete(r.ref); note.value = ""; }
        if (run !== version) return;
        output.textContent = blob ? "Receipt saved." : message ? "Note saved." : tag ? "Added to PDF." : "Removed from PDF.";
        try {
          const next = await readReviews(orders);
          if (run !== version) return;
          reviews = next;
          render();
          if (editor.open && reviews.has(editing)) renderHistory(reviews.get(editing));
        } catch { output.textContent = "Saved. Refresh to see the latest changes."; }
      } catch (err) {
        output.textContent = err.message;
        throw err;
      } finally {
        saving = false;
        if (run === version) refresh.disabled = false;
        for (const id of ["payment-close","payment-save","payment-upload"]) el(id).disabled = false;
      }
    }

    list.addEventListener("click", event => {
      const button = event.target.closest("[data-action]");
      if (!button || saving) return;
      const r = reviews.get(button.closest("[data-ref]").dataset.ref);
      if (!r) return;
      switch (button.dataset.action) {
        case "tag": save(r,{tag:!r.tagged}).catch(() => {}); break;
        case "notes": edit(r,false); break;
        case "receipts": edit(r,!r.entries.some(e => e.media_path)); break;
        case "open":
          window.OGVideoReceipts.open(event, {orderNumber:r.paid_order || r.unpaid_order, itemNumber:r.item_number,
            itemTitle:r.title, transactionId:r.ref.split("-")[1], ...receipt(r),
            onUploadScreenshot:r.paid_order ? null : () => edit(r,true)});
      }
    });
    editor.addEventListener("cancel", e => { if (saving) e.preventDefault(); });
    el("payment-close").onclick = () => editor.close();
    note.oninput = () => drafts.set(editing,note.value);
    el("payment-form").onsubmit = event => {
      event.preventDefault();
      if (!note.value.trim()) {feedback.textContent = "Enter a note first."; return;}
      save(reviews.get(editing),{message:note.value.trim()}).catch(() => {});
    };
    const upload = blob => save(reviews.get(editing),{blob}).catch(() => {});
    el("payment-upload").onclick = () => file.click();
    file.onchange = () => { if (file.files[0]) upload(file.files[0]); file.value = ""; };
    editor.addEventListener("paste", event => {
      const image = Array.from(event.clipboardData?.files || []).find(f => f.type.startsWith("image/"));
      if (!image) return;
      event.preventDefault();
      event.stopPropagation();
      upload(image);
    });

    window.PendingPayments.capture = async payload => {
      const meta = payload.metadata || {};
      if (panel.hidden) {
        if (/^\d{6,20}-\d{1,20}$/.test(meta.orderNumber)) throw Error("Open Pending payment and retry the capture.");
        return null;
      }
      const started = performance.now();
      const item = String(meta.itemNumber || meta.selectedItemId || "");
      const matches = [...reviews.values()].filter(r => !r.paid_order && r.item_number === item
        && (!meta.selectedItemId || String(meta.selectedItemId) === item)
        && (!meta.orderNumber || r.unpaid_order === meta.orderNumber)
        && (!meta.transactionId || r.ref === item + "-" + meta.transactionId)
        && orders?.some(o => o.items.some(i => i.ref === r.ref)));
      if (matches.length !== 1) throw Error("Cannot verify the unpaid item. Upload the screenshot directly on the correct item.");
      const r = matches[0];
      const url = window.OGVideoReceipts?.normalizeUrl?.(meta.videoReceiptUrl,{itemNumber:item});
      await save(r,{blob:getVideoReceiptScreenshotBlob(payload.screenshot),url});
      return {itemNumber:item,orderNumber:r.unpaid_order,saveDurationMs:performance.now()-started};
    };

    download.onclick = async () => {
      if (!report.length || exporting || saving) return;
      exporting = download.disabled = true;
      action.textContent = "Preparing PDF…";
      try {
        const rows = report.map(o => ({...o,price:amount(o),items:o.items.map(i=>reviews.get(i.ref))}));
        await window.downloadPaymentReport(rows,bucket(),dateText);
        action.textContent = "PDF ready.";
      } catch (err) { action.textContent = err.message || "PDF failed. Please retry."; }
      finally { exporting = false; download.disabled = !report.length; }
    };
    tagged.onclick = () => { showTagged = !showTagged; render(); };
    night.onclick = () => { overnight = !overnight; render(); };
    date.addEventListener(date.type === "text" ? "input" : "change", () => { if (!date.value) overnight=false; render(); });
    all.onclick = () => { date.value = ""; overnight = false; render(); };

    function select(show) {
      if (show === !panel.hidden) return;
      document.body.classList.toggle("reviewing-payment", show);
      panel.hidden = !show;
      for (const button of [pack, tab]) {
        const selected = button === (show ? tab : pack);
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
      if (show) {
        load();
        timer = window.setInterval(load, 180000);
      } else {
        ++version;
        window.clearInterval(timer);
        refresh.disabled = false;
        search.value = count.textContent = status.textContent = "";
        orders = null;
        reviews.clear();
        action.textContent = "";
        showTagged = false;
        render();
      }
    }
    tab.addEventListener("click", () => select(true));
    pack.addEventListener("click", () => select(false));
    tab.parentElement.addEventListener("keydown", event => {
      if (!["ArrowRight","ArrowLeft","Home","End"].includes(event.key)) return;
      event.preventDefault();
      const show = event.key === "Home" ? false : event.key === "End" ? true : panel.hidden;
      select(show);
      (show ? tab : pack).focus();
    });
    search.addEventListener("input", render);
    sort.addEventListener("change", render);
    refresh.addEventListener("click", load);
    document.addEventListener("visibilitychange", load);
  }
  return {init};
})();
