// lib/legal/company.ts
//
// THE one place for your company details and the business decisions used on /terms and /privacy.
// Change a value here and both pages update.
//
// When your lawyer has approved the wording: set IS_DRAFT to false and give VERSION the new date.
// Every time you change what people agree to, change VERSION too, so you can show who accepted which wording.

export const LEGAL = {
  IS_DRAFT: true,
  VERSION: "2026-12-29",

  // Fill these in. A line left as "" is simply not shown.
  COMPANY_NAME: "Ndithini", // full registered name, e.g. "Ndithini (Pty) Ltd"
  REGISTRATION_NUMBER: "",
  PHYSICAL_ADDRESS: "",
  INFORMATION_OFFICER: "", // the person's name
  EMAIL: "hello@ndithini.com",
  PRODUCT: "ZozoApp",

  // Proposed business decisions. Change any you disagree with.
  PAYMENT_DAYS: 7, // days to pay an invoice
  PRICE_NOTICE_DAYS: 30, // notice before a price increase
  CANCEL_NOTICE_DAYS: 30, // notice to cancel
  SUSPEND_NOTICE_DAYS: 7, // warning before suspending for non-payment
  EXPORT_DAYS: 30, // time to ask for a copy of data after closing
  DELETE_DAYS: 90, // data deleted or anonymised within this many days after closing
  BREACH_HOURS: 72, // we tell the business about a data breach within this many hours
  LIABILITY_MONTHS: 12, // liability is capped at the fees paid in this many months
} as const
