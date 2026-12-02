"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WatermarkSettings } from "@/lib/watermark/types";
import { WATERMARK_POSITIONS } from "@/lib/watermark/types";

type PublicSettings = Omit<WatermarkSettings, "logo_path">;

const POS_LABEL: Record<(typeof WATERMARK_POSITIONS)[number], string> = {
  "top-left": "Top left",
  center: "Center",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  tiled: "Tiled",
  "bottom-right": "Bottom right",
};

const POS_ORDER = ["top-left", "center", "top-right", "bottom-left", "tiled", "bottom-right"] as const;

async function readError(res: Response) {
  const body = await res.json().catch(() => ({}));
  throw new Error(body.error ?? `Request failed (${res.status})`);
}

export function WatermarkSettingsForm({ initial }: { initial: PublicSettings }) {
  const [form, setForm] = useState({
    mode: initial.mode,
    text: initial.text,
    opacity: initial.opacity,
    position: initial.position,
    scale: initial.scale,
  });
  const [hasCustomLogo, setHasCustomLogo] = useState(initial.has_custom_logo);
  const [logoSrc, setLogoSrc] = useState(`/api/watermark/logo?t=${Date.now()}`);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const previewObj = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshPreview = useCallback(async (values: typeof form) => {
    const res = await fetch("/api/watermark/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (previewObj.current) URL.revokeObjectURL(previewObj.current);
    previewObj.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void refreshPreview(form), 250);
    return () => clearTimeout(t);
  }, [form, refreshPreview]);

  async function save() {
    setBusy("save");
    setMsg(null);
    try {
      const res = await fetch("/api/watermark/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) await readError(res);
      setMsg({ text: "Settings saved. Existing previews keep the previous watermark until you regenerate them." });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function uploadLogo(file: File) {
    setBusy("logo");
    setMsg(null);
    try {
      const data = new FormData();
      data.append("logo", file);
      const res = await fetch("/api/watermark/logo", { method: "POST", body: data });
      if (!res.ok) await readError(res);
      setHasCustomLogo(true);
      setLogoSrc(`/api/watermark/logo?t=${Date.now()}`);
      void refreshPreview(form);
      setMsg({ text: "Custom logo saved. Regenerate previews to apply it to existing photos." });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function resetToDefaultLogo() {
    setBusy("logo");
    setMsg(null);
    try {
      const res = await fetch("/api/watermark/logo", { method: "DELETE" });
      if (!res.ok) await readError(res);
      setHasCustomLogo(false);
      setLogoSrc(`/api/watermark/logo?t=${Date.now()}`);
      void refreshPreview(form);
      setMsg({ text: "Back to the default Javier Rosa logo. Regenerate previews to apply it." });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function regenerate() {
    if (!confirm("Regenerate watermarked previews for all galleries? Original photos are not changed. This can take a minute and may need a second click if there are many photos.")) return;
    setBusy("regen");
    setMsg(null);
    try {
      let remaining = 0;
      let processed = 0;
      let failed = 0;
      do {
        const res = await fetch("/api/watermark/regenerate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true }),
        });
        if (!res.ok) await readError(res);
        const r = (await res.json()) as { processed: number; failed: number; remaining: number; errors?: string[] };
        processed += r.processed;
        failed += r.failed;
        remaining = r.remaining;
        if (r.errors?.[0] && failed) setMsg({ text: r.errors[0], error: true });
      } while (remaining > 0 && failed < 10);
      setMsg({
        text: failed
          ? `Finished with ${failed} problem${failed === 1 ? "" : "s"}. ${processed} preview${processed === 1 ? "" : "s"} updated.`
          : `Updated ${processed} watermarked preview${processed === 1 ? "" : "s"}.`,
        error: failed > 0,
      });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="wm">
      <div className="card stack">
        <h2 style={{ margin: 0 }}>Watermark</h2>
        <p className="wm-note">
          Applied to a lower-resolution preview of every uploaded photo. The original file stays untouched.
          Invoice samples (the star on a gallery photo) are the ones included in invoice emails. Until an invoice is paid,
          clients only see these watermarked previews.
        </p>

        <fieldset>
          <legend className="muted" style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 700 }}>Mark with</legend>
          <div className="row">
            <label className="mt-check" style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" name="mode" checked={form.mode === "logo"} onChange={() => setForm({ ...form, mode: "logo" })} /> Logo
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" name="mode" checked={form.mode === "text"} onChange={() => setForm({ ...form, mode: "text" })} /> Text
            </label>
          </div>
        </fieldset>

        {form.mode === "logo" ? (
          <div className="wm-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoSrc} alt="Watermark logo" />
            <div className="stack" style={{ gap: 6 }}>
              <strong>{hasCustomLogo ? "Custom logo" : "Default: Javier Rosa Photography logo"}</strong>
              <div className="row">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadLogo(f);
                  }}
                />
                <button type="button" className="secondary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
                  {busy === "logo" ? "Uploading…" : "Upload logo"}
                </button>
                {hasCustomLogo && (
                  <button type="button" className="secondary" disabled={!!busy} onClick={() => void resetToDefaultLogo()}>
                    Use default logo
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <label>
            Watermark text
            <input value={form.text} maxLength={80} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </label>
        )}

        <label>
          Position
          <div className="positions">
            {POS_ORDER.map((p) => (
              <label key={p} className={form.position === p ? "on" : ""}>
                <input type="radio" name="position" checked={form.position === p} onChange={() => setForm({ ...form, position: p })} />
                {POS_LABEL[p]}
              </label>
            ))}
          </div>
        </label>

        <label>
          Opacity ({Math.round(form.opacity * 100)}%)
          <input type="range" min={5} max={100} value={Math.round(form.opacity * 100)} onChange={(e) => setForm({ ...form, opacity: Number(e.target.value) / 100 })} />
        </label>
        <label>
          Size ({Math.round(form.scale * 100)}% of the shorter edge)
          <input type="range" min={8} max={90} value={Math.round(form.scale * 100)} onChange={(e) => setForm({ ...form, scale: Number(e.target.value) / 100 })} />
        </label>

        {msg && <div className={msg.error ? "wm-err" : "wm-ok"}>{msg.text}</div>}

        <div className="row">
          <button type="button" onClick={() => void save()} disabled={!!busy}>
            {busy === "save" ? "Saving…" : "Save settings"}
          </button>
          <button type="button" className="secondary" onClick={() => void regenerate()} disabled={!!busy}>
            {busy === "regen" ? "Regenerating…" : "Regenerate all previews"}
          </button>
        </div>
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>Live preview</h2>
        <p className="wm-note">This is a stand-in image, not a client photo. Changes show here before you save.</p>
        <div className="wm-preview-box">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Watermark preview" />
          ) : (
            <span className="muted">Making preview…</span>
          )}
        </div>
      </div>
    </div>
  );
}
