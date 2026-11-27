import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createCustomer } from "../actions";

export default async function NewCustomerPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();
  const { error } = await searchParams;

  return (
    <>
      <div className="page-header">
        <h1>New customer</h1>
        <Link href="/admin/customers">Back to customers</Link>
      </div>
      {error && <p className="alert alert-error">{error}</p>}
      <form action={createCustomer} className="card stack" style={{ maxWidth: 520 }}>
        <label>Full name<input name="full_name" required /></label>
        <label>Email<input name="email" type="email" required /></label>
        <label>Phone<input name="phone" type="tel" /></label>
        <label>Notes<textarea name="notes" /></label>
        <div><button type="submit">Save customer</button></div>
      </form>
    </>
  );
}
