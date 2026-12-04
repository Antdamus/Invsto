(function (root) {
  "use strict";

  // Keep each signed database transaction small. A timeout rolls back that
  // transaction; earlier batches remain committed and must not be resubmitted.
  async function run({ lineIds, readLines, saveBatch, onProgress = () => {} }) {
    const selected = [...new Set(lineIds)];
    const completed = new Set();
    if (!selected.length) throw new Error("Select at least one order line to cancel.");

    const report = () => onProgress({ completedIds: [...completed], total: selected.length });
    async function reconcile(ids) {
      const rows = await readLines(ids);
      const byId = new Map(rows.map((row) => [row.id, row]));
      const pending = [];
      const conflicts = [];
      for (const id of ids) {
        const row = byId.get(id);
        if (!row) {
          conflicts.push("An order line could not be verified. Refresh the queue before retrying.");
        } else if (row.line_status === "cancelled") {
          completed.add(id);
        } else if (["pending", "partially_fulfilled"].includes(row.line_status)) {
          pending.push(id);
        } else {
          conflicts.push(`An order line is now ${row.line_status || "unavailable"}. Refresh the queue before retrying.`);
        }
      }
      report();
      if (conflicts.length) throw new Error(conflicts[0]);
      return pending;
    }

    async function processBatch(ids) {
      const pending = await reconcile(ids);
      if (!pending.length) return;
      let failure;
      try {
        await saveBatch(pending);
      } catch (error) {
        failure = error;
      }
      // Also reconcile after an error: the response may have been lost after
      // the commit. Only confirmed canceled lines count as completed.
      const remaining = await reconcile(pending);
      if (!remaining.length) return;
      if (failure && /57014|statement timeout/i.test(`${failure.code || ""} ${failure.message || ""}`) && pending.length > 1) {
        for (const id of remaining) await processBatch([id]);
        return;
      }
      if (failure) throw failure;
      throw new Error("Some selected lines were not marked canceled. Refresh the queue and retry the remaining lines.");
    }

    try {
      for (let offset = 0; offset < selected.length; offset += 3) {
        await processBatch(selected.slice(offset, offset + 3));
      }
      return { completedIds: [...completed] };
    } catch (cause) {
      const error = new Error(cause?.message || "Could not complete the cancellation.");
      error.completedIds = [...completed];
      error.remainingIds = selected.filter((id) => !completed.has(id));
      throw error;
    }
  }

  root.BulkOrderCancellation = { run };
})(typeof window === "undefined" ? globalThis : window);
