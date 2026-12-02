"use client";

/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { formatBytes } from "../format";

export interface GridPhoto {
  id: string;
  filename: string;
  isSample: boolean;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  thumbUrl: string | null;
  hasPreview: boolean;
}

type UploadState = "waiting" | "uploading" | "processing" | "done" | "error";

interface QueueItem {
  key: string;
  file: File;
  state: UploadState;
  progress: number; // 0..1
  error?: string;
  photoId?: string;
}

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/tiff"];
const MAX_BYTES = 50 * 1024 * 1024;
const PARALLEL = 3;
const BATCH = 25;

/** PUT a file to a signed upload URL with progress. */
function putFile(url: string, file: File, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (key) xhr.setRequestHeader("apikey", key);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Network error. Check your connection and retry."));
    xhr.send(file);
  });
}

async function jsonOrThrow(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export function GalleryManager({ galleryId, photos }: { galleryId: string; photos: GridPhoto[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenMsg, setRegenMsg] = useState<string | null>(null);
  const [samples, setSamples] = useState<Record<string, boolean>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastClicked, setLastClicked] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const update = (key: string, patch: Partial<QueueItem>) =>
    setQueue((q) => q.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const run = useCallback(
    async (items: QueueItem[]) => {
      setRunning(true);
      setNotice(null);
      for (let i = 0; i < items.length; i += BATCH) {
        const batch = items.slice(i, i + BATCH);
        let prepared: { photoId: string; signedUrl: string }[];
        try {
          const data = await jsonOrThrow(
            await fetch(`/api/galleries/${galleryId}/uploads`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                files: batch.map((it) => ({ name: it.file.name, size: it.file.size, type: it.file.type })),
              }),
            }),
          );
          prepared = data.uploads;
        } catch (e) {
          batch.forEach((it) => update(it.key, { state: "error", error: (e as Error).message }));
          continue;
        }

        // Upload PARALLEL at a time
        let next = 0;
        const worker = async () => {
          while (next < batch.length) {
            const idx = next++;
            const it = batch[idx];
            const prep = prepared[idx];
            update(it.key, { state: "uploading", progress: 0, photoId: prep.photoId, error: undefined });
            try {
              await putFile(prep.signedUrl, it.file, (p) => update(it.key, { progress: p }));
              update(it.key, { state: "processing", progress: 1 });
              await jsonOrThrow(await fetch(`/api/photos/${prep.photoId}/complete`, { method: "POST" }));
              update(it.key, { state: "done" });
            } catch (e) {
              update(it.key, { state: "error", error: (e as Error).message });
              // Clean up the half-made photo so a retry starts fresh
              fetch(`/api/photos/${prep.photoId}`, { method: "DELETE" }).catch(() => {});
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(PARALLEL, batch.length) }, worker));
      }
      setRunning(false);
      router.refresh();
    },
    [galleryId, router],
  );

  function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    const rejected: string[] = [];
    const items: QueueItem[] = [];
    for (const file of files) {
      if (!TYPES.includes(file.type)) rejected.push(`${file.name} (not a JPG, PNG, WebP or TIFF)`);
      else if (file.size > MAX_BYTES) rejected.push(`${file.name} (over 50 MB)`);
      else items.push({ key: `${file.name}-${file.size}-${crypto.randomUUID()}`, file, state: "waiting", progress: 0 });
    }
    if (rejected.length) setNotice(`Skipped: ${rejected.join(", ")}`);
    if (!items.length) return;
    setQueue((q) => [...q.filter((it) => it.state !== "done"), ...items]);
    void run(items);
  }

  function retryFailed() {
    const failed = queue.filter((it) => it.state === "error");
    if (!failed.length) return;
    const fresh = failed.map((it) => ({ ...it, state: "waiting" as const, progress: 0, error: undefined, photoId: undefined }));
    setQueue((q) => q.map((it) => fresh.find((f) => f.key === it.key) ?? it));
    void run(fresh);
  }


  async function regeneratePreviews() {
    if (!confirm("Regenerate watermarked previews for this gallery? Original photos are not changed.")) return;
    setRegenBusy(true);
    setRegenMsg(null);
    try {
      let remaining = 0;
      let processed = 0;
      let failed = 0;
      do {
        const res = await fetch("/api/watermark/regenerate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ gallery_id: galleryId, force: true }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Could not regenerate previews");
        processed += body.processed ?? 0;
        failed += body.failed ?? 0;
        remaining = body.remaining ?? 0;
      } while (remaining > 0 && failed < 10);
      setRegenMsg(
        failed
          ? `Finished with ${failed} problem${failed === 1 ? "" : "s"}. ${processed} preview${processed === 1 ? "" : "s"} updated.`
          : `Updated ${processed} watermarked preview${processed === 1 ? "" : "s"}.`,
      );
      router.refresh();
    } catch (e) {
      setRegenMsg((e as Error).message);
    } finally {
      setRegenBusy(false);
    }
  }

  async function toggleSample(p: GridPhoto) {
    const current = samples[p.id] ?? p.isSample;
    setSamples((s) => ({ ...s, [p.id]: !current }));
    try {
      await jsonOrThrow(
        await fetch(`/api/photos/${p.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ is_sample: !current }),
        }),
      );
      router.refresh();
    } catch (e) {
      setSamples((s) => ({ ...s, [p.id]: current }));
      setNotice((e as Error).message);
    }
  }

  async function remove(p: GridPhoto) {
    if (!confirm(`Delete ${p.filename}? This removes the photo for good.`)) return;
    setRemoved((r) => ({ ...r, [p.id]: true }));
    try {
      await jsonOrThrow(await fetch(`/api/photos/${p.id}`, { method: "DELETE" }));
      router.refresh();
    } catch (e) {
      setRemoved((r) => ({ ...r, [p.id]: false }));
      setNotice((e as Error).message);
    }
  }

  function toggleSelect(index: number, shift: boolean) {
    const ids = visible.map((p) => p.id);
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && lastClicked !== null) {
        // Shift-click selects everything between the last click and this one
        const [a, b] = [Math.min(lastClicked, index), Math.max(lastClicked, index)];
        for (let i = a; i <= b; i++) next.add(ids[i]);
      } else if (next.has(ids[index])) next.delete(ids[index]);
      else next.add(ids[index]);
      return next;
    });
    setLastClicked(index);
  }

  function exitSelect() {
    setSelectMode(false);
    setSelected(new Set());
    setLastClicked(null);
  }

  async function deleteSelected() {
    const ids = visible.filter((p) => selected.has(p.id)).map((p) => p.id);
    if (!ids.length) return;
    if (!confirm(`Delete ${ids.length} photo${ids.length === 1 ? "" : "s"}? This removes them for good.`)) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      const data = await jsonOrThrow(
        await fetch(`/api/galleries/${galleryId}/photos/delete`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ids }),
        }),
      );
      setRemoved((r) => ({ ...r, ...Object.fromEntries(ids.map((id) => [id, true])) }));
      exitSelect();
      setNotice(null);
      if (data.deleted !== ids.length) setNotice(`Deleted ${data.deleted} of ${ids.length} photos.`);
      router.refresh();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBulkBusy(false);
    }
  }

  const done = queue.filter((q) => q.state === "done").length;
  const failed = queue.filter((q) => q.state === "error").length;
  const active = queue.filter((q) => q.state !== "done");
  const overall = queue.length ? queue.reduce((n, q) => n + (q.state === "done" ? 1 : q.progress * 0.95), 0) / queue.length : 0;
  const visible = photos.filter((p) => !removed[p.id]);

  return (
    <>
      <div
        className={`gl-drop${dragging ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={TYPES.join(",")}
          hidden
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="gl-drop-icon" aria-hidden="true">⇪</div>
        <strong>Drag photos here, or click to choose</strong>
        <span className="muted">JPG, PNG, WebP or TIFF · up to 50 MB each · as many as you like</span>
      </div>

      {notice && <p className="alert alert-error">{notice}</p>}

      {queue.length > 0 && (
        <div className="card gl-progress">
          <div className="gl-progress-head">
            <strong>
              {running ? "Uploading…" : failed ? "Finished with errors" : "Upload complete"} {done}/{queue.length}
            </strong>
            {!running && failed > 0 && (
              <button type="button" onClick={retryFailed}>
                Retry {failed} failed
              </button>
            )}
            {!running && !failed && (
              <button type="button" className="secondary" onClick={() => setQueue([])}>
                Clear
              </button>
            )}
          </div>
          <div className="gl-bar">
            <span style={{ width: `${Math.round(overall * 100)}%` }} />
          </div>
          {active.length > 0 && (
            <ul className="gl-files">
              {active.slice(0, 50).map((it) => (
                <li key={it.key} className={it.state}>
                  <span className="gl-fname">{it.file.name}</span>
                  <span className="gl-fsize muted">{formatBytes(it.file.size)}</span>
                  <span className="gl-fstate">
                    {it.state === "waiting" && "Waiting"}
                    {it.state === "uploading" && `${Math.round(it.progress * 100)}%`}
                    {it.state === "processing" && "Finishing…"}
                    {it.state === "error" && (it.error ?? "Failed")}
                  </span>
                </li>
              ))}
              {active.length > 50 && <li className="muted">…and {active.length - 50} more</li>}
            </ul>
          )}
        </div>
      )}

      <div className="gl-grid-head">
        <h2>
          Photos <span className="muted">({visible.length})</span>
        </h2>
        {visible.length > 0 && !selectMode && (
          <div className="row">
            <span className="muted gl-hint">★ marks an invoice sample (shown in the invoice email). Every photo also gets a watermarked preview for the locked client gallery.</span>
            <a className="button secondary" href="/admin/settings/watermark">Watermark settings</a>
            <button type="button" className="secondary" disabled={regenBusy} onClick={() => void regeneratePreviews()}>
              {regenBusy ? "Regenerating…" : "Regenerate previews"}
            </button>
            <button type="button" className="secondary" onClick={() => setSelectMode(true)}>
              Select photos
            </button>
          </div>
        )}
      </div>

      {regenMsg && <p className="muted gl-hint">{regenMsg}</p>}

      {selectMode && (
        <div className="card gl-selectbar">
          <strong>{selected.size} selected</strong>
          <span className="muted gl-hint">Click photos to select. Shift-click selects a range.</span>
          <div className="row">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((p) => p.id)))
              }
            >
              {selected.size === visible.length ? "Unselect all" : `Select all (${visible.length})`}
            </button>
            <button type="button" className="danger" disabled={!selected.size || bulkBusy} onClick={deleteSelected}>
              {bulkBusy ? "Deleting…" : `Delete selected${selected.size ? ` (${selected.size})` : ""}`}
            </button>
            <button type="button" className="secondary" onClick={exitSelect} disabled={bulkBusy}>
              Done
            </button>
          </div>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="muted">No photos yet. Drop the shoot&apos;s photos above.</p>
      ) : (
        <div className="gl-grid">
          {visible.map((p, index) => {
            const isSample = samples[p.id] ?? p.isSample;
            const isSelected = selected.has(p.id);
            const thumb = p.thumbUrl ? (
              <img src={p.thumbUrl} alt={p.filename} loading="lazy" />
            ) : (
              <div className="gl-nothumb">No preview</div>
            );
            return (
              <figure
                key={p.id}
                className={`gl-photo${isSample ? " sample" : ""}${selectMode ? " selecting" : ""}${isSelected ? " selected" : ""}`}
              >
                {selectMode ? (
                  <button
                    type="button"
                    className="gl-pick"
                    onClick={(e) => toggleSelect(index, e.shiftKey)}
                    aria-pressed={isSelected}
                    title={isSelected ? "Unselect" : "Select"}
                  >
                    {thumb}
                    <span className="gl-check" aria-hidden="true">
                      {isSelected ? "✓" : ""}
                    </span>
                  </button>
                ) : (
                  <a href={`/api/files/${p.id}?v=original`} target="_blank" rel="noopener noreferrer" title="Open full size">
                    {thumb}
                  </a>
                )}
                <button
                  type="button"
                  className={`gl-star${isSample ? " on" : ""}`}
                  onClick={() => toggleSample(p)}
                  title={isSample ? "Remove from invoice samples" : "Use as invoice sample"}
                  aria-pressed={isSample}
                >
                  ★
                </button>
                <figcaption>
                  <span className="gl-cap-name" title={p.filename}>
                    {p.filename}
                  </span>
                  <span className="gl-cap-meta muted">
                    {p.width && p.height ? `${p.width}×${p.height} · ` : ""}
                    {formatBytes(p.sizeBytes)}
                  </span>
                  <span className="gl-cap-actions">
                    {p.hasPreview ? (
                      <a href={`/api/files/${p.id}?v=preview`} target="_blank" rel="noopener noreferrer" title="Watermarked preview">
                        Preview
                      </a>
                    ) : (
                      <span className="muted">No watermark yet</span>
                    )}
                    <a href={`/api/files/${p.id}?v=original&download=1`}>Download</a>
                    <button type="button" className="gl-del" onClick={() => remove(p)}>
                      Delete
                    </button>
                  </span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </>
  );
}
