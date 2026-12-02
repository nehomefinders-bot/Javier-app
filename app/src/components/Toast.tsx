"use client";

import { useEffect, useState } from "react";

/** Fixed, immediate success/error notice. Visible above side panels. */
export function Toast({
  text,
  error,
  onDone,
  holdMs = 5000,
}: {
  text: string;
  error?: boolean;
  onDone?: () => void;
  holdMs?: number;
}) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(true);
    const t = setTimeout(() => {
      setOn(false);
      onDone?.();
    }, holdMs);
    return () => clearTimeout(t);
  }, [text, error, holdMs, onDone]);
  if (!on || !text) return null;
  return (
    <div className={`jr-toast${error ? " error" : ""}`} role="status" aria-live="polite">
      {text}
    </div>
  );
}

/** Shows a success toast when the page was loaded with ?saved=1 (after a server-action redirect). */
export function SavedToast({ message = "Saved." }: { message?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("saved") === "1") {
      setShow(true);
      u.searchParams.delete("saved");
      window.history.replaceState({}, "", u.pathname + (u.search ? u.search : "") + u.hash);
    }
  }, []);
  if (!show) return null;
  return <Toast text={message} onDone={() => setShow(false)} />;
}
