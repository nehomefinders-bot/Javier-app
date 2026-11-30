import { BrandHeader } from "@/components/BrandHeader";
import { requireCustomer } from "@/lib/auth";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireCustomer();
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
