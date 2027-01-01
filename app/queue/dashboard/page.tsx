// app/queue/dashboard/page.tsx: public, interactive demo. Sample data only.
import type { Metadata } from "next"
import { QueueNav } from "../QueueNav"
import { LiveDemo } from "./LiveDemo"

export const metadata: Metadata = {
  title: "Live demo | ZozoQueue",
  description: "Try the ZozoQueue dashboard with sample data: live queue, appointments and till.",
}

export default function Page() {
  return (
    <>
      <QueueNav current="demo" />
      <LiveDemo />
    </>
  )
}
