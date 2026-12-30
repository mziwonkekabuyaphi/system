// app/shisha/HeroShowcase.tsx
//
// Tablet with the lounge floor board, phone with a WhatsApp request, floating cards around them.
// The layout comes from the queue showcase's stylesheet; heroShowcase.module.css here only recolours it.
// All names, numbers and times are sample data.

import { Bell, Check, ChevronDown, Clock3, Coins, Flame, MessageCircle, Package, Plus, Settings, Tv, Wallet } from "lucide-react"
import base from "../queue/heroShowcase.module.css"
import lounge from "./heroShowcase.module.css"

type Chip = [label: string, kind?: "wa" | "ok"]

function Card({ name, line, chips, approve }: { name: string; line: string; chips: Chip[]; approve?: boolean }) {
  return (
    <div className={`${base.card} sc-card`}>
      <div className={`${base.cardTop} sc-cardTop`}>
        <strong>{name}</strong>
        <span className={`${base.cardActions} sc-cardActions`}>
          <Bell size={13} />
          {approve && <span className={`${base.okBtn} sc-okBtn`}><Check size={13} strokeWidth={3} /></span>}
        </span>
      </div>
      <p>{line}</p>
      <div className={`${base.chips} sc-chips`}>
        {chips.map(([label, kind]) => (
          <span key={label} className={`${base.chip} sc-chip ${kind === "wa" ? base.chipWa : kind === "ok" ? base.chipOk : ""}`}>{label}</span>
        ))}
      </div>
    </div>
  )
}

const COLUMNS = [
  {
    title: "Requests", note: "2 waiting for approval",
    cards: [
      { name: "Table 4", line: "Watermelon · Terrace", chips: [["WhatsApp", "wa"], ["Paid online", "ok"]] as Chip[], approve: true },
      { name: "Lebo M.", line: "Mint · Lounge", chips: [["WhatsApp", "wa"]] as Chip[], approve: true },
    ],
  },
  {
    title: "In session", note: "2 hookahs running",
    cards: [
      { name: "H-01 · 38:12", line: "Double Apple · Terrace", chips: [["Counter"], ["Card"]] as Chip[] },
      { name: "H-03 · 22:40", line: "Blueberry · Inside", chips: [["On hold"], ["1 refill"]] as Chip[] },
    ],
  },
  {
    title: "Needs attention", note: "1 refill due",
    cards: [{ name: "H-02 · 12:05", line: "Mint · Lounge", chips: [["Refill due", "ok"], ["Counter"]] as Chip[] }],
  },
]

export function HeroShowcase() {
  return (
    <section className={`${base.section} ${lounge.lounge}`} aria-labelledby="shisha-showcase-title">
      <div className={base.intro}>
        <span className={`${base.kicker} sc-kicker`}>The whole lounge, in sync</span>
        <h2 id="shisha-showcase-title">
          WhatsApp requests in. <em>One live floor out.</em>
        </h2>
        <p>Customers order at the counter or on WhatsApp. Your team sees every request, running session and refill on one board.</p>
      </div>

      <div className={base.wrap}>
        <div className={base.stage} role="img" aria-label="ZozoShisha floor board showing requests, running sessions and a WhatsApp shisha request">
          <span className={`${base.blob} sc-blob ${base.blobA}`} />
          <span className={`${base.blob} sc-blob ${base.blobB}`} />
          <span className={`${base.blob} sc-blob ${base.blobC}`} />
          <span className={`${base.orb} sc-orb ${base.orbTrend}`}><Flame size="55%" /></span>
          <span className={`${base.orb} sc-orb ${base.orbClock}`}><Clock3 size="55%" /></span>
          <span className={`${base.orb} sc-orb ${base.orbUsers}`}><Tv size="52%" /></span>
          <span className={`${base.orb} sc-orb ${base.orbZap}`}><Coins size="52%" /></span>

          <div className={`${base.float} sc-float ${base.donutCard}`}>
            <p className={`${base.floatTitle} sc-floatTitle`}>Orders by channel</p>
            <div className={base.donutRow}>
              <span className={`${base.donut} ${lounge.donut}`}><span /></span>
              <ul>
                <li><i style={{ background: "#f08a3c" }} />Counter <b>68%</b></li>
                <li><i style={{ background: "#f2c46b" }} />WhatsApp <b>32%</b></li>
              </ul>
            </div>
          </div>

          <div className={`${base.float} sc-float ${base.statCard}`}>
            <span className={`${base.statLabel} sc-statLabel`}>Sessions today</span>
            <span className={`${base.statValue} sc-statValue`}>24 <em>9 refills</em></span>
            <span className={`${base.statBar} sc-statBar`}><i /></span>
          </div>

          <div className={`${base.float} sc-float ${base.rateCard}`}>
            <p className={`${base.rateTitle} sc-rateTitle`}>Flavours on the menu</p>
            <div className={lounge.flavours}>
              <span>Double Apple</span><span>Mint</span><span>Blueberry</span><span className={lounge.soldOut}>Grape · Sold out</span>
            </div>
          </div>

          <div className={`${base.tablet} sc-tablet`}>
            <div className={`${base.screen} sc-screen`}>
              <aside className={`${base.side} sc-side`}>
                <span className={`${base.sideOn} sc-sideOn`}><Flame size={15} /></span>
                <Wallet size={15} />
                <MessageCircle size={15} />
                <Package size={15} />
                <Settings size={15} />
              </aside>
              <div className={base.main}>
                <div className={`${base.topbar} sc-topbar`}>
                  <span className={`${base.shop} sc-shop`}><b>M</b>Mzido&apos;s Shisha Lounge <ChevronDown size={12} /></span>
                  <span className={base.avatars}><i>N</i><i>S</i><i>T</i></span>
                </div>
                <div className={base.titleRow}>
                  <h3>Floor <ChevronDown size={15} /></h3>
                  <span className={base.actions}>
                    <span className={`${base.ghostBtn} sc-ghostBtn`}>New session</span>
                    <span className={`${base.plusBtn} sc-plusBtn`}><Plus size={15} /></span>
                  </span>
                </div>
                <div className={base.cols}>
                  {COLUMNS.map((col) => (
                    <div key={col.title} className={`${base.col} sc-col`}>
                      <div className={`${base.colHead} sc-colHead`}>
                        <div><strong>{col.title}</strong><small>{col.note}</small></div>
                      </div>
                      {col.cards.map((c) => <Card key={c.name} {...c} />)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className={`${base.phone} sc-phone`}>
            <div className={`${base.phoneScreen} sc-phoneScreen`}>
              <div className={`${base.status} sc-status`}><span>9:41</span><span className={base.statusDots}><i /><i /><i /></span></div>
              <div className={`${base.waHead} sc-waHead`}>
                <span className={`${base.waAvatar} sc-waAvatar`}>M</span>
                <span><strong>Mzido&apos;s Shisha Lounge</strong><small>Business account · online</small></span>
              </div>
              <div className={base.chat}>
                <div className={`${base.bubble} sc-bubble ${base.bubbleIn}`}>Hi! Can I get a shisha at table 4?<small>9:42 pm</small></div>
                <div className={`${base.bubble} sc-bubble ${base.bubbleOut} sc-bubbleOut`}>Sure. Which flavour would you like?<small>9:42 pm</small></div>
                <div className={`${base.quick} sc-quick`}><span>Mint</span><span className={`${base.quickOn} sc-quickOn`}>Watermelon</span></div>
                <div className={`${base.bubble} sc-bubble ${base.bubbleOut} sc-bubbleOut`}>Approved. Pay with your link to start the session.<small>9:43 pm</small></div>
                <div className={`${base.bubble} sc-bubble ${base.bubbleOut} sc-bubbleOut ${base.bubbleDone} sc-bubbleDone`}>
                  <span className={base.doneRow}><Check size={13} strokeWidth={3} /> Session started</span>
                  Watermelon · Table 4. We&apos;ll remind you before your coal is done.
                  <small>9:45 pm</small>
                </div>
              </div>
              <div className={`${base.compose} sc-compose`}><span>Message</span><i /></div>
            </div>
          </div>

          <div className={`${base.float} sc-float ${base.nextCard}`}>
            <span className={`${base.nextMark} sc-nextMark`} aria-hidden="true"><i /><i /><i /></span>
            <span className={`${base.nextText} sc-nextText`}>
              <strong>Refill due on H-02</strong>
              <small>12 min left · Lounge</small>
              <span className={`${base.nextBar} sc-nextBar`}><i /></span>
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
