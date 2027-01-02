"use client"

// Settings > Shisha settings: the real Flavours, Hookahs and Stations panels and forms, editing the demo's data.

import { useState } from "react"
import { AdminDialog } from "../../admin/AdminDialog"
import { DeviceForm, DevicesPanel, FlavourForm, FlavoursPanel, StationForm, StationsPanel } from "../../admin/shisha/ShishaManager"
import type { ShishaDevice, ShishaFlavour, ShishaSnapshot, ShishaStation } from "../../admin/shisha/shisha-types"
import type { ShishaDemo } from "./demoState"

const TABS = ["Flavours", "Hookahs", "Stations"] as const
type Editing =
  | { kind: "Flavours"; item: ShishaFlavour | null }
  | { kind: "Hookahs"; item: ShishaDevice | null }
  | { kind: "Stations"; item: ShishaStation | null }
type Key = "flavours" | "devices" | "stations"

export function SettingsDemo({ demo }: { demo: ShishaDemo }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Flavours")
  const [editing, setEditing] = useState<Editing | null>(null)
  const { snap, setSnap, occupiedDeviceIds } = demo

  const list = <K extends Key>(key: K, next: (items: ShishaSnapshot[K]) => ShishaSnapshot[K]) =>
    setSnap((p) => ({ ...p, [key]: next(p[key]) }))
  const patch = <K extends Key>(key: K, id: string, change: object) =>
    list(key, (items) => items.map((x) => (x.id === id ? { ...x, ...change } : x)) as ShishaSnapshot[K])
  const drop = <K extends Key>(key: K, id: string) => list(key, (items) => items.filter((x) => x.id !== id) as ShishaSnapshot[K])
  const save = <K extends Key>(key: K, id: string | undefined, values: object, fresh: object) => {
    if (id) patch(key, id, values)
    else list(key, (items) => [...items, { id: crypto.randomUUID(), ...fresh, ...values }] as ShishaSnapshot[K])
    setEditing(null)
  }
  const close = () => setEditing(null)
  const dropDevice = (x: ShishaDevice) => {
    if (!occupiedDeviceIds.has(x.id)) drop("devices", x.id)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Shisha settings">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${tab === t ? "border-ink bg-ink text-canvas" : "border-line-strong bg-card text-ink"}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Flavours" && (
        <FlavoursPanel snap={snap} canManage busy={false}
          onAdd={() => setEditing({ kind: "Flavours", item: null })}
          onEdit={(item) => setEditing({ kind: "Flavours", item })}
          onToggle={(f) => patch("flavours", f.id, { isAvailable: !f.isAvailable })}
          onArchive={(f) => drop("flavours", f.id)}
          onDelete={(f) => drop("flavours", f.id)}
          onRestock={(f) => patch("flavours", f.id, { stockGrams: f.stockGrams + (f.tinGrams ?? 250) })}
        />
      )}
      {tab === "Hookahs" && (
        <DevicesPanel snap={snap} canManage busy={false} occupiedDeviceIds={occupiedDeviceIds}
          stationById={new Map(snap.stations.map((s) => [s.id, s]))}
          onAdd={() => setEditing({ kind: "Hookahs", item: null })}
          onEdit={(item) => setEditing({ kind: "Hookahs", item })}
          onToggleMaintenance={(x) => patch("devices", x.id, { status: x.status === "maintenance" ? "available" : "maintenance" })}
          onArchive={dropDevice}
          onDelete={dropDevice}
        />
      )}
      {tab === "Stations" && (
        <StationsPanel snap={snap} canManage busy={false}
          onAdd={() => setEditing({ kind: "Stations", item: null })}
          onEdit={(item) => setEditing({ kind: "Stations", item })}
          onToggle={(s) => patch("stations", s.id, { isActive: !s.isActive })}
          onArchive={(s) => drop("stations", s.id)}
          onDelete={(s) => drop("stations", s.id)}
        />
      )}

      <AdminDialog open={editing !== null} title={`${editing?.item ? "Edit" : "Add"} ${editing ? { Flavours: "flavour", Hookahs: "hookah", Stations: "station" }[editing.kind] : ""}`} onClose={close}>
        {editing?.kind === "Flavours" && (
          <FlavourForm initial={editing.item} busy={false} onCancel={close}
            onSubmit={async ({ name, price, refillPrice, stock }) =>
              save("flavours", editing.item?.id, { ...stock, name, price, currentPrice: price, refillPrice },
                { discountPercent: 0, trackStock: false, stockGrams: 0, gramsPerSession: 20, tinGrams: null, costPerTin: null, lowStockGrams: 0, isAvailable: true })
            }
          />
        )}
        {editing?.kind === "Hookahs" && (
          <DeviceForm initial={editing.item} stations={snap.stations} busy={false} onCancel={close}
            onSubmit={async (v) => save("devices", editing.item?.id, { ...v, deviceCode: v.deviceCode.toUpperCase() }, { status: "available" })}
          />
        )}
        {editing?.kind === "Stations" && (
          <StationForm initial={editing.item} busy={false} onCancel={close}
            onSubmit={async (v) => save("stations", editing.item?.id, v, { isActive: true })}
          />
        )}
      </AdminDialog>
    </div>
  )
}
