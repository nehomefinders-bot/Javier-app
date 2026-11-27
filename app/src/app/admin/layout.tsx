import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { signOut } from "@/app/login/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Javier Rosa Photography</div>
        <nav>
          <Link href="/admin">Dashboard</Link>
          <Link href="/admin/customers">Customers</Link>
          {/* A5 to A8 (Aileen) and Peter's modules add links here */}
          <span className="muted" style={{ padding: "0.45rem 0.6rem", fontSize: "0.85rem" }}>
            Calendar, galleries and invoices are coming soon
          </span>
        </nav>
        <form action={signOut} className="signout">
          <p className="muted" style={{ fontSize: "0.8rem", margin: "0 0 0.4rem" }}>{session.email}</p>
          <button type="submit" className="secondary">Sign out</button>
        </form>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
