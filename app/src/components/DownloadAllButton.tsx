"use client";

import { useState } from "react";
import { downloadZip } from "client-zip";

interface FileEntry {
  name: string;
  url: string;
  size: number | null;
}

type SavePicker = (opts: {
  suggestedName: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<WritableStream> }>;

/**
 * Download all: fetches every full-resolution photo straight from storage
 * (short-lived signed URLs) and streams them into one .zip in the browser,
 * so big galleries never pass through the server.
 */
export function DownloadAllButton({ galleryId, label = "Download all" }: { galleryId: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setProgress("Getting your photos ready…");
    try {
      const res = await fetch(`/api/galleries/${galleryId}/download`, { cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as { zipName?: string; files?: FileEntry[]; error?: string };
      if (!res.ok || !body.files?.length) throw new Error(body.error ?? "Could not prepare the download");
      const files = body.files;
      const zipName = body.zipName ?? "Gallery.zip";

      let done = 0;
      async function* entries() {
        for (const f of files) {
          setProgress(`Downloading ${done + 1} of ${files.length}…`);
          const r = await fetch(f.url);
          if (!r.ok) throw new Error(`Could not download ${f.name}`);
          yield { name: f.name, input: r, size: f.size ?? undefined };
          done += 1;
        }
      }

      const zip = downloadZip(entries());
      const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;

      if (picker && zip.body) {
        // Chrome/Edge: write straight to disk, no memory limit.
        let handle;
        try {
          handle = await picker({ suggestedName: zipName, types: [{ description: "Zip file", accept: { "application/zip": [".zip"] } }] });
        } catch {
          setProgress(null);
          setBusy(false);
          return; // user cancelled the save dialog
        }
        const writable = await handle.createWritable();
        await zip.body.pipeTo(writable);
      } else {
        // Safari/Firefox: build the zip in memory, then save.
        const blob = await zip.blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = zipName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      }
      setProgress(`Done: ${files.length} photo${files.length === 1 ? "" : "s"} saved to ${zipName}.`);
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error ? e.message : "Download failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dl-all">
      <button type="button" onClick={() => void run()} disabled={busy}>
        {busy ? "Preparing…" : label}
      </button>
      {progress && <span className="muted">{progress}</span>}
      {error && <span className="error-text">{error}</span>}
    </div>
  );
}
