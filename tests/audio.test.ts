import { describe, it, expect } from 'vitest'
import { analyze } from '../src/audio/analyze'
import { compose } from '../src/audio/demo'
import { direct, LiveDirector } from '../src/director'
import { defaults, quiet, random, cue, effects } from '../src/model'
import { populate } from '../src/scene/formations'
import { AudioEngine } from '../src/audio/engine'

const rate = 24000
function fixture(seconds: number, signal: (t: number) => number) {
    return analyze(
        Float32Array.from({ length: rate * seconds }, (_, i) => signal(i / rate)),
        rate,
    )
}
const sine = (t: number, f: number) => Math.sin(t * f * Math.PI * 2)
const pulse = (t: number) => Math.exp(-18 * (t % 0.5))
describe('Track intelligence', () => {
    it('detects bass attacks and locks onto repeated pulses', () => {
        const score = fixture(12, (t) => sine(t, 80) * pulse(t))
        expect(score.dna.bpm).toBeGreaterThan(112)
        expect(score.dna.bpm).toBeLessThan(129)
        expect(score.frames[1].bass).toBeGreaterThan(score.frames[1].high)
        expect(score.events.filter((e) => e.type === 'Downbeat').length).toBeGreaterThan(2)
    })
    it('preserves quiet passages, silence and short tracks', () => {
        expect(
            direct(
                fixture(3, () => 0),
                defaults,
            ),
        ).toHaveLength(0)
        const mixed = fixture(20, (t) => (t < 3 || t > 16 ? sine(t, 440) : 0))
        expect(direct(mixed, defaults).some((c) => c.time > 4 && c.time < 15)).toBe(false)
        const short = fixture(0.015, (t) => sine(t, 880))
        expect(short.wave.every(Number.isFinite)).toBe(true)
        expect(short.dna.bpm).toBe(0)
    })
    const styles: Record<string, (t: number) => number> = {
        atmosphere: (t) => sine(t, 111) * (0.5 + 0.4 * sine(t, 0.18)),
        piano: (t) => (sine(t, 262) + sine(t, 330) + sine(t, 392)) * 0.2 * Math.exp(-4 * (t % 0.72)),
        vocalHarmonics: (t) =>
            sine(t, 220 + 0.4 * sine(t, 4)) * 0.5 + sine(t, 440) * 0.3 + sine(t, 880) * 0.15,
        distortedRock: (t) => Math.tanh(sine(t, 145) * 9 + sine(t, 219) * 5) * (0.6 + 0.3 * sine(t, 8)),
        orchestral: (t) => ((sine(t, 147) + sine(t, 294) + sine(t, 440) + sine(t, 587)) * 0.2 * t) / 10,
        irregular: (t) => sine(t, 94) * Math.exp(-13 * ((t + 0.04 * sine(t, 0.67)) % 0.32)),
    }
    it.each(Object.entries(styles))('generates a stable score for %s', (_, signal) => {
        const score = fixture(10, signal),
            cues = direct(score, defaults)
        expect(cues.length).toBeGreaterThan(1)
        expect(cues).toEqual(direct(score, defaults))
        expect(cues).not.toEqual(direct(score, { ...defaults, seed: 618 }))
        expect(
            cues.every(
                (c, i) => c.time >= 0 && c.time < score.duration && (!i || c.time >= cues[i - 1].time),
            ),
        ).toBe(true)
        expect(score.frames.every((f) => Number.isFinite(f.rms + f.level + f.centroid + f.flux))).toBe(true)
    })
    it('analyzes several minutes with bounded waveform size', () => {
        const score = fixture(181, (t) => pulse(t) * sine(t, 115))
        expect(score.wave.length).toBe(640)
        expect(score.events.at(-1)!.time).toBeGreaterThan(178)
    }, 20000)
    it('finds climaxes and quiet sections in the original demo', () => {
        const { samples, rate } = compose()
        const analysis = analyze(samples, rate)
        const cues = direct(analysis, defaults)
        expect(analysis.dna.bpm).toBeCloseTo(112, -1)
        expect(cues.some((c) => c.effect === 'Supernova')).toBe(true)
        expect(new Set(cues.map((c) => c.effect)).size).toBeGreaterThan(4)
    })
})
describe('Playback and scheduling', () => {
    it('uses the audio clock across pauses, seeks, restarts and looping', () => {
        const engine = new AudioEngine()
        const context = {
            currentTime: 10,
            resume: async () => {},
            createBufferSource: () => ({ start() {}, stop() {}, connect() {}, disconnect() {} }),
        }
        engine.context = context as unknown as AudioContext
        engine.buffer = { duration: 45 } as AudioBuffer
        engine.play()
        context.currentTime = 15
        expect(engine.time).toBe(5)
        engine.pause()
        context.currentTime = 27
        expect(engine.time).toBe(5)
        engine.seek(23)
        engine.play()
        context.currentTime = 30
        expect(engine.time).toBe(26)
        engine.toggleLoop()
        context.currentTime = 50
        expect(engine.time).toBe(1)
        engine.seek(0)
        expect(engine.time).toBe(0)
        engine.clear()
        expect(engine.playing).toBe(false)
        expect(engine.duration).toBe(0)
    })
    it('limits live launches and leaves silence unscored', () => {
        const live = new LiveDirector(),
            beat = { ...quiet, silence: false, onset: true }
        expect(live.update(0, quiet, defaults)).toHaveLength(0)
        expect(live.update(1, beat, defaults)).toHaveLength(1)
        expect(live.update(1.1, beat, defaults)).toHaveLength(1)
        expect(live.update(3, beat, defaults)).toHaveLength(2)
    })
    it('constructs finite, distinct seeded formation buffers', () => {
        const paths = new Set<number>()
        const r = random(43)
        for (const effect of effects) {
            const data = new Float32Array(4096),
                info = new Float32Array(4096)
            populate(cue(effect, 0, 0.5, 0.2, 0.2, '#ffab99', Math.round(r() * 1000)), 1024, data, info)
            expect(data.every(Number.isFinite)).toBe(true)
            paths.add(data.reduce((a, x) => a + x, 0))
        }
        expect(paths.size).toBe(effects.length)
    })
})
