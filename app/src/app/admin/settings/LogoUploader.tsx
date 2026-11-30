"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { removeLogo, uploadLogo } from "./actions";

/** GHL-style logo box: preview, Upload / Change, Remove. Uploads on pick. */
export function LogoUploader({ logoUrl }: { logoUrl: string | null }) {
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Use a PNG, JPG or WebP image.");
      e.target.value = "";
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      setError("That file is bigger than 2.5 MB.");
      e.target.value = "";
      return;
    }
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    formRef.current?.requestSubmit();
  }

  const shown = preview ?? logoUrl;

  return (
    <div className="bp-logo">
      <div className={`bp-logo-box${shown ? "" : " empty"}`}>
        {shown ? <img src={shown} alt="Business logo" /> : <span>No logo yet</span>}
      </div>
      <div className="bp-logo-side">
        <strong>Business Logo</strong>
        <p className="muted">Recommended size 350 × 180 px. PNG, JPG or WebP, up to 2.5 MB.</p>
        <p className="muted">Shown on white invoices and emails, so use a dark or full-color version (not an all-white logo).</p>
        <div className="row">
          <form ref={formRef} action={uploadLogo}>
            <input
              ref={inputRef}
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp"
              onChange={onPick}
              hidden
            />
            <button type="button" className="secondary" disabled={busy} onClick={() => inputRef.current?.click()}>
              {busy ? "Uploading…" : logoUrl ? "Change logo" : "Upload logo"}
            </button>
          </form>
          {logoUrl && !busy && (
            <form action={removeLogo}>
              <button type="submit" className="link-danger">Remove</button>
            </form>
          )}
        </div>
        {error && <p className="bp-err">{error}</p>}
      </div>
    </div>
  );
}
