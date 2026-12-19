// Read-only eBay commitments. Never put these rows in the fulfillment state.
window.PendingPayments = (() => {
  const el = id => document.getElementById(id);
  const esc = value => escapeHtml(String(value ?? ""));
  const soldDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
  });
  const amount = order => Number.isFinite(order.total) && /^[A-Z]{3}$/.test(order.currency)
    ? new Intl.NumberFormat("en-US", {style:"currency", currency:order.currency}).format(order.total) : "";

  function card(order) {
    const url = "https://www.ebay.com/mesh/ord/details?orderid=" + encodeURIComponent(order.number);
    const items = order.items.map(item => `<li>
      <span class="payment-qty">${esc(item.quantity)} ×</span>
      <div><strong>${esc(item.title)}</strong>
        <small>${[item.itemNumber && "Item " + item.itemNumber, item.sku && "SKU " + item.sku].filter(Boolean).map(esc).join(" · ")}</small>
      </div>
    </li>`).join("");
    return `<article class="payment-order">
      <div class="payment-buyer"><strong>${esc(order.buyer || "eBay buyer")}</strong>
        <time datetime="${esc(order.soldAt)}">${soldDate.format(new Date(order.soldAt))} ET</time>
        <small>Order ${esc(order.number)}</small>
      </div>
      <ul>${items}</ul>
      <div class="payment-value"><strong>${esc(amount(order))}</strong>
        <span>${order.processing ? "Processing" : "Awaiting payment"}</span>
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
    let orders = null, timer = null, version = 0;

    function render() {
      if (!orders) return;
      const query = search.value.trim().toLowerCase().split(/\s+/);
      const matches = orders.filter(order => {
        const text = [order.buyer, order.number, ...order.items.flatMap(i => [i.title, i.itemNumber, i.sku])].join(" ").toLowerCase();
        return query.every(word => text.includes(word));
      });
      if (sort.value === "newest") matches.reverse();
      const qty = matches.reduce((n, order) => order.items.reduce((sum, i) => sum + i.quantity, n), 0);
      count.textContent = `${matches.length} ${matches.length === 1 ? "order" : "orders"} · ${qty} ${qty === 1 ? "item" : "items"}`;
      list.innerHTML = matches.length ? matches.map(card).join("") :
        `<p class="empty-state">${orders.length ? "No unpaid orders match your search." : "No eBay orders are awaiting payment."}</p>`;
    }

    async function load() {
      if (panel.hidden || refresh.disabled || document.hidden) return;
      const run = ++version;
      refresh.disabled = true;
      status.classList.remove("is-error");
      status.textContent = "Checking eBay…";
      try {
        const {data, error} = await client.functions.invoke("ebay-pending-payment", {body:{}});
        if (run !== version) return;
        if (error || !Array.isArray(data?.orders) || !Number.isFinite(Date.parse(data.checkedAt))) throw Error();
        orders = data.orders;
        render();
        status.textContent = `Last 90 days · Checked ${soldDate.format(new Date(data.checkedAt))} ET`;
      } catch {
        if (run !== version) return;
        orders = null;
        list.replaceChildren();
        count.textContent = "";
        status.classList.add("is-error");
        status.textContent = "Could not verify payments with eBay. Refresh to try again.";
      } finally {
        if (run === version) refresh.disabled = false;
      }
    }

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
        list.replaceChildren();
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
