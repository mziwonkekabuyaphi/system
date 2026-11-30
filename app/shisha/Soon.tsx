// app/shisha/Soon.tsx — "Coming soon" tag shown beside the mobile POS until MOBILE_POS_LIVE is true.
import { MOBILE_POS_LIVE } from "./channels"
import styles from "./shisha.module.css"

export function Soon() {
  return MOBILE_POS_LIVE ? null : <span className={styles.soon}>Coming soon</span>
}
