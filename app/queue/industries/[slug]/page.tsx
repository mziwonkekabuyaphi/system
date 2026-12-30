import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryDemos } from "../../IndustryDemos"
import { INDUSTRY_PAGES, industryHref } from "../../industryPages"

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false
export const generateStaticParams = () => INDUSTRY_PAGES.map((p) => ({ slug: p.slug }))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const page = INDUSTRY_PAGES.find((p) => p.slug === slug)
  return page ? { title: `ZozoQueue for ${page.name.toLowerCase()}`, description: page.lead } : {}
}

export default async function IndustryPageRoute({ params }: Props) {
  const { slug } = await params
  const page = INDUSTRY_PAGES.find((p) => p.slug === slug)
  if (!page) notFound()

  return (
    <div className={styles.page}>
      <QueueNav current="industries" />
      <IndustryDemos key={page.slug} page={page} />
      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Other industries</h2>
          </div>
          <div className={own.others}>
            {INDUSTRY_PAGES.filter((p) => p.slug !== page.slug).map((p) => (
              <Link key={p.slug} href={industryHref(p.slug)}>{p.name}</Link>
            ))}
          </div>
        </div>
      </section>
      <QueueFooter />
    </div>
  )
}
