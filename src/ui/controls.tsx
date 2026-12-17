import type { ReactNode } from 'react'
export function Icon({
    label,
    children,
    click,
    active = false,
}: {
    label: string
    children: ReactNode
    click: () => void
    active?: boolean
}) {
    return (
        <button
            className={'icon' + (active ? ' active' : '')}
            aria-label={label}
            title={label}
            onClick={click}
        >
            {children}
        </button>
    )
}
export function Slider({
    label,
    value,
    on,
    min = 0,
    max = 2,
    step = 0.05,
    suffix = '',
}: {
    label: string
    value: number
    on: (v: number) => void
    min?: number
    max?: number
    step?: number
    suffix?: string
}) {
    return (
        <label className="slider">
            {label}
            <output>
                {Number(value.toFixed(2))}
                {suffix}
            </output>
            <input
                aria-label={label}
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={(e) => on(+e.target.value)}
            />
        </label>
    )
}
export function Toggle({ label, value, on }: { label: string; value: boolean; on: (v: boolean) => void }) {
    return (
        <label className="row">
            {label}
            <input type="checkbox" role="switch" checked={value} onChange={(e) => on(e.target.checked)} />
        </label>
    )
}
export function Select({
    label,
    value,
    options,
    on,
}: {
    label: string
    value: string
    options: readonly string[]
    on: (v: string) => void
}) {
    return (
        <label className="row">
            {label}
            <select aria-label={label} value={value} onChange={(e) => on(e.target.value)}>
                {options.map((o) => (
                    <option key={o}>{o}</option>
                ))}
            </select>
        </label>
    )
}
