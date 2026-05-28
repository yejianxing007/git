import {useEffect} from 'react'
import {navigateToAppPage} from '@/utils/navigation'

// 登录页已由 login2 替代，自动跳转
export default function LoginPage() {
  useEffect(() => {
    navigateToAppPage('/pages/login2/index', {mode: 'redirect'})
  }, [])
  return null
}