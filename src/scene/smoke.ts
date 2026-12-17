import { Color, AdditiveBlending, CanvasTexture, Sprite, SpriteMaterial, type Scene } from 'three/webgpu'
import { clamp, random, type Cue, type Settings } from '../model'
import { shellDepth, windSpeed } from './physics'

function makePlume() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const g = canvas.getContext('2d')!,
        rand = random(2386)
    for (let i = 0; i < 210; i++) {
        const a = rand() * Math.PI * 2,
            d = rand() ** 0.66 * 85
        const x = 128 + Math.cos(a) * d,
            y = 128 + Math.sin(a) * d
        const radius = 8 + rand() * 31
        const puff = g.createRadialGradient(x, y, 0, x, y, radius)
        puff.addColorStop(0, 'rgba(255,255,255,.31)')
        puff.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = puff
        g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
    }
    return new CanvasTexture(canvas)
}

export const smokeLife = 5.4
export class Smoke {
    private map = makePlume()
    private pool: Sprite[] = []
    private used = 0
    constructor(private scene: Scene) {}
    begin() {
        this.used = 0
    }
    draw(c: Cue, age: number, aspect: number, s: Settings, ambient: boolean) {
        if (age <= 0 || age >= smokeLife || this.used >= 24 || s.fog === 0) return
        let puff = this.pool[this.used++]
        if (!puff) {
            puff = new Sprite(
                new SpriteMaterial({
                    map: this.map,
                    blending: AdditiveBlending,
                    depthWrite: false,
                    depthTest: false,
                }),
            )
            this.pool.push(puff)
            this.scene.add(puff)
        }
        const depth = shellDepth(c, ambient)
        const diameter =
            c.size * depth * Math.min(1, aspect * 1.2) * (7 + 8 * (1 - Math.exp(-age)) + age * 1.4)
        puff.scale.set(diameter, diameter * 0.78, 1)
        puff.position.set(
            ((c.x - 0.5) * aspect * 10 + age * windSpeed(s)) * depth,
            ((0.5 - c.y) * 10 + age * 0.065) * depth,
            10 * (1 - depth),
        )
        puff.material.rotation = c.seed % 23
        puff.material.color.set(c.color).lerp(white, 0.44)
        puff.material.opacity =
            s.fog *
            c.power *
            clamp(age * 4) *
            (0.066 + 0.13 * Math.exp(-age * 2)) *
            (1 - age / smokeLife) ** 2
        puff.visible = true
    }
    end() {
        for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false
    }
    dispose() {
        this.pool.forEach((p) => p.material.dispose())
        this.map.dispose()
    }
}
const white = new Color(0xb5b9d4)
