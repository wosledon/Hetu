/**
 * 导轨分组符：居中的短发丝线（内容宽 60%），两端渐隐。
 * 整行宽直线在亚克力面上像两道硬切口；缩短 + 渐隐去掉生硬端点，
 * 只保留轻轻的分组呼吸感。高度恒为 1px，外层留白节奏不变。
 */
export default function RailSeparator({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`block h-px w-3/5 shrink-0 bg-gradient-to-r from-transparent via-gray-200 to-transparent dark:via-white/15 ${className}`}
    />
  )
}