import { AudioEngine } from './audio/engine'
import { type Stage } from './scene/stage'

const available = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus']
export const format =
    typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function'
        ? available.find((f) => MediaRecorder.isTypeSupported(f))
        : undefined
function download(blob: Blob, extension: string) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'Sonolumen-' + Date.now() + '.' + extension
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
async function hasVideo(blob: Blob) {
    const v = document.createElement('video')
    const url = URL.createObjectURL(blob)
    try {
        return await new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => resolve(false), 8000)
            v.onloadedmetadata = () => {
                clearTimeout(timer)
                resolve(v.videoWidth > 0 && v.videoHeight > 0)
            }
            v.onerror = () => {
                clearTimeout(timer)
                resolve(false)
            }
            v.preload = 'metadata'
            v.src = url
        })
    } finally {
        v.removeAttribute('src')
        v.load()
        URL.revokeObjectURL(url)
    }
}
export class Capture {
    private recorder?: MediaRecorder
    constructor(
        private stage: Stage,
        private audio: AudioEngine,
    ) {}
    snapshot(width: number, done: (message: string) => void) {
        this.stage.captureWidth = width
        this.stage.afterFrame = () => {
            this.stage.afterFrame = () => {}
            this.stage.renderer.domElement.toBlob((b) => {
                if (b) download(b, 'png')
                done(b ? '' : 'Could not capture the canvas.')
            })
            this.stage.captureWidth = 0
        }
    }
    start(width: number, mbps: number, done: (msg: string) => void) {
        if (!format) return
        const stage = this.stage
        stage.captureWidth = width
        stage.afterFrame = () => {
            stage.afterFrame = () => {}
            let release: (() => void) | undefined
            try {
                const canvas = document.createElement('canvas')
                const view = stage.renderer.domElement
                canvas.width = view.width
                canvas.height = view.height
                const context = canvas.getContext('2d', { alpha: false })!
                const stream = canvas.captureStream(30)
                stage.afterFrame = () => context.drawImage(view, 0, 0, canvas.width, canvas.height)
                const tap = this.audio.tap()
                if (tap) stream.addTrack(tap.track)
                release = () => {
                    if (!release) return
                    release = undefined
                    stage.afterFrame = () => {}
                    tap?.close()
                    stream.getTracks().forEach((t) => t.stop())
                    stage.captureWidth = 0
                    this.recorder = undefined
                }
                const recorder = (this.recorder = new MediaRecorder(stream, {
                    mimeType: format,
                    videoBitsPerSecond: mbps * 1e6,
                }))
                const chunks: Blob[] = []
                recorder.ondataavailable = (e) => {
                    if (e.data.size) chunks.push(e.data)
                }
                recorder.onstop = async () => {
                    release?.()
                    const blob = new Blob(chunks, { type: format })
                    chunks.length = 0
                    if (!blob.size || !(await hasVideo(blob))) {
                        done(
                            'The browser encoder produced no video. Try a lower resolution or a different browser.',
                        )
                        return
                    }
                    download(blob, format.includes('mp4') ? 'mp4' : 'webm')
                    done('')
                }
                recorder.onerror = (error) => {
                    console.error(error)
                    recorder.onstop = null
                    release?.()
                    done('The browser could not finish this recording.')
                }
                recorder.start(1000)
                stage.afterFrame()
            } catch {
                stage.captureWidth = 0
                release?.()
                done('Recording unavailable. Try a lower resolution.')
            }
        }
    }
    stop() {
        this.stage.afterFrame = () => {}
        if (this.recorder?.state === 'recording') this.recorder.stop()
        else this.stage.captureWidth = 0
    }
}
