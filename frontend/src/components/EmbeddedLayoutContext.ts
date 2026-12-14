import { createContext } from 'react'

/** 嵌入模式（设置页右侧加载功能页）：AppLayout 退化为纯内容行，不渲染导航/外框 */
export const EmbeddedLayoutContext = createContext(false)