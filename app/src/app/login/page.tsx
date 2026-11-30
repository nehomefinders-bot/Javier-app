import { BrandHeader } from "@/components/BrandHeader";
import { sendMagicLink, sendPasswordReset, signInWithPassword } from "./actions";

export const metadata = { title: "Sign in | Javier Rosa Photography" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; sent?: string; reset?: string }>;
}) {
  const { next = "/", error, sent, reset } = await searchParams;

  return (
    <>
      <BrandHeader />
      <main className="auth-wrap">
        <div className="auth-card">
          <h1>Welcome back</h1>
          <p className="motto">Stay behind the lens.</p>

          {error && <p className="alert alert-error">{error}</p>}
          {sent && <p className="alert">Check your email for a sign-in link. It can take a minute, and may land in Spam.</p>}
          {reset && <p className="alert">If that email has an account, a reset link is on its way.</p>}

          <form action={signInWithPassword} className="stack">
            <input type="hidden" name="next" value={next} />
            <label>
              Email
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <label>
              Password
              <input name="password" type="password" required autoComplete="current-password" />
            </label>
            <button type="submit">Sign in</button>
          </form>

          <div className="divider">or</div>

          <form action={sendMagicLink} className="stack">
            <input type="hidden" name="next" value={next} />
            <label>
              Email me a sign-in link
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <button type="submit" className="secondary">Send magic link</button>
          </form>

          <details className="forgot">
            <summary>Forgot password?</summary>
            <form action={sendPasswordReset} className="stack">
              <input name="email" type="email" required placeholder="you@example.com" />
              <button type="submit" className="secondary">Send reset link</button>
            </form>
          </details>
        </div>
      </main>
    </>
  );
}
