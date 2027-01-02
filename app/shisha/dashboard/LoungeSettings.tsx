"use client"

// Settings for the lounge: the shared demo settings pages, switched to a shisha-only shop.

import type { ComponentProps } from "react"
import { SettingsManager } from "../../queue/dashboard/settings/SettingsManager"
import { getDemoSettings } from "../../queue/dashboard/settings/demoActions"
import type { ShishaDemo } from "./demoState"
import { ShishaSettingsPanel } from "./ShishaSettingsPanel"

type Props = ComponentProps<typeof SettingsManager>

export function LoungeSettings({ demo }: { demo: ShishaDemo }) {
  const db = getDemoSettings()
  return (
    <SettingsManager
      initialPlan="growth"
      tenantSlug="mzidos-lounge"
      initialSettings={db.info}
      initialBranding={db.branding}
      initialBusinessHours={db.hours}
      initialClockSettings={db.clock}
      initialQueueSettings={{} as Props["initialQueueSettings"]}
      initialKioskEnabled={false}
      initialKioskSettings={db.kiosk}
      initialDisplaySettings={db.display}
      initialMessageSettings={db.messages}
      initialServices={[]}
      modules={{ on: { shisha: true, whatsapp: true }, available: {} } as unknown as Props["modules"]}
      shishaEnabled
      shishaSlot={<ShishaSettingsPanel demo={demo} />}
      canCustomizeBranding={false}
      canRemovePoweredBy={false}
    />
  )
}
