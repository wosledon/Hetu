import { forwardRef, type CSSProperties, type InputHTMLAttributes } from 'react'
import { cn } from '../../utils/cn'

export type SliderTone = 'teal' | 'blue'

/** 填充色（CSS 变量）与拇指底色：完整静态类名，Tailwind 才能扫描到 */
const TONE: Record<SliderTone, string> = {
  teal: '[--slider-fill:#14b8a6] dark:[--slider-fill:#2dd4bf] [&::-webkit-slider-thumb]:bg-teal-500 [&::-moz-range-thumb]:bg-teal-500',
  blue: '[--slider-fill:#3b82f6] dark:[--slider-fill:#60a5fa] [&::-webkit-slider-thumb]:bg-blue-500 [&::-moz-range-thumb]:bg-blue-500',
}

/** 未填充轨道色：亮色浅灰 / 暗色半透明白 */
const TRACK = '[--slider-track:#e5e7eb] dark:[--slider-track:rgba(255,255,255,0.12)]'

const BASE =
  'h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50'

/** 圆形拇指：白描边 + 阴影，悬停放大、按下收缩；暗色描边转深 */
const THUMB =
  '[&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:duration-150 hover:[&::-webkit-slider-thumb]:scale-110 active:[&::-webkit-slider-thumb]:scale-95 dark:[&::-webkit-slider-thumb]:border-gray-900 ' +
  '[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:shadow-md dark:[&::-moz-range-thumb]:border-gray-900'

export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  tone?: SliderTone
}

function toNumber(value: string | number | readonly string[] | undefined, fallback: number): number {
  const n = typeof value === 'string' ? Number.parseFloat(value) : typeof value === 'number' ? value : undefined
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}

/**
 * 统一步进滑块：轨道按当前值填充主题色，拇指圆形带描边与阴影。
 * 填充进度用内联渐变表达（原生 range 无法跨浏览器做填充轨道），颜色仍走主题变量。
 */
const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  { tone = 'teal', className, min = 0, max = 100, value, style, ...rest },
  ref,
) {
  const lo = toNumber(min, 0)
  const hi = toNumber(max, 100)
  const current = toNumber(value, lo)
  const percent = hi > lo ? Math.min(100, Math.max(0, ((current - lo) / (hi - lo)) * 100)) : 0
  const fill: CSSProperties = {
    background: `linear-gradient(to right, var(--slider-fill) ${percent}%, var(--slider-track) ${percent}%)`,
    ...style,
  }
  return (
    <input
      ref={ref}
      type="range"
      min={min}
      max={max}
      value={value}
      className={cn(BASE, TRACK, TONE[tone], THUMB, className)}
      style={fill}
      {...rest}
    />
  )
})

export default Slider