import { useRef, type HTMLAttributes, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '../../utils/cn'

export interface ResizeHandleProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onResize'> {
  /** 拖拽增量（px）：向右为正；调用方自行钳制范围 */
  onResize: (deltaX: number) => void
  /** 键盘左右键微调步长（px） */
  step?: number
  /** 无障碍名称（separator 角色） */
  ariaLabel: string
}

/**
 * 纵向 resize 手柄：1px 可见线 + 7px 命中区，指针捕获拖拽（移出窗口不丢事件），
 * 键盘左右微调；悬停/聚焦高亮。表面样式只在这里维护。
 */
export default function ResizeHandle({ onResize, step = 16, ariaLabel, className, ...rest }: ResizeHandleProps) {
  const lastX = useRef<number | null>(null)

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    lastX.current = e.clientX
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (lastX.current === null) return
    const delta = e.clientX - lastX.current
    lastX.current = e.clientX
    if (delta !== 0) onResize(delta)
  }
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (lastX.current === null) return
    lastX.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); onResize(-step) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onResize(step) }
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
      className={cn(
        'group relative w-px shrink-0 cursor-col-resize bg-gray-200 transition-colors hover:bg-blue-400 focus-visible:bg-blue-400 focus-visible:outline-none dark:bg-gray-800 dark:hover:bg-blue-500 dark:focus-visible:bg-blue-500',
        className,
      )}
      {...rest}
    >
      <span className="absolute inset-y-0 -left-[3px] w-[7px]" />
    </div>
  )
}