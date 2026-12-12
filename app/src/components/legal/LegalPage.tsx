import Image from "next/image";
import { Cormorant_Garamond, Jost } from "next/font/google";
import "./legal.css";

const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--lg-serif",
});
const sans = Jost({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
  variable: "--lg-sans",
});

export const LEGAL_CONTACT = {
  email: "javier@javierrosaphotography.com",
  phone: "(508) 904-0186",
  phoneHref: "tel:+15089040186",
};

/** Shared shell for the public Privacy Policy and Terms pages, styled like /home. */
export function LegalPage({
  eyebrow,
  title,
  updated,
  current,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  current: "privacy" | "terms";
  children: React.ReactNode;
}) {
  return (
    <div className={`lg ${serif.variable} ${sans.variable}`}>
      <header className="lg-header">
        <div className="lg-bar">
          <a className="lg-logo" href="/home" aria-label="Javier Rosa Photography — home">
            <Image src="/home/logo.png" alt="Javier Rosa Photography" width={1200} height={570} priority sizes="(max-width: 600px) 140px, 190px" />
          </a>
          <div className="lg-actions">
            <a className="lg-back" href="/home">
              ← Back to Home
            </a>
            <a className="lg-cta" href="/start">
              Book a Session
            </a>
          </div>
        </div>
      </header>

      <main className="lg-main">
        <p className="lg-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lg-updated">Last Updated: {updated}</p>
        <div className="lg-body">{children}</div>
      </main>

      <footer className="lg-footer">
        <div className="lg-footer-in">
          <a href="/home">Home</a>
          <a href="/privacy" aria-current={current === "privacy" ? "page" : undefined}>
            Privacy Policy
          </a>
          <a href="/terms" aria-current={current === "terms" ? "page" : undefined}>
            Terms &amp; Conditions
          </a>
          <a href={`mailto:${LEGAL_CONTACT.email}`}>{LEGAL_CONTACT.email}</a>
          <a href={LEGAL_CONTACT.phoneHref}>{LEGAL_CONTACT.phone}</a>
        </div>
        <p className="lg-copy">© 2026 Javier Rosa Photography · Fall River, MA</p>
      </footer>
    </div>
  );
}
