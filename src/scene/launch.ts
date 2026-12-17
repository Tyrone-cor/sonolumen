import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    LineBasicNodeMaterial,
    LineSegments,
    Sprite,
    SpriteMaterial,
    Vector3,
} from 'three/webgpu'
import { type Cue, type Settings, random } from '../model'
import { shellPosition, ascent, shellDepth, windSpeed } from './physics'

function cometTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')!
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    glow.addColorStop(0, '#fff')
    glow.addColorStop(0.14, '#fff6d9')
    glow.addColorStop(0.24, '#ffbb70a0')
    glow.addColorStop(0.52, '#ff914332')
    glow.addColorStop(1, '#ff682000')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 64, 64)
    return new CanvasTexture(c)
}

// A small batched line buffer for the ascending fuses and their drifting embers.
export class LaunchTrails {
    private geometry = new BufferGeometry()
    private material = new LineBasicNodeMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
    })
    mesh = new LineSegments(this.geometry, this.material)
    private coord = new BufferAttribute(new Float32Array(6 * 1800), 3)
    private color = new BufferAttribute(new Float32Array(6 * 1800), 3)
    private tint = new Vector3()
    private count = 0
    private heads: Sprite[] = []
    private tip = new SpriteMaterial({
        map: cometTexture(),
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
    })
    private launched = 0
    constructor() {
        this.geometry.setAttribute('position', this.coord)
        this.geometry.setAttribute('color', this.color)
        this.mesh.frustumCulled = false
    }
    begin() {
        this.count = 0
        this.launched = 0
    }
    draw(c: Cue, time: number, aspect: number, s: Settings, ambient: boolean) {
        if (time < c.launchTime || time > c.time + 0.86 || s.reducedMotion) return
        const r = random(c.seed),
            depth = shellDepth(c, ambient)
        const rgb = parseInt(c.color.slice(1), 16)
        const tint = this.tint.set((rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255)
        const head = Math.min(time, c.time)
        if (time < c.time && this.launched < 16) {
            let sprite = this.heads[this.launched++]
            if (!sprite) {
                sprite = new Sprite(this.tip)
                this.heads.push(sprite)
                this.mesh.add(sprite)
            }
            const p = shellPosition(c, time, aspect, depth)
            sprite.visible = true
            sprite.position.set(p.x, p.y, p.z)
            sprite.scale.setScalar((0.125 + c.size * 0.38) * depth)
            this.tip.opacity = s.intensity
        }
        const span = Math.min(0.86, head - c.launchTime)
        for (let j = 0; j < 145 && this.count < 3598; j++) {
            // Trail samples retain their emission positions, cool, then settle in the breeze.
            const stamp = head - (span * j) / 145
            const age = time - stamp
            if (age >= 0.86) break
            const a = ascent(c, stamp)
            const b = ascent(c, Math.min(head, stamp + 0.006))
            const spread = (r() - 0.5) * (0.008 + age * 0.077) + windSpeed(s) * age
            const hot = (j < 4 ? 2.45 : 0.36 + r() ** 2 * 1.6) * (1 - age / 0.86) ** 2 * s.intensity
            for (const p of [a, b]) {
                this.coord.setXYZ(
                    this.count,
                    ((p.x - 0.5) * 10 * aspect + spread) * depth,
                    ((0.5 - p.y) * 10 - 0.14 * age * age) * depth,
                    10 * (1 - depth),
                )
                this.color.setXYZ(
                    this.count++,
                    hot * (0.83 + tint.x * 0.17),
                    hot * (0.55 + tint.y * 0.35),
                    hot * (0.25 + tint.z * 0.55),
                )
            }
        }
    }
    end() {
        for (let i = this.launched; i < this.heads.length; i++) this.heads[i].visible = false
        this.geometry.setDrawRange(0, this.count)
        this.mesh.visible = this.count > 0
        if (this.count) this.color.needsUpdate = this.coord.needsUpdate = true
    }
    dispose() {
        this.tip.map?.dispose()
        this.tip.dispose()
        this.material.dispose()
        this.geometry.dispose()
    }
}
