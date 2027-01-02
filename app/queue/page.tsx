import Link from "next/link"
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  Clock3,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Zap,
} from "lucide-react"
import styles from "./queueLanding.module.css"
import { QueueFooter } from "./QueueFooter"
import { QueueNav } from "./QueueNav"
import { INDUSTRY_PAGES, industryHref } from "./industryPages"
import { HeroShowcase } from "./HeroShowcase"
import { BookingJourney } from "./BookingJourney"
import { FeatureShowcase } from "./FeatureShowcase"
import { OVERVIEW_FEATURES } from "./featureData"
import showcase from "./featureShowcase.module.css"

const faqs = [
  ["Can customers send voice notes?", "Yes, when voice notes are switched on for your shop. The assistant shows what it heard, and anything that confirms, pays or cancels still needs a tap or a typed answer. It uses AI and counts towards your monthly AI budget."],
  ["How do booked customers check in?", "Staff can scan the QR code on their booking ticket with a phone. Branded QR tickets are part of the Business plan."],
  ["Do you send appointment reminders?", "Yes, on WhatsApp. You switch reminders on and choose how long before the appointment they go out."],
  ["Do I need a new WhatsApp number?", "You connect a WhatsApp number that belongs to your business through Meta’s official Cloud API. A number currently used in the regular WhatsApp app may need to be migrated, so talk to us before making changes."],
  ["Do customers need WhatsApp?", "No. The kiosk works with just a name and phone number. Customers can optionally choose WhatsApp updates; consent is never pre-selected."],
  ["Can two customers book the same person at once?", "No. Overlapping bookings are rejected at the database level, including when two customers confirm at the same moment."],
  ["What happens when a day is fully booked?", "Customers can join a waitlist. When a slot opens, the next person is notified and can claim it themselves."],
  ["Can I take a deposit?", "Yes. On the Business plan, connect a supported payment provider and choose whether to collect a deposit, full payment, or payment after the service."],
  ["Do I get a website for my business?", "Yes. The Business plan includes a branded booking and queue page with your services, prices, opening hours, and live booking links. Publish it on a free address or your own domain."],
  ["Can I sell products at the counter?", "Yes, with Till, our point of sale, included in the Business plan. Sell services and products on one sale, take cash, card or EFT, and tracked stock counts down. Card and EFT are recorded, and charged on your own machine or bank. Ask us to switch it on."],
]

function ProductPreview() {
  return <div className={styles.visual} aria-label="ZozoQueue live queue dashboard preview">
    <div className={styles.visualGlow} />
    <div className={styles.floatNote}><span className={styles.noteIcon}><MessageCircle size={17} /></span><span><strong>Booking confirmed</strong><small>WhatsApp · just now</small></span><Check size={16} className={styles.noteCheck} /></div>
    <div className={styles.dashboard}>
      <div className={styles.dashTop}><div className={styles.dashBrand}><span className={styles.miniMark}>z</span><span>Today at Mzido&apos;s</span></div><span className={styles.live}><i /> LIVE</span></div>
      <div className={styles.dashGreeting}>Good morning, Mzido <span>✳</span><small>Here&apos;s your shop at a glance.</small></div>
      <div className={styles.metricGrid}><div className={styles.metric}><span>Today&apos;s visits</span><strong>24</strong><small><span>↑ 18%</span> vs last week</small></div><div className={styles.metric}><span>In the queue</span><strong>06</strong><small>Avg. wait <b>12 min</b></small></div><div className={styles.metric}><span>Appointments</span><strong>08</strong><small>Next at <b>10:30</b></small></div></div>
      <div className={styles.queueHead}><strong>Live queue</strong><a href="#how">View all <ArrowUpRight size={12} /></a></div>
      <div className={styles.queueRow}><span className={styles.queueNumber}>01</span><span className={styles.avatar}>NP</span><span className={styles.customer}>Naledi P.<small>Haircut · 10:15</small></span><span className={styles.channel}><MessageCircle size={12} /> WhatsApp</span><span className={styles.status}>Next</span></div>
      <div className={styles.queueRow}><span className={styles.queueNumber}>02</span><span className={`${styles.avatar} ${styles.avatarAlt}`}>ZD</span><span className={styles.customer}>Zinhle D.<small>Walk-in · 10:22</small></span><span className={styles.channel}><Smartphone size={12} /> Kiosk</span><span className={`${styles.status} ${styles.statusWaiting}`}>Waiting</span></div>
      <div className={styles.queueRow}><span className={styles.queueNumber}>03</span><span className={`${styles.avatar} ${styles.avatarThird}`}>TM</span><span className={styles.customer}>Thabo M.<small>Beard trim · 10:28</small></span><span className={styles.channel}><MessageCircle size={12} /> WhatsApp</span><span className={`${styles.status} ${styles.statusWaiting}`}>Waiting</span></div>
      <div className={styles.dashFoot}><span><span className={styles.greenDot} /> All systems running</span><span>Updated just now</span></div>
    </div>
    <div className={styles.floatMini}><span className={styles.miniClock}><Clock3 size={17} /></span><span><strong>12 min</strong><small>average wait time</small></span><span className={styles.sparkline}>⌁</span></div>
    <div className={styles.visualCaption}><span>THE WHOLE FRONT DESK, IN SYNC</span><ArrowDownRight size={16} /></div>
  </div>
}

function LandingPage() {
  return <main id="top" className={styles.page}>
    <QueueNav current="home" />
    <section className={styles.hero}>
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <div className={styles.eyebrow}><span className={styles.eyebrowDot} /> THE FRONT DESK, REIMAGINED</div>
          <h1>Every customer gets a place in line. <em>Every time.</em></h1>
          <p className={styles.heroText}>One system for WhatsApp bookings, walk-in queues, and the people who keep your business moving. No missed messages. No double-bookings. Just a calmer way to run your day.</p>
          <div className={styles.heroButtons}><Link className={styles.primaryButton} href="https://system-eta-azure.vercel.app/signup">Get started free <ArrowUpRight size={17} /></Link><Link className={styles.secondaryButton} href="/queue/industries">See it for your industry <ArrowRight size={16} /></Link></div>
          <div className={styles.heroProof}><div className={styles.proofAvatars}><span>N</span><span>Z</span><span>T</span></div><p><strong>Built for the way real shops work.</strong><br />WhatsApp meets the walk-in queue.</p></div>
        </div>
        <ProductPreview />
      </div>
      <div className={styles.heroBase}><span>MADE FOR BUSINESSES THAT RUN ON PEOPLE</span><span className={styles.heroBaseRight}><span>01</span> / A BETTER WAY TO BE NEXT</span></div>
    </section>

    <section className={styles.trustBand} aria-label="Product assurances"><div><MessageCircle /><span><strong>Official WhatsApp API</strong><small>Your business number. No workarounds.</small></span></div><div><ShieldCheck /><span><strong>Bookings that can&apos;t clash</strong><small>Availability enforced as it happens.</small></span></div><div><Users /><span><strong>One shared live queue</strong><small>Online bookings and walk-ins together.</small></span></div><div><Zap /><span><strong>Consent comes first</strong><small>Customer updates are always opt-in.</small></span></div></section>

    <HeroShowcase />

    <section className={styles.storySection} id="how"><div className={styles.sectionWrap}><div className={styles.sectionIntro}><div><span className={styles.kicker}>A smoother day starts here</span><h2>Two ways in.<br /><em>One way forward.</em></h2></div><p>Customers book on WhatsApp after hours or check in at your door. Your team sees every appointment and walk-in on one live board—ready to keep the day moving.</p></div>
      <div className={styles.pathGrid}><article className={styles.pathCard}><div className={styles.pathTop}><span className={styles.pathIcon}><MessageCircle size={19} /></span><span>01 / MESSAGE</span></div><h3>Your WhatsApp receptionist never clocks out.</h3><p>Customers see real availability, book appointments, join the queue, and get answers—whenever they reach out.</p><div className={styles.chatSample}><div className={styles.chatTop}><span className={styles.chatAvatar}>M</span><span><strong>Mzido&apos;s Barbershop</strong><small>Business account</small></span><span className={styles.chatOnline} /></div><div className={styles.chatBubble}>Hi! Could I book a haircut for Saturday?<small>9:42 pm</small></div><div className={`${styles.chatBubble} ${styles.chatReply}`}>Of course. I have 10:30 or 11:15 available. Which works for you?<small>9:42 pm</small></div><div className={styles.chatCompose}><span>Message</span><span className={styles.sendIcon}><ArrowUpRight size={14} /></span></div></div></article>
      <article className={`${styles.pathCard} ${styles.pathCardDark}`}><div className={styles.pathTop}><span className={styles.pathIcon}><Smartphone size={19} /></span><span>02 / WALK IN</span></div><h3>A check-in that takes less time than a hello.</h3><p>A tablet or QR code lets walk-ins join the queue themselves. No clipboard, no bottleneck, no lost place.</p><div className={styles.ticket}><div className={styles.ticketHeading}><span>YOUR QUEUE TICKET</span><span className={styles.ticketLive}><i /> LIVE</span></div><div className={styles.ticketBody}><span className={styles.ticketNo}>Q<span>06</span></span><span className={styles.ticketNow}>YOU&apos;RE IN LINE<small>Estimated wait · 12 min</small></span></div><div className={styles.ticketRule} /><div className={styles.ticketFoot}><span>2 people ahead</span><span>We&apos;ll let you know when it&apos;s your turn</span></div></div></article></div>
    </div></section>

    <BookingJourney />

    <section className={styles.storySection} aria-labelledby="control-title"><div className={showcase.theme}>
      <span className={styles.kicker}>Your shop, your rules</span>
      <div className={styles.featureIntro}><h2 id="control-title">Run the day<br /><em>your way.</em></h2></div>
      <FeatureShowcase features={OVERVIEW_FEATURES} />
    </div></section>

    <section className={styles.featureSection} id="features"><div className={styles.sectionWrap}><div className={styles.featureIntro}><span className={styles.kicker}>Everything in its right place</span><h2>Less juggling.<br /><em>More running your business.</em></h2><p>A front desk that brings your bookings, queue, team, and customer conversations into one thoughtful system.</p></div><div className={styles.featureGrid}><article className={styles.featureCard}><span className={styles.featureIndex}>01</span><CalendarDays /><h3>Bookings that fit</h3><p>Real staff availability, business hours, booking rules, deposits, and a waitlist that fills cancellations.</p></article><article className={styles.featureCard}><span className={styles.featureIndex}>02</span><Users /><h3>One live queue</h3><p>Appointments and walk-ins together, with wait estimates, a shared board, and a screen for your waiting area.</p></article><article className={styles.featureCard}><span className={styles.featureIndex}>03</span><Sparkles /><h3>People stay in control</h3><p>AI handles the routine. Your staff can step into any conversation with one tap, whenever they need to.</p></article><article className={styles.featureCard}><span className={styles.featureIndex}>04</span><ShieldCheck /><h3>Privacy by design</h3><p>Business data stays separate. Phone numbers are masked on public screens. WhatsApp updates are opt-in.</p></article></div><p style={{ marginTop: 28 }}>Selling products too? <Link href="/queue/products/till">Till</Link>, included in the Business plan, rings up services and retail on one sale.</p></div></section>

    <section className={styles.industriesSection} id="businesses"><div className={styles.sectionWrap}><div className={styles.industryHead}><div><span className={styles.kicker}>Made for the work you do</span><h2>Good service starts<br /><em>before the hello.</em></h2></div><p>From the first message to the moment a customer walks out, ZozoQueue helps people feel looked after.</p></div><div className={styles.industryList}>{INDUSTRY_PAGES.map((p, i) => <Link key={p.slug} href={industryHref(p.slug)}><span>0{i + 1}</span><h3>{p.name}</h3><p>{p.summary}</p><ArrowUpRight size={17} /></Link>)}</div></div></section>

    <section className={styles.securitySection}><div className={styles.securityInner}><div className={styles.securitySeal}><ShieldCheck size={28} /><span>BUILT WITH CARE</span></div><div><span className={styles.kicker}>Trust is part of the product</span><h2>Your customers&apos; details deserve to be treated like they matter.</h2><p>Each business&apos;s bookings, queue, customers, and messages are isolated. Public displays mask phone numbers, and every customer chooses whether they want WhatsApp updates.</p><Link href="/queue#faq">More about privacy <ArrowRight size={15} /></Link></div></div></section>

    <section className={styles.faqSection} id="faq"><div className={styles.faqWrap}><div className={styles.faqIntro}><span className={styles.kicker}>A few good questions</span><h2>Before the first<br /><em>customer joins.</em></h2><p>Still wondering if it fits your shop? Let&apos;s talk it through.</p><a href="mailto:hello@ndithini.com">hello@ndithini.com <ArrowUpRight size={14} /></a></div><div className={styles.faqList}>{faqs.map(([q, a]) => <details key={q} className={styles.faqItem}><summary>{q}<span>+</span></summary><p>{a}</p></details>)}</div></div></section>

    <section className={styles.ctaSection}><div className={styles.ctaOrnament} aria-hidden="true">z</div><span className={styles.kicker}>YOUR NEXT CUSTOMER IS ALREADY OUT THERE</span><h2>Let&apos;s make their<br />next visit <em>effortless.</em></h2><p>See ZozoQueue running on your own services, hours, and customer journey.</p><div className={styles.ctaButtons}><a href="mailto:hello@ndithini.com?subject=Book%20a%20ZozoQueue%20demo" className={styles.ctaPrimary}>Book a personal demo <ArrowUpRight size={16} /></a><Link className={styles.ctaSecondary} href="https://system-eta-azure.vercel.app/signup">Try it free</Link></div></section>

    <QueueFooter />
  </main>
}

export default LandingPage
