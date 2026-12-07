import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="8 December 2026">
      <p>
        CricAuction is used by local cricket leagues to register players, run player auctions and keep match records. This page explains what
        information we collect, why, and who can see it.
      </p>
      <section className="space-y-2">
        <h2>Information we collect</h2>
        <ul>
          <li><strong>Account:</strong> your name and email address. If you sign in with Google we receive only your name, email address and profile picture.</li>
          <li><strong>Player Passport:</strong> photo, playing role, batting and bowling style and city that you enter.</li>
          <li><strong>Tournament registration:</strong> mobile number, date of birth, jersey details, and the payment screenshot / transaction reference you upload.</li>
          <li><strong>Cricket activity:</strong> auction results, match statistics entered by scorers, awards and certificates.</li>
          <li><strong>Optional uploads:</strong> highlight videos or video links you choose to add.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2>How we use it</h2>
        <ul>
          <li>To create your account and permanent Player Passport.</li>
          <li>To let tournament organisers verify your payment, approve your registration and run the auction.</li>
          <li>To show your public profile, statistics and achievements, and to send you notifications about your registrations, auctions and matches.</li>
        </ul>
        <p>We do not sell your information and we do not use it for advertising.</p>
      </section>
      <section className="space-y-2">
        <h2>Who can see your information</h2>
        <ul>
          <li><strong>Public:</strong> your Player Passport (name, photo, role, styles, city, verified statistics, achievements) unless you hide it, and approved highlight videos set to public.</li>
          <li><strong>Organisers of tournaments you register for:</strong> your mobile number, date of birth, jersey details and payment screenshot.</li>
          <li><strong>Team owners in your tournaments:</strong> your passport, statistics and highlights shared with teams.</li>
          <li>Your mobile number, date of birth and payment screenshots are never shown publicly.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2>Where it is stored</h2>
        <p>
          Data is stored securely with our hosting providers (Supabase for the database and files, Vercel for the website). Access is controlled by
          security rules so that each person only sees what they are allowed to see.
        </p>
      </section>
      <section className="space-y-2">
        <h2>Your choices</h2>
        <ul>
          <li>Edit your passport and account details at any time from <em>My Passport</em> and <em>Account settings</em>.</li>
          <li>Hide your passport from the public player list, hide individual badges, and choose which notifications you receive.</li>
          <li>To delete your account and data, contact the organiser of your tournament or the site administrator.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2>Changes</h2>
        <p>If this policy changes we will update the date at the top of this page.</p>
      </section>
    </LegalPage>
  );
}
