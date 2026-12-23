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
  let client, detail, chat;

  // These stay private to the note. File bytes go directly to Storage, never into a reply.
  const bucket = "triage-note-files";
  const types = new Map(Object.entries({
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
    gif: "image/gif", avif: "image/avif", heic: "image/heic", heif: "image/heif",
    pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
    doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  }));
  const picker = dialog.querySelector("[data-notes-files]");
  const attach = dialog.querySelector("[data-notes-attach]");
  const selection = dialog.querySelector("[data-notes-selected]");
  const viewer = document.getElementById("triage-note-viewer");
  const filePreview = viewer.querySelector("[data-file-preview]");
  const status = viewer.querySelector("[role=status]");
  const download = viewer.querySelector("[data-file-download]");
  const tab = viewer.querySelector("[data-file-tab]");
  const retryFile = viewer.querySelector("[data-file-retry]");
  let currentFile, objectUrl;

  function extension(name) {
    return name.match(/\.([^.]+)$/)?.[1].toLowerCase();
  }

  function fileMarkup(file, index) {
    const name = escape(file.name);
    const size = file.size < 1048576 ? Math.ceil(file.size / 1024) + " KB" : (file.size / 1048576).toFixed(1) + " MB";
    const action = file.type.startsWith("application/") && file.type !== "application/pdf" ? "Download" : "Open";
    return `<div class="triage-note-file">
      <button type="button" data-note-file="${index}" title="${name}" aria-label="${action} ${name}" aria-haspopup="dialog">
        <span class="triage-file-kind">${escape(extension(file.name)?.toUpperCase())}
          ${file.thumbnail ? `<img src="${escape(file.thumbnail)}" alt="">` : ""}
        </span>
        <span><strong>${name}</strong><small>${action} · ${size}</small></span>
      </button>
      ${file.file ? `<button type="button" data-note-remove="${index}" aria-label="Remove ${name}">×</button>` : ""}
    </div>`;
  }

  function clearViewer() {
    currentFile = null;
    filePreview.replaceChildren();
    for (const link of [tab, download]) {
      link.hidden = true;
      link.removeAttribute("href");
    }
    retryFile.hidden = true;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  async function openFile(file) {
    if (!file) return;
    clearViewer();
    const request = currentFile = {file};
    viewer.querySelector("h2").textContent = file.name;
    status.textContent = "Opening file…";
    if (!viewer.open) viewer.showModal();
    try {
      const type = types.get(extension(file.name));
      if (!type || type !== file.type) throw Error();
      // Fetch as the current staff member on every open, even for years-old notes.
      const blob = file.file || (await client.storage.from(bucket).download(file.path)).data;
      if (!viewer.open || request !== currentFile) return;
      if (!blob?.size) throw Error();
      const photo = type.startsWith("image/");
      const pdf = type === "application/pdf";
      const text = type.startsWith("text/");
      objectUrl = URL.createObjectURL(blob.slice(0, blob.size, type));
      download.href = objectUrl;
      download.download = file.name;
      download.hidden = false;
      status.textContent = "";
      if (photo || pdf) {
        tab.href = objectUrl;
        tab.hidden = false;
        const media = document.createElement(photo ? "img" : "iframe");
        media.title = file.name;
        if (photo) media.alt = file.name;
        media.onerror = () => {
          if (request !== currentFile) return;
          media.remove();
          status.textContent = "Preview unavailable on this device. Download the original to open it.";
        };
        media.src = objectUrl;
        filePreview.append(media);
      } else if (text) {
        const limit = 256 * 1024;
        const pre = document.createElement("pre");
        pre.textContent = await blob.slice(0, limit).text();
        if (request !== currentFile) return;
        if (blob.size > limit) status.textContent = "Showing the beginning. Download for the full file.";
        filePreview.append(pre);
      } else {
        status.textContent = "Open the downloaded document in its app. If needed, select Download.";
        download.click();
      }
    } catch {
      if (request !== currentFile) return;
      status.textContent = "Couldn’t open the file. Check your connection and try again.";
      retryFile.hidden = false;
    }
  }

  function openSavedFile(button) {
    const id = button.closest("[data-note-id]").dataset.noteId;
    const note = chat?.rows.find(row => row.id === id);
    openFile(note?.attachments?.[Number(button.dataset.noteFile)]);
  }

  // Best-effort cleanup of an abandoned draft. Storage policies protect any
  // committed files, including when the server saved but the response was lost.
  async function discardUploads(selected) {
    const paths = selected.pending?.paths;
    selected.pending = null;
    if (paths?.size) {
      try { await client.storage.from(bucket).remove([...paths]); } catch { /* offline */ }
    }
  }

  function resetEditor(selected) {
    for (const file of selected.files) if (file.thumbnail) URL.revokeObjectURL(file.thumbnail);
    selected.files = [];
    discardUploads(selected);
    if (chat === selected) {
      input.value = "";
      selection.replaceChildren();
      error.textContent = "";
    }
  }

  function changeFiles(files) {
    discardUploads(chat);
    chat.files = files;
    selection.innerHTML = files.map(fileMarkup).join("");
    error.textContent = "";
    updateControls();
  }

  function addFiles(files) {
    if (!chat || chat.saving || !files.length) return;
    if (chat.files.length + files.length > 10) {
      error.textContent = "Choose up to 10 files per note.";
      return;
    }
    const additions = [];
    for (const file of files) {
      const name = file.name.trim();
      const type = types.get(extension(name));
      // Some phone pickers omit the type, and Windows may identify CSVs as Excel.
      const compatible = !file.type || file.type === type || file.type === "application/octet-stream"
        || (type === "text/csv" && ["application/vnd.ms-excel", "text/plain"].includes(file.type))
        || (type === "image/jpeg" && file.type === "image/jpg");
      if (type && !compatible) {
        error.textContent = "The file type does not match the name. Check " + name + " and try again.";
        return;
      }
      if (!type || name.length > 240 || /[\x00-\x1f\x7f/\\\u202a-\u202e\u2066-\u2069]/.test(name)) {
        error.textContent = "Choose a photo, PDF, Word, Excel, PowerPoint, CSV or TXT file with a valid name.";
        return;
      }
      if (!file.size || file.size > 15 * 1024 * 1024) {
        error.textContent = name + " is empty or larger than 15 MB.";
        return;
      }
      additions.push({file, name, type, size: file.size, id: crypto.randomUUID()});
    }
    for (const item of additions) {
      if (item.type.startsWith("image/")) item.thumbnail = URL.createObjectURL(item.file);
    }
    changeFiles(chat.files.concat(additions));
  }

  async function uploadFiles(selected, pending) {
    const actor = (await client.auth.getSession()).data?.session?.user?.id;
    if (!actor) throw Error();
    const storage = client.storage.from(bucket);
    for (const [index, file] of selected.files.entries()) {
      const path = [actor, selected.id, pending.args._request_id, file.id].join("/");
      if (pending.uploaded.has(path)) continue;
      if (selected === chat) save.textContent = `Uploading ${index + 1} of ${selected.files.length}…`;
      pending.paths.add(path);
      const blob = file.file.slice(0, file.size, file.type);
      const {error} = await storage.upload(path, blob, {contentType: file.type, upsert: false});
      // An interrupted upload may already exist. The save RPC verifies each
      // object against the user, chat, request, size and allowed file type.
      if (error && String(error.statusCode) !== "409" && error.code !== "Duplicate" && !/already exists/i.test(error.message || "")) throw error;
      pending.uploaded.add(path);
    }
  }

  function noteMarkup(note) {
    return `<article class="triage-team-note" data-note-id="${escape(note.id)}">
      <header><strong>${escape(note.author_name)}</strong> <time>${date.format(new Date(note.created_at))}</time></header>
      ${note.body ? `<p>${escape(note.body)}</p>` : ""}
      ${note.attachments?.length ? `<div class="triage-note-files">${note.attachments.map(fileMarkup).join("")}</div>` : ""}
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
        .select("id,author_name,body,created_at,attachments", {count: "exact"})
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
    if (viewer.open) viewer.close();
    if (dialog.open) dialog.close();
    if (chat && !chat.saving) resetEditor(chat);
    chat = id ? {id, title, rows: [], files: [], count: 0, request: 0} : null;
    if (chat) load();
  }

  function updateControls() {
    if (!chat) return;
    input.readOnly = close.disabled = !!chat.saving;
    attach.disabled = picker.disabled = chat.saving || chat.files.length >= 10;
    for (const button of selection.querySelectorAll("button")) button.disabled = !!chat.saving;
    save.disabled = chat.saving || (!input.value.trim() && !chat.files.length);
    save.textContent = chat.saving ? "Saving…" : "Save note";
  }

  function open(add) {
    dialog.querySelector("[data-notes-chat]").textContent = chat.title;
    resetEditor(chat);
    updateControls();
    dialog.showModal();
    dialog.scrollTop = 0;
    if (add) input.focus();
    load();
  }

  async function submit(event) {
    event.preventDefault();
    const body = input.value.trim();
    if (!chat || (!body && !chat.files.length) || chat.saving) return;
    const selected = chat;
    selected.saving = true;
    error.textContent = "";
    updateControls();
    let uploading = !!selected.files.length;
    try {
      if (selected.pending?.args._body !== body) {
        discardUploads(selected);
        const args = {_conversation_id: selected.id, _body: body, _request_id: crypto.randomUUID()};
        if (uploading) args._files = selected.files.map(({id, name, size}) => ({id, name, size}));
        selected.pending = {args, paths: new Set(), uploaded: new Set()};
      }
      if (uploading) {
        await uploadFiles(selected, selected.pending);
        uploading = false;
        if (selected === chat) updateControls();
      }
      const result = await client.rpc("add_ebay_conversation_note", selected.pending.args);
      if (result.error) throw result.error;
      selected.pending = null;
      if (chat !== selected) return;
      dialog.close();
      resetEditor(selected);
      const saved = result.data;
      if (!chat.rows.some(row => row.id === saved.id)) {
        chat.rows.unshift(saved);
        chat.count++;
      }
      load();
    } catch {
      if (chat === selected) error.textContent = uploading
        ? "Couldn’t upload all files. Your selection is still here. Try again."
        : "Couldn’t confirm the save. Try again.";
    } finally {
      selected.saving = false;
      if (chat === selected) updateControls();
      else resetEditor(selected);
    }
  }

  function init(db, pane) {
    client = db;
    detail = pane;
    detail.addEventListener("click", event => {
      if (!chat) return;
      const button = event.target.closest("[data-note-file]");
      if (event.target.closest("[data-notes-add]")) open(true);
      else if (event.target.closest("[data-notes-view]")) open(false);
      else if (event.target.closest("[data-notes-retry]")) load();
      else if (button) openSavedFile(button);
    });
    history.addEventListener("click", event => {
      if (event.target.closest("[data-notes-older]")) load(true);
      if (event.target.closest("[data-notes-retry]")) load();
      const button = event.target.closest("[data-note-file]");
      if (button) openSavedFile(button);
    });
    picker.accept = [...types.keys()].map(ext => "." + ext).join(",");
    attach.addEventListener("click", () => picker.click());
    picker.addEventListener("change", () => {
      addFiles(picker.files);
      picker.value = "";
    });
    dialog.addEventListener("paste", event => {
      if (!event.clipboardData?.files.length) return;
      event.preventDefault();
      addFiles(event.clipboardData.files);
    });
    dialog.addEventListener("dragover", event => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    });
    dialog.addEventListener("drop", event => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      addFiles(event.dataTransfer.files);
    });
    selection.addEventListener("error", event => {
      if (event.target.matches(".triage-file-kind img")) event.target.remove();
    }, true);
    selection.addEventListener("click", event => {
      if (!chat || chat.saving) return;
      const remove = event.target.closest("[data-note-remove]");
      const button = event.target.closest("[data-note-file]");
      if (button) openFile(chat.files[Number(button.dataset.noteFile)]);
      if (remove) {
        const index = Number(remove.dataset.noteRemove);
        const file = chat.files[index];
        if (file.thumbnail) URL.revokeObjectURL(file.thumbnail);
        changeFiles(chat.files.filter(item => item !== file));
      }
    });
    viewer.querySelector("[data-file-close]").addEventListener("click", () => viewer.close());
    viewer.addEventListener("close", () => { if (!viewer.open) clearViewer(); });
    retryFile.addEventListener("click", () => openFile(currentFile?.file));
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { if (!dialog.open && chat && !chat.saving) resetEditor(chat); });
    dialog.addEventListener("cancel", event => { if (chat?.saving) event.preventDefault(); });
    input.addEventListener("input", updateControls);
    dialog.querySelector("form").addEventListener("submit", submit);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  }

  window.EmailTriageNotes = {init, select, refresh};
})();
