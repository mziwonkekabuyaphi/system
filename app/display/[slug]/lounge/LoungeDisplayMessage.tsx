// app/display/[slug]/lounge/LoungeDisplayMessage.tsx
//
// Full-screen message for a TV that can't show the lounge (not switched on, not in the plan, ...).
// No hooks, so the server page and the client screen can both use it.

import type { LoungeDisplayFailure } from "./actions"

const COPY: Record<Exclude<LoungeDisplayFailure, "not_found">, { title: string; body: string }> = {
  lounge_off: { title: "Lounge isn't switched on", body: "Switch the Lounge module on for your business, then reload this screen." },
  not_set_up: { title: "Lounge setup isn't finished", body: "Finish setting up your lounge in the admin, then reload this screen." },
  plan_off: { title: "The TV display isn't in your plan", body: "Move to a Lounge plan that includes the TV display, then reload this screen." },
  screen_off: { title: "The lounge display is switched off", body: "Turn it on in Lounge > Floor > TV display, then reload this screen." },
  error: { title: "Couldn't load the display", body: "Please check the connection and reload this screen." },
}

export function LoungeDisplayMessage({ reason }: { reason: Exclude<LoungeDisplayFailure, "not_found"> }) {
  const { title, body } = COPY[reason]
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        gap: "1.5vh",
        background: "#15110D",
        color: "#FAF8F5",
        fontFamily: "Inter, -apple-system, sans-serif",
        padding: "6vh 6vw",
      }}
    >
      <h1 style={{ margin: 0, fontSize: "clamp(2rem, 4vw, 3.5rem)", fontWeight: 600 }}>{title}</h1>
      <p style={{ margin: 0, fontSize: "clamp(1.1rem, 2vw, 1.8rem)", opacity: 0.7 }}>{body}</p>
    </main>
  )
}
