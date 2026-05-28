import {useCallback, useEffect, useState, useRef, useMemo} from 'react'
import Taro, {useDidShow, useShareTimeline} from '@tarojs/taro'
import {useDimensionSchemeShare} from '@/hooks/useDimensionSchemeShare'
import {ScrollView} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {RouteGuard} from '@/components/RouteGuard'
import {ensurePointTransfersCollection, joinFamilyByCode} from '@/db/api'
import {navigateToAppPage} from '@/utils/navigation'
import {UserInviteCodeCard} from '@/components/UserInviteCodeCard'
import {shareTitle} from '@/constants/brand'
import {FullTemplateApplySheet} from '@/components/FullTemplateApplySheet'
import {DimensionSchemeSheet} from '@/components/DimensionSchemeSheet'
import {FULL_PRESET_TEMPLATE_TITLE, FULL_PRESET_TEMPLATE_DESC} from '@/utils/presetTemplate'
import {isNewbieVillageDone} from '@/utils/newbieVillage'
import {
  consumeOpenSchemeSheetOnConfig,
  consumeOpenSchemeSheetTab,
  OPEN_MY_DIMENSION_SCHEME_SHEET_EVENT,
  peekOpenSchemeSheetOnConfig,
  peekPendingSchemeCode,
} from '@/utils/dimensionSchemeShare'

type ConfigPageProps = {
  schemeSheetOpen: boolean
  schemeSheetInitialTab?: 'mine' | 'received'
  onSchemeSheetOpenChange: (open: boolean) => void
  onSchemeSheetClose: () => void
}

function ConfigPage({
  schemeSheetOpen,
  schemeSheetInitialTab = 'mine',
  onSchemeSheetOpenChange,
  onSchemeSheetClose,
}: ConfigPageProps) {
  useShareTimeline(() => ({title: shareTitle('设置')}))

  const {signOut, user, role} = useAuth()
  const {currentChild, children, setCurrentChild, refreshChildren} = useChild()
  const [joinCode, setJoinCode] = useState('')
  const [joining, setJoining] = useState(false)
  const [initTransfers, setInitTransfers] = useState(false)
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false)
  const villageDone = Boolean(user?.id && isNewbieVillageDone(user.id))

  const loadData = useCallback(() => {
    refreshChildren()
  }, [refreshChildren])

  useEffect(() => {
    loadData()
  }, [loadData])

  const didShowMounted = useRef(false)
  useDidShow(() => {
    if (didShowMounted.current) {
      loadData()
    } else {
      didShowMounted.current = true
    }
  })

  const handleSignOut = () => {
    Taro.showModal({
      title: '退出登录',
      content: '确认退出登录？',
      confirmText: '退出',
      success: async (res) => {
        if (res.confirm) {
          await signOut()
        }
      },
    })
  }

  const scrollBottomPad = useMemo(() => {
    const win = Taro.getWindowInfo?.() ?? Taro.getSystemInfoSync()
    const safe =
      win.safeArea && win.screenHeight
        ? Math.max(0, win.screenHeight - win.safeArea.bottom)
        : 0
    return 56 + safe
  }, [])

  const handleJoinFamily = async () => {
    const code = joinCode.trim().toUpperCase()
    if (code.length !== 6) {
      Taro.showToast({title: '请输入 6 位邀请码', icon: 'none'})
      return
    }
    if (!user) return
    setJoining(true)
    try {
      const result = await joinFamilyByCode(code, user.id)
      if (result === 'success') {
        await refreshChildren()
        setJoinCode('')
        Taro.showToast({title: '已同步对方孩子的打卡', icon: 'success'})
      } else if (result === 'already') {
        Taro.showToast({title: '您已关联该家庭', icon: 'none'})
      } else if (result === 'no_children') {
        Taro.showToast({title: '对方尚未添加孩子', icon: 'none'})
      } else if (result === 'not_found') {
        Taro.showToast({title: '邀请码无效，请核查', icon: 'none'})
      } else {
        Taro.showToast({title: '加入失败，请稍后重试', icon: 'none'})
      }
    } finally {
      setJoining(false)
    }
  }

  return (
    <div className="relative w-full" style={{minHeight: '100vh'}}>
    <ScrollView scrollY className="h-screen bg-gradient-subtle box-border" style={{height: '100vh'}}>
      <div style={{paddingBottom: scrollBottomPad}}>
      {/* 孩子管理 */}
      <div className="bg-gradient-hero px-5 py-5">
        <p className="text-2xl font-bold text-foreground mb-4">孩子管理</p>
        <div className="flex gap-3 flex-wrap">
          {children.map((child) => (
            <div
              key={child.id}
              className={`flex items-center gap-2 px-3 py-2 rounded-2xl ${currentChild?.id === child.id ? 'bg-white' : 'bg-black/10'}`}
              onClick={() => setCurrentChild(child)}
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{background: child.avatar_color}}
              >
                <span className="text-base font-bold text-white">{child.name[0]}</span>
              </div>
              <span className={`text-xl font-medium ${currentChild?.id === child.id ? 'text-primary' : 'text-foreground'}`}>
                {child.name}
              </span>
              <div
                className="i-mdi-pencil text-base text-foreground/50"
                onClick={(e) => {
                  e.stopPropagation()
                  Taro.navigateTo({url: `/pages/child-setup/index?id=${child.id}`})
                }}
              />
            </div>
          ))}
          <div
            className="flex items-center gap-2 bg-black/10 px-3 py-2 rounded-2xl"
            onClick={() => Taro.navigateTo({url: '/pages/child-setup/index'})}
          >
            <div className="i-mdi-plus text-2xl text-foreground" />
            <span className="text-xl text-foreground">添加孩子</span>
          </div>
        </div>
      </div>

      <div className="px-4 mt-4">
        {user && <UserInviteCodeCard />}

        {/* 输入邀请码 */}
        <div className="bg-card rounded-2xl p-5 shadow-card mb-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="i-mdi-account-multiple-plus text-2xl text-primary" />
            <p className="text-xl font-bold text-foreground">输入邀请码</p>
          </div>
          <p className="text-base text-muted-foreground mb-3">
            输入对方「我的邀请码」，可同步查看其账号下所有孩子的打卡与积分；也支持单孩子邀请码
          </p>
          <div className="flex gap-3">
            <div className="flex-1 border-2 border-input rounded-2xl px-4 py-3 bg-background overflow-hidden">
              <input
                className="w-full text-2xl font-bold text-foreground bg-transparent outline-none tracking-widest uppercase"
                placeholder="输入邀请码"
                maxLength={6}
                value={joinCode}
                onInput={(e) => {
                  const ev = e as any
                  setJoinCode((ev.detail?.value ?? ev.target?.value ?? '').toUpperCase())
                }}
              />
            </div>
            <button
              type="button"
              disabled={joining}
              className={`px-5 py-3 rounded-2xl text-xl font-bold flex items-center justify-center leading-none ${joining ? 'bg-primary/50 text-white' : 'bg-primary text-white'}`}
              onClick={handleJoinFamily}
            >
              {joining ? '加入中' : '加入'}
            </button>
          </div>
        </div>

        {/* 互送积分 */}
        {children.length >= 2 && (
          <div className="bg-card rounded-2xl shadow-card mb-4 overflow-hidden">
            <div
              className="flex items-center gap-4 px-5 py-4 border-b border-border"
              onClick={(e) => {
                e.stopPropagation?.()
                navigateToAppPage('/pages/point-transfer/index', {mode: 'navigate'})
              }}
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <div className="i-mdi-gift-outline text-2xl text-primary" />
              </div>
              <div className="flex-1">
                <p className="text-xl text-foreground">积分互送</p>
                <p className="text-base text-muted-foreground">在家庭成员之间分享积分</p>
              </div>
              <div className="i-mdi-chevron-right text-2xl text-muted-foreground" />
            </div>
            <div
              className="flex items-center justify-between px-5 py-3"
              onClick={async () => {
                if (initTransfers) return
                setInitTransfers(true)
                try {
                  const r = await ensurePointTransfersCollection()
                  if (r.ok) {
                    Taro.showToast({
                      title: r.created ? '已创建数据表' : '数据表已就绪',
                      icon: 'success',
                    })
                  } else {
                    Taro.showModal({
                      title: '请手动创建集合',
                      content:
                        '云开发 → 数据库 → 添加集合\n名称：point_transfers\n\n创建后请部署 points 云函数，再点本按钮或进入积分互送。',
                      showCancel: false,
                    })
                  }
                } finally {
                  setInitTransfers(false)
                }
              }}
            >
              <p className="text-base text-muted-foreground">首次使用？初始化互送数据库</p>
              <p className="text-base text-primary font-medium">{initTransfers ? '处理中…' : '点击初始化'}</p>
            </div>
          </div>
        )}

        {user ? (
          <div className="bg-card rounded-2xl shadow-card mb-4 overflow-hidden">
            <p className="text-xl font-bold text-foreground px-5 pt-5 pb-3">维度方案</p>
            <div
              className="flex items-center gap-4 px-5 py-4 border-t border-border"
              onClick={() => onSchemeSheetOpenChange(true)}
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <div className="i-mdi-share-variant text-2xl text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xl text-foreground">我的维度方案</p>
                <p className="text-base text-muted-foreground leading-snug">
                  {peekPendingSchemeCode()
                    ? '您有好友分享的方案待处理，点此查看'
                    : '查看已保存方案，或通过微信转发给他人'}
                </p>
              </div>
              <div className="i-mdi-chevron-right text-2xl text-muted-foreground flex-shrink-0" />
            </div>
            {peekPendingSchemeCode() ? (
              <div
                className="mx-4 mb-4 px-4 py-3 rounded-2xl border border-primary/30"
                style={{background: 'rgba(255,122,0,0.08)'}}
                onClick={() => {
                  const code = peekPendingSchemeCode()
                  if (code) {
                    Taro.navigateTo({
                      url: `/pages/scheme-apply/index?scheme=${encodeURIComponent(code)}`,
                    })
                  }
                }}
              >
                <p className="text-base font-bold text-primary">继续处理好友分享的方案</p>
                <p className="text-sm text-muted-foreground mt-1">点此打开分享页，保存到方案库</p>
              </div>
            ) : null}
          </div>
        ) : null}

        {villageDone ? (
          <div className="bg-card rounded-2xl shadow-card mb-4 overflow-hidden">
            <p className="text-xl font-bold text-foreground px-5 pt-5 pb-3">打卡习惯</p>
            <div
              className="flex items-center gap-4 px-5 py-4 border-t border-border"
              onClick={() => setTemplateSheetOpen(true)}
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <div className="i-mdi-package-variant-closed text-2xl text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xl text-foreground">{FULL_PRESET_TEMPLATE_TITLE}</p>
                <p className="text-base text-muted-foreground leading-snug">{FULL_PRESET_TEMPLATE_DESC}</p>
              </div>
              <div className="i-mdi-chevron-right text-2xl text-muted-foreground flex-shrink-0" />
            </div>
            <div
              className="flex items-center gap-4 px-5 py-4 border-t border-border"
              onClick={() => Taro.navigateTo({url: '/pages/task-manage/index'})}
            >
              <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
                <div className="i-mdi-tune-variant text-2xl text-foreground" />
              </div>
              <div className="flex-1">
                <p className="text-xl text-foreground">打卡维度管理</p>
                <p className="text-base text-muted-foreground">查看、开关或删除已有指标</p>
              </div>
              <div className="i-mdi-chevron-right text-2xl text-muted-foreground" />
            </div>
          </div>
        ) : null}

        {/* 行为报告入口 */}
        <div className="bg-card rounded-2xl shadow-card mb-4 overflow-hidden">
          <p className="text-xl font-bold text-foreground px-5 pt-5 pb-3">数据报告</p>
          <div
            className="flex items-center gap-4 px-5 py-4 border-t border-border"
            onClick={() => Taro.navigateTo({url: '/pages/report-list/index'})}
          >
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <div className="i-mdi-file-chart-outline text-2xl text-primary" />
            </div>
            <div className="flex-1">
              <p className="text-xl text-foreground">行为报告</p>
              <p className="text-base text-muted-foreground">生成并查看孩子的行为数据报告</p>
            </div>
            <div className="i-mdi-chevron-right text-2xl text-muted-foreground" />
          </div>
        </div>

        {/* 账户管理 */}
        <div className="bg-card rounded-2xl px-5 py-4 shadow-card mb-4">
          <p className="text-xl font-bold text-foreground mb-3">账户管理</p>
          {/* 管理员功能入口 */}
          {role === 'admin' && (
            <div
              className="flex items-center gap-4 py-3 mb-3 border-b border-border"
              onClick={() => Taro.navigateTo({url: '/pages/user-manage/index'})}
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <div className="i-mdi-account-group text-2xl text-primary" />
              </div>
              <div className="flex-1">
                <p className="text-xl text-foreground">用户管理</p>
                <p className="text-base text-muted-foreground">查看并管理所有用户角色</p>
              </div>
              <div className="i-mdi-chevron-right text-2xl text-muted-foreground" />
            </div>
          )}
          <button
            type="button"
            className="w-full py-4 rounded-2xl text-xl font-medium text-destructive border-2 border-destructive/30 flex items-center justify-center leading-none"
            onClick={handleSignOut}
          >
            <div className="i-mdi-logout text-2xl mr-2" />
            退出登录
          </button>
        </div>
      </div>
      </div>
    </ScrollView>
    <FullTemplateApplySheet
      open={templateSheetOpen}
      onClose={() => setTemplateSheetOpen(false)}
      onSaved={() => {
        Taro.showToast({title: '习惯模板已套用', icon: 'success'})
      }}
    />
    <DimensionSchemeSheet
      open={schemeSheetOpen}
      initialTab={schemeSheetInitialTab}
      applyScope="global"
      onClose={onSchemeSheetClose}
      onSaved={() => {
        Taro.showToast({title: '维度已更新', icon: 'success'})
      }}
    />
    </div>
  )
}

/** 分享钩子须在页面根组件（export default），否则微信卡片会落到设置页 */
export default function ConfigPageEntry() {
  const [schemeSheetOpen, setSchemeSheetOpen] = useState(false)
  const [schemeSheetInitialTab, setSchemeSheetInitialTab] = useState<'mine' | 'received'>('mine')

  const openSchemeSheet = useCallback(() => {
    consumeOpenSchemeSheetOnConfig()
    const tab = consumeOpenSchemeSheetTab()
    if (tab) setSchemeSheetInitialTab(tab)
    setSchemeSheetOpen(true)
  }, [])

  useEffect(() => {
    Taro.eventCenter.on(OPEN_MY_DIMENSION_SCHEME_SHEET_EVENT, openSchemeSheet)
    return () => {
      Taro.eventCenter.off(OPEN_MY_DIMENSION_SCHEME_SHEET_EVENT, openSchemeSheet)
    }
  }, [openSchemeSheet])

  useDidShow(() => {
    if (peekOpenSchemeSheetOnConfig()) {
      openSchemeSheet()
    }
  }, [openSchemeSheet])

  const handleSchemeSheetClose = useCallback(() => {
    setSchemeSheetOpen(false)
    setSchemeSheetInitialTab('mine')
    consumeOpenSchemeSheetOnConfig()
  }, [])

  useDimensionSchemeShare(() => ({title: shareTitle('设置'), path: '/pages/config/index'}))
  return (
    <RouteGuard>
      <ConfigPage
        schemeSheetOpen={schemeSheetOpen}
        schemeSheetInitialTab={schemeSheetInitialTab}
        onSchemeSheetOpenChange={setSchemeSheetOpen}
        onSchemeSheetClose={handleSchemeSheetClose}
      />
    </RouteGuard>
  )
}
