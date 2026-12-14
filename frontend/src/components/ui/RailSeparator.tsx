import { useId } from 'react'

/**
 * 导轨分组符：河水流波——两道相位相反的正弦细波，两端渐隐，取「河图」之水意。
 * 不画直线不点阵：波纹本身就是分组呼吸位。颜色走 currentColor，深浅色由文字色切换；
 * 宽度收在 64px 内以适配折叠轨。
 */
export default function RailSeparator({ className = '' }: { className?: string }) {
  const id = useId()
  const fade = `${id}-fade`
  return (
    <svg
      viewBox="0 0 72 10"
      aria-hidden
      className={`h-2.5 w-16 max-w-full shrink-0 text-gray-400/70 dark:text-white/30 ${className}`}
    >
      <defs>
        <linearGradient id={fade} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="0.5" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M6 4 Q 15 1.2, 24 4 T 42 4 T 60 4"
        fill="none"
        stroke={`url(#${fade})`}
        strokeWidth="1"
        strokeLinecap="round"
      />
      <path
        d="M12 6 Q 21 8.8, 30 6 T 48 6 T 66 6"
        fill="none"
        stroke={`url(#${fade})`}
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  )
}