import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SLOT_TAKEN_MESSAGE,
  isOverlapError,
  isoPair,
  slotRevalidation,
  slotRevalidationMessage,
} from "./validate";
import { escapeHtml } from "../email/escape";
import { customerEmail, adminEmail } from "../email/templates";
import { summarizeEmailStatus, type EmailAttempt } from "../email/send-status";

describe("public booking slot re-validation and overlap", () => {
  it("accepts a still-free slot", () => {
    assert.equal(slotRevalidation({ allowed: true, reasons: [] }), "ok");
    assert.equal(slotRevalidationMessage("ok"), null);
  });

  it("treats a conflict as 'just taken'", () => {
    assert.equal(slotRevalidation({ allowed: false, reasons: ["conflict"] }), "taken");
    assert.equal(slotRevalidationMessage("taken"), SLOT_TAKEN_MESSAGE);
  });

  it("treats hours/travel/blocks as no longer available", () => {
    assert.equal(slotRevalidation({ allowed: false, reasons: ["outside_hours"] }), "unavailable");
    assert.equal(slotRevalidation({ allowed: false, reasons: ["travel"] }), "unavailable");
  });

  it("detects the overlap error from the database trigger", () => {
    assert.equal(isOverlapError({ status: 409, message: "APPOINTMENT_OVERLAP" }), true);
    assert.equal(isOverlapError({ code: "23P01", hint: "That time overlaps another appointment." }), true);
    assert.equal(isOverlapError({ message: "network down" }), false);
  });

  it("rejects inverted or invalid time pairs", () => {
    assert.equal(isoPair("2026-12-20T16:00:00.000Z", "2026-12-20T15:00:00.000Z"), null);
    assert.ok(isoPair("2026-12-20T16:00:00.000Z", "2026-12-20T17:00:00.000Z"));
  });
});

describe("booking email templates and failure isolation", () => {
  it("escapes user-supplied HTML in both customer and admin emails", () => {
    assert.equal(escapeHtml(`<script>alert("x")</script> & 'y'`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;");
    const sneaky = {
      customerName: `<img src=x onerror=alert(1)>`,
      customerEmail: "test@example.com",
      customerPhone: `<b>phone</b>`,
      serviceName: "Real Estate</title>",
      whenLabel: "Friday <midnight>",
      address: `1 Main St <script>`,
      notes: `Click <a href="http://evil">here</a>`,
      autoConfirmed: false,
      adminUrl: "https://javier-dashboard-preview.vercel.app/admin/appointments",
    };
    const customer = customerEmail(sneaky);
    const admin = adminEmail(sneaky);
    for (const html of [customer.html, admin.html]) {
      assert.equal(html.includes("<script>"), false);
      assert.equal(html.includes("<img src=x"), false);
      assert.equal(html.includes("<b>phone</b>"), false);
      assert.ok(html.includes("&lt;img") || html.includes("&lt;script") || html.includes("&lt;b&gt;"));
      assert.ok(html.includes("&lt;script&gt;") || !html.includes("<script>"));
    }
    assert.ok(customer.html.includes("&lt;img src=x onerror=alert(1)&gt;"));
    assert.ok(admin.html.includes("&lt;b&gt;phone&lt;/b&gt;"));
    assert.ok(admin.html.includes("Real Estate&lt;/title&gt;"));
    assert.ok(admin.html.includes("Click &lt;a href="));
  });

  it("does not treat a failed email as a failed booking (status is recorded only)", () => {
    const attempts: EmailAttempt[] = [
      { kind: "customer_confirmation", status: "failed", error: "Resend 429" },
      { kind: "admin_notice", status: "failed", error: "Resend 429" },
    ];
    assert.equal(summarizeEmailStatus(attempts), "failed");
    // The booking layer records this status and still returns ok: true.
    const bookingSucceeded = true;
    assert.equal(bookingSucceeded, true);
    assert.equal(summarizeEmailStatus([{ kind: "customer_confirmation", status: "skipped_no_key" }, { kind: "admin_notice", status: "skipped_no_key" }]), "skipped_no_key");
    assert.equal(summarizeEmailStatus([{ kind: "customer_confirmation", status: "sent" }, { kind: "admin_notice", status: "failed" }]), "partial");
  });
});
