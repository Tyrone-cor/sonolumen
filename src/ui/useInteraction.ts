import { useEffect, type RefObject } from 'react'
import { clamp, cue, travelTime, effects, type Mode, type Settings } from '../model'
import type { Stage } from '../scene/stage'
import type { AudioEngine } from '../audio/engine'
interface Interaction {
    stage: RefObject<Stage | null>
    canvas: RefObject<HTMLCanvasElement | null>
    audio: AudioEngine
    s: Settings
    panel: string | null
    mode: Mode
    busy: string
    home: boolean
    hidden: boolean
    toggle: () => void
    wake: () => void
    hide: (v: boolean) => void
    setPanel: (v: null) => void
    change: (v: Partial<Settings>) => void
}
export function useInteraction({
    stage,
    canvas,
    audio,
    s,
    panel,
    mode,
    busy,
    home,
    hidden,
    toggle,
    wake,
    hide,
    setPanel,
    change,
}: Interaction) {
    useEffect(() => {
        const st = stage.current
        if (!st) return

        function launch(x: number, y: number, index?: number) {
            if (!st) return
            const now = performance.now() / 1000
            if (now - st.lastLaunch < (s.safe ? 0.72 : 0.23)) return
            st.lastLaunch = now
            const id = index ?? Math.floor(now * 4) % effects.length
            const effect = index !== undefined || s.preferred === 'Automatic' ? effects[id] : s.preferred
            const targetY = clamp(y, 0.11, 0.61),
                origin = 0.5 + (x - 0.5) * 0.78
            const flight = travelTime(x, targetY, 0.19, origin)
            const time = audio.time
            const accent =
                audio.playing &&
                audio.analysis?.events.find(
                    (e) => e.time >= time + flight - 0.15 && e.time <= time + flight + 0.15,
                )
            const delay = accent ? accent.time - time : flight
            st.manual = [
                ...st.manual.slice(-5),
                cue(
                    effect,
                    now + delay,
                    x,
                    targetY,
                    0.19,
                    s.palette[id % 3],
                    Math.floor(now * 7),
                    3.1,
                    origin,
                    delay,
                ),
            ]
            void audio.manual(st.manual[st.manual.length - 1], s.speed)
        }
        function key(e: KeyboardEvent) {
            if (!st) return
            const k = e.key.toLowerCase()
            if (k === 'escape') {
                setPanel(null)
                wake()
                return
            }
            if (
                (e.target as HTMLElement)?.matches('input,select,textarea') ||
                e.ctrlKey ||
                e.metaKey ||
                e.altKey
            )
                return
            st.keys.add(k)
            if (home || panel) return
            if (k === 'h') {
                if (hidden) wake()
                else hide(true)
            }
            if (k === ' ' && !(e.target as HTMLElement)?.matches('button:focus-visible')) {
                e.preventDefault()
                if (!e.repeat) toggle()
            }
            if (!audio.live && ['arrowleft', 'arrowright'].includes(k)) {
                audio.seek(audio.time + (k === 'arrowleft' ? -5 : 5))
                wake()
            }
            if (mode === 'Conductor') {
                if (/^[1-9]$/.test(k))
                    launch(0.2 + ((+k - 1) % 3) * 0.3, 0.18 + Math.floor((+k - 1) / 3) * 0.17, +k - 1)
                if (['+', '=', '-'].includes(k))
                    change({ intensity: clamp(s.intensity + (k === '-' ? -0.1 : 0.1), 0, 2) })
            }
        }
        const up = (e: KeyboardEvent) => st.keys.delete(e.key.toLowerCase())
        const blur = () => st.keys.clear()
        function pointer(e: PointerEvent) {
            if (!st) return
            wake()
            if (e.target !== canvas.current || panel || busy) return
            const x = e.clientX / innerWidth,
                y = e.clientY / innerHeight
            if (!s.reducedMotion) {
                st.pointer.x = x - 0.5
                st.pointer.y = y - 0.5
            }
            if (!e.buttons) return
            if (mode === 'Free flight' || (!s.autoCamera && !home)) {
                st.yaw -= e.movementX * 0.003
                st.pitch = clamp(st.pitch - e.movementY * 0.003, -1.42, 1.42)
            } else if (mode === 'Conductor' || home) launch(x, y)
        }
        window.addEventListener('keydown', key)
        window.addEventListener('keyup', up)
        window.addEventListener('blur', blur)
        window.addEventListener('pointermove', pointer)
        window.addEventListener('pointerdown', pointer)
        window.addEventListener('focusin', wake)
        return () => {
            window.removeEventListener('keydown', key)
            window.removeEventListener('keyup', up)
            window.removeEventListener('blur', blur)
            window.removeEventListener('pointermove', pointer)
            window.removeEventListener('pointerdown', pointer)
            window.removeEventListener('focusin', wake)
        }
    }, [s, panel, mode, busy, home, hidden, toggle, wake, audio, change])
}
