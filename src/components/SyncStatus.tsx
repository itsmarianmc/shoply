"use client";
import { useEffect, useState } from "react";
import { exportLocal, resetLocal, resolveProblem, synchronize, useOffline } from "@/lib/offline/client";
import ConfirmDialog from "./ConfirmDialog";
import { displayUnit } from "@/lib/presentation";

export default function SyncStatus() {
  const state = useOffline();
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let alive = true;
    const check = (registration: ServiceWorkerRegistration) => {
      if (alive) setWaiting(registration.waiting);
      registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", () => { if (alive) setWaiting(registration.waiting); }));
    };
    void navigator.serviceWorker.getRegistration().then(r => { if (r) check(r); });
    return () => { alive = false; };
  }, []);
  const pending = state.account?.queue.length ?? 0;
  const problem = state.account?.queue[0]?.problem;
  const operation = state.account?.queue[0];
  const conflict = !!(problem && operation);
  const hasError = !!state.storageError || !!state.error;
  if (!conflict && !hasError && !waiting) return null;
  const describeFields = (fields: Record<string, unknown>) => Object.entries(fields).map(([key, value]) => {
    const label = { name: "Name", quantity: "Quantity", unit: "Unit", note: "Note", category_id: "Category" }[key] ?? key;
    const readable = key === "category_id" ? state.account?.snapshot.categories.find(c => c.id === value)?.name ?? `Removed category (${value})`
      : key === "unit" && typeof value === "string" ? displayUnit(value) : value === null || value === "" ? "None" : String(value);
    return `${label}: ${readable}`;
  }).join(" · ");
  async function resolve(choice: "shared" | "mine" | "separate") {
    try { await resolveProblem(choice); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save the resolution."); }
  }
  return (
    <aside className="spl-sync" aria-label="Saved changes need attention">
      {state.storageError && <p className="spl-sync-title" role="status">Local save failed — change not saved</p>}
      {state.error && !state.locked && <p role="alert">{state.error}</p>}
      {conflict && operation && <div className="spl-sync-problem" role="group" aria-label="Resolve saved change">
        <h3>{operation.kind === "complete" ? "Trip item not completed" : "Saved change needs review"}: {operation.base?.name ?? operation.fields?.name ?? "Item"}</h3>
        <p>{problem.message}</p>
        <p>Your intention: {operation.kind} · {describeFields(operation.patch ?? (operation.fields ? { ...operation.fields } : {}))}</p>
        <p>Shared values: {problem.item ? `${problem.item.name} · ${problem.item.shopping_completed_at ? "completed" : problem.item.status.toLowerCase()}${problem.item.archived ? " · archived" : ""} · ${describeFields({ quantity: problem.item.quantity, unit: problem.item.unit, note: problem.item.note, category_id: problem.item.category_id })}` : "Deleted or unavailable"}</p>
        <div className="spl-sync-actions">
          <button className="spl-btn spl-btn-secondary spl-btn-sm" onClick={() => void resolve("shared")}>Use shared state</button>
          {operation.kind === "add" ? <button className="spl-btn spl-btn-primary spl-btn-sm" onClick={() => void resolve("separate")}>Keep as separate item</button> : problem.item && <button className="spl-btn spl-btn-primary spl-btn-sm" onClick={() => void resolve("mine")}>Apply my change to latest state</button>}
        </div>
        <p>These choices are checked again on the server. Completed items must be restored from the archive before unchecking.</p>
      </div>}
      {pending > 0 && state.account?.queue.some(q => q.problem) && <ol>{state.account.queue.map(q => <li key={q.id}>{q.kind} · {q.base?.name ?? q.fields?.name ?? "Item"}{q.trip ? " · shopping completion" : ""}{q.problem ? " · needs attention" : " · pending"}<small className="spl-sync-id">{q.id}</small></li>)}</ol>}
      {(hasError || conflict) && <div className="spl-sync-actions">
        {state.account && state.error && !state.storageError && !state.locked && <button className="spl-btn spl-btn-secondary spl-btn-sm" onClick={() => void synchronize()}>Retry connection</button>}
        {state.account && <button disabled={state.locked} className="spl-btn spl-btn-secondary spl-btn-sm" onClick={() => void exportLocal().catch(e => setError(String(e)))}>Export local recovery file</button>}
        {(state.storageError || state.locked) && <button className="spl-btn spl-btn-danger spl-btn-sm" onClick={() => setConfirmReset(true)}>Reset this device’s saved data</button>}
      </div>}
      {waiting && <div className="spl-sync-actions">
        <span>Shoply update available.</span>
        <button className="spl-btn spl-btn-primary spl-btn-sm" onClick={() => {
          const channel = new MessageChannel();
          channel.port1.onmessage = event => { if (event.data?.error) setError(String(event.data.error)); channel.port1.close(); };
          waiting.postMessage({ type: "SHOPLY_ACTIVATE_UPDATE" }, [channel.port2]);
          setTimeout(() => channel.port1.close(), 15000);
        }}>Update Shoply</button>
      </div>}
      {error && <p role="alert">{error}</p>}
      {confirmReset && <ConfirmDialog title="Discard this device’s saved data?" cancelLabel="Keep saved data" message="This permanently removes this account’s local snapshot and all unsynchronized changes on this device. Export a recovery file first if possible. The shared server data is kept." confirmLabel="Discard local data" onCancel={() => setConfirmReset(false)} onConfirm={() => { setConfirmReset(false); void resetLocal().catch(e => setError(String(e))); }} />}
    </aside>
  );
}
