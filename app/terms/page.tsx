// app/terms/page.tsx: Terms of Service, including the data processing (operator) terms POPIA asks for.

import type { Metadata } from "next"
import Link from "next/link"
import { LegalPage } from "@/components/legal/LegalPage"
import { LEGAL } from "@/lib/legal/company"

export const metadata: Metadata = {
  title: "Terms of Service · ZozoApp",
  robots: LEGAL.IS_DRAFT ? { index: false } : undefined,
}

export default function TermsPage() {
  const { PRODUCT, COMPANY_NAME, EMAIL } = LEGAL
  return (
    <LegalPage title="Terms of Service">
      <p>
        These terms are an agreement between {COMPANY_NAME} (&quot;we&quot;, &quot;us&quot;), which runs {PRODUCT}, and the
        business that uses it (&quot;you&quot;).
      </p>

      <h2>1. Accepting these terms</h2>
      <p>You accept them when you tick the box at sign-up or keep using {PRODUCT}. You confirm that you are 18 or older and allowed to act for your business.</p>

      <h2>2. The service</h2>
      <p>{PRODUCT} is made up of modules, such as bookings and queues, shisha, lounges, events, ordering, a customer wallet, staff and payroll, and websites. Each is switched on separately. Anything described as coming soon is not yet part of the service.</p>
      <p>We may add, change or retire features. We will give you reasonable notice of a change that takes away something important you rely on.</p>

      <h2>3. Your account</h2>
      <ul>
        <li>New businesses must be approved by us before modules are switched on.</li>
        <li>Keep your sign-in details and staff PINs safe. You are responsible for what you and your staff do with your account.</li>
        <li>You decide what access each staff member has.</li>
        <li>Tell us quickly if you think someone has got into your account.</li>
      </ul>

      <h2>4. Fees and payment</h2>
      <ul>
        <li>Fees depend on the modules and plans you choose: monthly plans, fees per use and fees per staff member. See <Link href="/pricing">pricing</Link> and what we agreed with you.</li>
        <li>Invoices are issued monthly and are payable within {LEGAL.PAYMENT_DAYS} days.</li>
        <li>We will give at least {LEGAL.PRICE_NOTICE_DAYS} days&apos; notice of a price increase. You may cancel before it applies.</li>
        <li>Fees already paid are not refunded unless the law requires it or we agree in writing.</li>
        <li>If an invoice stays unpaid, we may suspend your account after a written warning of at least {LEGAL.SUSPEND_NOTICE_DAYS} days.</li>
      </ul>

      <h2>5. Your responsibilities</h2>
      <ul>
        <li>Follow the laws that apply to your business, including licensing, age limits, labour, tax and consumer law.</li>
        <li>Make sure the information you enter, such as prices, hours and pay rates, is correct.</li>
        <li>Get any consent the law requires from your customers and staff, and tell them how you use their information.</li>
        <li>Only send WhatsApp messages to people who agreed to receive them, and follow Meta&apos;s WhatsApp Business rules.</li>
        <li>Do not use {PRODUCT} for anything unlawful, abusive or misleading, and do not try to get at other businesses&apos; data or disrupt the service.</li>
      </ul>

      <h2>6. Payments between you and your customers</h2>
      <p>Card payments go through your own account with a payment provider, straight to you. We do not hold that money. Refunds, disputes and your refund policy are your responsibility.</p>
      <p>If you use customer wallet balances, top-ups or deposits, you are responsible to your customers for that money and for any rules that apply to holding it.</p>

      <h2>7. Other companies&apos; services</h2>
      <p>WhatsApp (Meta), payment providers, hosting and AI providers have their own terms, fees and rules. Meta bills you directly for WhatsApp messages. We are not responsible for their outages or rule changes, but we will take reasonable steps to limit the effect on you.</p>

      <h2>8. Rules for particular modules</h2>
      <ul>
        <li><strong>Lounge:</strong> for adults-only venues. You decide who may enter and must comply with all laws that apply. You may not use {PRODUCT} to sell or advertise cannabis, or to take payment for it.</li>
        <li><strong>Shisha:</strong> you are responsible for age limits, smoking laws and any licence your venue needs.</li>
        <li><strong>Payroll:</strong> the figures help you calculate pay. PAYE is an estimate, not a tax filing. Check every figure before paying staff or SARS.</li>
        <li><strong>AI features:</strong> answers, bookings read from messages and voice transcripts can be wrong. Check anything that matters.</li>
      </ul>

      <h2>9. Availability and support</h2>
      <p>We work to keep {PRODUCT} running, but we do not promise that it will never be interrupted or free of errors. It needs an internet connection. Keep a backup way of trading. Contact us at <a href={`mailto:${EMAIL}`}>{EMAIL}</a> for support.</p>

      <h2>10. Ownership</h2>
      <p>We own {PRODUCT}, its software, designs and branding. You own your business data, logos, photos and other content, and allow us to store and show them as needed to provide the service.</p>

      <h2>11. Limits on liability</h2>
      <p>As far as the law allows, we are not liable for indirect losses such as lost profit or lost business, and our total liability is limited to the fees you paid us in the {LEGAL.LIABILITY_MONTHS} months before the claim. You cover us against claims that arise from your breach of these terms or from your dealings with your customers and staff.</p>
      <p>Nothing in these terms removes a right or protection you have under South African law that cannot be removed, including under the Consumer Protection Act where it applies.</p>

      <h2>12. Ending the agreement</h2>
      <ul>
        <li>You may cancel with {LEGAL.CANCEL_NOTICE_DAYS} days&apos; written notice. Fees up to the end of the notice remain payable.</li>
        <li>We may suspend or close an account for a serious breach, unlawful use, a security risk or non-payment.</li>
        <li>You may ask for a copy of your data within {LEGAL.EXPORT_DAYS} days after closing. We delete or anonymise it within {LEGAL.DELETE_DAYS} days after closing, except records the law requires us to keep and copies in backups until they expire.</li>
      </ul>

      <h2>13. Data processing terms</h2>
      <p>For personal information about your customers, members and staff, you are the responsible party and we are your operator under the Protection of Personal Information Act (POPIA). We will:</p>
      <ul>
        <li>process it only to provide the service, on your instructions, or where the law requires;</li>
        <li>keep it confidential and limit access to people who need it;</li>
        <li>take reasonable technical and organisational security measures;</li>
        <li>tell you within {LEGAL.BREACH_HOURS} hours of becoming aware that it may have been accessed or taken without permission, and help you respond;</li>
        <li>help you answer requests to see, correct or delete information;</li>
        <li>use the service providers listed in our <Link href="/privacy">Privacy Policy</Link>, and give notice of changes to that list;</li>
        <li>return or delete the information when the agreement ends, as set out in section 12;</li>
        <li>give you reasonable information to show that we meet these duties.</li>
      </ul>

      <h2>14. General</h2>
      <p>South African law applies and South African courts have jurisdiction. We may update these terms, and will give notice of important changes before they apply. These terms, the Privacy Policy and anything we agree in writing are the whole agreement. If one part cannot be enforced, the rest still applies.</p>
    </LegalPage>
  )
}
