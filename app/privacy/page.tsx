// app/privacy/page.tsx: Privacy Policy (POPIA). Keep it true: when the app starts collecting something new
// or using a new service provider, add it here and change VERSION in lib/legal/company.ts.

import type { Metadata } from "next"
import Link from "next/link"
import { LegalPage } from "@/components/legal/LegalPage"
import { LEGAL } from "@/lib/legal/company"

export const metadata: Metadata = {
  title: "Privacy Policy · ZozoApp",
  robots: LEGAL.IS_DRAFT ? { index: false } : undefined,
}

export default function PrivacyPage() {
  const { PRODUCT, COMPANY_NAME, EMAIL, INFORMATION_OFFICER } = LEGAL
  return (
    <LegalPage title="Privacy Policy">
      <p>This policy explains how {COMPANY_NAME} handles personal information in {PRODUCT}, under the Protection of Personal Information Act (POPIA).</p>

      <h2>1. Our two roles</h2>
      <ul>
        <li><strong>Businesses that sign up with us:</strong> we decide how their account information is used, so we are the responsible party.</li>
        <li><strong>Their customers, members and staff:</strong> the business decides why and how the information is used. We process it for that business as its operator. If you booked, queued, ordered or joined through a business, contact that business first.</li>
      </ul>
      <p>
        Privacy contact{INFORMATION_OFFICER ? ` (Information Officer: ${INFORMATION_OFFICER})` : ""}:{" "}
        <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
      </p>

      <h2>2. What we collect</h2>
      <ul>
        <li><strong>Account holders:</strong> name, email, sign-in details, business details and invoices.</li>
        <li><strong>Customers of a business:</strong> name, phone number, bookings, queue visits, orders, tickets, payments, wallet records, WhatsApp messages and marketing choices.</li>
        <li><strong>Voice notes,</strong> where a customer sends one and the business uses voice features. Recordings are only kept if the business switches that on.</li>
        <li><strong>Lounge members:</strong> membership details, age confirmation, ID check records, house rule acceptance, visits and bans.</li>
        <li><strong>Staff:</strong> name, contact details, role, clock-in times, shifts, leave, pay, ID number and bank details where the business uses payroll.</li>
        <li><strong>Technical information:</strong> basic device and request information and logs, used to run and protect the service.</li>
      </ul>

      <h2>3. Where it comes from and whether you must give it</h2>
      <p>It comes from you, from the business you deal with, and from WhatsApp and payment providers when you use them. Some information is needed for a service to work: for example, we cannot send a booking reminder without a phone number. Marketing messages are optional.</p>

      <h2>4. Why we use it</h2>
      <ul>
        <li>To provide the service a business or customer asked for.</li>
        <li>To bill and support businesses.</li>
        <li>To keep the service secure and prevent fraud and abuse.</li>
        <li>To meet legal duties.</li>
        <li>To tell businesses about our own services, where the law allows. You can opt out at any time.</li>
      </ul>
      <p>We do not sell personal information.</p>

      <h2>5. Who we share it with</h2>
      <ul>
        <li>The business you deal with.</li>
        <li>Supabase (database, sign-in and file storage) and Vercel (hosting).</li>
        <li>Meta (WhatsApp messages).</li>
        <li>The payment provider the business connects, such as Yoco, Paystack, PayFast, Ozow or Peach Payments.</li>
        <li>AI providers (Anthropic and OpenAI), which receive message text or voice notes when AI or voice features are used.</li>
        <li>Authorities, where the law requires it.</li>
      </ul>

      <h2>6. Information leaving South Africa</h2>
      <p>Some providers store or process information outside South Africa. Our database is hosted in the European Union (Ireland). We only allow such transfers where POPIA permits them, for example where the recipient is bound by law or agreement to protect the information adequately, or where the transfer is needed to provide the service you asked for.</p>

      <h2>7. How long we keep it</h2>
      <ul>
        <li>Business data is kept while the account is open, then deleted or anonymised within {LEGAL.DELETE_DAYS} days after it closes.</li>
        <li>Some businesses choose shorter periods, for example for voice recordings and lounge check-in logs.</li>
        <li>Financial and other records are kept as long as the law requires.</li>
        <li>Backup copies remain until they expire.</li>
      </ul>

      <h2>8. Security</h2>
      <p>We use measures such as encrypted connections, access rules that separate one business&apos;s data from another&apos;s, and staff access levels. No system is perfectly secure. If personal information is accessed or taken without permission, we will notify the affected business, and where POPIA requires it the Information Regulator and the people affected.</p>

      <h2>9. Cookies and browser storage</h2>
      <p>We use cookies to keep you signed in, and browser storage to remember device settings. Public business websites count visits and WhatsApp taps as daily totals, without storing who visited. If you block cookies, you will not be able to sign in.</p>

      <h2>10. Children</h2>
      <p>Business accounts are for people 18 and older. Lounge features are for adults only. A business that handles a child&apos;s information must have the permission the law requires.</p>

      <h2>11. Your rights</h2>
      <p>You may ask what information is held about you, ask to correct or delete it, object to its use, withdraw consent and stop marketing messages (reply STOP on WhatsApp). Email <a href={`mailto:${EMAIL}`}>{EMAIL}</a> or contact the business you dealt with. We may need to confirm who you are.</p>
      <p>You may also complain to the Information Regulator at <a href="mailto:POPIAComplaints@inforegulator.org.za">POPIAComplaints@inforegulator.org.za</a> or 010 023 5200. See <a href="https://inforegulator.org.za/" rel="noreferrer">inforegulator.org.za</a>.</p>

      <h2>12. Changes</h2>
      <p>We may update this policy. The version date is shown at the top, and we will give notice of important changes. See also our <Link href="/terms">Terms of Service</Link>.</p>
    </LegalPage>
  )
}
