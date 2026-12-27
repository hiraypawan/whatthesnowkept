/** Fully synthesized original audio (no external assets). Muted until first tap.
 *  Dynamic layers: wind (2 bands + gusts), music pad driven by intensity,
 *  heartbeat when a hazard is close, plus richer action SFX. */
export class GameAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private musicBus: GainNode | null = null
  private sfxBus: GainNode | null = null
  private windBus: GainNode | null = null
  private padFilter: BiquadFilterNode | null = null
  private padGain: GainNode | null = null
  private whistleFilter: BiquadFilterNode | null = null
  private started = false
  private muted = false

  private intensity = 0
  private whiteout = 0
  private danger = 0
  private lastBeat = 0
  private nextBeat = 0

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.9
      this.master.connect(this.ctx.destination)
      this.musicBus = this.ctx.createGain()
      this.musicBus.gain.value = 0.85
      this.musicBus.connect(this.master)
      this.sfxBus = this.ctx.createGain()
      this.sfxBus.gain.value = 1.0
      this.sfxBus.connect(this.master)
      this.windBus = this.ctx.createGain()
      this.windBus.gain.value = 1.0
      this.windBus.connect(this.master)
    } catch {
      this.ctx = null
    }
    return this.ctx
  }

  /** Call from the first user gesture (autoplay policy). */
  unlock(): void {
    const ctx = this.ensure()
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()
    if (!this.started) {
      this.started = true
      this.startWind()
      this.startPad()
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (!this.master || !this.ctx) return
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05)
  }

  /** Called every frame from the engine to drive the dynamic mix. */
  setMood(intensity: number, whiteout: number, danger: number): void {
    this.intensity = Math.max(0, Math.min(1, intensity))
    this.whiteout = Math.max(0, Math.min(1, whiteout))
    this.danger = Math.max(0, Math.min(1, danger))
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    if (this.padFilter) this.padFilter.frequency.setTargetAtTime(320 + this.intensity * 1500, t, 0.6)
    if (this.padGain) this.padGain.gain.setTargetAtTime(0.055 + this.intensity * 0.07, t, 0.7)
    if (this.whistleFilter) this.whistleFilter.frequency.setTargetAtTime(680 + this.whiteout * 900, t, 0.8)
    if (this.windBus) this.windBus.gain.setTargetAtTime(0.65 + this.whiteout * 0.55, t, 0.4)

    // heartbeat when a hazard is close
    if (this.danger > 0.45 && !this.muted) {
      if (t > this.nextBeat) {
        this.heartbeat()
        this.nextBeat = t + 1.05 - this.danger * 0.35
        this.lastBeat = t
      }
    }
  }

  private noiseBuffer(seconds = 2): AudioBuffer | null {
    const ctx = this.ctx
    if (!ctx) return null
    const len = ctx.sampleRate * seconds
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return buf
  }

  private startWind(): void {
    const ctx = this.ctx
    if (!ctx || !this.windBus) return
    const buf = this.noiseBuffer(3)
    if (!buf) return
    // low rumble layer
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 360
    lp.Q.value = 0.5
    const g = ctx.createGain()
    g.gain.value = 0.085
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.07
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.04
    lfo.connect(lfoGain).connect(g.gain)
    lfo.start()
    src.connect(lp).connect(g).connect(this.windBus)
    src.start()

    // whistling band layer (gusts)
    const src2 = ctx.createBufferSource()
    src2.buffer = buf
    src2.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 700
    bp.Q.value = 6
    const g2 = ctx.createGain()
    g2.gain.value = 0.03
    const lfo2 = ctx.createOscillator()
    lfo2.frequency.value = 0.11
    const lfo2Gain = ctx.createGain()
    lfo2Gain.gain.value = 0.022
    lfo2.connect(lfo2Gain).connect(g2.gain)
    lfo2.start()
    const lfo3 = ctx.createOscillator()
    lfo3.frequency.value = 0.09
    const lfo3Gain = ctx.createGain()
    lfo3Gain.gain.value = 220
    lfo3.connect(lfo3Gain).connect(bp.frequency)
    lfo3.start()
    src2.connect(bp).connect(g2).connect(this.windBus)
    src2.start()
    this.whistleFilter = bp
  }

  private startPad(): void {
    const ctx = this.ctx
    if (!ctx || !this.musicBus) return
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 340
    filter.Q.value = 0.8
    const gain = ctx.createGain()
    gain.gain.value = 0.055
    filter.connect(gain).connect(this.musicBus)
    this.padFilter = filter
    this.padGain = gain
    // warm minor drone: A2, E3, A3, C4 (A minor) — mysterious, not sad
    const notes = [110, 164.81, 220, 261.63]
    notes.forEach((f, i) => {
      const o = ctx.createOscillator()
      o.type = i % 2 === 0 ? 'triangle' : 'sine'
      o.frequency.value = f
      o.detune.value = i * 4 - 6
      const g = ctx.createGain()
      g.gain.value = i === 0 ? 0.5 : 0.24
      o.connect(g).connect(filter)
      o.start()
      // slow swell motion per voice
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 0.05 + i * 0.017
      const lg = ctx.createGain()
      lg.gain.value = 0.12
      lfo.connect(lg).connect(g.gain)
      lfo.start()
    })
  }

  private blip(freq: number, start: number, dur: number, type: OscillatorType, gain: number, bus: GainNode | null = null): void {
    const ctx = this.ctx
    const dest = bus ?? this.sfxBus ?? this.master
    if (!ctx || !dest) return
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, ctx.currentTime + start)
    g.gain.setValueAtTime(0.0001, ctx.currentTime + start)
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur)
    o.connect(g).connect(dest)
    o.start(ctx.currentTime + start)
    o.stop(ctx.currentTime + start + dur + 0.05)
  }

  private noiseBurst(
    dur: number,
    freq: number,
    gain: number,
    type: BiquadFilterType = 'bandpass',
    q = 1,
    sweepTo?: number,
    delay = 0,
  ): void {
    const ctx = this.ctx
    const dest = this.sfxBus ?? this.master
    if (!ctx || !dest) return
    const buf = this.noiseBuffer(Math.min(2, Math.max(0.2, dur + 0.1)))
    if (!buf) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(freq, ctx.currentTime + delay)
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, ctx.currentTime + delay + dur)
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, ctx.currentTime + delay)
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + delay + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + dur)
    src.connect(f).connect(g).connect(dest)
    src.start(ctx.currentTime + delay)
    src.stop(ctx.currentTime + delay + dur + 0.02)
  }

  // ---------- actions ----------
  step(): void {
    if (!this.ctx) return
    const v = 0.85 + Math.random() * 0.3
    this.noiseBurst(0.1, 680 * v, 0.055, 'bandpass', 1.2, 420 * v)
    this.noiseBurst(0.05, 2400, 0.018, 'highpass', 0.7)
  }

  digPuff(): void {
    if (!this.ctx) return
    this.noiseBurst(0.3, 480, 0.13, 'lowpass', 0.8, 220)
    this.blip(140, 0, 0.16, 'triangle', 0.035)
  }

  crunch(): void {
    if (!this.ctx) return
    this.noiseBurst(0.18, 1600, 0.1, 'bandpass', 1.4, 900)
    this.blip(170, 0, 0.12, 'triangle', 0.05)
  }

  chime(): void {
    if (!this.ctx) return
    // 5-note amber arpeggio (A minor pentatonic), sparkles
    const notes = [659.25, 783.99, 880, 1046.5, 1318.5]
    notes.forEach((n, i) => {
      this.blip(n, i * 0.075, 0.5, 'triangle', 0.07 - i * 0.008)
      this.blip(n * 2, i * 0.075 + 0.01, 0.28, 'sine', 0.018)
    })
  }

  shard(): void {
    if (!this.ctx) return
    this.blip(1318.5, 0, 0.55, 'sine', 0.085)
    this.blip(1975.5, 0.05, 0.75, 'sine', 0.055)
    this.blip(2637, 0.12, 0.6, 'sine', 0.035)
    this.noiseBurst(0.25, 5200, 0.03, 'highpass')
  }

  thump(): void {
    const ctx = this.ctx
    const dest = this.musicBus ?? this.master
    if (!ctx || !dest) return
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(64, ctx.currentTime)
    o.frequency.exponentialRampToValueAtTime(26, ctx.currentTime + 1.0)
    g.gain.setValueAtTime(0.0001, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.05)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.25)
    o.connect(g).connect(dest)
    o.start()
    o.stop(ctx.currentTime + 1.35)
    // rumble under the thump
    this.noiseBurst(0.9, 90, 0.09, 'lowpass', 0.7)
  }

  private heartbeat(): void {
    const ctx = this.ctx
    const dest = this.musicBus
    if (!ctx || !dest) return
    const mk = (t: number, gain: number) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(52, ctx.currentTime + t)
      o.frequency.exponentialRampToValueAtTime(34, ctx.currentTime + t + 0.18)
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t)
      g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22)
      o.connect(g).connect(dest)
      o.start(ctx.currentTime + t)
      o.stop(ctx.currentTime + t + 0.3)
    }
    mk(0, 0.12)
    mk(0.19, 0.08)
  }

  fail(): void {
    if (!this.ctx) return
    this.noiseBurst(0.7, 420, 0.22, 'lowpass', 0.9, 80)
    this.blip(220, 0, 0.55, 'sawtooth', 0.04)
    this.blip(146, 0.12, 0.7, 'sawtooth', 0.04)
    this.blip(110, 0.26, 0.8, 'sine', 0.05)
  }

  memorySwell(): void {
    const ctx = this.ctx
    const dest = this.musicBus ?? this.master
    if (!ctx || !dest) return
    // warm swell: cello-ish saw voices through lowpass
    const notes = [110, 164.81, 220, 261.63, 329.63]
    notes.forEach((n, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = i < 2 ? 'sawtooth' : 'triangle'
      o.frequency.value = n
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(380, ctx.currentTime)
      f.frequency.exponentialRampToValueAtTime(1100, ctx.currentTime + 1.4)
      g.gain.setValueAtTime(0.0001, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.075, ctx.currentTime + 0.9)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 4.6)
      o.connect(f).connect(g).connect(dest)
      o.start()
      o.stop(ctx.currentTime + 4.8)
    })
    // piano-like bell on top
    ;[659.25, 880].forEach((n, i) => this.blip(n, 0.3 + i * 0.4, 1.6, 'sine', 0.035, dest))
  }

  endingSwell(): void {
    const ctx = this.ctx
    const dest = this.musicBus ?? this.master
    if (!ctx || !dest) return
    // rising A major resolution
    const notes = [220, 277.18, 329.63, 440, 554.37, 659.25]
    notes.forEach((n, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = i < 3 ? 'triangle' : 'sine'
      o.frequency.value = n
      g.gain.setValueAtTime(0.0001, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 1.2 + i * 0.12)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 5.2)
      o.connect(g).connect(dest)
      o.start()
      o.stop(ctx.currentTime + 5.4)
    })
    // shimmering bells
    ;[880, 1318.5, 1760].forEach((n, i) => this.blip(n, 0.9 + i * 0.35, 2.2, 'sine', 0.028, dest))
  }

  uiClick(): void {
    if (!this.ctx) return
    this.blip(880, 0, 0.07, 'sine', 0.05)
  }

  dispose(): void {
    try {
      this.ctx?.close()
    } catch {
      /* noop */
    }
    this.ctx = null
    this.master = null
    this.musicBus = null
    this.sfxBus = null
    this.windBus = null
    this.padFilter = null
    this.padGain = null
    this.whistleFilter = null
  }
}

export function vibrate(ms: number): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms)
  } catch {
    /* noop */
  }
}
