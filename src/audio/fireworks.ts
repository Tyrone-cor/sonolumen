import { clamp, random, type Cue, type Effect } from '../model'
import type { Channel } from './preferences'
import { variants, type Sound } from './synthesis'

export type Emission = {
    cue: Cue
    time: number
    channel: Channel
    sound: Sound
    variant: number
    rate: number
    gain: number
    star?: number
}

type Profile = ['rush' | 'whistle' | 'scream', 'salute' | 'boom' | 'bloom', 'crackle' | 'fizz', number]
const profiles: Record<Effect, Profile> = {
    Starburst: ['rush', 'salute', 'crackle', 0],
    Singularity: ['rush', 'boom', 'fizz', 1],
    'Crystal Bloom': ['whistle', 'bloom', 'fizz', 0],
    'Aurora Symphony': ['whistle', 'bloom', 'crackle', 2],
    'Thunder Veins': ['rush', 'salute', 'crackle', 5],
    Supernova: ['rush', 'boom', 'crackle', 4],
    'Infinite Resonance': ['whistle', 'boom', 'fizz', 3],
    'Stardust Rain': ['rush', 'bloom', 'fizz', 0],
    'Celestial Phoenix': ['scream', 'boom', 'crackle', 3],
    'Quantum Fracture': ['scream', 'salute', 'crackle', 5],
    'Gravity Spiral': ['whistle', 'salute', 'fizz', 1],
    'Nebula Burst': ['rush', 'boom', 'fizz', 0],
    'Harmonic Constellation': ['whistle', 'bloom', 'crackle', 2],
}

// All times here are emission times on the visual clock. Propagation belongs to the listener.
export function emissions(cues: Cue[], speed: number) {
    const list: Emission[] = []
    for (const cue of cues) {
        const [lift, burst, embers, breaks] = profiles[cue.effect]
        const r = random(cue.seed ^ 0xdba730)
        const weight = clamp((cue.size - 0.07) / 0.17) * 0.78 + clamp(cue.power) * 0.22
        const level = 0.46 + 0.54 * weight
        const pitch = 1.22 - 0.39 * weight
        function add(
            time: number,
            channel: Channel,
            sound: Sound,
            gain: number,
            rate: number,
            star?: number,
        ) {
            list.push({
                cue,
                time,
                channel,
                sound,
                star,
                variant: Math.floor(r() * variants),
                rate,
                gain: gain * level * (0.9 + 0.2 * r()),
            })
        }
        add(cue.launchTime, 'launch', weight > 0.62 ? 'heavy' : 'mortar', 0.75, pitch * (0.92 + 0.16 * r()))
        const flight = cue.time - cue.launchTime
        if (flight > 0.06)
            add(cue.launchTime + 0.03, 'ascent', lift, lift === 'rush' ? 0.44 : 0.29, 1.32 / (flight - 0.03))
        add(cue.time, 'explosion', burst, 1.13, pitch * (0.91 + 0.18 * r()))
        const burn = cue.duration / speed
        add(
            cue.time + 0.07 * burn,
            'detail',
            embers,
            embers === 'fizz' ? 0.56 : 0.68,
            clamp(2 / (burn * (0.68 + 0.19 * r())), 0.62, 2.1),
            0,
        )
        for (let i = 0; i < breaks; i++) {
            const phase = 0.085 + (0.36 * (i + r() * 0.8)) / breaks
            add(
                cue.time + phase * burn,
                'detail',
                'pop',
                0.49 - 0.5 * phase,
                (0.92 + 0.43 * r()) * pitch,
                i + 1,
            )
        }
    }
    list.sort((a, b) => a.time - b.time)
    // Share headroom within a salvo without attenuating isolated shots.
    for (let i = 0; i < list.length;) {
        let end = i + 1
        while (end < list.length && list[end].time - list[i].time < 0.026) end++
        const trim = (end - i) ** -0.38
        while (i < end) list[i++].gain *= trim
    }
    return list
}

// Half-open windows on an unwrapped clock allow the next loop's mortars to fire
// before the seam, even when the corresponding burst is at time zero.
export function inWindow(
    list: Emission[],
    from: number,
    to: number,
    loop: number,
    emit: (event: Emission, time: number) => void,
) {
    if (!list.length || to <= from) return
    const first = loop ? Math.max(0, Math.floor((from - list[list.length - 1].time) / loop)) : 0
    const last = loop ? Math.floor((to - list[0].time) / loop) : 0
    for (let n = first; n <= last; n++) {
        const origin = n * loop
        let lo = 0,
            hi = list.length
        while (lo < hi) {
            const mid = (lo + hi) >>> 1
            if (list[mid].time + origin < from) lo = mid + 1
            else hi = mid
        }
        for (let i = lo; i < list.length && list[i].time + origin < to; i++)
            emit(list[i], list[i].time + origin)
    }
}
