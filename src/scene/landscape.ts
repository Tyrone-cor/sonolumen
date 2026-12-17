import { CanvasTexture, RepeatWrapping } from 'three/webgpu'
import { random } from '../model'
export function noiseMap() {
    const r = random(487)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')!
    const pixels = ctx.createImageData(512, 512)
    for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] = r() * 255
        pixels.data[i + 1] = r() * 255
        pixels.data[i + 2] = r() * 255
        pixels.data[i + 3] = 255
    }
    ctx.putImageData(pixels, 0, 0)
    const map = new CanvasTexture(canvas)
    map.wrapS = map.wrapT = RepeatWrapping
    return map
}
export function paint(theme: number, canvas: HTMLCanvasElement) {
    const w = (canvas.width = 2048),
        h = (canvas.height = 864)
    const g = canvas.getContext('2d')!,
        r = random(944)
    g.globalCompositeOperation = 'lighter'
    function glow(x: number, y: number, radius: number, color: string) {
        const grad = g.createRadialGradient(x, y, 0, x, y, radius)
        grad.addColorStop(0, color)
        grad.addColorStop(1, 'transparent')
        g.fillStyle = grad
        g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
    }
    for (let i = 0; i < 860; i++) {
        const x = r() * w,
            y = r() * h,
            size = r() ** 9 * 1.34 + 0.35
        g.fillStyle = 'rgba(212,222,255,' + (0.2 + r() * 0.72) + ')'
        g.beginPath()
        g.arc(x, y, size, 0, 7)
        g.fill()
        if (size > 1.48) {
            glow(x, y, size * 4, '#7a95fe52')
            g.fillStyle = '#c5d7ff99'
            g.fillRect(x - 0.45, y - 6, 1, 12)
            g.fillRect(x - 5, y - 0.4, 10, 1)
        }
    }
    if (theme === 1) {
        for (let i = 0; i < 160; i++) {
            const x = r() * w,
                y = h - r() ** 3 * 170
            g.strokeStyle = i % 2 ? '#2af8feb0' : '#b14affc0'
            g.strokeRect(x, y, r() * 42, h - y)
        }
        for (let j = 0; j < 12; j++) {
            g.beginPath()
            g.moveTo(j % 2 ? 240 : 1820, h)
            g.lineTo(j * 220 - 120, 0)
            g.strokeStyle = j % 2 ? '#25efff98' : '#ff21dd66'
            g.stroke()
        }
    }
    if (theme === 2) {
        g.save()
        g.translate(1280, 400)
        g.rotate(-0.31)
        g.scale(1, 0.38)
        glow(0, 0, 620, '#8544e679')
        for (let i = 0; i < 26000; i++) {
            const rad = r() * 900,
                a = rad * 0.007 + (i % 3) * 2.094 + r() ** 2 * 1.9
            g.fillStyle = i % 3 ? '#bdaaff85' : '#ffcbb280'
            g.fillRect(rad * Math.cos(a), rad * Math.sin(a) + r() * 50, 2, 3)
        }
        glow(0, 0, 145, '#ffd8c9')
        g.restore()
    }
    if (theme === 3 || theme === 6) {
        for (let j = 0; j < 3; j++)
            for (let x = 0; x < w; x += 2) {
                const y = 360 + 100 * Math.sin(x * 0.005 + j) + 64 * Math.cos(x * 0.008) + j * 83
                const grad = g.createLinearGradient(x, y, x, y - 300 - r() * 120)
                grad.addColorStop(0, 'transparent')
                grad.addColorStop(0.12, j % 2 ? '#b071ff60' : '#43ffd362')
                grad.addColorStop(1, 'transparent')
                g.fillStyle = grad
                g.fillRect(x, y - 440, 2, 440)
            }
        if (theme === 3)
            for (let j = 0; j < 11; j++) {
                const x = r() * w,
                    y = 450 + r() * 340,
                    k = r() * 80 + 15
                g.globalCompositeOperation = 'source-over'
                g.fillStyle = '#281f4988'
                g.beginPath()
                g.moveTo(x - k, y)
                g.lineTo(x + k, y)
                g.lineTo(x, y + k * 0.8)
                g.fill()
                glow(x, y, k, '#ffb5edb0')
            }
    }
    if (theme === 4) {
        for (let i = 0; i < 2200; i++) glow(r() * w, h - r() ** 2 * 690, r() * 5 + 1, '#ff5516b0')
        for (let j = 0; j < 5; j++) {
            let x = r() * w
            g.beginPath()
            g.moveTo(x, 0)
            for (let y = 0; y < h; y += 12) g.lineTo((x += r() * 39 - 20), y)
            g.strokeStyle = '#fd6649a0'
            g.stroke()
        }
    }
    if (theme === 5) {
        g.strokeStyle = '#ffcf7690'
        g.lineWidth = 1.8
        for (let j = 0; j < 18; j++) {
            const a = (j * Math.PI) / 9
            g.beginPath()
            g.arc(1024 + Math.sin(a) * 205, 674 + Math.cos(a) * 205, 205, 0, 7)
            g.stroke()
        }
        glow(1024, 674, 340, '#ff982d61')
    }
}
