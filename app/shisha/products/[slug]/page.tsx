import type { Metadata } from "next"
import { notFound } from "next/navigation"
import styles from "../../shisha.module.css"
import { ScreenShowcase } from "../../ScreenShowcase"
import { SHISHA_PRODUCTS } from "../../products"
import { AnalyticsDemo, PaymentDemo } from "../../MoneyDemos"

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false
export const generateStaticParams = () => SHISHA_PRODUCTS.map((p) => ({ slug: p.slug }))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const p = SHISHA_PRODUCTS.find((x) => x.slug === slug)
  return p ? { title: p.label, description: p.lead } : {}
}

export default async function ShishaProductPage({ params }: Props) {
  const { slug } = await params
  const p = SHISHA_PRODUCTS.find((x) => x.slug === slug)
  if (!p) notFound()

  return (
    <>
      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.center}>
            <span className={styles.kicker}>{p.label}</span>
            <h2 role="heading" aria-level={1}>{p.headline}</h2>
            <p>{p.lead}</p>
          </div>
          {p.site && (
            <div className={styles.btnRow} style={{ justifyContent: "center" }}>
              <a className={styles.btnPrimary} href={p.site.href}>{p.site.label}</a>
            </div>
          )}
          {p.demo === "payment" ? <PaymentDemo /> : p.demo === "analytics" ? <AnalyticsDemo /> : p.demo && <ScreenShowcase key={p.demo} only={p.demo} />}
        </div>
      </section>
      <section className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.wrap}>
          <div className={styles.feats}>
            {p.points.map(([title, text]) => (
              <article key={title} className={styles.feat}>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
