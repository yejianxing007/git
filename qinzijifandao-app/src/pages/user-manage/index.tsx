import {useCallback, useEffect, useState, useRef} from 'react'
import Taro, {useDidShow} from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {withAdminGuard} from '@/components/RouteGuard'
import {getAllProfiles, updateUserRole} from '@/db/api'
import type {Profile, UserRole} from '@/db/types'

function UserManagePage() {
  const {user} = useAuth()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      const data = await getAllProfiles()
      setProfiles(data)
    } catch (err) {
      console.error('Failed to load user profiles:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])
  const didShowMounted = useRef(false)
  useDidShow(() => {
    if (didShowMounted.current) {
      loadData()
    } else {
      didShowMounted.current = true
    }
  })

  const handleToggleRole = (p: Profile) => {
    const isSelf = p.id === user?.id
    const newRole: UserRole = p.role === 'admin' ? 'user' : 'admin'
    const label = newRole === 'admin' ? '升级为管理员' : '降级为普通用户'

    Taro.showModal({
      title: isSelf ? '修改自己的角色' : '修改用户角色',
      content: isSelf
        ? `确认将自己${label}？`
        : `确认将「${p.username ?? '未命名用户'}」${label}？`,
      confirmText: '确认',
      success: async (res) => {
        if (!res.confirm) return
        setUpdating(p.id)
        const ok = await updateUserRole(p.id, newRole)
        setUpdating(null)
        if (ok) {
          Taro.showToast({title: '已更新', icon: 'success'})
          loadData()
        } else {
          Taro.showToast({title: '更新失败，请重试', icon: 'none'})
        }
      },
    })
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      <div className="px-4 py-4">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="i-mdi-loading text-5xl text-primary animate-spin" />
          </div>
        ) : profiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <div className="i-mdi-account-off text-6xl text-muted-foreground" />
            <p className="text-xl text-muted-foreground">暂无用户数据</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {profiles.map((p) => {
              const isSelf = p.id === user?.id
              const isAdmin = p.role === 'admin'
              return (
                <div key={p.id} className="bg-card rounded-2xl px-5 py-4 shadow-card">
                  <div className="flex items-center gap-4">
                    {/* 头像占位 */}
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${isAdmin ? 'bg-primary/15' : 'bg-muted'}`}>
                      <div className={`i-mdi-account text-3xl ${isAdmin ? 'text-primary' : 'text-muted-foreground'}`} />
                    </div>
                    {/* 用户信息 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xl font-bold text-foreground truncate">
                          {p.username ?? '未命名用户'}
                        </p>
                        {isSelf && (
                          <span className="text-sm text-primary bg-primary/10 px-2 py-0.5 rounded-full flex-shrink-0">我</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 mt-1">
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isAdmin ? 'bg-primary' : 'bg-muted-foreground'}`} />
                        <p className={`text-base ${isAdmin ? 'text-primary font-medium' : 'text-muted-foreground'}`}>
                          {isAdmin ? '管理员' : '普通用户'}
                        </p>
                      </div>
                    </div>
                    {/* 操作按钮 */}
                    <button
                      type="button"
                      className={`px-4 py-2 rounded-xl text-base font-medium flex items-center justify-center leading-none transition flex-shrink-0 ${
                        updating === p.id
                          ? 'bg-muted text-muted-foreground'
                          : isAdmin
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-primary/10 text-primary'
                      }`}
                      onClick={() => updating !== p.id && handleToggleRole(p)}
                    >
                      {updating === p.id ? (
                        <div className="i-mdi-loading text-xl animate-spin" />
                      ) : isAdmin ? (
                        '降级'
                      ) : (
                        '升管理'
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* 统计 */}
        {!loading && profiles.length > 0 && (
          <div className="mt-4 flex gap-3">
            <div className="flex-1 bg-card rounded-2xl px-4 py-3 shadow-card flex flex-col items-center gap-1">
              <p className="text-3xl font-bold text-foreground">{profiles.length}</p>
              <p className="text-base text-muted-foreground">总用户数</p>
            </div>
            <div className="flex-1 bg-card rounded-2xl px-4 py-3 shadow-card flex flex-col items-center gap-1">
              <p className="text-3xl font-bold text-primary">{profiles.filter((p) => p.role === 'admin').length}</p>
              <p className="text-base text-muted-foreground">管理员数</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default withAdminGuard(UserManagePage)
