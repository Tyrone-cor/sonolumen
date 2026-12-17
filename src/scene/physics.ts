import { populate } from './formations'
import { clamp, waterline, type Cue, type Settings } from '../model'

export const shellDepth = (c: Cue, ambient: boolean) => (ambient ? 1 : 1 + ((c.seed % 11) - 5) * 0.03)
export const airDrag = (s: Settings) => 1.58 * clamp(s.drag, 0.45, 2)
export const gravity = (s: Settings) => 1.07 * clamp(s.gravity, 0.25, 2)
export const windSpeed = (s: Settings) => 0.064 * clamp(s.wind, -2, 2)
export const muzzleSpeed = (radius: number) => radius * 1.79

// The cue fixes both endpoints. Solve the initial vertical speed from the fuse
// and the required height. Evaluate in seconds so a seek needs no integration.
export function ascent(c: Cue, time: number) {
    const flight = c.time - c.launchTime
    const t = clamp(time - c.launchTime, 0, flight)
    const height = waterline - c.y
    const acceleration = Math.min(0.32, (1.85 * height) / (flight * flight))
    const vy = height / flight + acceleration * flight * 0.5
    return { x: c.mortar + ((c.x - c.mortar) * t) / flight, y: waterline - t * (vy - 0.5 * acceleration * t) }
}

// Shared projection for the mortar, the moving shell and its burst centre.
export function shellPosition(c: Cue, time: number, aspect: number, depth = shellDepth(c, false)) {
    const p = time < c.time ? ascent(c, time) : c
    return { x: (p.x - 0.5) * 10 * aspect * depth, y: (0.5 - p.y) * 10 * depth, z: 10 * (1 - depth) }
}

export function burstRadius(c: Cue, s: Settings, aspect: number, ambient: boolean) {
    return (
        c.size *
        10 *
        shellDepth(c, ambient) *
        Math.min(1, aspect * (ambient ? 0.89 : 1.23)) *
        (s.reducedMotion ? 0.72 : 1)
    )
}

// A small sample of real spark heads lets secondary sounds follow the same
// seeded stars as the GPU, without allocating a voice per particle or reading it back.
const stars = new WeakMap<Cue, Float32Array>()
function starHeads(c: Cue) {
    const cached = stars.get(c)
    if (cached) return cached
    const count = c.effect === 'Starburst' || c.effect === 'Supernova' ? 366 : 36
    const positions = new Float32Array(count * 4),
        details = new Float32Array(count * 4)
    populate(c, count, positions, details)
    const heads = new Float32Array(6 * 4)
    for (let i = 0, j = 0; i < positions.length && j < heads.length; i += 4) {
        if (positions[i + 3] !== 0) continue
        heads.set(positions.subarray(i, i + 3), j)
        heads[j + 3] = details[i]
        j += 4
    }
    stars.set(c, heads)
    return heads
}

export function starPosition(c: Cue, index: number, age: number, aspect: number, s: Settings) {
    const p = shellPosition(c, c.time, aspect),
        depth = shellDepth(c, false)
    const stars = starHeads(c),
        i = index * 4
    const k = (stars[i + 3] * 0.22 + 0.89) * airDrag(s)
    const integral = -Math.expm1(-k * age) / k
    const expansion = muzzleSpeed(burstRadius(c, s, aspect, false)) * integral
    p.x += stars[i] * expansion + windSpeed(s) * depth * (age - integral)
    p.y += stars[i + 1] * expansion - (gravity(s) * depth * (age - integral)) / k
    p.z += stars[i + 2] * expansion
    return p
}
