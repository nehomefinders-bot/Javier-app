import { updatePassword } from "@/app/login/actions";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="auth-page">
      <div className="card auth-card">
        <h1>Set a new password</h1>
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
  );
}
