import {
    CanvasTexture,
    MeshBasicNodeMaterial,
    QuadMesh,
    TextureLoader,
    Vector3,
    Vector2,
    type Texture,
} from 'three/webgpu'
import { texture, uv, uniform, vec2, vec3, vec4, mix, smoothstep, sin, exp, float } from 'three/tsl'
import { paint, noiseMap } from './landscape'
import { type Settings, type Features } from '../model'

const tints = [
    [1, 1, 1],
    [0.44, 1, 1.38],
    [0.68, 0.53, 0.9],
    [1.52, 1.14, 1.35],
    [2, 0.39, 0.39],
    [1.72, 1.24, 0.52],
    [0.54, 1.16, 1.19],
]
export class Ocean {
    time = uniform(0)
    horizon = uniform(0.707)
    tint = uniform(new Vector3(1, 1, 1))
    light = uniform(new Vector3(1, 1, 1))
    crop = uniform(1)
    pan = uniform(new Vector2())
    depth = uniform(1)
    waves = uniform(1)
    shock = uniform(new Vector3())
    private theme = -1
    private canvas = document.createElement('canvas')
    private stars = new CanvasTexture(this.canvas)
    private sky = new TextureLoader().load('/sky.png')
    private noise = noiseMap()
    quad: QuadMesh
    constructor(target: Texture) {
        const mat = new MeshBasicNodeMaterial()
        this.sky.flipY = this.stars.flipY = false
        const p = uv(),
            t = this.time,
            x = p.x,
            y = p.y
        const sea = smoothstep(this.horizon.sub(0.001), this.horizon.add(0.001), y).mul(this.depth)
        const h = mix(float(1), this.horizon, this.depth)
        const dist = y.sub(h).max(0).div(h.oneMinus().max(0.01))
        const perspective = dist.add(0.13).reciprocal()
        const coord = vec2(x.sub(0.5).mul(0.26).mul(perspective), perspective.mul(1.8))
        const n = texture(
            this.noise,
            coord.mul(vec2(0.43, 0.39)).add(vec2(t.mul(0.012), t.mul(0.028))),
        ).rg.sub(0.5)
        const m = texture(
            this.noise,
            coord.mul(vec2(0.16, 0.123)).add(vec2(t.mul(-0.004), t.mul(0.012))),
        ).gr.sub(0.5)
        const ripple = n.add(m.mul(0.82)).mul(dist.add(0.069).pow(0.71)).mul(this.waves)
        const sy = mix(y, h.sub(dist.mul(0.57)).add(ripple.y.mul(0.48)), sea)
        const xx = x.add(ripple.x.mul(0.055).mul(sea))
        const delta = vec2(xx, sy).sub(this.shock.xy)
        const bend = exp(delta.length().sub(this.shock.z).abs().mul(-80))
            .mul(this.shock.z.mul(-3).exp())
            .mul(0.057)
        const q = vec2(xx, sy.max(0.002))
        const skyUV = vec2(
            xx.sub(0.5).mul(this.crop).add(0.5).add(this.pan.x),
            q.y.add(delta.y.mul(bend)).div(h).mul(0.984).min(0.984),
        )
        const air = texture(this.sky, skyUV).rgb.mul(this.tint).mul(this.light.z)
        const stars = texture(
            this.stars,
            skyUV.add(vec2(this.pan.y, sin(t.mul(0.18).add(xx.mul(7))).mul(0.005))),
        ).rgb
        const field = air.add(
            stars.mul(
                sin(t.mul(0.7).add(xx.mul(24)))
                    .mul(0.18)
                    .add(0.88),
            ),
        )
        const fire = texture(target, q).rgb
        const halo = texture(target, q)
            .level(float(3))
            .rgb.mul(0.64)
            .add(texture(target, q).level(float(5)).rgb.mul(0.9))
            .add(texture(target, q).level(float(7)).rgb.mul(0.75))
        const reflected = texture(
            target,
            vec2(xx, h.sub(dist.mul(0.48).add(0.08)).add(ripple.y.mul(0.27))),
        ).level(float(4)).rgb
        const glint = ripple.y.mul(1.8).add(0.86).max(0.1)
        const water = mix(vec3(1), vec3(0.69, 0.75, 0.95).mul(dist.mul(-0.59).exp()).mul(glint), sea)
        const sheen = texture(target, vec2(xx, float(0.36).add(ripple.y.mul(0.15)))).level(float(6)).rgb
        const haze = texture(target, q).level(float(7)).rgb.mul(this.light.z).mul(0.64)
        const result = field
            .mul(water)
            .add(haze)
            .add(sheen.mul(sea).mul(glint.pow(2)).mul(0.85))
            .add(fire.mul(sea.mul(-0.25).add(1)))
            .add(halo.mul(this.light.y))
            .add(reflected.mul(sea).mul(glint).mul(2.16))
        const v = p.sub(0.5).length().pow(2).mul(0.64).oneMinus()
        const color = result.mul(v).mul(this.light.x)
        mat.fragmentNode = vec4(
            color.min(0.62).add(
                float(1)
                    .sub(exp(color.sub(0.62).max(0).mul(-2.45)))
                    .mul(0.38),
            ),
            1,
        )
        this.quad = new QuadMesh(mat)
    }
    update(time: number, s: Settings, a: Features, pan: number, aspect: number) {
        if (this.theme !== s.theme) {
            this.theme = s.theme
            paint(s.theme, this.canvas)
            this.stars.needsUpdate = true
            this.tint.value.fromArray(tints[s.theme])
            this.depth.value = s.theme === 2 ? 0 : 1
        }
        this.time.value = time
        this.crop.value = Math.min(0.975, 0.31 + aspect * 0.56)
        this.pan.value.set(Math.sin(pan * 0.36) * 0.012, Math.sin(pan * 0.42) * 0.012)
        this.waves.value = 0.85 + a.bass * s.response * 0.77
        this.light.value.set(s.lighting, s.bloom * (s.safe ? 0.78 : 1), 0.78 + s.fog * 0.22 + a.level * 0.09)
    }
    dispose() {
        this.sky.dispose()
        this.stars.dispose()
        this.noise.dispose()
        ;(this.quad.material as MeshBasicNodeMaterial).dispose()
    }
}
