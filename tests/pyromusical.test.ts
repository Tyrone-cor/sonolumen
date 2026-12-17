import { describe, expect, it, vi } from 'vitest'
import { analyze } from '../src/audio/analyze'
import { AudioEngine } from '../src/audio/engine'
import { direct, LiveDirector } from '../src/director'
import { cue, defaults, quiet, retime, waterline, type Analysis, type Phase } from '../src/model'
import { ascent } from '../src/scene/physics'
import { populate } from '../src/scene/formations'

const attack = { ...quiet, onset: true, level: 0.8, rms: 0.4, flux: 0.6, silence: false }
function score(phase: Phase): Analysis {
    const frames = Array.from({ length: 400 }, () => attack)
    return {
        duration: 16,
        frames,
        step: 0.04,
        wave: [],
        dna: {
            bpm: 120,
            confidence: 0.8,
            dynamicRange: 16,
            tonic: 2,
            tonality: 0.5,
            brightness: 1200,
            rhythm: 2,
            theme: 0,
            seed: 77,
            palette: defaults.palette,
        },
        events: [
            { time: 0, type: phase, confidence: 1 },
            ...Array.from({ length: 32 }, (_, i) => ({
                time: i * 0.5 + 0.013,
                type: i % 4 === 0 ? ('Downbeat' as const) : ('Beat' as const),
                confidence: 0.91,
            })),
        ],
    }
}
describe('Pyromusical score', () => {
    it('keeps sub-frame accent times and hits all five targets of a layered volley', () => {
        const track = score('Flow')
        const time = 7.013
        track.events.push({ time, type: 'Drop', confidence: 1 })
        track.events.sort((a, b) => a.time - b.time)
        const all = direct(track, defaults),
            group = all.filter((c) => c.time === time)
        expect(group).toHaveLength(5)
        expect(group.find((c) => c.effect === 'Supernova')?.x).toBe(0.5)
        expect(new Set(group.map((c) => c.launchTime)).size).toBeGreaterThan(1)
        expect(group.some((c) => track.events.some((e) => Math.abs(e.time - c.launchTime) < 1e-6))).toBe(true)
        expect(group.filter((c) => c.mortar < c.x)).toHaveLength(2)
        expect(group.filter((c) => c.mortar > c.x)).toHaveLength(2)
        for (const c of all) {
            expect(track.events.some((e) => e.time === c.time)).toBe(true)
            expect(c.launchTime).toBeLessThan(c.time)
            expect(ascent(c, c.launchTime)).toEqual({ x: c.mortar, y: waterline })
            expect(ascent(c, c.time).x).toBeCloseTo(c.x, 10)
            expect(ascent(c, c.time).y).toBeCloseTo(c.y, 10)
            expect(ascent(c, c.time - 0.05).y).toBeGreaterThan(c.y)
            expect(
                all.filter((b) => b.time <= c.time && b.time + b.duration > c.time).length,
            ).toBeLessThanOrEqual(8)
        }
    })
    it('builds successive angled sweeps and leaves more space in quiet passages', () => {
        const soft = direct(score('Quiet'), defaults)
        const build = direct(score('Build-up'), defaults)
        expect(build.length).toBeGreaterThan(soft.length)
        expect(build[0].x).toBeLessThan(build[1].x)
        expect(build[1].x).toBeLessThan(build[2].x)
        expect(build[2].time - build[0].time).toBeCloseTo(1)
        expect(Math.max(...build.slice(-6).map((c) => c.size))).toBeGreaterThan(
            Math.max(...soft.map((c) => c.size)),
        )
    })
    it('locates sharp attacks within a hop instead of quantizing the show to FFT frames', () => {
        const rate = 24000
        const samples = new Float32Array(rate * 4)
        const times = [0.313, 0.813, 1.313, 1.813, 2.313, 2.813, 3.313]
        for (const time of times)
            for (let i = 0; i < 600; i++)
                samples[Math.round(time * rate) + i] = Math.cos(0.24 * i) * Math.exp(-i / 230)
        const a = analyze(samples, rate)
        for (const t of times) expect(a.events.some((e) => Math.abs(e.time - t) < 0.006)).toBe(true)
    })
    it('locks live fuses to future beats without retargeting in flight', () => {
        const live = new LiveDirector()
        const shot = live.update(7.1, attack, defaults, 120)[0]
        expect(shot.launchTime).toBeCloseTo(7.1)
        expect(shot.time).toBeGreaterThan(7.1)
        expect((shot.time - 7.1) * 2).toBeCloseTo(Math.round((shot.time - 7.1) * 2))
        const original = { ...shot }
        live.update(7.5, { ...attack, high: 1, bass: 1 }, defaults, 94)
        expect(shot).toEqual(original)
        live.reset()
        expect(live.update(0.1, quiet, defaults)).toHaveLength(0)
    })
    it('preserves fuse length on Studio edits and spark directions through quality changes', () => {
        const shot = cue('Starburst', 3, 0.28, 0.31, 0.18, '#ffcc88', 602)
        const edited = retime(shot, 11)
        expect(edited.launchTime - shot.launchTime).toBeCloseTo(8)
        const small = new Float32Array(4000),
            large = new Float32Array(56000)
        populate(shot, 1000, small, new Float32Array(4000))
        populate(edited, 14000, large, new Float32Array(56000))
        expect(small).toEqual(large.slice(0, small.length))
    })
    it('keeps preroll and final smoke on the playback clock, including a paused launch', () => {
        const engine = new AudioEngine()
        const node = {
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
            disconnect: vi.fn(),
            onended: () => {},
        }
        const context = { currentTime: 2, resume: async () => {}, createBufferSource: () => node }
        engine.context = context as unknown as AudioContext
        engine.buffer = { duration: 10 } as AudioBuffer
        engine.leadIn = 1.25
        engine.restart()
        expect(node.start).toHaveBeenCalledWith(3.25, 0)
        expect(engine.showTime).toBe(-1.25)
        expect(engine.time).toBe(0)
        context.currentTime = 2.5
        engine.pause()
        context.currentTime = 9
        engine.play()
        expect(node.start).toHaveBeenLastCalledWith(9.75, 0)
        context.currentTime = 9.75
        expect(engine.showTime).toBe(0)
        context.currentTime = 19.75
        node.onended()
        context.currentTime += 2
        expect(engine.showTime).toBe(12)
        expect(engine.time).toBe(10)
    })
})
