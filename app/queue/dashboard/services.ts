import { useSyncExternalStore } from "react"

// One service list for the whole demo. Settings > Services edits it; Appointments, Live Queue and Till read it.
export type DemoService = { id: string; name: string; price: number; durationMinutes: number; active: boolean }
export type DemoServiceSeed = readonly [id: string, name: string, price: number, durationMinutes: number]

const DEFAULT_SEED: DemoServiceSeed[] = [
  ["cut", "Haircut", 120, 30],
  ["beard", "Beard trim", 70, 15],
  ["braids", "Braids", 350, 120],
  ["gel", "Gel set", 220, 60],
  ["combo", "Haircut + beard", 180, 45],
  ["kids", "Kids cut", 90, 25],
]

let seedRows: DemoServiceSeed[] = DEFAULT_SEED

const fromSeed = (rows: DemoServiceSeed[]): DemoService[] =>
  rows.map(([id, name, price, durationMinutes]) => ({ id, name, price, durationMinutes, active: true }))

/** Changed in place, so every screen sees the same list. */
export const demoServices = fromSeed(seedRows)
export const activeServices = () => demoServices.filter((s) => s.active)

export const resetDemoServices = () => void demoServices.splice(0, demoServices.length, ...fromSeed(seedRows))

/** Replace the service catalogue (e.g. when the visitor picks an industry). */
export function setDemoServices(rows: DemoServiceSeed[]) {
  seedRows = rows.length ? rows : DEFAULT_SEED
  resetDemoServices()
  servicesChanged()
}

// The real app reloads the list after a save; here the screen listens for changes instead.
let version = 0
const listeners = new Set<() => void>()
export const servicesChanged = () => {
  version++
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useServicesVersion = () => useSyncExternalStore(subscribe, () => version, () => version)
