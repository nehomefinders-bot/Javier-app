"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandHeader } from "./BrandHeader";
import { CAMERA_SVG, NAV_ITEMS } from "./nav-items";

const Icon = ({ svg }: { svg: string }) => (
  <svg
    className="ic"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    dangerouslySetInnerHTML={{ __html: svg }}
  />
);

const MENU_ICON = (
  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

const CLOSE_ICON = (
  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

/**
 * Same header + sidebar as the dashboard (src/index.html), for the real
 * database-backed pages. `active` is the sidebar key to highlight.
 * At widths <=900px the left column becomes a hamburger + slide-in drawer.
 */
export function AppShell({
  active,
  email,
  children,
}: {
  active: string;
  email: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const pathname = usePathname();
  const drawerId = useId();
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)");
    const apply = () => {
      setMobile(mq.matches);
      if (!mq.matches) setOpen(false);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close]);

  const nav = (
    <nav className="nav">
      {NAV_ITEMS.map((item) => {
        const className = item.key === active ? "active" : undefined;
        const inner = (
          <>
            <span className="ico" aria-hidden="true">
              {item.svg ? <Icon svg={item.svg} /> : item.glyph}
            </span>
            {item.label}
            {item.live && <span className="live-dot" title="Live data" />}
          </>
        );
        // Live app pages use Next Link. Dashboard sections live at
        // "/" (static HTML), so a plain <a> does a full load and
        // avoids a background 404 from RSC prefetch of "/".
        if (!item.live) {
          return (
            <a
              key={item.key}
              href={item.href}
              className={className}
              onClick={close}
              {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {inner}
            </a>
          );
        }
        return (
          <Link key={item.key} href={item.href} className={className} onClick={close}>
            {inner}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="screen">
      <BrandHeader />
      <div className="app">
        <div className="mobile-topbar">
          <button
            type="button"
            className="menu-btn"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls={drawerId}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? CLOSE_ICON : MENU_ICON}
            <span>Menu</span>
          </button>
          <span className="mobile-topbar-title">Javier Rosa</span>
        </div>
        {open ? <button type="button" className="nav-backdrop" aria-label="Close menu" onClick={close} /> : null}
        <aside id={drawerId} className={`sidebar${open ? " is-open" : ""}`} inert={mobile && !open ? true : undefined}>
          <div className="drawer-head">
            <div className="brand">
              <div className="leaf">
                <Icon svg={CAMERA_SVG} />
              </div>
              <div className="main">JAVIER ROSA</div>
              <div className="sub">BUSINESS DASHBOARD</div>
            </div>
            <button type="button" className="menu-btn drawer-close" aria-label="Close menu" onClick={close}>
              {CLOSE_ICON}
            </button>
          </div>
          {nav}
          <div className="signout-box">
            <span>{email}</span>
            <form action="/auth/signout" method="post">
              <button type="submit">Sign out</button>
            </form>
          </div>
          <div className="tagline">
            Stay behind
            <br />
            the lens.
          </div>
        </aside>
        <main className="main-area">{children}</main>
      </div>
    </div>
  );
}
