import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appointmentEmailNotice,
  emailStatusLabel,
  isFailedOrSkippedEmail,
  showResendEmailButton,
} from "./send-status";

describe("booking email status wording and Resend button", () => {
  it("says the sending domain is not verified yet when delivery failed", () => {
    assert.equal(emailStatusLabel("failed"), "Email not sent: sending domain not verified yet");
    assert.equal(isFailedOrSkippedEmail("failed"), true);
  });

  it("keeps a clear no-key message for skipped_no_key", () => {
    assert.equal(emailStatusLabel("skipped_no_key"), "Email not sent (no key)");
    assert.equal(isFailedOrSkippedEmail("skipped_no_key"), true);
  });

  it("surfaces the failed/skipped wording a requested public booking panel would render", () => {
    assert.equal(
      appointmentEmailNotice({ email_status: "failed", source: "booking" }),
      "Email not sent: sending domain not verified yet",
    );
    assert.equal(
      appointmentEmailNotice({ email_status: "skipped_no_key", source: "booking" }),
      "Email not sent (no key)",
    );
    assert.equal(appointmentEmailNotice({ email_status: null, source: "booking" }), "Email not sent");
    assert.equal(appointmentEmailNotice({ email_status: null, source: "admin" }), null);
  });

  it("shows Resend email for failed, skipped, and requested public bookings", () => {
    assert.equal(showResendEmailButton({ email_status: "failed", source: "booking" }), true);
    assert.equal(showResendEmailButton({ email_status: "skipped_no_key", source: "booking" }), true);
    assert.equal(showResendEmailButton({ email_status: "partial", source: "booking" }), true);
    assert.equal(showResendEmailButton({ email_status: null, source: "booking" }), true);
    assert.equal(showResendEmailButton({ email_status: null, source: "intake" }), true);
    assert.equal(showResendEmailButton({ status: "requested", email_status: "skipped_no_key", source: "booking" } as { email_status: string; source: string }), true);
    assert.equal(showResendEmailButton({ email_status: null, source: "admin" }), false);
    assert.equal(showResendEmailButton({ email_status: null, source: "google" }), false);
  });
});
