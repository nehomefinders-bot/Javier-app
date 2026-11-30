import { BrandHeader } from "@/components/BrandHeader";
import { updatePassword } from "@/app/login/actions";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <>
      <BrandHeader />
      <main className="auth-wrap">
        <div className="auth-card">
          <h1>Set your password</h1>
          <p className="motto">At least 8 characters.</p>
          {error && <p className="alert alert-error">{error}</p>}
          <form action={updatePassword} className="stack">
            <label>
              New password
              <input name="password" type="password" minLength={8} required autoComplete="new-password" />
            </label>
            <button type="submit">Save password</button>
          </form>
        </div>
      </main>
    </>
  );
}
