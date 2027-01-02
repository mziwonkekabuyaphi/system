// components/site/HowItWorksArt.tsx
//
// One small animated drawing per "How it works" step. CSS only, so it stays a server component.
// The three take turns (2s apart in a 6s loop), so the eye reads the steps in order.

import styles from "./how-it-works.module.css"

export type StepArt = "pick" | "confirm" | "arrive" | "join" | "wait" | "call"

const ART: Record<StepArt, React.ReactNode> = {
  // Booking: a time slot gets tapped.
  pick: (
    <>
      {[16, 76, 136].flatMap((x) => [20, 52].map((y) => <rect key={`${x}-${y}`} className={styles.blank} x={x} y={y} width="48" height="24" rx="8" />))}
      <rect className={`${styles.fill} ${styles.pop}`} x="76" y="52" width="48" height="24" rx="8" />
      <path className={`${styles.tick} ${styles.draw}`} d="M91 64l6 6 12-12" pathLength="1" />
      <circle className={styles.tap} cx="100" cy="64" r="18" />
    </>
  ),
  // Booking: the confirmation drops onto the phone.
  confirm: (
    <>
      <rect className={styles.frame} x="64" y="8" width="72" height="104" rx="14" />
      <path className={styles.frame} d="M90 17h20" />
      <g className={styles.drop}>
        <rect className={styles.note} x="48" y="32" width="104" height="36" rx="10" />
        <circle className={styles.fill} cx="68" cy="50" r="10" />
        <path className={`${styles.tick} ${styles.draw}`} d="M63 50l4 4 7-8" pathLength="1" />
        <path className={styles.text} d="M86 45h50M86 56h32" />
      </g>
    </>
  ),
  // Booking: walking in through the door.
  arrive: (
    <>
      <path className={styles.frame} d="M24 82h152M122 82V16h40v66" />
      <circle className={styles.handle} cx="130" cy="52" r="3" />
      <g className={styles.walk}>
        <circle className={styles.fill} cx="100" cy="40" r="10" />
        <path className={styles.fill} d="M86 80V68a14 14 0 0 1 28 0v12z" />
      </g>
    </>
  ),
  // Queue: you join the end of the line.
  join: (
    <>
      <path className={styles.frame} d="M24 72h152" />
      {[46, 82, 118].map((x) => <circle key={x} className={styles.person} cx={x} cy="50" r="13" />)}
      <g className={styles.slide}>
        <circle className={styles.fill} cx="154" cy="50" r="13" />
        <path className={styles.tick} d="M148 50h12M154 44v12" />
      </g>
    </>
  ),
  // Queue: time passes while you're elsewhere.
  wait: (
    <>
      <circle className={styles.frame} cx="100" cy="48" r="32" />
      <circle className={`${styles.ring} ${styles.sweep}`} cx="100" cy="48" r="32" pathLength="1" transform="rotate(-90 100 48)" />
      <path className={styles.hand} d="M100 48V30" />
      <path className={styles.hand} d="M100 48h12" />
    </>
  ),
  // Queue: your turn, the bell rings.
  call: (
    <>
      <g className={styles.ringing}>
        <path className={styles.fill} d="M76 66c8-6 6-18 8-28a16 16 0 0 1 32 0c2 10 0 22 8 28z" />
        <path className={styles.hand} d="M100 16v-5M93 74a7 7 0 0 0 14 0" />
      </g>
      <path className={styles.waves} d="M62 30q-8 12 0 26M138 30q8 12 0 26" />
    </>
  ),
}

export function HowItWorksArt({ art, index }: { art: StepArt; index: number }) {
  return (
    <svg className={`${styles.art} ${styles[`step${index}`] ?? ""}`} viewBox="0 0 200 96" aria-hidden="true">
      {ART[art]}
    </svg>
  )
}
