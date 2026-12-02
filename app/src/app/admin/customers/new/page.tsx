import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { createCustomer } from "../actions";
import { SubmitButton } from "@/components/SubmitButton";

export default async function NewCustomerPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireAdmin();
  const { error } = await searchParams;

  return (
    <AppShell active="clients" email={session.email}>
      <div className="hero">
        <h1>New client</h1>
        <Link href="/admin/customers">← Back to clients</Link>
      </div>
      {error && <p className="alert alert-error">{error}</p>}
      <form action={createCustomer} className="card stack" style={{ maxWidth: 520 }}>
        <label>Full name<input name="full_name" required /></label>
        <label>
          Email (optional)
          <input name="email" type="email" />
        </label>
        <label>Phone<input name="phone" type="tel" /></label>
        <label>Notes<textarea name="notes" /></label>
        <div><SubmitButton>Save client</SubmitButton></div>
      </form>
    </AppShell>
  );
}
