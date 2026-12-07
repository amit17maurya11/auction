import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="8 December 2026">
      <p>By creating an account or registering for a tournament on CricAuction you agree to these terms.</p>
      <section className="space-y-2">
        <h2>Your account</h2>
        <ul>
          <li>Give your real name and correct details. Organisers may reject registrations with false information.</li>
          <li>Keep your password safe. You are responsible for activity on your account.</li>
          <li>One Player Passport per person.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2>Tournaments, fees and auctions</h2>
        <ul>
          <li>Each tournament is run by its organisers. They set the fee, approve players and run the auction and matches.</li>
          <li>Registration fees are paid directly to the organiser (for example by UPI). CricAuction does not handle payments; refunds are decided by the organiser.</li>
          <li>Auction bids are placed by team owners and final decisions (sold / unsold) are made by the organisers.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2>Content you upload</h2>
        <ul>
          <li>Only upload photos, screenshots and videos that you have the right to share.</li>
          <li>Organisers may remove content that is offensive, misleading or unrelated to cricket.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2>Fair use</h2>
        <p>Do not misuse the website, try to access other people&apos;s data, or interfere with auctions or scores. Accounts that do may be removed.</p>
      </section>
      <section className="space-y-2">
        <h2>No warranty</h2>
        <p>
          The website is provided as it is. We work to keep it available and accurate, but we are not responsible for decisions made by tournament
          organisers or for interruptions of the service.
        </p>
      </section>
      <section className="space-y-2">
        <h2>Changes</h2>
        <p>We may update these terms. The date at the top shows the latest version.</p>
      </section>
    </LegalPage>
  );
}
