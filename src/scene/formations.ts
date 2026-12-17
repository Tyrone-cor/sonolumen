import { type Cue, type Effect, random } from '../model'
const { sin, cos, sqrt, PI } = Math
const tau = PI * 2
type Vec = [number, number, number]
type Sample = { r: () => number; a: number; u: number; z: number; n: number; i: number; v: Vec }
// Samples specify the distribution of initial velocities. No formation controls motion after ignition.
type Formation = {
    point: (s: Sample) => Vec
    trail?: number
}
const scale = ([x, y, z]: Vec, k: number): Vec => [x * k, y * k, z * k]
const circle = (a: number, k: number, z = 0): Vec => [cos(a) * k, sin(a) * k, z]
function polygon(n: number, i: number, t: number, skip: number): Vec {
    const a = (i * tau) / n,
        b = a + (skip * tau) / n
    return [cos(a) * (1 - t) + cos(b) * t, sin(a) * (1 - t) + sin(b) * t, sin(3 * a) * 0.3]
}
function bolt({ i, u, n, r }: Sample): Vec {
    const branch = i % 3,
        base = ((i % n) * tau) / n
    const a =
        base +
        sin(u * 10 + base) * 0.14 +
        sin(u * 44 + base) * 0.03 +
        (r() - 0.5) * 0.026 +
        Math.max(0, u - 0.42) * branch * 0.56
    return circle(a, u, (r() - 0.5) * 0.12)
}
export const registry: Record<Effect, Formation> = {
    Starburst: {
        point: ({ v, u, r, i }) => scale(v, i % 4 === 0 ? 0.28 + 0.47 * u : 0.7 + 0.32 * r()),
    },
    Singularity: {
        point: ({ v, i, a, r }) =>
            i % 3 ? [cos(a) * 1.12, sin(a) * 0.26 + cos(a) * 0.22, sin(a)] : scale(v, r()),
    },
    'Crystal Bloom': {
        point: ({ a, n, i, u }) =>
            circle(
                a,
                (0.32 + 0.68 * Math.abs(cos((a * n) / 2)) ** 0.6) * (i % 3 ? 1 : 0.4 + u * 0.42),
                0.3 * sin(n * a),
            ),
        trail: 0.38,
    },
    'Aurora Symphony': {
        point: ({ u, i, r }) => [
            3 * (u - 0.5),
            sin(u * 7 + (i % 3) * 0.6) * 0.34 + r() ** 3 * 0.48,
            ((i % 3) - 1) * 0.4,
        ],
        trail: 0.1,
    },
    'Thunder Veins': { point: bolt, trail: 0.08 },
    Supernova: {
        point: ({ v, i, a, u }) => (i % 3 ? scale(v, i % 2 ? 1 : u * 0.53) : circle(a, 1.35, 0.12 * sin(a))),
    },
    'Infinite Resonance': {
        point: ({ a, n, u }) => circle(a, 0.72 + 0.27 * cos(a * n + u), 0.5 * sin(n * a)),
        trail: 0.2,
    },
    'Stardust Rain': {
        point: ({ u, r, z }) => [(u - 0.5) * 2.6, r() * 0.44, z],
        trail: 0.13,
    },
    'Celestial Phoenix': {
        point: ({ r, u, i }) => {
            const s = i % 2 ? 1 : -1
            if (i % 7 === 0) return [s * 0.15 * u, 0.36 - 0.97 * u * u, r() * 0.24]
            if (i % 5 === 0) return [s * r() * 0.052, 0.48 - u * 0.77, u * 0.4]
            const wing = 0.73 * sin(u * 1.94) - 0.19 * sin(u * 5)
            return [s * u * 1.28, wing - r() ** 1.6 * 0.51 * (1 - u) - 0.07, 0.4 * u]
        },
        trail: 0.16,
    },
    'Quantum Fracture': {
        point: ({ i, u, n }) => {
            const k = i % n,
                a = (k * tau) / n
            const p = polygon(3, i % 3, u, 1)
            return [cos(a) * 0.69 + p[0] * 0.25, sin(a) * 0.69 + p[1] * 0.32, cos(a * 3) * 0.38]
        },
        trail: 0.06,
    },
    'Gravity Spiral': {
        point: ({ u, i, r }) => circle(u * 5.8 + ((i % 3) * tau) / 3, u + 0.08 * r(), u - 0.5),
        trail: 0.32,
    },
    'Nebula Burst': {
        point: ({ a, u, z, r }) => circle(a, (0.52 + 0.28 * sin(3 * a + z) + 0.28 * r()) * sqrt(u), z),
        trail: 0.33,
    },
    'Harmonic Constellation': {
        point: ({ u, i, n }) => polygon(n + 3, i, i % 5 ? u : 0, i % 2 ? 1 : 3),
        trail: 0.03,
    },
}
export function populate(c: Cue, count: number, positions: Float32Array, details: Float32Array) {
    const def = registry[c.effect],
        r = random(c.seed)
    const fireworks = c.effect === 'Starburst' || c.effect === 'Supernova'
    // A fixed stride makes every density level a prefix of the same seeded velocity field.
    const path = fireworks ? 72 : 6
    let j = 0
    for (let i = 0; j < count; i++) {
        const z = r() * 2 - 1,
            a = r() * tau,
            u = r()
        const v = circle(a, sqrt(1 - z * z), z)
        const [x, y, d] = def.point({ r, a, u, z, n: c.complexity, i, v })
        const warm = r(),
            drag = r(),
            phase = r(),
            stroke = 0.28 + r() ** 2 * 1.5
        const steps = fireworks && i % 7 === 0 ? 5 : path
        for (let l = 0; l < steps && j < count; l++, j++) {
            const p = j * 4,
                t = l / steps,
                noise = (fireworks ? 0.002 + 0.011 * t * t : 0.004) * r()
            const sparkle = r()
            positions[p] = x + (r() - 0.5) * noise
            positions[p + 1] = y + (r() - 0.5) * noise
            positions[p + 2] = d + (r() - 0.5) * noise
            positions[p + 3] = t * (def.trail ?? 0.65 + drag * 0.33)
            details[p] = phase
            details[p + 1] = warm
            details[p + 2] = (l === 0 ? 1.75 : 0.65 + sparkle * 0.68) * (0.64 + stroke * 0.5)
            details[p + 3] =
                (l === 0 ? 1.5 : 0.12 + sparkle ** 3 * 1.1) * stroke * (1 - 0.84 * t) * (fireworks ? 1 : 0.52)
        }
    }
}
