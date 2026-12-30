// Product picture for ZozoStaff: tablet roster, WhatsApp swap, floating cards. Sample data, no images.
import s from "./showcase.module.css"

const TEAM = [["Thandi", "On since 07:58", "in"], ["Sipho", "On since 08:03", "in"], ["Lerato", "Starts 12:00", "due"], ["Ayesha", "On leave", "off"]]

export function HeroShowcase() {
  return (
    <section className={s.show} aria-labelledby="show-title">
      <h2 id="show-title">Your whole team, on one screen.</h2>
      <p>See who’s in, who’s due and what month end looks like so far.</p>
      <div className={s.wrap}>
        <div className={s.stage} role="img" aria-label="Sample ZozoStaff screens: today’s team, a WhatsApp shift swap, hours this week and a payslip">
          <div className={s.tablet}>
            <b>Today</b>
            {TEAM.map(([name, line, state]) => (
              <div key={name} className={s.row}><i data-s={state}>{name[0]}</i><strong>{name}</strong><span>{line}</span></div>
            ))}
          </div>
          <div className={s.phone}>
            <b>ZozoStaff</b>
            <p className={s.me}>Can Lerato take my Friday?</p>
            <p>Sipho asks to swap Friday 08:00 to 17:00. Lerato said yes.</p>
            <p className={s.me}>Approve</p>
            <p>Done. The roster is updated.</p>
          </div>
          <div className={`${s.float} ${s.hours}`}>
            <span>Hours this week</span>
            <div>{[62, 80, 74, 90, 100, 45].map((h, i) => <u key={i} style={{ height: `${h}%` }} />)}</div>
          </div>
          <div className={`${s.float} ${s.payslip}`}><span>Payslip ready</span><b>R7 128.00</b><span>Thandi, after UIF</span></div>
        </div>
      </div>
    </section>
  )
}
