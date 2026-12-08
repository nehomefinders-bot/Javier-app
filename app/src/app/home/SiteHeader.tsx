"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "#services", label: "Services" },
  { href: "#portfolio", label: "Portfolio" },
  { href: "#about", label: "About" },
  { href: "#booking", label: "How booking works" },
  { href: "#contact", label: "Contact" },
];

/** Sticky site header: transparent over the hero, solid after scrolling. Mobile burger menu. */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className={`sh-header${scrolled || open ? " is-solid" : ""}`}>
      <div className="sh-bar">
        <a className="sh-logo" href="#top" aria-label="Javier Rosa Photography — back to top">
          <Image src="/home/logo.png" alt="Javier Rosa Photography" width={1200} height={570} priority sizes="(max-width: 600px) 150px, 210px" />
        </a>
        <nav className="sh-nav" aria-label="Primary">
          <ul>
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href}>{l.label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <a className="sh-cta" href="/start">
          Book a Session
        </a>
        <button
          type="button"
          className={`sh-burger${open ? " is-open" : ""}`}
          aria-expanded={open}
          aria-controls="sh-mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>
      <div id="sh-mobile-menu" className={`sh-mobile${open ? " is-open" : ""}`} hidden={!open}>
        <nav aria-label="Mobile">
          <ul>
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => setOpen(false)}>
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <a className="sh-cta sh-cta-block" href="/start" onClick={() => setOpen(false)}>
          Book a Session
        </a>
      </div>
    </header>
  );
}
