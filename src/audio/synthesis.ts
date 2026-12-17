import { clamp, random } from '../model'

// Short pressure pulses, filtered combustion noise and a slower, uneven low-frequency roll.
// Generate PCM once, off the render thread. No samples, codecs or network requests are required.
export const sampleRate = 32000
export const variants = 3
export const sounds = [
    'mortar',
    'heavy',
    'rush',
    'whistle',
    'scream',
    'boom',
    'salute',
    'bloom',
    'pop',
    'fizz',
    'crackle',
] as const
export type Sound = (typeof sounds)[number]
export type Bank = Record<Sound, Float32Array[]>
const tau = Math.PI * 2

function report(sound: Sound, r: () => number) {
    const mortar = sound === 'mortar' || sound === 'heavy'
    const pop = sound === 'pop'
    const deep = sound === 'boom' || sound === 'heavy'
    const scale = (0.92 + r() * 0.16) * (deep ? 1.18 : pop ? 0.46 : sound === 'salute' ? 0.79 : 1)
    const tail = (pop ? 0.36 : mortar ? 0.58 : 1.52) * scale
    const pcm = new Float32Array(Math.ceil(sampleRate * tail))
    const bodyHz = (mortar ? 76 : 61) / scale,
        boomHz = bodyHz * (0.7 + 0.12 * r())
    const air = mortar ? 0.35 : sound === 'bloom' ? 0.46 : 1
    let bass = 0,
        body = 0,
        low = 0,
        mid = 0,
        slow = 0
    // A steep wavefront and a collection of short, staggered ruptures.
    for (let n = 0; n < (pop ? 2 : mortar ? 4 : 13); n++) {
        const start = n ? Math.floor((0.003 + r() ** 2 * (mortar ? 0.024 : 0.102)) * scale * sampleRate) : 0
        const decay = (0.004 + r() * 0.013) * scale
        const gain = (n ? 0.18 + r() * 0.35 : 1) * air
        for (let i = start; i < Math.min(pcm.length, start + decay * sampleRate * 6); i++) {
            const t = (i - start) / sampleRate
            pcm[i] += gain * Math.exp(-t / decay) * (r() * 2 - 1)
        }
    }
    for (let i = 0; i < pcm.length; i++) {
        const t = i / sampleRate,
            u = t / scale,
            noise = r() * 2 - 1
        slow += (noise - slow) * 0.003
        bass += (noise - bass) * 0.017
        low += (noise - low) * 0.048
        body += (low - body) * 0.043
        mid += (noise - mid) * 0.26
        const pressure =
            Math.sin(tau * (boomHz * t + 0.54 * (1 - Math.exp(-u * 140)))) * Math.exp(-u * (mortar ? 27 : 19))
        const punch =
            (body - bass) * 3.8 * Math.exp(-u * 9) + (mid - low) * 1.35 * Math.exp(-u * (mortar ? 23 : 13))
        const roll = (bass - slow) * 3.8 * Math.exp(-u * (mortar ? 12 : 3.55))
        const blast = (mortar ? 0.8 : 0.56) * pressure + punch + roll + (mortar ? 0.36 : 0.65) * pcm[i]
        pcm[i] = Math.tanh(blast * 1.32) * clamp(t * 3200) * clamp((tail - t) * 19)
    }
    return pcm
}

function lift(sound: Sound, r: () => number) {
    const out = new Float32Array(Math.round(1.32 * sampleRate))
    const hz = (sound === 'scream' ? 1480 : 790) * (r() * 0.25 + 0.85)
    let phase = 0,
        low = 0,
        high = 0,
        flutter = 0
    for (let i = 0; i < out.length; i++) {
        const t = i / sampleRate,
            u = i / out.length,
            n = r() * 2 - 1
        low += (n - low) * 0.13
        high += (n - high) * 0.66
        flutter += (n - flutter) * 0.004
        phase +=
            (tau * hz * (0.74 + 0.78 * u - 0.18 * u * u + 0.018 * Math.sin(42 * t) + flutter * 0.38)) /
            sampleRate
        const whistle =
            sound === 'rush'
                ? 0
                : (Math.sin(phase) + 0.17 * Math.sin(phase * 2.01)) * (0.17 + 0.16 * u + flutter)
        const hiss = (high - low) * (0.56 - 0.27 * u) + low * 0.68
        out[i] = (whistle + hiss) * clamp(t * 17) * clamp((1 - u) * 6) * (0.86 + 0.14 * Math.cos(16 * t))
    }
    return out
}

function embers(fine: boolean, r: () => number) {
    const pcm = new Float32Array(sampleRate * 2)
    for (let j = 0; j < (fine ? 285 : 112); j++) {
        const start = Math.floor(0.98 * r() ** 1.24 * pcm.length)
        const amplitude = (0.1 + 0.9 * r() ** 2) * (1 - start / pcm.length) ** 0.55
        const tauMs = (fine ? 1.3 : 3.3) * (0.65 + r())
        const hz = (fine ? 3100 : 870) * (1 + r())
        for (let i = start; i < Math.min(pcm.length, start + sampleRate * 0.036); i++) {
            const t = (i - start) / sampleRate
            pcm[i] +=
                amplitude *
                Math.exp((-1000 * t) / tauMs) *
                ((r() - 0.5) * 1.45 + 0.46 * Math.sin(tau * hz * t))
        }
    }
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.tanh(pcm[i] * 1.44)
    return pcm
}

export function synthesize(): Bank {
    const bank = {} as Bank
    for (const [id, sound] of sounds.entries()) {
        bank[sound] = Array.from({ length: variants }, (_, i) => {
            const rand = random(824357 + id * 3101 + i * 9091)
            switch (sound) {
                case 'fizz':
                case 'crackle':
                    return embers(sound === 'fizz', rand)
                case 'whistle':
                case 'scream':
                case 'rush':
                    return lift(sound, rand)
                default:
                    return report(sound, rand)
            }
        })
    }
    return bank
}

export function reflection(ctx: BaseAudioContext) {
    // Open water, then two more distant, diffuse banks. Irregular taps avoid a metallic comb.
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.45), ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch),
            rand = random(199 + ch * 777)
        let filtered = 0
        for (let i = 0; i < data.length; i++) {
            const t = i / ctx.sampleRate
            filtered += (rand() * 2 - 1 - filtered) * (0.38 * Math.exp(-t * 1.8) + 0.055)
            data[i] = filtered * Math.min(1, Math.max(0, t - 0.082) * 13) * Math.exp(-t * 2.7) * 0.03
        }
        for (const [time, amp] of [
            [0.088, 0.48],
            [0.211, 0.36],
            [0.352, 0.25],
            [0.57, 0.14],
        ]) {
            const start = Math.round((time + rand() * 0.014) * ctx.sampleRate)
            for (let i = 0; i < 60; i++) data[start + i] += amp * 0.25 * Math.exp(-i * 0.28)
        }
    }
    return ir
}
