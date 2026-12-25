// lib/whatsapp/lounge-templates.ts
//
// The WhatsApp templates the Lounge sends outside a customer's 24-hour window. The wording is the shop's to edit
// (Settings > WhatsApp messages), but the PLACEHOLDERS below are fixed: the code fills {{1}}, {{2}}… from
// `variables`, in this order. Meta must approve each one before it can be used.

export interface LoungeTemplateDef {
  key: string
  metaName: string
  language: string
  body: string
  variables: string[]
  exampleValues: string[]
}

export const LOUNGE_TEMPLATES: Record<"timeNearlyUp" | "closingReport", LoungeTemplateDef> = {
  timeNearlyUp: {
    key: "lounge_time_nearly_up",
    metaName: "lounge_time_nearly_up_v1",
    language: "en",
    body: "Hi {{1}}, your session at {{2}} ends in about {{3}} minutes. Ask a team member if you would like more time.",
    variables: ["member_name", "business_name", "minutes"],
    exampleValues: ["Thabo", "Zozo Lounge", "10"],
  },
  closingReport: {
    key: "lounge_closing_report",
    metaName: "lounge_closing_report_v1",
    language: "en",
    body: "Hi {{1}}, {{2}} has closed for the night. Takings {{3}}, {{4}} sessions, {{5}} unpaid bills. Open Lounge reports for the full summary.",
    variables: ["owner_name", "business_name", "takings", "sessions", "unpaid_count"],
    exampleValues: ["Sam", "Zozo Lounge", "R4 250.00", "18", "2"],
  },
}
