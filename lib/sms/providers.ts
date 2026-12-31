// lib/sms/providers.ts
// The SMS companies a business can connect, and the wording for each. Safe to use on the screen: no secrets.

export const SMS_PROVIDERS = [
  {
    value: "smsportal",
    name: "SMSPortal",
    idLabel: "Client ID",
    secretLabel: "API Secret",
    help: "In SMSPortal, open API Keys, create a REST API key, then copy both values here.",
    checkOk: "SMSPortal accepted it. Nothing was sent or charged.",
  },
  {
    value: "bulksms",
    name: "BulkSMS",
    idLabel: "Token ID",
    secretLabel: "Token Secret",
    help: "In your BulkSMS account, find API Tokens, create a token, then copy both values here.",
    checkOk: "Your BulkSMS token works and you have credits. Nothing was sent or charged.",
  },
] as const

export type SmsProvider = (typeof SMS_PROVIDERS)[number]["value"]

export const isSmsProvider = (v: unknown): v is SmsProvider => SMS_PROVIDERS.some((p) => p.value === v)

export const smsProviderInfo = (v: unknown) => SMS_PROVIDERS.find((p) => p.value === v) ?? SMS_PROVIDERS[0]
