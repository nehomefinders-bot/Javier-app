import { BrandHeader } from "@/components/BrandHeader";
import Link from "next/link";

export const metadata = { title: "Payment link – Javier Rosa Photography" };

/** /pay with no token is not a valid invoice link. */
export default function PayMissingTokenPage() {
  return (
    <>
      <BrandHeader />
      <main className="auth-wrap">
        <div className="auth-card card stack" style={{ maxWidth: 480, textAlign: "center" }}>
          <h1>This payment link isn&apos;t valid</h1>
          <p className="muted">
            Please use the link from your invoice email. If you can&apos;t find it, contact Javier Rosa Photography
            and we&apos;ll send it again.
          </p>
          <p>
            <Link href="/login">Sign in</Link>
          </p>
        </div>
      </main>
    </>
  );
}
