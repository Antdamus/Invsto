(function () {
  "use strict";
  function create(config) {
    const $ = id => document.getElementById(id), esc = config.escapeHtml;
    let scope = [], pending = [], busy = false, batch = null, stopModalWatch = null, focusBack;
    const watchers = new Set();
    const carriers = {
      FedEx: /^(?:\d{12}|\d{15}|\d{20}|\d{22})$/, UPS: /^1Z[A-Z0-9]{16}$/,
      USPS: /^(?:9\d{19,21}|[A-Z]{2}\d{9}US)$/, DHL: /^\d{10}$/,
    };
    function suggestedCarrier(entry) {
      const codes = numbers(entry);
      if (codes.length !== 1) return "";
      const [code] = codes, hints = new Set((entry.result?.pages || []).map(page => page.carrier).filter(Boolean));
      const [hint] = hints;
      if (hints.size) return hints.size === 1 && carriers[hint]?.test(code) ? hint : "";
      return carriers.UPS.test(code) ? "UPS" : carriers.USPS.test(code) ? "USPS" : "";
    }
    function orderOptions(lines = scope) {
      return [...new Map(lines.filter(l => l?.order_id).map(line => [line.order_id,
        {id: line.order_id, number: (line.order || line.ebay_orders || {}).order_number || line.order_id,
          buyer: (line.order || line.ebay_orders || {}).buyer_username || "Buyer"}])).values()];
    }
    function status(message = "", error = false) {
      $("order-label-upload-status").textContent = message;
      $("order-label-upload-status").classList.toggle("is-error", error);
    }
    async function read(lines) {
      const ids = orderOptions(lines).map(order => order.id);
      if (!ids.length) return [];
      const client = config.getClient();
      const {data: orders, error} = await client.from("ebay_orders")
        .select("id,order_number,buyer_username,label_status,label_storage_bucket,label_file_path,label_uploaded_at,label_metadata")
        .in("id", ids);
      if (error) throw error;
      const events = [];
      for (let offset = 0; ; offset += 500) {
        const {data, error: eventError} = await client.from("ebay_order_label_events")
          .select("id,action,order_ids,order_numbers,label_storage_bucket,label_file_path,label_metadata,signed_by_email,created_at,source")
          .overlaps("order_ids", ids).in("action", ["attached", "replaced", "extra_label"])
          .order("created_at", {ascending: true}).order("id", {ascending: true}).range(offset, offset + 499);
        if (eventError) throw eventError;
        events.push(...(data || []));
        if ((data || []).length < 500) break;
      }
      const jobs = new Map();
      const manual = events.filter(e => e.source === "manual-label-upload").map(e => e.id);
      for (let i = 0; i < manual.length; i += 100) {
        const ids = manual.slice(i, i + 100);
        const {data, error} = await client.from("ebay_label_tracking_jobs")
          .select("event_id,state,detail,carrier").in("event_id", ids);
        if (error) ids.forEach(id => jobs.set(id, {state: "unavailable"}));
        else for (const job of data || []) jobs.set(job.event_id, job);
      }
      const labels = new Map();
      function add(label) {
        if (!label.path) return;
        const key = `${label.bucket}:${label.path}`, old = labels.get(key);
        labels.set(key, old ? {...old, ...label,
          targets: old.targets,
          jobs: [...(old.jobs || []), ...(label.jobs || [])],
          orderNumbers: [...new Set([...old.orderNumbers, ...label.orderNumbers])].sort(),
        } : {...label, targets: []});
      }
      for (const event of events) {
        const job = jobs.get(event.id);
        add({bucket: event.label_storage_bucket || "ebay-labels", path: event.label_file_path,
          jobs: job ? [{...job, number: event.order_numbers[0]}] : [],
          metadata: event.label_metadata || {}, orderNumbers: (orders || []).filter(o => event.order_ids.includes(o.id)).map(o => o.order_number),
          createdAt: event.created_at, author: event.signed_by_email});
      }
      // The order may contain newer tracking metadata than its original audit event.
      for (const order of orders || []) add({bucket: order.label_storage_bucket || "ebay-labels",
        path: order.label_file_path, metadata: order.label_metadata || {}, orderNumbers: [order.order_number],
        createdAt: order.label_uploaded_at});
      // A shared PDF is one card, but it may have different audit events
      // and a different primary/extra role on each visible order.
      for (const label of labels.values()) {
        const source = events.filter(e => e.label_file_path === label.path && e.label_storage_bucket === label.bucket);
        for (const o of orders || []) {
          const primary = o.label_file_path === label.path && (o.label_storage_bucket || "ebay-labels") === label.bucket;
          const eventIds = source.filter(e => e.order_ids.includes(o.id)).map(e => e.id);
          if (!primary && !eventIds.length) continue;
          label.targets.push({number: o.order_number, order_id: o.id, event_ids: eventIds,
            is_primary: primary, uploaded_at: primary ? o.label_uploaded_at || null : null});
        }
      }
      config.onOrdersLoaded?.(orders || []);
      return [...labels.values()];
    }
    function trackingStatus(jobs = []) {
      if (!jobs.length) return "";
      const confirmed = jobs.filter(j => j.state === "sent" || j.state === "existing").length;
      const waiting = jobs.filter(j => j.state === "queued").length;
      const messages = [`${confirmed} of ${jobs.length} confirmed`];
      if (waiting) messages.push(`${waiting} pending`);
      if (jobs.some(j => j.state === "unavailable")) messages.push("Status unavailable");
      const present = jobs.filter(j => j.state === "existing").length;
      if (present) messages.push(`${present} already on eBay`);
      return `<div class="order-label-sync-status" role="status">
        <strong>eBay tracking${jobs[0].carrier ? " · " + esc(jobs[0].carrier) : ""}</strong>
        <span>${messages.join(" · ")}</span>
        ${jobs.filter(j => j.state === "review").map(j => `
          <div class="order-label-review">
            <span>${esc(j.number)} · ${esc(j.detail || "Review this order on eBay.")}</span>
            <button type="button" class="secondary-btn" data-ebay-retry="${esc(j.event_id)}">Retry eBay update</button>
          </div>`).join("")}
      </div>`;
    }
    function confirmRemoval(container, label) {
      const dialog = document.createElement("dialog");
      dialog.className = "order-label-remove-dialog";
      dialog.setAttribute("aria-labelledby", "remove-shipping-label-title");
      const shared = label.targets.length > 1;
      const tracking = config.trackingDisplay(label.metadata);
      dialog.innerHTML = `
        <h2 id="remove-shipping-label-title">Remove shipping label?</h2>
        <div class="label-remove-file"><strong>${esc(label.metadata.fileName || "Shipping label")}</strong>
          ${tracking ? `<span>${esc(tracking)}</span>` : ""}</div>
        <fieldset><legend>${shared ? "Choose orders to remove it from" : "Remove from this order"}</legend>
          ${shared ? '<label><input type="checkbox" data-remove-all /> Select all listed orders</label>' : ""}
          ${label.targets.map((target,i) => `<label>
            ${shared ? `<input type="checkbox" data-remove-order value="${i}" />` : ""}
            ${esc(target.number)}${target.is_primary ? " · Main label" : ""}</label>`).join("")}
        </fieldset>
        <p>Other labels stay attached. If you remove the main label, the next saved label takes its place.</p>
        <p>Removing a label in Invsto won’t void postage or undo tracking already sent to eBay. A submission in progress may still finish.</p>
        <div role="alert"></div>
        <div class="label-remove-actions">
          <button type="button" class="secondary-btn" data-cancel-removal autofocus>Cancel</button>
          <button type="button" class="secondary-btn" data-confirm-removal>Remove label</button>
        </div>`;
      const choices = [...dialog.querySelectorAll("[data-remove-order]")];
      const all = dialog.querySelector("[data-remove-all]"), submit = dialog.querySelector("[data-confirm-removal]");
      const cancel = dialog.querySelector("[data-cancel-removal]");
      const selected = () => shared ? choices.filter(c => c.checked).map(c => label.targets[Number(c.value)]) : label.targets;
      let saving = false;
      function update() {
        if (!shared) return;
        const n = selected().length;
        all.checked = n === choices.length;
        all.indeterminate = n > 0 && !all.checked;
        submit.disabled = n === 0;
        submit.textContent = n ? `Remove from ${n} order${n === 1 ? "" : "s"}` : "Remove label";
      }
      all?.addEventListener("change", () => choices.forEach(c => {c.checked = all.checked;}));
      dialog.addEventListener("change", update);
      dialog.addEventListener("keydown", e => e.stopPropagation());
      dialog.addEventListener("cancel", e => {if (saving) e.preventDefault();});
      dialog.addEventListener("close", () => dialog.remove());
      cancel.addEventListener("click", () => dialog.close());
      submit.addEventListener("click", async () => {
        const targets = selected().map(({number, ...target}) => target);
        if (saving || !targets.length) return;
        saving = true; submit.disabled = cancel.disabled = true;
        dialog.querySelector("fieldset").disabled = true;
        submit.textContent = "Removing…";
        const alert = dialog.querySelector('[role="alert"]');
        alert.textContent = "";
        try {
          const {data, error} = await config.getClient().rpc("remove_pending_shipping_label",
            {_path: label.path, _targets: targets});
          if (error) throw error;
          if (data?.removed !== targets.length) throw Error("Could not confirm removal. Refresh the saved labels.");
          dialog.close();
          const message = `Label removed from ${targets.length} order${targets.length === 1 ? "" : "s"}.`;
          if (container === $("order-label-saved")) status(message);
          else {
            const notice = document.createElement("p");
            notice.setAttribute("role", "status"); notice.textContent = message;
            container.before(notice); setTimeout(() => notice.remove(), 6000);
          }
        } catch (error) {
          alert.textContent = error.message || "Could not remove the label. Refresh and try again.";
          cancel.disabled = false;
          submit.hidden = true;
          cancel.textContent = "Close";
          cancel.focus();
        } finally {
          saving = false;
          watchers.forEach(refresh => refresh());
        }
      });
      update();
      document.body.append(dialog);
      dialog.showModal();
    }
    function renderSaved(container, labels) {
      if (!container) return;
      const signature = JSON.stringify(labels);
      if (container.dataset.labels === signature) return;
      container.dataset.labels = signature;
      container.innerHTML = labels.length ? labels.map((label, index) => `
        <article class="order-saved-label">
          <div><strong>${esc(label.metadata.fileName || `Shipping label ${index + 1}`)}</strong>
          <span>${esc(config.trackingDisplay(label.metadata) || "No tracking number saved")}</span>
          <small>Order ${esc(label.orderNumbers.join(", "))}${label.author ? ` · ${esc(label.author)}` : ""}</small>
          ${trackingStatus(label.jobs)}</div>
          <div class="completion-photo-actions">
            <button type="button" class="secondary-btn" data-open-saved-label="${index}">Open PDF</button>
            <button type="button" class="secondary-btn" data-print-saved-label="${index}">Print shipping label</button>
            ${label.bucket === "ebay-labels" && label.targets.length ? `<button type="button" class="secondary-btn" data-remove-saved-label="${index}">Remove label</button>` : ""}
          </div>
        </article>`).join("") : '<p class="completion-photo-help">No shipping labels saved for these orders yet.</p>';
      container.querySelectorAll("[data-remove-saved-label]").forEach(button => button.addEventListener("click", () => {
        confirmRemoval(container, labels[Number(button.dataset.removeSavedLabel)]);
      }));
      container.querySelectorAll("[data-ebay-retry]").forEach(button => button.addEventListener("click", async () => {
        if (!window.confirm("Recheck this order and send the saved tracking if missing? eBay may mark it shipped and notify the buyer.")) return;
        button.disabled = true;
        try {
          const {error} = await config.getClient().rpc("retry_ebay_label_tracking", {_event_id: button.dataset.ebayRetry});
          if (error) throw error;
          watchers.forEach(refresh => refresh());
        } catch (error) {config.reportError(error.message || "Could not retry eBay tracking.");}
        finally {button.disabled = false;}
      }));
      container.querySelectorAll("[data-open-saved-label]").forEach(button => button.addEventListener("click", async () => {
        const label = labels[Number(button.dataset.openSavedLabel)];
        const tab = window.open("about:blank", "_blank");
        if (tab) tab.opener = null;
        try {
          const {data, error} = await config.getClient().storage.from(label.bucket).createSignedUrl(label.path, 300);
          if (error || !data?.signedUrl) throw error || Error("Could not open PDF.");
          if (tab) tab.location.replace(data.signedUrl);
          else throw Error("Allow pop-ups to open this PDF.");
        } catch (error) {tab?.close(); config.reportError(error.message || "Could not open PDF.");}
      }));
      container.querySelectorAll("[data-print-saved-label]").forEach(button => button.addEventListener("click", () => {
        const label = labels[Number(button.dataset.printSavedLabel)];
        window.shippingLabelPrint.run(button, {bucket: label.bucket, path: label.path,
          title: label.metadata.fileName || "Shipping label"});
      }));
    }
    function subscribe(readValue, onValue, onError, pollMs) {
      let active = true, loading = false, rerun = false;
      async function refresh() {
        if (!active) return;
        if (loading) {rerun = true; return;}
        loading = true;
        try {
          const value = await readValue();
          if (active) onValue(value);
        } catch (error) {if (active) onError?.(error);}
        finally {loading = false; if (rerun && active) {rerun = false; refresh();}}
      }
      const timer = setInterval(() => {if (!document.hidden) refresh();}, pollMs);
      const visible = () => {if (!document.hidden) refresh();};
      document.addEventListener("visibilitychange", visible);
      watchers.add(refresh); refresh();
      return () => {active = false; clearInterval(timer); watchers.delete(refresh); document.removeEventListener("visibilitychange", visible);};
    }
    function watch(lines, container, statusEl) {
      if (container) {container.dataset.labels = ""; container.textContent = "Loading shipping labels…";}
      return subscribe(() => read(lines), labels => {
        renderSaved(container, labels); if (statusEl) statusEl.textContent = "";
      }, error => {
        if (statusEl) statusEl.textContent = `Could not refresh labels: ${error.message || "Try again."}`;
      }, config.pollMs || 5000);
    }
    function watchOrderStatus(lines) {
      const ids = orderOptions(lines).map(order => order.id).sort();
      // Only fetch the saved path for queue badges, without PDFs or label audit history.
      return subscribe(async () => {
        const orders = [];
        for (let offset = 0; offset < ids.length; offset += 200) {
          const {data, error} = await config.getClient().from("ebay_orders")
            .select("id,label_file_path").in("id", ids.slice(offset, offset + 200));
          if (error) throw error;
          orders.push(...(data || []));
        }
        return orders;
      }, orders => config.onOrdersLoaded?.(orders), null, config.pollMs || 15000);
    }
    function numbers(entry) {
      return [...new Set(entry.tracking.split(/[,;\n]+/).map(window.shippingLabelReader.clean).filter(Boolean))];
    }
    function updateSaveButton() {
      const send = pending.some(p => p.send);
      $("save-order-labels").textContent = busy ? "Saving labels…" : batch ? "Retry save" :
        send ? "Save labels & send tracking to eBay" : "Save labels to orders";
    }
    function renderPending() {
      $("order-label-pending").innerHTML = pending.map(entry => `
        <article class="order-label-upload-card" data-label-entry="${entry.id}">
          <div class="order-label-upload-head"><strong>${esc(entry.file.name)}</strong>
            <button type="button" class="secondary-btn" data-remove-label="${entry.id}" ${busy || batch ? "disabled" : ""}>Remove</button></div>
          ${entry.result?.previewUrl ? `<img class="order-label-preview" src="${esc(entry.result.previewUrl)}" alt="First page of ${esc(entry.file.name)}" />` : ""}
          <a href="${esc(entry.url)}" target="_blank" rel="noopener" class="secondary-btn">Preview label</a>
          <p data-label-progress="${entry.id}" class="completion-photo-help">${esc(entry.progress)}</p>
          ${entry.error ? `<p class="is-error">${esc(entry.error)}</p>` : ""}
          <label>Tracking / barcode numbers
            <input id="label-tracking-${entry.id}" data-label-tracking="${entry.id}" data-camera-scan
              aria-label="Tracking or barcode numbers for ${esc(entry.file.name)}" value="${esc(entry.tracking)}"
              placeholder="Scan or type; separate multiple numbers with commas" ${busy || batch || !entry.result ? "disabled" : ""} />
          </label>
          <fieldset ${busy || batch ? "disabled" : ""}><legend>This label covers</legend>
            ${orderOptions().map(order => `<label class="order-label-order-choice"><input type="checkbox" data-label-order="${entry.id}" value="${esc(order.id)}" ${entry.orders.has(order.id) ? "checked" : ""} /> ${esc(order.buyer)} · ${esc(order.number)}</label>`).join("")}
          </fieldset>
          ${entry.ebay && entry.result ? `<div class="order-label-ebay">
            <label class="order-label-order-choice"><input type="checkbox" data-label-send="${entry.id}" ${entry.send ? "checked" : ""} ${busy || batch ? "disabled" : ""}/>
              Send tracking to eBay on save</label>
            <div data-ebay-options ${entry.send ? "" : "hidden"}>
              <label>Shipping carrier
                <select data-label-carrier="${entry.id}" ${busy || batch ? "disabled" : ""}>
                  <option value="">Choose carrier</option>
                  ${Object.keys(carriers).map(c => `<option value="${c}" ${entry.carrier === c ? "selected" : ""}>${c === "DHL" ? "DHL Express" : c}</option>`).join("")}
                </select>
              </label>
              <p>Check the carrier, tracking number and orders above. eBay can mark the selected items shipped and notify the buyer.</p>
            </div>
          </div>` : ""}
        </article>`).join("");
      $("order-label-pending").querySelectorAll("[data-remove-label]").forEach(button => button.addEventListener("click", () => {
        const entry = pending.find(p => p.id === button.dataset.removeLabel);
        entry.abort.abort(); URL.revokeObjectURL(entry.url);
        pending = pending.filter(p => p !== entry); renderPending();
      }));
      $("order-label-pending").querySelectorAll("[data-label-tracking]").forEach(input => {
        const change = () => {
          const entry = pending.find(p => p.id === input.dataset.labelTracking);
          entry.tracking = input.value;
          if (!entry.carrierEdited && entry.ebay && entry.result) {
            entry.carrier = suggestedCarrier(entry);
            $("order-label-pending").querySelector(`[data-label-carrier="${entry.id}"]`).value = entry.carrier;
          }
        };
        input.addEventListener("input", change);
        input.addEventListener("change", change);
        input.addEventListener("keydown", event => {if (event.key === "Enter") {event.preventDefault(); event.stopPropagation();}});
      });
      $("order-label-pending").querySelectorAll("[data-label-order]").forEach(input => input.addEventListener("change", () => {
        const entry = pending.find(p => p.id === input.dataset.labelOrder);
        if (input.checked) entry.orders.add(input.value); else entry.orders.delete(input.value);
      }));
      $("order-label-pending").querySelectorAll("[data-label-send]").forEach(input => input.addEventListener("change", () => {
        pending.find(p => p.id === input.dataset.labelSend).send = input.checked;
        input.closest(".order-label-ebay").querySelector("[data-ebay-options]").hidden = !input.checked;
        updateSaveButton();
      }));
      $("order-label-pending").querySelectorAll("[data-label-carrier]").forEach(input => input.addEventListener("change", () => {
        const entry = pending.find(p => p.id === input.dataset.labelCarrier);
        entry.carrier = input.value; entry.carrierEdited = true;
      }));
      $("save-order-labels").disabled = busy || !pending.length || pending.some(p => !p.result || p.error);
      updateSaveButton();
      $("order-label-files").disabled = busy || Boolean(batch);
      if ($("order-label-camera")) $("order-label-camera").disabled = busy || Boolean(batch);
      $("clear-order-label-selection").disabled = busy || !pending.length;
      $("close-order-labels").disabled = busy;
      $("done-order-labels").disabled = busy;
    }
    async function choose(event) {
      const files = Array.from(event.target.files || []); event.target.value = "";
      if (busy || batch) return;
      if (files.length + pending.length > 20) return status("Choose up to 20 label PDFs or photos at a time.", true);
      status("");
      const added = [];
      const ebay = orderOptions().every(o => /^\d{2}-\d{5}-\d{5}$/.test(o.number));
      for (const file of files) {
        const entry = {id: crypto.randomUUID(), file, url: URL.createObjectURL(file), abort: new AbortController(),
          ebay, send: ebay, carrier: "",
          originalFileName: file.name, originalMimeType: file.type,
          inputSource: event.target.id === "order-label-camera" ? "camera" : "file",
          orders: new Set(orderOptions().map(o => o.id)), tracking: "", progress: "Waiting to read label…", result: null};
        pending.push(entry); added.push(entry);
      }
      renderPending();
      for (const entry of added) {
        try {
          const onProgress = message => {entry.progress = message; const el = document.querySelector(`[data-label-progress="${entry.id}"]`); if (el) el.textContent = message;};
          const prepared = await window.shippingLabelReader.prepareFile(entry.file, {signal: entry.abort.signal, onProgress});
          if (entry.abort.signal.aborted) continue;
          if (prepared !== entry.file) {
            entry.isPhoto = true; entry.file = prepared;
            URL.revokeObjectURL(entry.url); entry.url = URL.createObjectURL(prepared);
          }
          entry.result = await window.shippingLabelReader.read(entry.file, {signal: entry.abort.signal,
            onProgress});
          if (entry.abort.signal.aborted) continue;
          entry.tracking = entry.result.trackingNumbers.join(", ");
          entry.carrier = suggestedCarrier(entry);
          entry.progress = `${entry.isPhoto ? "Photo ready. Check that the entire label and barcode are clear in the preview. " : `${entry.result.pageCount} page(s). `}${entry.tracking ? "Check the detected numbers below." : "No tracking number was read automatically. Scan or enter it below."}${entry.result.allThermal ? "" : " For Letter/A4 pages, use Open PDF and your document printer."}`;
        } catch (error) {if (!entry.abort.signal.aborted) entry.error = error.message || "Could not read this label.";}
        if (!entry.abort.signal.aborted) renderPending();
      }
    }
    function clear() {
      if (busy) return;
      pending.forEach(entry => {entry.abort.abort(); URL.revokeObjectURL(entry.url);});
      pending = []; batch = null; renderPending();
    }
    async function save() {
      if (busy || !pending.length || pending.some(p => !p.result || p.error)) return;
      if (!batch) {
        const linked = new Set();
        for (const entry of pending) {
          const codes = numbers(entry);
          if (!entry.orders.size || !codes.length || codes.some(code => !/^[A-Z0-9]{6,80}$/.test(code))) {
            status(`Check ${entry.file.name}: select its orders and enter tracking/barcode numbers (6–80 letters or digits each).`, true);
            return;
          }
          if (!entry.send) continue;
          if (codes.length !== 1 || !carriers[entry.carrier]?.test(codes[0])) {
            status(`${entry.file.name} needs one matching tracking number and carrier for eBay. Check both or turn off eBay sending to save the label only.`, true);
            return;
          }
          if ([...entry.orders].some(id => linked.has(id))) {
            status("Choose one label per order for eBay. Uncheck overlapping orders or turn off eBay sending for the extra labels.", true);
            return;
          }
          entry.orders.forEach(id => linked.add(id));
          const buyers = new Set(orderOptions().filter(o => entry.orders.has(o.id)).map(o => o.buyer.trim().toLowerCase()));
          if (buyers.size > 1) return status("Only orders from the same buyer can share tracking on eBay.", true);
        }
      }
      busy = true; renderPending(); status("Uploading and attaching shipping labels…");
      try {
        if (!batch) {
          const labels = [];
          for (const entry of pending) {
            if (!entry.path) {
              const path = `manual-labels/${new Date().toISOString().slice(0,10)}/${crypto.randomUUID()}.pdf`;
              const {error} = await config.getClient().storage.from("ebay-labels").upload(path, entry.file,
                {contentType: "application/pdf", upsert: false});
              if (error) throw error;
              entry.path = path;
            }
            const tracking = numbers(entry);
            const approvedBarcodes = entry.result.barcodeValues.filter(code =>
              tracking.includes(code) || tracking.includes(window.shippingLabelReader.trackingFromBarcode(code)));
            const lineIds = [...new Set(scope.filter(l => entry.orders.has(l.order_id)).map(l => l.id))].sort();
            labels.push({path: entry.path, order_ids: [...entry.orders].sort(),
              ...(entry.send ? {ebay_line_ids: lineIds} : {}), metadata: {
              ...(entry.carrier && tracking.length === 1 && carriers[entry.carrier].test(tracking[0]) ? {carrier: entry.carrier} : {}),
              fileName: entry.file.name, mimeType: "application/pdf", size: entry.file.size,
              originalFileName: entry.originalFileName, originalMimeType: entry.originalMimeType,
              labelInputType: entry.isPhoto ? "photo" : "pdf", labelInputSource: entry.inputSource,
              pageCount: entry.result.pageCount, allThermal: entry.result.allThermal,
              trackingNumber: tracking[0], trackingNumbers: tracking,
              shippingBarcodeNumber: tracking[0], shippingBarcodeNumbers: [...new Set([...tracking, ...approvedBarcodes])],
              barcodeValues: entry.result.barcodeValues, pdfDetectedPages: entry.result.pages,
              lookupKeys: [...new Set([...tracking, ...approvedBarcodes])],
              trackingSource: entry.isPhoto ? "photo-read-and-user-reviewed" : "pdf-read-and-user-reviewed",
            }});
          }
          batch = {id: crypto.randomUUID(), labels};
        }
        const {error} = await config.getClient().rpc("attach_manual_shipping_labels", {_request_id: batch.id, _labels: batch.labels});
        if (error) throw error;
        const sending = batch.labels.filter(label => label.ebay_line_ids).reduce((n, label) => n + label.order_ids.length, 0);
        busy = false; clear();
        status(sending ? `Labels saved. eBay tracking requested for ${sending} order${sending === 1 ? "" : "s"}. See the results below.` :
          "Labels saved in Invsto only. No tracking sent to eBay.");
      } catch (error) {status(`${error.message || "Could not save labels."} Your selection is still here; retry saving.`, true);}
      finally {busy = false; renderPending(); watchers.forEach(refresh => refresh());}
    }
    function open(lines, picker = "") {
      if (busy || pending.length) {config.onOpen(); status("Save or clear the selected labels before switching orders.", true); return;}
      if (!orderOptions(lines).length) return;
      scope = lines; focusBack = document.activeElement;
      $("order-label-context").textContent = orderOptions().map(order => `${order.buyer} · ${order.number}`).join(" / ");
      status(""); renderPending(); config.onOpen(); stopModalWatch?.();
      stopModalWatch = watch(scope, $("order-label-saved"), $("order-label-refresh-status"));
      $("done-order-labels").focus();
      if (picker) $(picker === "camera" ? "order-label-camera" : "order-label-files")?.click();
    }
    function close() {
      if (busy || pending.length) {status("Save or clear the selected labels before closing.", true); return false;}
      stopModalWatch?.(); stopModalWatch = null; config.onClose();
      if (focusBack?.isConnected) focusBack.focus(); return true;
    }
    $("order-label-files").addEventListener("change", choose);
    $("order-label-camera")?.addEventListener("change", choose);
    $("save-order-labels").addEventListener("click", save);
    $("clear-order-label-selection").addEventListener("click", clear);
    $("close-order-labels").addEventListener("click", close);
    $("done-order-labels").addEventListener("click", close);
    $("refresh-order-labels").addEventListener("click", () => watchers.forEach(refresh => refresh()));
    $("order-shipping-labels-modal").addEventListener("click", event => {if (event.target.id === "order-shipping-labels-modal") close();});
    window.addEventListener("beforeunload", event => {if (busy || pending.length) {event.preventDefault(); event.returnValue = "";}});
    return {open, close, watch, watchOrderStatus, refresh: () => watchers.forEach(refresh => refresh()),
      get hasPending() {return busy || pending.length > 0;}};
  }
  window.OGOrderShippingLabels = {create};
})();
