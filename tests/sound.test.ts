import { describe, expect, it } from 'vitest'
import { cue, defaults, effects, waterline } from '../src/model'
import { shellPosition, starPosition } from '../src/scene/physics'
import { emissions, inWindow } from '../src/audio/fireworks'
import { audioDefaults, audioPreferences } from '../src/audio/preferences'
import { sounds, synthesize, variants } from '../src/audio/synthesis'

const shell = cue('Supernova', 0.5, 0.75, 0.2, 0.2, '#ffffff', 5, 3, 0.25, 1.5)
describe('Firework audio', () => {
    it('maps every formation to its mortar, fuse, burst and burning embers', () => {
        for (const effect of effects) {
            const c = { ...shell, effect }
            const [launch, lift, burst, tail] = emissions([c], 1)
            expect(launch.time).toBe(c.launchTime)
            expect(lift.time + 1.32 / lift.rate).toBeCloseTo(c.time)
            expect(burst.time).toBe(c.time)
            expect(tail.time).toBeGreaterThan(c.time)
            expect(tail.channel).toBe('detail')
            expect(shellPosition(c, launch.time, 2)).toEqual({ x: -5, y: (0.5 - waterline) * 10, z: 0 })
            expect(shellPosition(c, burst.time, 2)).toEqual({ x: 5, y: 3, z: 0 })
        }
    })
    it('varies pitch and gain by shell and aligns secondary breaks to burn age', () => {
        const normal = emissions([shell], 1)
        const fast = emissions([shell], 2)
        expect(normal).toEqual(emissions([shell], 1))
        expect(normal.filter((e) => e.sound === 'pop')).toHaveLength(4)
        expect(normal.slice(0, 3)).toEqual(fast.slice(0, 3))
        for (const [i, e] of normal.entries())
            if (e.channel === 'detail')
                expect(e.time - shell.time).toBeCloseTo(2 * (fast[i].time - shell.time))
        const small = emissions([{ ...shell, size: 0.08 }], 1)
        expect(small[2].gain).toBeLessThan(normal[2].gain)
        expect(small[2].rate).toBeGreaterThan(normal[2].rate)
        const volley = emissions([shell, { ...shell, seed: 9 }], 1)
        expect(volley[0].gain).toBeLessThan(normal[0].gain)
    })
    it('tracks distinct, falling stars for the secondary reports', () => {
        const details = emissions([shell], 1).filter((e) => e.channel === 'detail')
        const points = new Set<number>()
        for (const e of details) {
            const position = (age: number) => starPosition(shell, e.star!, age, 2, defaults)
            expect(position(0)).toEqual(shellPosition(shell, shell.time, 2))
            expect(position(3).y).toBeLessThan(position(2).y)
            points.add(position(1).x)
        }
        expect(points.size).toEqual(details.length)
    })
    it('does not double fire across adjacent windows, preroll or loop boundaries', () => {
        const score = emissions([shell], 1)
        const found: number[] = []
        for (let i = -10; i < 100; i++)
            inWindow(score, i / 10, (i + 1) / 10, 5, (event, t) => {
                if (event.channel === 'launch' || event.channel === 'explosion') found.push(t)
            })
        expect(found).toEqual([-1, 0.5, 4, 5.5, 9])
    })
    it('keeps old preferences and validates persisted levels', () => {
        expect(audioPreferences()).toEqual(audioDefaults)
        expect(audioPreferences({ launch: -9, master: 2, music: NaN, enabled: false })).toEqual({
            ...audioDefaults,
            launch: 0,
            master: 1,
            enabled: false,
        })
    })
    it('synthesizes a finite, reusable bank of distinct sounds', () => {
        const bank = synthesize()
        for (const sound of sounds) {
            expect(bank[sound]).toHaveLength(variants)
            const energy = bank[sound].map((a) => a.reduce((sum, v) => sum + v * v, 0) / a.length)
            expect(new Set(energy).size).toBe(variants)
            for (const e of energy) {
                expect(e).toBeGreaterThan(0.00001)
                expect(e).toBeLessThan(1)
            }
        }
    })
})
