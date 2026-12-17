import { clamp, quiet, type Features } from '../model'
// In-place radix-2 FFT with a Hann taper. Reuse scratch arrays for every hop.
export class Spectrum {
    private re: Float32Array
    private im: Float32Array
    private window: Float32Array
    private previous: Float32Array
    private envelope = { ...quiet }
    private peak = 0.02
    private avg = 0.005
    private last = -1
    constructor(
        readonly n: number,
        readonly rate: number,
    ) {
        this.re = new Float32Array(n)
        this.im = new Float32Array(n)
        this.window = Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
        this.previous = new Float32Array(n / 2)
    }
    read(data: Float32Array, offset: number, time: number): Features {
        const { n, re, im, rate } = this
        let rms = 0
        for (let i = 0, j = 0; i < n; i++) {
            const sample = data[offset + i] ?? 0
            re[j] = sample * this.window[i]
            im[j] = 0
            rms += sample * sample
            let bit = n >> 1
            while (j & bit) {
                j ^= bit
                bit >>= 1
            }
            j |= bit
        }
        rms = Math.sqrt(rms / n)
        for (let len = 2; len <= n; len *= 2) {
            const c = Math.cos((-2 * Math.PI) / len),
                s = Math.sin((-2 * Math.PI) / len)
            for (let i = 0; i < n; i += len) {
                let x = 1,
                    y = 0
                for (let j = i; j < i + len / 2; j++) {
                    const k = j + len / 2,
                        a = x * re[k] - y * im[k],
                        b = x * im[k] + y * re[k]
                    re[k] = re[j] - a
                    im[k] = im[j] - b
                    re[j] += a
                    im[j] += b
                    const old = x
                    x = c * x - s * y
                    y = s * old + c * y
                }
            }
        }
        const bands = [0, 0, 0, 0, 0, 0],
            chroma = new Array<number>(12).fill(0)
        let flux = 0,
            sum = 0,
            centroid = 0,
            max = 0,
            pitch = 0,
            rolloff = 0
        for (let i = 1; i < n / 2; i++) {
            const hz = (i * rate) / n,
                amp = (Math.hypot(re[i], im[i]) * 4) / n
            flux += Math.max(amp - this.previous[i], 0)
            this.previous[i] = amp
            bands[hz < 60 ? 0 : hz < 240 ? 1 : hz < 500 ? 2 : hz < 2000 ? 3 : hz < 5000 ? 4 : 5] += amp * amp
            centroid += hz * amp
            sum += amp
            if (hz > 75 && hz < 1800) {
                chroma[Math.round(69 + 12 * Math.log2(hz / 440)) % 12] += amp * amp
                if (amp > max) {
                    max = amp
                    pitch = hz
                }
            }
        }
        let accum = 0
        for (let i = 1; i < n / 2 && accum < 0.85 * sum; i++) {
            accum += this.previous[i]
            rolloff = (i * rate) / n
        }
        const power = chroma.reduce((a, b) => a + b, 0)
        for (let j = 0; j < 12; j++) chroma[j] /= power || 1
        const old = this.envelope
        this.peak = Math.max(0.015, rms, this.peak * 0.987)
        const silence = rms < 0.001
        const onset = !silence && flux > this.avg * 1.72 + 0.006 && time - this.last > 0.115
        if (onset) this.last = time
        this.avg = 0.91 * this.avg + 0.09 * flux
        const smooth = (x: number, y: number) => x + (clamp(y) - x) * (y > x ? 0.68 : 0.17)
        const [sub, bass, low, mid, upper, high] = bands.map((v, i) =>
            smooth(
                [old.sub, old.bass, old.low, old.mid, old.upper, old.high][i],
                (Math.sqrt(v) / this.peak) * 0.7,
            ),
        )
        this.envelope = {
            sub,
            bass,
            low,
            mid,
            upper,
            high,
            level: smooth(old.level, rms / this.peak),
            rms,
            flux,
            centroid: centroid / (sum || 1),
            rolloff,
            pitch: max * max > power * 0.28 ? pitch : 0,
            chroma,
            silence,
            onset,
            rhythm: old.rhythm * 0.94 + (onset ? 0.06 : 0),
        }
        return this.envelope
    }
}
export interface TimbreModel {
    classify(f: Features): { percussive: number; sustained: number; tonal: number; bright: number }
}
export const timbre: TimbreModel = {
    classify(f) {
        return {
            percussive: clamp(f.rhythm * 4 + f.bass * 0.33 + (f.onset ? 0.3 : 0)),
            sustained: clamp((f.mid + f.low) * 1.4 - f.rhythm),
            tonal: Math.max(...f.chroma),
            bright: clamp(f.high + f.upper + f.centroid / 8000),
        }
    },
}
