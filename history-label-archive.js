(function () {
  "use strict";
  function start({client, admin, esc, tracking, refresh}) {
    const bin = document.getElementById("history-deleted-labels");
    if (!bin) return;
    const clock = new Intl.DateTimeFormat(undefined,{year:"numeric",month:"short",day:"numeric",
      hour:"numeric",minute:"2-digit",timeZoneName:"short"});
    const formatTime = value => clock.format(new Date(value));
    bin.hidden = !admin;
    const dialog = document.createElement("dialog");
    dialog.className = "history-archive-dialog";
    dialog.setAttribute("aria-labelledby", "history-archive-title");
    dialog.innerHTML = `<header><h2 id="history-archive-title"></h2>
      <button type="button" class="secondary-btn" data-close>Close</button></header>
      <p role="status"></p><section></section>`;
    document.body.append(dialog);
    const title = dialog.querySelector("h2"), panel = dialog.querySelector("section");
    const close = dialog.querySelector("[data-close]"), status = dialog.querySelector('[role="status"]');
    let busy = false, requestId = 0;
    const message = (text = "", error = false) => {
      status.textContent = text;
      status.classList.toggle("is-error", error);
    };
    const open = text => {
      title.textContent = text;
      panel.replaceChildren();
      message("Loading labels…");
      dialog.showModal();
    };
    const lock = flag => {
      busy = flag;
      close.disabled = flag;
      panel.inert = flag;
    };
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", event => {if (busy) event.preventDefault();});
    dialog.addEventListener("keydown", event => event.stopPropagation());
    dialog.addEventListener("close", () => {requestId++; panel.replaceChildren();});
    async function reload() {
      try {await refresh();}
      catch {message("Saved. Refresh Order History to see the latest labels.", true);}
    }
    async function remove(button) {
      const id = ++requestId;
      open("Delete shipping label?");
      try {
        const numbers = button.dataset.deleteHistoryOrders.split(",").filter(Boolean);
        const {data: orders, error} = await client.from("ebay_orders")
          .select("id,order_number,label_storage_bucket,label_file_path,label_metadata,label_uploaded_at")
          .in("order_number", numbers);
        if (error) throw error;
        if (!orders?.length || orders.length !== numbers.length) throw Error("Orders changed. Refresh Order History.");
        const {data: events, error: eventError} = await client.from("ebay_order_label_events")
          .select("id,order_ids,action,label_file_path,label_metadata")
          .eq("label_storage_bucket","ebay-labels").overlaps("order_ids",orders.map(o => o.id))
          .in("action",["attached","replaced","extra_label","restored_proof"]);
        if (eventError) throw eventError;
        if (id !== requestId) return;
        const extra = button.dataset.deleteHistoryExtra;
        const paths = extra ? [button.dataset.deleteHistoryPath] : [...new Set(orders
          .filter(o => o.label_storage_bucket === "ebay-labels" && o.label_file_path).map(o => o.label_file_path))];
        const options = paths.map(path => {
          const same = events.filter(e => e.label_file_path === path);
          const links = orders.flatMap(o => {
            const primary = o.label_file_path === path && o.label_storage_bucket === "ebay-labels";
            const scoped = same.filter(e => e.order_ids.includes(o.id));
            if (extra ? !scoped.some(e => e.id === extra && ["extra_label","restored_proof"].includes(e.action)) : !primary) return [];
            return [{number:o.order_number,order_id:o.id,is_primary:primary,
              uploaded_at:primary ? o.label_uploaded_at : null,event_ids:scoped.map(e => e.id)}];
          });
          const meta = (extra ? same.find(e => e.id === extra) : orders.find(o => o.label_file_path === path))?.label_metadata || {};
          return {path, links, name:meta.fileName || path.split("/").pop(), code:tracking(meta)};
        });
        const initial = paths.indexOf(button.dataset.deleteHistoryPath);
        if (initial < 0 || !options[initial].links.length) throw Error("The label has changed. Refresh Order History.");
        message();
        const choose = index => {
          const {name,code,path,links} = options[index], shared = links.length > 1;
          panel.innerHTML = `${options.length > 1 ? `<label>Choose label<select data-path>
            ${options.map((o,i)=>`<option value="${i}" ${i===index?"selected":""}>${esc(o.name)} · ${esc(o.code)}</option>`).join("")}
            </select></label>` : ""}
            <div class="history-archive-file"><strong>${esc(name)}</strong><span>${esc(code || "No tracking recorded")}</span></div>
            <fieldset><legend>${shared ? "Select the orders to remove it from" : "Remove from order"}</legend>
              ${shared ? '<label><input type="checkbox" data-all> Select all listed orders</label>' : ""}
              ${links.map((l,i)=>`<label>${shared ? `<input type="checkbox" data-order value="${i}">` : ""}${esc(l.number)}</label>`).join("")}
            </fieldset>
            <p>Invsto will keep the PDF in Deleted labels and record your name and the time. An admin can restore it.</p>
            <p>This won’t void postage, change an eBay shipment or undo a completed packing scan.</p>
            <footer><button type="button" class="secondary-btn" data-cancel>Cancel</button>
            <button type="button" class="secondary-btn" data-delete>Delete label</button></footer>`;
          panel.querySelector("[data-path]")?.addEventListener("change", e => choose(Number(e.target.value)));
          const choices = [...panel.querySelectorAll("[data-order]")], all = panel.querySelector("[data-all]");
          const confirm = panel.querySelector("[data-delete]");
          const selected = () => shared ? choices.filter(c=>c.checked).map(c=>links[Number(c.value)]) : links;
          function update() {
            const n = selected().length;
            if (all) {
              all.checked = n === choices.length;
              all.indeterminate = n > 0 && !all.checked;
              confirm.textContent = n ? `Delete from ${n} order${n===1?"":"s"}` : "Delete label";
            }
            confirm.disabled = !n;
          }
          all?.addEventListener("change", () => choices.forEach(c => {c.checked = all.checked;}));
          panel.querySelector("fieldset").addEventListener("change", update);
          panel.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
          update();
          confirm.addEventListener("click", async () => {
            const targets = selected().map(({number,...link})=>link);
            if (busy || !targets.length) return;
            lock(true); message("Moving label to Deleted labels…");
            try {
              const {data,error} = await client.rpc("delete_history_shipping_label",{_path:path,_targets:targets});
              if (error) throw error;
              if (data?.removed !== targets.length) throw Error("Could not verify deletion. Refresh Order History.");
              panel.replaceChildren();
              message("Label moved to Deleted labels. An admin can restore it.");
              await reload();
            } catch (e) {message(e.message || "Unable to delete the label. Refresh Order History.",true);}
            finally {lock(false);close.focus();}
          });
        };
        choose(initial);
      } catch (e) {if (requestId === id) message(e.message || "Unable to load the label.",true);}
    }
    document.addEventListener("click", event => {
      const button = event.target.closest("[data-delete-history-orders]");
      if (button && !dialog.open) void remove(button);
    });

    if (!admin) return;
    bin.addEventListener("click", () => {
      open("Deleted labels");
      panel.innerHTML = `<label>Show<select data-view><option value="deleted">Deleted labels</option>
        <option value="restored">Restoration history</option></select></label>
        <form><input type="search" aria-label="Search deleted labels"
          placeholder="Order, tracking, file or employee"><button type="submit" class="secondary-btn">Search</button></form>
        <div class="history-archive-list"></div>`;
      const input = panel.querySelector("input"), list = panel.querySelector(".history-archive-list");
      let query = "";
      async function load(offset, notice = "") {
        const id = ++requestId;
        message(notice || "Loading labels…");
        list.replaceChildren();
        try {
          const restored = panel.querySelector("[data-view]").value === "restored";
          const {data,error} = await client.rpc("deleted_shipping_labels",{_search:query,_offset:offset,_restored:restored});
          if (error) throw error;
          if (requestId !== id) return;
          if (!data.length && offset) return load(offset-25,notice);
          message(notice);
          const rows = data.slice(0,25);
          list.innerHTML = rows.length ? rows.map((r,i)=>`
            <article>
              <strong>Order ${esc(r.order_number)} · ${r.was_primary?"Main":"Extra"} label</strong>
              <span>${esc(r.file_name || r.file_path.split("/").pop())}</span>
              <span>${esc(r.tracking || "No tracking recorded")}</span>
              <small>Deleted by ${esc(r.deleted_by_name)} on ${esc(formatTime(r.deleted_at))} · ${r.origin==="history"?"Order History":"Pending Orders"}</small>
              ${restored ? `<small>Restored by ${esc(r.restored_by_name)} on ${esc(formatTime(r.restored_at))}</small>` : ""}
              <footer><button class="secondary-btn" type="button" data-preview="${i}">Open PDF</button>
                ${restored ? "" : `<button class="secondary-btn" type="button" data-restore="${i}">Restore label</button>`}</footer>
            </article>`).join("") : `<p>${query ? "No matching labels." : restored ? "No restored labels." : "No deleted labels."}</p>`;
          if (offset || data.length>25) list.insertAdjacentHTML("beforeend",`<footer>
            ${offset ? '<button class="secondary-btn" data-prev>Previous</button>' : ""}
            ${data.length>25 ? '<button class="secondary-btn" data-next>Next</button>' : ""}</footer>`);
          list.querySelector("[data-prev]")?.addEventListener("click",()=>load(offset-25));
          list.querySelector("[data-next]")?.addEventListener("click",()=>load(offset+25));
          list.querySelectorAll("[data-preview]").forEach(button=>button.addEventListener("click",async()=>{
            const tab=window.open("about:blank","_blank");
            if (!tab) return message("Allow pop-ups to open the PDF.",true);
            tab.opener=null;
            try {
              const {data,error}=await client.storage.from("ebay-labels").createSignedUrl(rows[Number(button.dataset.preview)].file_path,300);
              if (error || !data?.signedUrl) throw error || Error("PDF unavailable.");
              tab.location.replace(data.signedUrl);
            } catch(e) {tab.close();message(e.message || "Unable to open the PDF.",true);}
          }));
          list.querySelectorAll("[data-restore]").forEach(button=>button.addEventListener("click",async()=>{
            const row = rows[Number(button.dataset.restore)];
            if (busy || !window.confirm(`Restore this label to order ${row.order_number}? Any current label will stay in place. No tracking will be sent to eBay.`)) return;
            lock(true); message("Restoring label…");
            try {
              const {data,error}=await client.rpc("restore_history_shipping_label",{_id:row.id});
              if (error) throw error;
              const text={attached:"Main label restored",extra_label:"Restored as an extra label",
                restored_proof:"Restored as historical proof only",existing:"Already attached"};
              await load(offset,`${text[data] || "Label restored"} for ${row.order_number}.`);
              await reload();
            } catch(e){message(e.message || "Unable to restore the label.",true);}
            finally {lock(false);}
          }));
          dialog.scrollTop=0;
        } catch(e) {if (id===requestId) message(e.message || "Could not load Deleted labels.",true);}
      }
      panel.querySelector("[data-view]").addEventListener("change",()=>{query=input.value.trim();void load(0);});
      panel.querySelector("form").addEventListener("submit",event=>{
        event.preventDefault();query=input.value.trim();void load(0);
      });
      void load(0);
    });
  }
  window.OGHistoryLabelArchive = {start};
})();
