// app/platform/invoices/RunInvoicesButton.tsx — the "Generate invoices" button: asks first, shows progress.
"use client"

import { useFormStatus } from "react-dom"

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
    >
      {pending ? "Generating…" : label}
    </button>
  )
}

export function RunInvoicesButton({
  action,
  label,
  confirmText,
}: {
  action: () => Promise<void>
  label: string
  confirmText: string
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault()
      }}
    >
      <SubmitButton label={label} />
    </form>
  )
}
