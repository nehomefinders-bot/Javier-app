import { isGalleryUnlocked } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { relockNow, releaseNow, sendReadyEmailNow } from "../actions";
import { formatTime12 } from "@/lib/time12";

interface Props {
  galleryId: string;
  projectId: string | null;
  photoCount: number;
  accessGranted: boolean;
  customerName: string;
  customerEmail: string | null;
}

const ACTION_LABEL: Record<string, string> = {
  auto_release: "Unlocked by payment",
  manual_release: "Released manually",
  relock: "Manual release undone",
  revoke: "Client access removed",
  grant: "Client access given",
  download: "Client downloaded",
  ready_email: "“Photos ready” email sent",
};

const fmt = (iso: string | null) =>
  iso
    ? `${new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(iso))}, ${formatTime12(iso)}`
    : "—";

/** A7 admin controls: delivery status, manual release, re-lock, ready email, audit log. */
export async function DeliveryPanel({ galleryId, projectId, photoCount, accessGranted, customerName, customerEmail }: Props) {
  const db = createAdminClient();
  const [{ data: g }, { data: log }, { data: invoices }, unlocked] = await Promise.all([
    db
      .from("galleries")
      .select("delivery_status, released_at, released_by, download_count, first_downloaded_at, last_downloaded_at, ready_email_sent_at")
      .eq("id", galleryId)
      .maybeSingle(),
    db
      .from("gallery_access_log")
      .select("id, action, note, actor_id, created_at")
      .eq("gallery_id", galleryId)
      .order("created_at", { ascending: false })
      .limit(8),
    projectId
      ? db.from("invoice_balances").select("balance_cents").eq("project_id", projectId)
      : Promise.resolve({ data: [] as { balance_cents: number }[] }),
    isGalleryUnlocked(galleryId),
  ]);
  if (!g) return null;

  const owing = (invoices ?? []).reduce((n, i) => n + Math.max(0, i.balance_cents ?? 0), 0);
  const hasInvoice = (invoices ?? []).length > 0;
  const manual = Boolean(g.released_at && g.released_by);
  const release = releaseNow.bind(null, galleryId);
  const relock = relockNow.bind(null, galleryId);
  const email = sendReadyEmailNow.bind(null, galleryId);

  let headline: string;
  let detail: string;
  if (!photoCount) {
    headline = "Waiting for photos";
    detail = "Upload photos first. The client sees nothing until there are photos.";
  } else if (unlocked && g.first_downloaded_at) {
    headline = "Delivered: the client downloaded the photos";
    detail = `First download ${fmt(g.first_downloaded_at)} · ${g.download_count} download${g.download_count === 1 ? "" : "s"} so far.`;
  } else if (unlocked) {
    headline = "Unlocked: the client can download full resolution";
    detail = g.released_at
      ? `${manual ? "Released manually" : "Unlocked by payment"} on ${fmt(g.released_at)}. No downloads yet.`
      : "All invoices are paid. No downloads yet.";
  } else {
    headline = "Locked: the client sees watermarked previews only";
    detail = hasInvoice
      ? `${(owing / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })} still owed. It unlocks automatically when paid, or release it now.`
      : "No invoice sent yet. It unlocks when the invoice is paid, or release it now.";
  }

  return (
    <div className="card gl-delivery">
      <div className="gl-delivery-head">
        <div>
          <strong>Delivery</strong>
          <p>
            <span className={`badge ${unlocked ? (g.first_downloaded_at ? "delivered" : "released") : "locked"}`}>
              {unlocked ? (g.first_downloaded_at ? "Downloaded" : "Unlocked") : "Locked"}
            </span>{" "}
            {headline}
          </p>
          <p className="muted">{detail}</p>
          {!accessGranted && <p className="error-text">Client access is removed, so the client can’t open this gallery at all.</p>}
          <p className="muted">
            “Photos ready” email:{" "}
            {g.ready_email_sent_at
              ? `sent ${fmt(g.ready_email_sent_at)} to ${customerEmail ?? customerName}`
              : unlocked
                ? "not sent"
                : "sends automatically when the gallery unlocks"}
          </p>
        </div>

        <div className="gl-delivery-actions">
          {!unlocked && photoCount > 0 && (
            <form action={release} className="stack">
              <input name="note" placeholder="Reason (e.g. paid cash)" maxLength={300} />
              <label className="row muted">
                <input type="checkbox" name="email" defaultChecked /> Email the client
              </label>
              <ConfirmSubmit
                className="gold"
                message={`Release this gallery to ${customerName} now, before payment? They will get full-resolution downloads.`}
              >
                Release now
              </ConfirmSubmit>
            </form>
          )}
          {unlocked && photoCount > 0 && customerEmail && (
            <form action={email}>
              <ConfirmSubmit className="secondary" message={`Send the “Your photos are ready” email to ${customerEmail}?`}>
                {g.ready_email_sent_at ? "Resend “photos ready” email" : "Send “photos ready” email"}
              </ConfirmSubmit>
            </form>
          )}
          {manual && (
            <form action={relock}>
              <ConfirmSubmit
                className="secondary"
                message={
                  owing > 0 || !hasInvoice
                    ? "Undo the manual release? The client goes back to watermarked previews."
                    : "Undo the manual release? All invoices are paid, so the gallery will stay unlocked."
                }
              >
                Undo manual release
              </ConfirmSubmit>
            </form>
          )}
        </div>
      </div>

      {(log ?? []).length > 0 && (
        <details className="gl-log">
          <summary>History</summary>
          <ul>
            {(log ?? []).map((l) => (
              <li key={l.id}>
                <span className="muted">{fmt(l.created_at)}</span> {ACTION_LABEL[l.action] ?? l.action}
                {l.note ? <span className="muted"> · {l.note}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
