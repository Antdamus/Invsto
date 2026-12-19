// Staff-only notes. Keep this editor and its data outside the eBay reply workflow.
(function () {
  "use strict";

  const {escapeHtml: escape} = window.EmailTriageRenderUtils;
  const paint = window.EmailTriageWorkspace.paint;
  const dialog = document.getElementById("triage-notes");
  const history = dialog.querySelector("[data-notes-history]");
  const input = dialog.querySelector("textarea");
  const close = dialog.querySelector("[data-notes-close]");
  const save = dialog.querySelector("[type=submit]");
  const error = dialog.querySelector("[role=alert]");
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
  const pageSize = 20;
  let client, detail, chat, pending;

  function noteMarkup(note) {
    return `<article class="triage-team-note">
      <header><strong>${escape(note.author_name)}</strong> <time>${date.format(new Date(note.created_at))}</time></header>
      <p>${escape(note.body)}</p>
    </article>`;
  }

  function render() {
    const preview = detail.querySelector("[data-notes-preview]");
    if (!chat || !preview) return;
    const {rows, count, failed, loading} = chat;
    const retry = failed ? `<div role="status">Couldn’t load team notes. <button type="button" class="secondary-btn" data-notes-retry>Retry</button></div>` : "";
    preview.hidden = !rows.length && !failed;
    paint(preview, rows.length ? `
      <div class="triage-notes-heading">
        <strong>Team notes (${count})</strong>
        <button type="button" class="secondary-btn" data-notes-view aria-haspopup="dialog">View notes</button>
      </div>
      ${noteMarkup(rows[0])}${retry}` : retry);
    if (!dialog.open) return;
    paint(history, `
      <h3>Note history (${count})</h3>
      ${rows.map(noteMarkup).join("")}
      ${retry || (loading ? "<p>Loading notes…</p>" : !count ? "<p>No notes yet.</p>" :
        rows.length < count ? '<button type="button" class="secondary-btn" data-notes-older>Show older notes</button>' : "")}`);
  }

  async function load(older = false) {
    const selected = chat;
    const request = ++selected.request;
    const start = older ? selected.rows.length : 0;
    selected.loading = true;
    selected.failed = false;
    render();
    try {
      const result = await client.from("ebay_conversation_notes")
        .select("id,author_name,body,created_at", {count: "exact"})
        .eq("conversation_id", selected.id)
        .order("created_at", {ascending: false}).order("id", {ascending: false})
        .range(start, start + pageSize - 1);
      if (selected !== chat || request !== selected.request) return;
      if (result.error) throw result.error;
      const rows = older ? selected.rows.concat(result.data) : result.data;
      selected.rows = [...new Map(rows.map(row => [row.id, row])).values()];
      selected.count = result.count;
    } catch {
      if (selected !== chat || request !== selected.request) return;
      selected.failed = true;
    }
    selected.loading = false;
    render();
  }

  function refresh(id = chat?.id) {
    if (chat && id === chat.id) load();
  }

  // The inbox can repaint the detail pane while a note is being written.
  // Only reset the editor or fetch notes when the actual conversation changes.
  function select(id, title) {
    if (!client) return;
    if (chat && chat.id === id) {
      chat.title = title;
      render();
      return;
    }
    if (dialog.open) dialog.close();
    chat = id ? {id, title, rows: [], count: 0, request: 0} : null;
    if (chat) load();
  }

  function updateControls() {
    input.readOnly = close.disabled = !!chat.saving;
    save.disabled = chat.saving || !input.value.trim();
    save.textContent = chat.saving ? "Saving…" : "Save note";
  }

  function open(add) {
    dialog.querySelector("[data-notes-chat]").textContent = chat.title;
    pending = null;
    input.value = "";
    error.textContent = "";
    updateControls();
    dialog.showModal();
    dialog.scrollTop = 0;
    if (add) input.focus();
    load();
  }

  async function submit(event) {
    event.preventDefault();
    const body = input.value.trim();
    if (!chat || !body || chat.saving) return;
    const selected = chat;
    selected.saving = true;
    error.textContent = "";
    updateControls();
    try {
      if (pending?._body !== body) {
        pending = {_conversation_id: selected.id, _body: body, _request_id: crypto.randomUUID()};
      }
      const result = await client.rpc("add_ebay_conversation_note", pending);
      if (result.error) throw result.error;
      if (chat !== selected) return;
      dialog.close();
      input.value = "";
      pending = null;
      const saved = result.data;
      if (!chat.rows.some(row => row.id === saved.id)) {
        chat.rows.unshift(saved);
        chat.count++;
      }
      load();
    } catch {
      if (chat === selected) error.textContent = "Couldn’t confirm the save. Try again.";
    } finally {
      selected.saving = false;
      if (chat === selected) updateControls();
    }
  }

  function init(db, pane) {
    client = db;
    detail = pane;
    detail.addEventListener("click", event => {
      if (!chat) return;
      if (event.target.closest("[data-notes-add]")) open(true);
      else if (event.target.closest("[data-notes-view]")) open(false);
      else if (event.target.closest("[data-notes-retry]")) load();
    });
    history.addEventListener("click", event => {
      if (event.target.closest("[data-notes-older]")) load(true);
      if (event.target.closest("[data-notes-retry]")) load();
    });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", event => { if (chat?.saving) event.preventDefault(); });
    input.addEventListener("input", updateControls);
    dialog.querySelector("form").addEventListener("submit", submit);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  }

  window.EmailTriageNotes = {init, select, refresh};
})();
