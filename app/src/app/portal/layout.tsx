import { BrandHeader } from "@/components/BrandHeader";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.profile.role === "admin") {
    return (
      <>
        <BrandHeader />
        <div className="portal">
          <div className="portal-bar">
            <span className="muted">Signed in as {session.email}</span>
            <form action="/auth/signout" method="post">
              <button type="submit" className="secondary">Sign out</button>
            </form>
          </div>
          <div className="card stack" style={{ maxWidth: 560 }}>
            <h1>Customer portal</h1>
            <p>
              This page is for clients. As an admin, use the dashboard to manage bookings, galleries, and invoices.
            </p>
            <p>
              <Link className="button" href="/admin">Go to the dashboard</Link>
            </p>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <BrandHeader />
      <div className="portal">
        <div className="portal-bar">
          <span className="muted">Signed in as {session.email}</span>
          <form action="/auth/signout" method="post">
            <button type="submit" className="secondary">Sign out</button>
          </form>
        </div>
        {children}
      </div>
    </>
  );
}
