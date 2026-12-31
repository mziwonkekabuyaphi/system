// app/shisha/ProductMenu.tsx
// The "Products" menu in the Shisha top bar. Other Zozo modules are linked from the footer.
import { ChevronDown, LayoutGrid } from "lucide-react"
import styles from "@/components/marketing/ProductSwitcher.module.css"
import { SHISHA_PRODUCTS, productHref } from "./products"

export function ProductMenu() {
  return (
    <details className={styles.switcher}>
      <summary className={styles.summary} aria-label="ZozoShisha products">
        <LayoutGrid size={15} aria-hidden="true" />
        <span className={styles.label}>Products</span>
        <ChevronDown size={14} aria-hidden="true" className={styles.chev} />
      </summary>
      <div className={styles.menu}>
        {SHISHA_PRODUCTS.map((p) => (
          <a key={p.slug} href={productHref(p.slug)} className={styles.item}>
            <span><b>{p.label}</b><small>{p.hint}</small></span>
          </a>
        ))}
      </div>
    </details>
  )
}
