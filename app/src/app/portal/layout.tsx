import { requireCustomer } from "@/lib/auth";
import { signOut } from "@/app/login/actions";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireCustomer();
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "1.5rem 1rem" }}>
      <header className="row" style={{ justifyContent: "space-between", marginBottom: "1.5rem" }}>
        <strong>Javier Rosa Photography</strong>
        <form action={signOut} className="row">
          <span className="muted" style={{ fontSize: "0.85rem" }}>{session.email}</span>
          <button type="submit" className="secondary">Sign out</button>
        </form>
      </header>
      {children}
    </div>
  );
}
