import App from '../App'
import { useTheme } from '../utils/theme'

/** 主题订阅与应用外壳分离：入口文件只做渲染，组件文件只导出组件 */
export default function ThemedApp() {
  useTheme()
  return <App />
}