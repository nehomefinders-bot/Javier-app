import { marked } from "marked";
import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { USER_MANUAL_MD } from "@/content/user-manual";
import { PrintButton } from "./PrintButton";
import "./help.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help & Tutorial – Javier Rosa Photography" };

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The manual is our own trusted text, rendered once per request. */
function renderManual() {
  const html = marked.parse(USER_MANUAL_MD, { async: false }) as string;
  const toc: { id: string; text: string }[] = [];
  const withIds = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_m, inner: string) => {
    const id = slug(inner);
    toc.push({ id, text: inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&") });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html: withIds, toc };
}

export default async function HelpPage() {
  const session = await requireAdmin();
  const { html, toc } = renderManual();

  return (
    <AppShell active="help" email={session.email}>
      <div className="hp">
        <header className="hp-head">
          <div>
            <h1>Help &amp; Tutorial</h1>
            <p className="muted">Watch the 4-minute video tour, or look anything up in the user manual below.</p>
          </div>
        </header>

        <section className="card hp-video">
          <h2>Video tutorial</h2>
          <p className="muted">10 short chapters with voiceover: sign in, setup, dashboard, bookings, clients, photos, invoices, delivery, the client view and mileage.</p>
          <video
            controls
            preload="metadata"
            playsInline
            poster="/help/app-tutorial-poster.jpg"
            src="/help/app-tutorial.mp4"
          >
            Your browser can’t play this video. <a href="/help/app-tutorial.mp4">Download it</a> instead.
          </video>
          <p className="hp-actions">
            <a href="/help/app-tutorial.mp4" download="App-Tutorial.mp4">Download the video</a>
          </p>
        </section>

        <section className="card hp-manual">
          <div className="hp-manual-head">
            <h2>User manual</h2>
            <PrintButton />
          </div>
          <nav className="hp-toc" aria-label="Manual sections">
            {toc.map((t) => (
              <a key={t.id} href={`#${t.id}`}>
                {t.text}
              </a>
            ))}
          </nav>
          <article className="hp-doc" dangerouslySetInnerHTML={{ __html: html }} />
        </section>
      </div>
    </AppShell>
  );
}
