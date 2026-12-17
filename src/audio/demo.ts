import { clamp, random } from '../model'
// "Afterglow" — original 24-bar miniature, 112 BPM, synthesized locally.
export function compose() {
    const rate = 24000,
        beat = 60 / 112,
        length = Math.floor((96 * beat + 3) * rate)
    const out = new Float32Array(length),
        r = random(25247)
    const chords = [
        [50, 57, 60, 65, 69],
        [46, 53, 57, 62, 65],
        [41, 48, 55, 60, 64],
        [48, 55, 58, 62, 67],
        [43, 50, 53, 57, 62],
        [46, 53, 57, 60, 65],
        [45, 52, 55, 60, 64],
        [48, 55, 59, 62, 67],
    ]
    function note(at: number, n: number, duration: number, amp: number, type: string) {
        const start = Math.floor(at * beat * rate),
            freq = 440 * 2 ** ((n - 69) / 12),
            end = Math.min(length, start + duration * rate)
        for (let i = start; i < end; i++) {
            const t = (i - start) / rate,
                p = t * freq * 2 * Math.PI,
                s = Math.sin
            let y = 0
            if (type === 'bell')
                y = (s(p) + 0.23 * s(p * 2.003) + 0.13 * s(3 * p)) * Math.exp(-3 * t) * Math.min(1, t * 120)
            if (type === 'pad')
                y =
                    (s(p) + s(p * 1.003) * 0.63 + s(p * 0.501) * 0.4) *
                    Math.min(t * 1.7, 1) *
                    Math.exp(-0.39 * t)
            if (type === 'bass') y = (s(p) + s(2 * p) * 0.32) * Math.exp(-1.9 * t) * Math.min(1, t * 30)
            if (type === 'kick') y = s(t * 282 + 34 * (1 - Math.exp(-t * 38))) * Math.exp(-9 * t)
            if (type === 'hat') y = (r() * 2 - 1) * Math.exp(-40 * t)
            if (type === 'snare') y = (r() * 2 - 1 + 0.35 * s(t * 1170)) * Math.exp(-15 * t)
            out[i] += amp * y * clamp((duration - t) * 6)
        }
    }
    for (let bar = 0; bar < 24; bar++) {
        const c = chords[bar % 8],
            at = bar * 4,
            full = (bar >= 4 && bar < 12) || (bar >= 16 && bar < 23)
        for (const n of c) note(at, n, 4, 0.065, 'pad')
        for (let j = 0; j < 8; j++) {
            if (!full && j % 2) continue
            note(
                at + j / 2,
                c[[2, 1, 3, 4, 2, 3, 1, 4][j]] + (j === 3 || bar === 15 ? 12 : 0),
                2.5,
                0.145,
                'bell',
            )
            if (full) {
                if (j % 2 === 0) {
                    note(at + j / 2, 32, 0.45, 0.47, 'kick')
                    note(at + j / 2 + 0.18, c[0] - 12, 0.46, 0.22, 'bass')
                }
                if (j % 4 === 2) note(at + j / 2, 0, 0.34, 0.15, 'snare')
                if (j % 2) note(at + j / 2, 0, 0.12, 0.088, 'hat')
            }
        }
        if (bar === 15) for (let i = 0; i < 16; i++) note(at + i * 0.25, 0, 0.18, 0.015 * i, 'snare')
    }
    for (let i = 0; i < length; i++) {
        const delayed = i > rate * beat * 0.75 ? out[i - Math.floor(rate * beat * 0.75)] * 0.21 : 0
        out[i] = Math.tanh(out[i] + delayed) * clamp((length - i) / rate / 3)
    }
    return { samples: out, rate }
}
