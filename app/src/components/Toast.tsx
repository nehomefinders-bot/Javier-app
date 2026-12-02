"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Fixed, immediate success/error notice, portaled to document.body so it can't be clipped. */
export function Toast({
  text,
  error,
  onDone,
  holdMs = 6000,
}: {
  text: string;
  error?: boolean;
  onDone?: () => void;
  holdMs?: number;
}) {
  const [visible, setVisible] = useState(true);
  const [mounted, setMounted] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    setVisible(true);
    const t = window.setTimeout(() => {
      setVisible(false);
      onDoneRef.current?.();
    }, holdMs);
    return () => window.clearTimeout(t);
  }, [text, error, holdMs]);

  if (!mounted || !visible || !text) return null;
  return createPortal(
    <div className={`jr-toast${error ? " error" : ""}`} role="status" aria-live="polite">
      {text}
    </div>,
    document.body,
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
