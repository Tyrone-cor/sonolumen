import {
    HalfFloatType,
    LinearMipmapLinearFilter,
    LinearSRGBColorSpace,
    PerspectiveCamera,
    RenderTarget,
    Scene,
    WebGPURenderer,
    Vector3,
} from 'three/webgpu'
import {
    clamp,
    maxFlight,
    cue,
    quiet,
    defaults,
    type Stats,
    type Features,
    type Settings,
    type Cue,
    type Mode,
} from '../model'
import { Smoke, smokeLife } from './smoke'
import { Ocean } from './ocean'
import { LaunchTrails } from './launch'
import { Burst } from './particles'

const preview = [
    cue('Starburst', 0.46, 0.147, 0.288, 0.222, '#a35dff', 516),
    cue('Starburst', 0.36, 0.859, 0.365, 0.195, '#3da4ff', 777),
    cue('Starburst', 0.32, 0.709, 0.197, 0.098, '#ff9053', 873),
    cue('Starburst', 0.65, 0.227, 0.506, 0.112, '#ff5778', 435),
    cue('Starburst', 0.57, 0.946, 0.53, 0.074, '#e669ff', 200),
]
const portrait = preview
    .slice(0, 3)
    .map((c, i) => ({ ...c, y: [0.234, 0.252, 0.121][i], x: [0.18, 0.845, 0.64][i] }))
const quality: Record<string, number[]> = {
    Low: [0.68, 5500],
    Medium: [0.9, 10500],
    High: [1.25, 22000],
    Ultra: [1.8, 46000],
}
export class Stage {
    renderer: WebGPURenderer
    private target = new RenderTarget(1, 1, {
        type: HalfFloatType,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
        depthBuffer: false,
    })
    private scene = new Scene()
    private smoke = new Smoke(this.scene)
    private trails = new LaunchTrails()
    private ocean = new Ocean(this.target.texture)
    camera = new PerspectiveCamera(53.13, 1, 0.05, 200)
    private pool: Burst[] = []
    private gpu = false
    private last = 0
    private start = 0
    private frames = 0
    private adaptive = 1
    private id = 0
    private destroyed = false
    private velocity = new Vector3()
    private move = new Vector3()
    keys = new Set<string>()
    lastLaunch = -1
    yaw = 0
    pitch = 0
    pointer = { x: 0, y: 0 }
    settings: Settings = defaults
    mode: Mode = 'Cinema'
    home = true
    time = 0
    loopDuration = 0
    features: Features = quiet
    cues: Cue[] = []
    manual: Cue[] = []
    captureWidth = 0
    onCamera: (camera: PerspectiveCamera) => void = () => {}
    beforeFrame = () => {}
    afterFrame = () => {}
    stats = (s: Stats) => {
        void s
    }
    constructor(canvas: HTMLCanvasElement) {
        this.renderer = new WebGPURenderer({ canvas, alpha: false, antialias: false })
        this.renderer.outputColorSpace = LinearSRGBColorSpace
        this.scene.add(this.trails.mesh)
        this.camera.position.z = 10
    }
    async startRendering() {
        await this.renderer.init()
        if (this.destroyed) {
            this.renderer.dispose()
            return
        }
        this.gpu = 'isWebGPUBackend' in this.renderer.backend
        this.start = performance.now()
        this.draw(this.start)
    }
    private direct(t: number, dt: number) {
        const s = this.settings,
            cam = this.camera
        if (this.mode === 'Free flight' || (!s.autoCamera && !this.home)) {
            const axis = (a: string, b: string) => Number(this.keys.has(a)) - Number(this.keys.has(b))
            this.move.set(axis('d', 'a'), axis('e', 'q'), axis('s', 'w')).normalize().multiplyScalar(s.flight)
            this.velocity.lerp(this.move, 1 - Math.exp(-dt * 8))
            cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
            cam.translateX(this.velocity.x * dt)
            cam.translateY(this.velocity.y * dt)
            cam.translateZ(this.velocity.z * dt)
        } else {
            const k = s.reducedMotion || this.home ? 0 : s.motion
            // A steady long lens keeps volleys in frame. No per-cue pan, roll or zoom.
            const drift = s.reducedMotion || !this.home ? 0 : 0.12
            cam.position.set(
                0.38 * Math.sin(t * 0.087) * k + this.pointer.x * drift,
                0.15 * Math.sin(t * 0.061) * k + this.pointer.y * drift,
                10 + 0.21 * k * Math.sin(t * 0.078),
            )
            cam.lookAt(0, 0, 0)
        }
        cam.fov = s.fov
        cam.updateProjectionMatrix()
    }
    draw = (now: number) => {
        if (this.destroyed) return
        this.beforeFrame()
        const s = this.settings,
            a = this.home ? quiet : this.features,
            t = this.home ? now * 0.001 : this.time
        const dt = clamp((now - this.last) / 1000, 0, 0.1)
        this.last = now
        const w = innerWidth,
            h = innerHeight,
            aspect = w / h
        const [ratio, budget] =
            quality[s.quality] ??
            (s.quality === 'Custom'
                ? [s.resolution, 24000]
                : [this.adaptive, Math.floor(18200 * this.adaptive ** 1.7)])
        const scale = this.captureWidth
            ? Math.min(this.captureWidth / w, 7680 / h)
            : Math.min(devicePixelRatio, ratio, 2700 / w)
        const width = Math.max(2, Math.round((w * scale) / 2) * 2),
            height = Math.max(2, Math.round((h * scale) / 2) * 2)
        if (width !== this.target.width || height !== this.target.height) {
            this.renderer.setSize(width, height, false)
            this.target.setSize(width, height)
        }
        this.camera.aspect = aspect
        const list = this.home ? (aspect < 0.95 ? portrait : preview) : this.cues
        let l = 0,
            r = list.length
        if (!this.home)
            while (l < r) {
                const mid = (l + r) >> 1
                if (list[mid].time < t - 16) l = mid + 1
                else r = mid
            }
        let shown = 0,
            count = 0
        this.trails.begin()
        this.smoke.begin()
        this.ocean.shock.value.set(-5, -5, 1)
        const show = (c: Cue, time: number, ambient: boolean) => {
            const age = (time - c.time) * (ambient ? 1 : s.speed)
            this.trails.draw(c, time, aspect, s, ambient)
            if (age < 0 || age > Math.max(c.duration, smokeLife)) return
            this.smoke.draw(c, age, aspect, s, ambient)
            if (shown >= 8 || age >= c.duration) return
            let burst = this.pool[shown]
            if (!burst) {
                burst = new Burst(this.gpu)
                this.pool.push(burst)
                this.scene.add(burst.mesh)
            }
            shown++
            count += burst.update(this.renderer, c, age, aspect, budget, s, ambient)
            if (!s.safe && !s.reducedMotion && c.size > 0.22) this.ocean.shock.value.set(c.x, c.y, age * 0.25)
        }
        for (let i = l; i < list.length; i++) {
            const c = list[i]
            if (!this.home && c.time > t + maxFlight) break
            // The welcome tableau is a held exposure. User launches and the score run forward.
            show(c, this.home ? c.time + (0.56 + c.time * 1.36) : t, this.home)
        }
        // During the last seconds of a loop the opening shells are already ascending.
        if (!this.home && this.loopDuration > 0 && t > this.loopDuration - maxFlight) {
            const next = t - this.loopDuration
            for (const c of list) {
                if (c.time > next + maxFlight) break
                this.trails.draw(c, next, aspect, s, false)
            }
        }
        for (const c of this.manual) show(c, now * 0.001, false)
        for (let i = shown; i < this.pool.length; i++) this.pool[i].mesh.visible = false
        this.trails.end()
        this.smoke.end()
        this.direct(t, dt)
        this.onCamera(this.camera)
        this.ocean.update(s.reducedMotion ? 0 : t, s, a, this.camera.position.x, aspect)
        this.renderer.setRenderTarget(this.target)
        this.renderer.render(this.scene, this.camera)
        this.renderer.setRenderTarget(null)
        this.ocean.quad.render(this.renderer)
        this.afterFrame()
        this.frames++
        if (now - this.start > 1500) {
            const ms = (now - this.start) / this.frames,
                fps = 1000 / ms
            if (this.start && s.quality === 'Adaptive' && !this.captureWidth && !document.hidden) {
                this.adaptive = clamp(
                    this.adaptive + (fps < 20 ? -0.18 : fps < 38 ? -0.09 : fps > 56 ? 0.06 : 0),
                    0.61,
                    Math.min(1.35, devicePixelRatio),
                )
            }
            this.stats({
                fps,
                ms,
                width,
                height,
                count,
                batches: shown,
                backend: this.gpu ? 'WebGPU compute' : 'WebGL 2 · vertex simulation',
            })
            this.start = now
            this.frames = 0
        }
        this.id = requestAnimationFrame(this.draw)
    }
    dispose() {
        this.destroyed = true
        cancelAnimationFrame(this.id)
        this.pool.forEach((b) => b.dispose())
        this.smoke.dispose()
        this.trails.dispose()
        this.ocean.dispose()
        this.target.dispose()
        if (this.renderer.initialized) this.renderer.dispose()
    }
}
