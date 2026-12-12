import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy – Javier Rosa Photography",
  description: "How Javier Rosa Photography collects, uses and protects the information you share through this website and booking form.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="Javier Rosa Photography" title="Privacy Policy" updated="December 2026" current="privacy">
      <p>
        This Privacy Policy explains how <strong>Javier Rosa Photography</strong> (“we”, “us”, or “our”), based in Fall
        River, Massachusetts, collects, uses, and protects information when you visit this website or contact us through
        our booking and inquiry form.
      </p>

      <h2>1. Information we collect</h2>
      <p>When you send a booking request or inquiry, we may collect the details you choose to provide, such as:</p>
      <ul>
        <li>Your name and, where relevant, your partner’s name</li>
        <li>Your email address and phone number</li>
        <li>The type of session or event you are planning</li>
        <li>Event or shoot details, such as the date, venue or location, and guest count</li>
        <li>Any other information you include in your message</li>
      </ul>
      <p>
        We may also collect basic technical information automatically when you use the website, as described under
        “Cookies and server logs” below.
      </p>

      <h2>2. How we use your information</h2>
      <p>We use the information you provide to:</p>
      <ul>
        <li>Respond to your inquiry and check availability</li>
        <li>Schedule and manage your session or event</li>
        <li>Communicate with you about your booking</li>
        <li>Deliver your photos through your client gallery</li>
        <li>Prepare and send invoices and process payments</li>
        <li>Improve our website and services</li>
      </ul>
      <p>We do not sell your personal information.</p>

      <h2>3. Third-party service providers</h2>
      <p>
        We use trusted third-party providers to run our business, which may include website hosting, email delivery,
        calendar and scheduling tools, online gallery hosting, and payment processing. These providers only receive the
        information needed to perform their services and are expected to protect it. Payment card details are handled by
        the payment processor and are not stored by us.
      </p>

      <h2>4. Cookies and server logs</h2>
      <p>
        Like most websites, ours may use cookies or similar technologies to keep the site working and to remember basic
        preferences. Our hosting provider may also keep standard server logs, such as IP address, browser type, pages
        visited, and the date and time of visits, to keep the site secure and working properly. You can control cookies
        through your browser settings.
      </p>

      <h2>5. Data retention and security</h2>
      <p>
        We keep personal information only for as long as needed to provide our services, meet legal, tax, and accounting
        requirements, and resolve any disputes. We use reasonable administrative and technical safeguards to protect your
        information, but no method of transmission or storage over the internet is completely secure.
      </p>

      <h2>6. Your privacy rights</h2>
      <p>
        You may ask to access, correct, or delete the personal information we hold about you. To make a request, email us
        at <a href={`mailto:${LEGAL_CONTACT.email}`}>{LEGAL_CONTACT.email}</a>. We may need to verify your identity before
        acting on a request, and some information may need to be kept where required by law.
      </p>

      <h2>7. Children’s privacy</h2>
      <p>
        This website is not directed to children under 13, and we do not knowingly collect personal information from
        children under 13. If you believe a child has provided us with personal information, please contact us and we will
        delete it.
      </p>

      <h2>8. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy from time to time. Any changes will be posted on this page with an updated “Last
        Updated” date.
      </p>

      <h2>9. Contact us</h2>
      <p>If you have questions about this Privacy Policy, please contact:</p>
      <p>
        <strong>Javier Rosa Photography</strong>
        <br />
        Fall River, MA
        <br />
        Email: <a href={`mailto:${LEGAL_CONTACT.email}`}>{LEGAL_CONTACT.email}</a>
        <br />
        Phone: <a href={LEGAL_CONTACT.phoneHref}>{LEGAL_CONTACT.phone}</a>
      </p>
    </LegalPage>
  );
}
