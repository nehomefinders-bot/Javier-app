import type { Metadata } from "next";
import { LegalPage, LEGAL_CONTACT } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms & Conditions – Javier Rosa Photography",
  description: "Terms and conditions for using the Javier Rosa Photography website, booking requests, galleries and photography.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage eyebrow="Javier Rosa Photography" title="Terms & Conditions" updated="December 2026" current="terms">
      <p>
        These Terms &amp; Conditions govern your use of the website of <strong>Javier Rosa Photography</strong> (“we”,
        “us”, or “our”), based in Fall River, Massachusetts. By using this website, you agree to these terms.
      </p>

      <h2>1. Acceptance and website use</h2>
      <p>
        You agree to use this website only for lawful purposes and not to interfere with its operation or security, attempt
        unauthorized access, or misuse any content on it.
      </p>

      <h2>2. Booking requests and confirmation</h2>
      <p>
        Requests submitted through the online booking or inquiry form are inquiries only. A request does not reserve a
        date or create a booking until it has been confirmed by Javier Rosa Photography. Confirmed bookings are governed by
        the client agreement signed by you and Javier Rosa Photography. If there is any conflict between these terms and a
        signed client agreement, the signed agreement controls.
      </p>

      <h2>3. Intellectual property and photography copyright</h2>
      <p>
        All photographs, films, text, logos, and other content on this website, and all work delivered to clients, remain
        the copyrighted property of Javier Rosa Photography unless otherwise agreed in writing. Client usage rights for
        delivered photographs and films are set out in the signed client agreement. You may not copy, reproduce, or
        distribute website content without written permission.
      </p>

      <h2>4. Client galleries and downloads</h2>
      <p>
        Client galleries are provided for the client’s personal use, subject to the signed client agreement and any
        payment or access conditions that apply. Please keep gallery links private. We are not responsible for access
        issues caused by sharing links with others.
      </p>

      <h2>5. Cancellations and rescheduling</h2>
      <p>
        Cancellations, rescheduling, retainers, and refunds are governed by the signed booking agreement between you and
        Javier Rosa Photography.
      </p>

      <h2>6. Third-party links</h2>
      <p>
        This website may link to third-party websites or services, such as social media or payment pages. We do not control
        and are not responsible for the content, policies, or practices of those third parties.
      </p>

      <h2>7. Disclaimer and limitation of liability</h2>
      <p>
        This website and its content are provided “as is” without warranties of any kind, to the fullest extent permitted
        by law. To the fullest extent permitted by law, Javier Rosa Photography is not liable for any indirect,
        incidental, or consequential damages arising from your use of this website. Nothing in these terms limits any
        rights you have under your signed client agreement or under applicable law.
      </p>

      <h2>8. Governing law</h2>
      <p>
        These terms are governed by the laws of the Commonwealth of Massachusetts, without regard to conflict-of-law
        principles.
      </p>

      <h2>9. Changes to these terms</h2>
      <p>
        We may update these Terms &amp; Conditions from time to time. Changes will be posted on this page with an updated
        “Last Updated” date. Continued use of the website after changes means you accept the updated terms.
      </p>

      <h2>10. Contact us</h2>
      <p>If you have questions about these terms, please contact:</p>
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
