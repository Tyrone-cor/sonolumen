import { Vector3, type PerspectiveCamera } from 'three'
import { defaults } from '../model'
import { shellPosition, starPosition } from '../scene/physics'
import type { AudioPreferences, Channel } from './preferences'
import type { Emission } from './fireworks'
import { sampleRate, reflection, sounds, type Bank, type Sound } from './synthesis'

type Voice = {
    event: Emission
    emitted: number
    start: number
    source: AudioBufferSourceNode
    filter: BiquadFilterNode
    panner: PannerNode
    level: GainNode
    priority: number
    manual: boolean
}

const maxVoices = 40
const ranges = { Wide: [-5, 2], Balanced: [-11, 3.5], Night: [-21, 7] }
const priority = { launch: 3, ascent: 2, explosion: 4, detail: 1 }
const smooth = (param: AudioParam, value: number, now: number) => param.setTargetAtTime(value, now, 0.012)
const metersPerUnit = 7

function move(
    x: AudioParam,
    y: AudioParam,
    z: AudioParam,
    v: { x: number; y: number; z: number },
    now: number,
) {
    smooth(x, v.x, now)
    smooth(y, v.y, now)
    smooth(z, v.z, now)
}

export class Mixer {
    readonly music: GainNode
    readonly master: GainNode
    private fx: GainNode
    private dry: GainNode
    private wet: GainNode
    private channels: Record<Channel, GainNode>
    private impulse: AudioBuffer
    private echo?: ConvolverNode
    private guard: DynamicsCompressorNode
    private compressor: DynamicsCompressorNode
    private buffers = {} as Record<Sound, AudioBuffer[]>
    private voices = new Set<Voice>()
    private eye = new Vector3(0, 0, 10)
    private forward = new Vector3(0, 0, -1)
    private up = new Vector3(0, 1, 0)
    private settings = defaults
    private aspect = 16 / 9

    get active() {
        return this.voices.size > 0
    }

    constructor(
        private ctx: BaseAudioContext,
        pcm: Bank,
        private prefs: AudioPreferences,
    ) {
        for (const sound of sounds) {
            this.buffers[sound] = pcm[sound].map((data) => {
                const buffer = ctx.createBuffer(1, data.length, sampleRate)
                buffer.getChannelData(0).set(data)
                return buffer
            })
        }
        this.music = ctx.createGain()
        this.master = ctx.createGain()
        this.fx = ctx.createGain()
        this.dry = ctx.createGain()
        this.wet = ctx.createGain()
        this.channels = {
            launch: ctx.createGain(),
            ascent: ctx.createGain(),
            explosion: ctx.createGain(),
            detail: ctx.createGain(),
        }
        for (const channel of Object.values(this.channels)) channel.connect(this.dry)
        this.impulse = reflection(ctx)
        const guard = (this.guard = ctx.createDynamicsCompressor())
        guard.threshold.value = -9
        guard.knee.value = 7
        guard.ratio.value = 5
        guard.attack.value = 0.003
        guard.release.value = 0.22
        this.dry.connect(guard)
        this.wet.connect(guard)
        guard.connect(this.fx)
        this.compressor = ctx.createDynamicsCompressor()
        this.compressor.knee.value = 9
        this.compressor.attack.value = 0.004
        this.compressor.release.value = 0.26
        this.fx.connect(this.compressor)
        this.music.connect(this.compressor)
        // Reserve input headroom for transients above full scale. Linear below
        // -3 dB, then a continuous soft knee towards a 0.96 peak ceiling.
        const headroom = ctx.createGain()
        headroom.gain.value = 0.25
        const limiter = ctx.createWaveShaper()
        limiter.curve = Float32Array.from({ length: 8193 }, (_, i) => {
            const x = (i - 4096) / 1024
            return Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.26 * Math.tanh((Math.abs(x) - 0.7) / 0.26))
        })
        this.compressor.connect(headroom).connect(limiter).connect(this.master)
        this.master.connect(ctx.destination)
        this.ctx.listener.positionZ.value = 10
        this.configure(prefs, false, true)
    }

    configure(next: AudioPreferences, muted: boolean, initial = false) {
        const now = this.ctx.currentTime
        const set = (param: AudioParam, v: number) => {
            if (initial) param.value = v
            else smooth(param, v, now)
        }
        // Compensate for the compressor's automatic makeup gain at the Night threshold.
        set(this.master.gain, muted ? 0 : next.master * (next.range === 'Night' ? 0.63 : 1))
        set(this.music.gain, next.music)
        set(this.fx.gain, next.enabled ? next.effects : 0)
        set(this.wet.gain, next.reverb * 0.77)
        for (const key of Object.keys(this.channels) as Channel[]) set(this.channels[key].gain, next[key])
        const [threshold, ratio] = ranges[next.range]
        set(this.compressor.threshold, threshold)
        set(this.compressor.ratio, ratio)
        const prev = this.prefs
        this.prefs = next
        if (!next.enabled && prev.enabled) this.interrupt()
        else if (next.propagation !== prev.propagation) {
            // Only retime arrivals that have never sounded. Never replay a heard attack.
            for (const v of [...this.voices])
                if (v.start > now) {
                    this.stop(v, now)
                    this.schedule(v.event, v.emitted, v.manual)
                }
        }
        this.update()
    }

    camera(camera: PerspectiveCamera, settings = defaults) {
        this.settings = settings
        this.aspect = camera.aspect
        this.eye.copy(camera.position)
        this.forward.set(0, 0, -1).applyQuaternion(camera.quaternion)
        this.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    }

    update() {
        if (!this.voices.size) return
        const l = this.ctx.listener,
            now = this.ctx.currentTime
        move(l.positionX, l.positionY, l.positionZ, this.eye, now)
        move(l.forwardX, l.forwardY, l.forwardZ, this.forward, now)
        move(l.upX, l.upY, l.upZ, this.up, now)
        for (const v of this.voices) this.locate(v, now)
    }

    private locate(v: Voice, now: number, initial = false) {
        const { event, panner, level, filter } = v
        const moving = event.channel === 'ascent' || event.sound === 'crackle' || event.sound === 'fizz'
        const t = event.time + (moving ? Math.max(0, now - v.start) : 0)
        const p =
            event.star === undefined
                ? shellPosition(event.cue, t, this.aspect)
                : starPosition(
                      event.cue,
                      event.star,
                      (t - event.cue.time) * this.settings.speed,
                      this.aspect,
                      this.settings,
                  )
        const distance = Math.hypot(p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z) * metersPerUnit
        if (!this.prefs.spatial) {
            p.x = this.eye.x + this.forward.x
            p.y = this.eye.y + this.forward.y
            p.z = this.eye.z + this.forward.z
        }
        const set = (param: AudioParam, x: number) => {
            if (initial) param.value = x
            else smooth(param, x, now)
        }
        set(panner.positionX, p.x)
        set(panner.positionY, p.y)
        set(panner.positionZ, p.z)
        set(level.gain, event.gain * (this.prefs.attenuation ? Math.min(1, 64 / Math.max(1, distance)) : 1))
        set(
            filter.frequency,
            Math.min(this.ctx.sampleRate * 0.46, Math.max(1700, 20500 / (1 + distance * 0.009))),
        )
        return distance
    }

    schedule(event: Emission, emitted: number, manual = false, delay?: number) {
        if (!this.prefs.enabled) return
        const ctx = this.ctx,
            now = ctx.currentTime
        const rank = priority[event.channel] + event.gain * 0.1
        if (this.voices.size >= maxVoices) {
            let victim: Voice | undefined
            for (const v of this.voices) if (!victim || v.priority < victim.priority) victim = v
            if (!victim || victim.priority > rank) return
            this.stop(victim, now)
        }
        const source = ctx.createBufferSource(),
            filter = ctx.createBiquadFilter(),
            panner = ctx.createPanner(),
            level = ctx.createGain()
        source.buffer = this.buffers[event.sound][event.variant]
        source.playbackRate.value = event.rate
        filter.Q.value = -3
        panner.panningModel = 'equalpower'
        panner.rolloffFactor = 0 // Independent attenuation and spatial switches.
        const voice = { source, filter, panner, level, event, emitted, start: now, priority: rank, manual }
        const distance = this.locate(voice, now, true)
        voice.start = emitted + (delay ?? (this.prefs.propagation ? distance / 343 : 0))
        const offset = Math.max(0, now - voice.start) * event.rate
        if (offset >= source.buffer.duration) return
        if (offset > 0.012) {
            this.locate(voice, now, true)
            const target = level.gain.value
            level.gain.value = 0
            smooth(level.gain, target, now)
        }
        if (!this.echo) {
            this.echo = ctx.createConvolver()
            this.echo.normalize = false
            this.echo.buffer = this.impulse
            this.dry.connect(this.echo).connect(this.wet)
        }
        source.connect(filter).connect(panner).connect(level).connect(this.channels[event.channel])
        this.voices.add(voice)
        source.onended = () => {
            this.voices.delete(voice)
            source.disconnect()
            filter.disconnect()
            panner.disconnect()
            level.disconnect()
        }
        source.start(Math.max(now, voice.start), offset)
    }

    private stop(v: Voice, now: number) {
        this.voices.delete(v)
        v.level.gain.cancelAndHoldAtTime(now)
        v.level.gain.linearRampToValueAtTime(0, now + 0.014)
        v.source.stop(v.start >= now ? now : now + 0.015)
    }

    interrupt() {
        const now = this.ctx.currentTime
        const paused = []
        for (const v of this.voices) {
            if (!v.manual && v.emitted < now)
                paused.push({ event: v.event, age: now - v.emitted, delay: v.start - v.emitted })
            this.stop(v, now)
        }
        // Retire the old impulse response with its own fade, so a seek cannot
        // release a previous volley into a new section, even on rapid scrubs.
        if (this.echo) {
            const old = this.echo,
                wet = this.wet
            wet.gain.cancelAndHoldAtTime(now)
            wet.gain.linearRampToValueAtTime(0, now + 0.016)
            this.dry.disconnect(old)
            this.wet = this.ctx.createGain()
            this.wet.gain.value = this.prefs.reverb * 0.77
            this.wet.connect(this.guard)
            this.echo = undefined
            setTimeout(() => {
                old.disconnect()
                wet.disconnect()
            }, 50)
        }
        return paused
    }
}
