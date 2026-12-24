// lib/scanner/feedback.ts
// Scanner beeps and vibration, shared by the gate and booking scanners.

// ---- sound + vibration (the audio context is created on the first tap so phones allow it) ----------

let audio: AudioContext | null = null
export function audioContext(): AudioContext | null {
  try {
    if (!audio) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      audio = new Ctor()
    }
    return audio
  } catch {
    return null
  }
}

export function unlockAudio() {
  void audioContext()?.resume?.()
}

export function tick(vibrate: boolean) {
  if (!vibrate) return
  try {
    navigator.vibrate?.(12)
  } catch {
    /* not supported */
  }
}

export function feedback(success: boolean, sound: boolean, vibrate: boolean) {
  if (vibrate) {
    try {
      navigator.vibrate?.(success ? [70] : [120, 60, 120])
    } catch {
      /* not supported */
    }
  }
  if (!sound) return
  try {
    const ctx = audioContext()
    if (!ctx) return
    const gain = ctx.createGain()
    gain.connect(ctx.destination)
    if (success) {
      ;[523, 659, 783].forEach((freq, i) => {
        const osc = ctx.createOscillator()
        osc.type = "sine"
        osc.frequency.value = freq
        osc.connect(gain)
        gain.gain.setValueAtTime(0.13, ctx.currentTime + i * 0.07)
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.07 + 0.22)
        osc.start(ctx.currentTime + i * 0.07)
        osc.stop(ctx.currentTime + i * 0.07 + 0.24)
      })
    } else {
      const osc = ctx.createOscillator()
      osc.type = "sawtooth"
      osc.frequency.setValueAtTime(300, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.3)
      osc.connect(gain)
      gain.gain.setValueAtTime(0.14, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35)
      osc.start()
      osc.stop(ctx.currentTime + 0.38)
    }
  } catch {
    /* sound is a nicety, never a failure */
  }
}
