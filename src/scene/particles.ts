import {
    AdditiveBlending,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    MeshBasicNodeMaterial,
    PlaneGeometry,
    StorageInstancedBufferAttribute,
    Vector3,
    Vector4,
    type WebGPURenderer,
} from 'three/webgpu'
import {
    Fn,
    attribute,
    uniform,
    instanceIndex,
    storage,
    vec3,
    vec4,
    uv,
    varying,
    positionLocal,
    exp,
    sin,
    mix,
} from 'three/tsl'
import { type Cue, type Settings, clamp, waterline } from '../model'
import { burstRadius, shellPosition, shellDepth, gravity, windSpeed, airDrag, muzzleSpeed } from './physics'
import { populate } from './formations'
const capacity = 48000
const quad = new PlaneGeometry(1, 1)
export class Burst {
    geo = new InstancedBufferGeometry()
    mat = new MeshBasicNodeMaterial()
    mesh = new Mesh(this.geo, this.mat)
    private target
    private data
    private source?: Cue
    private clock = uniform(new Vector4())
    private physics = uniform(new Vector4())
    private tint = uniform(new Vector3())
    private life = uniform(0)
    private energy = uniform(1)
    private compute?: import('three/webgpu').ComputeNode
    private count = 0
    constructor(gpu: boolean) {
        const geo = this.geo,
            m = this.mat
        geo.setIndex(quad.index)
        geo.setAttribute('position', quad.attributes.position)
        geo.setAttribute('uv', quad.attributes.uv)
        const make = () =>
            gpu
                ? new StorageInstancedBufferAttribute(capacity, 4)
                : new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
        this.target = make()
        this.data = make()
        geo.setAttribute('destination', this.target)
        geo.setAttribute('properties', this.data)
        const props = attribute('properties', 'vec4')
        const goal = gpu
            ? storage(this.target, 'vec4', capacity).toReadOnly().element(instanceIndex)
            : attribute('destination', 'vec4')
        const info = gpu ? storage(this.data, 'vec4', capacity).toReadOnly().element(instanceIndex) : props
        // Exact solution of dv/dt = -k(v - wind) + gravity. Older samples draw the
        // path of this same spark. Neither branch reads a spectrum or the next cue.
        const simulate = () => {
            const elapsed = this.clock.x
            // Smoothly cap history length without a jump in sample velocity.
            const history = elapsed.min(1.35).add(exp(elapsed.sub(1.35).max(0).mul(-3)).oneMinus().div(3))
            const t = elapsed.sub(history.mul(goal.w))
            const k = info.x.mul(0.22).add(0.89).mul(this.physics.x)
            const integral = exp(k.mul(t).negate()).oneMinus().div(k)
            const velocity = goal.xyz.mul(this.physics.y)
            const terminal = vec3(this.physics.z, this.physics.w.negate().div(k), 0)
            const offset = velocity.mul(integral).add(terminal.mul(t.sub(integral)))
            // Extinguish individual embers at the surface and fade the trails independently.
            const alive = offset.y.greaterThan(this.clock.z).select(1, 0)
            return vec4(offset, info.z.mul(this.clock.y).mul(alive))
        }
        let pos
        if (gpu) {
            const result = storage(new StorageInstancedBufferAttribute(capacity, 4), 'vec4', capacity)
            this.compute = Fn(() => {
                result.element(instanceIndex).assign(simulate())
            })().compute(capacity)
            pos = result.toAttribute()
        } else pos = simulate()
        m.positionNode = pos.xyz.add(positionLocal.mul(pos.w))
        const pulse = sin(props.x.mul(216).add(this.clock.x.mul(10)))
            .mul(this.clock.w)
            .add(1)
        const color = mix(this.tint, vec3(1, 0.88, 0.75), props.y.pow(5).mul(0.96))
        const burnout = props.x.mul(0.22).add(0.78).sub(this.life).mul(6).clamp()
        const light = varying(color.mul(props.w).mul(pulse).mul(this.energy).mul(burnout))
        const d = uv().sub(0.5).length().mul(2)
        m.fragmentNode = vec4(light.mul(exp(d.mul(d).mul(-4.2))), 1)
        m.transparent = true
        m.blending = AdditiveBlending
        m.depthTest = false
        m.depthWrite = false
        this.mesh.frustumCulled = false
    }
    update(
        renderer: WebGPURenderer,
        c: Cue,
        age: number,
        aspect: number,
        budget: number,
        s: Settings,

        home: boolean,
    ) {
        const count = clamp(Math.floor(budget * s.density * Math.min(1, c.size * 4.8)), 600, capacity)
        if (c !== this.source || this.count !== count) {
            populate(c, count, this.target.array as Float32Array, this.data.array as Float32Array)
            this.target.needsUpdate = this.data.needsUpdate = true
            this.geo.instanceCount = this.count = count
            if (this.compute) this.compute.count = count
            this.source = c
            const rgb = parseInt(c.color.slice(1), 16)
            this.tint.value.set((rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255)
        }
        const depth = shellDepth(c, home)
        const size = burstRadius(c, s, aspect, home)
        const center = shellPosition(c, c.time, aspect, depth)
        this.mesh.position.set(center.x, center.y, center.z)
        this.clock.value.set(
            age,
            (0.012 + size * 0.0046) * (count < 9000 ? 1.16 : 1),
            (c.y - waterline) * 10 * depth,
            s.safe ? 0.06 : 0.31,
        )
        this.physics.value.set(airDrag(s), muzzleSpeed(size), windSpeed(s) * depth, gravity(s) * depth)
        const life = clamp(age / c.duration)
        this.life.value = life
        const fade = clamp((1 - life) * 2.25)
        // A localized flash is visible on the target frame, even at age zero.
        const ignition = 0.05 + 0.95 * clamp(age / 0.25)
        this.energy.value =
            fade *
            fade *
            (3 - 2 * fade) *
            ignition *
            (home ? 2.12 : 2.15) *
            c.power *
            s.intensity *
            (count > 26000 ? 0.78 : 1)
        this.mesh.visible = true
        if (this.compute) renderer.compute(this.compute)
        return count
    }
    dispose() {
        this.compute?.dispose()
        this.geo.dispose()
        this.mat.dispose()
    }
}
