import Link from "next/link";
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

/**
 * Same header + sidebar as the dashboard (src/index.html), for the real
 * database-backed pages. `active` is the sidebar key to highlight.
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
  return (
    <div className="screen">
      <BrandHeader />
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <div className="leaf">
              <Icon svg={CAMERA_SVG} />
            </div>
            <div className="main">JAVIER ROSA</div>
            <div className="sub">BUSINESS DASHBOARD</div>
          </div>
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
                    {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    {inner}
                  </a>
                );
              }
              return (
                <Link key={item.key} href={item.href} className={className}>
                  {inner}
                </Link>
              );
            })}
          </nav>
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
