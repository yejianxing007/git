import {useState, useCallback, useEffect, useMemo, useRef} from 'react'
import Taro from '@tarojs/taro'
import {Image, ScrollView} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {createChild, getPresetCatalog, completeTaskOnboarding, addPresetsToUser} from '@/db/api'
import type {Task} from '@/db/types'
import {ConfettiBurst} from '@/components/ConfettiBurst'
import {playStepSfx, playSuccessSfx} from '@/utils/feedbackSfx'
import {
  NEWBIE_VILLAGE_TITLE,
  STARTER_PACKS,
  getStarterPackTasks,
  getVillageCheckinUrl,
  isNewbieVillageDone,
  setVillageCheckinPending,
} from '@/utils/newbieVillage'
import {navigateToAppPage, goHome} from '@/utils/navigation'
import {selectMediaFiles} from '@/utils/upload'
import type {MiniProgramFileInput} from '@/utils/upload'

const AVATAR_COLORS = [
  '#FF7A00', '#FF3B30', '#FF9500', '#FFCC00',
  '#34C759', '#00C7BE', '#007AFF', '#5856D6',
]

function OnboardingVillagePage() {
  const {user, markTasksInitialized, refreshUserProfile} = useAuth()
  const {children, setCurrentChild, refreshChildren} = useChild()
  const [uiStep, setUiStep] = useState<1 | 2 | 3>(1)
  const stepLockedRef = useRef(false)
  const [entered, setEntered] = useState(false)
  const [confettiBurst, setConfettiBurst] = useState(0)

  const [name, setName] = useState('')
  const [avatarColor, setAvatarColor] = useState('#FF7A00')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [pendingFile, setPendingFile] = useState<MiniProgramFileInput | File | null>(null)
  const [savingChild, setSavingChild] = useState(false)

  const [selectedPack, setSelectedPack] = useState<string>(STARTER_PACKS[0].id)
  const [catalog, setCatalog] = useState<Task[]>([])
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set())
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [savingHabits, setSavingHabits] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 50)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (!user) return
    if (isNewbieVillageDone(user.id)) {
      goHome()
      return
    }
    if (stepLockedRef.current) return
    if (children.length === 0) {
      setUiStep(1)
      return
    }
    if (user.tasks_initialized) {
      setUiStep(3)
    } else {
      setUiStep(2)
    }
  }, [user, children.length, user?.tasks_initialized])

  const loadCatalogForStep2 = useCallback(async (packId: string) => {
    setCatalogLoading(true)
    try {
      const list = await getPresetCatalog()
      setCatalog(list)
      const packTasks = getStarterPackTasks(list, packId)
      setSelectedTaskIds(new Set(packTasks.map((t) => t.id)))
      if (packTasks.length === 0) {
        Taro.showToast({title: '习惯库为空，请检查云端预设', icon: 'none'})
      }
    } catch {
      Taro.showToast({title: '加载习惯库失败', icon: 'none'})
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  useEffect(() => {
    if (uiStep === 2) {
      void loadCatalogForStep2(selectedPack)
    }
  }, [uiStep, selectedPack, loadCatalogForStep2])

  const packTasks = useMemo(
    () => getStarterPackTasks(catalog, selectedPack),
    [catalog, selectedPack],
  )

  const toggleTask = (taskId: string) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev)
      if (next.has(taskId)) next.delete(taskId)
      else next.add(taskId)
      return next
    })
    playStepSfx()
  }

  const progressDots = useMemo(
    () => [1, 2, 3].map((i) => (
      <div
        key={i}
        className={`h-2 flex-1 rounded-full transition-all ${
          i <= uiStep ? 'bg-primary' : 'bg-black/10'
        }`}
      />
    )),
    [uiStep],
  )

  const handlePickAvatar = async () => {
    try {
      const files = await selectMediaFiles({count: 1, mediaType: ['image']})
      if (files.length === 0) return
      const file = files[0]
      setPendingFile(file)
      const preview =
        (file as MiniProgramFileInput).tempFilePath ||
        (file instanceof File ? URL.createObjectURL(file) : '')
      setAvatarUrl(preview)
    } catch {
      Taro.showToast({title: '选择图片失败', icon: 'none'})
    }
  }

  const uploadAvatar = async (): Promise<string | null> => {
    if (!pendingFile || !user) return avatarUrl
    const file = pendingFile as MiniProgramFileInput
    if (!file.tempFilePath) return avatarUrl
    try {
      const cloudPath = `avatars/${user.id}/${Date.now()}.jpg`
      const uploadRes = await Taro.cloud.uploadFile({
        cloudPath,
        filePath: file.tempFilePath,
      })
      return uploadRes.fileID
    } catch {
      return null
    }
  }

  const handleCreateChild = async () => {
    if (!name.trim()) {
      Taro.showToast({title: '请输入孩子的名字', icon: 'none'})
      return
    }
    if (!user) return
    setSavingChild(true)
    try {
      const finalAvatarUrl = await uploadAvatar()
      const child = await createChild(user.id, name.trim(), avatarColor, finalAvatarUrl)
      if (!child) {
        Taro.showToast({title: '创建失败', icon: 'none'})
        return
      }
      await refreshChildren()
      setCurrentChild(child)
      stepLockedRef.current = true
      playSuccessSfx()
      setConfettiBurst((n) => n + 1)
      playStepSfx()
      setUiStep(2)
    } finally {
      setSavingChild(false)
    }
  }

  const handleApplyHabits = async () => {
    if (!user) return
    const ids = Array.from(selectedTaskIds)
    if (!ids.length) {
      Taro.showToast({title: '请至少勾选一项习惯', icon: 'none'})
      return
    }
    setSavingHabits(true)
    try {
      const result = user.tasks_initialized
        ? await addPresetsToUser(user.id, ids)
        : await completeTaskOnboarding(user.id, ids)
      if (!result.ok) {
        Taro.showToast({title: result.message || '保存失败', icon: 'none'})
        return
      }
      markTasksInitialized()
      await refreshUserProfile()
      stepLockedRef.current = true
      playSuccessSfx()
      setConfettiBurst((n) => n + 1)
      setUiStep(3)
    } finally {
      setSavingHabits(false)
    }
  }

  const goVillageCheckin = useCallback(() => {
    const child = children[0]
    if (!child) {
      Taro.showToast({title: '请先添加孩子', icon: 'none'})
      setUiStep(1)
      return
    }
    if (user) setVillageCheckinPending(user.id, child.id)
    navigateToAppPage(getVillageCheckinUrl(child.id), {mode: 'redirect'})
  }, [children, user])

  const activeChild = children[0]
  const pack = STARTER_PACKS.find((p) => p.id === selectedPack) ?? STARTER_PACKS[0]

  return (
    <div className="min-h-screen bg-gradient-subtle relative pb-8">
      <ConfettiBurst burstId={confettiBurst} intensity={uiStep === 3 ? 'success' : 'medium'} />
      <div className="pointer-events-none absolute -top-12 -right-8 w-36 h-36 rounded-full bg-primary/20 blur-2xl" />
      <div className="pointer-events-none absolute top-1/3 -left-10 w-28 h-28 rounded-full bg-secondary/20 blur-2xl" />

      <div className="px-5 pt-6">
        <p className="text-sm font-bold text-primary bg-white/90 inline-block px-3 py-1 rounded-full shadow-card mb-2">
          {NEWBIE_VILLAGE_TITLE}
        </p>
        <h1 className="text-2xl font-bold text-foreground">3 步上手，完成首次打卡</h1>
        <p className="text-base text-muted-foreground mt-1">
          添加孩子 → 选入门习惯 → 打卡一次，立刻看到积分能换游戏时间
        </p>
        <div className="flex gap-1.5 mt-4">{progressDots}</div>
      </div>

      {uiStep === 1 && (
        <div className="px-5 mt-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm font-bold text-primary bg-white px-3 py-1 rounded-full">第 1 步</span>
            <span className="text-sm text-foreground/70">添加孩子</span>
          </div>
          <div className="bg-card rounded-3xl p-6 shadow-elegant border border-white/60">
            <div className="flex flex-col items-center mb-5">
              <div
                className="w-24 h-24 rounded-3xl overflow-hidden flex items-center justify-center shadow-elegant ring-4 ring-primary/30"
                style={{background: avatarColor}}
                onClick={handlePickAvatar}
              >
                {avatarUrl ? (
                  <Image src={avatarUrl} className="w-full h-full" mode="aspectFill" />
                ) : (
                  <div className="i-mdi-account-child text-5xl text-white" />
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-2">点击上传头像（可选）</p>
              <div className="flex flex-wrap gap-2 mt-3 justify-center">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`w-8 h-8 rounded-full border-2 ${avatarColor === c ? 'border-foreground scale-110' : 'border-transparent'}`}
                    style={{background: c}}
                    onClick={() => setAvatarColor(c)}
                  />
                ))}
              </div>
            </div>
            <input
              className="w-full text-xl px-4 py-3 rounded-2xl bg-muted/50 border border-border"
              placeholder="孩子昵称，如：小明"
              value={name}
              onInput={(e) => setName((e.detail as {value: string}).value)}
            />
            <button
              type="button"
              disabled={savingChild}
              className="mt-5 w-full py-4 rounded-2xl text-xl font-bold text-white bg-gradient-primary shadow-elegant disabled:opacity-60"
              onClick={() => void handleCreateChild()}
            >
              {savingChild ? '创建中...' : '下一步：选习惯'}
            </button>
          </div>
        </div>
      )}

      {uiStep === 2 && (
        <div className="px-5 mt-4 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm font-bold text-primary bg-white px-3 py-1 rounded-full">第 2 步</span>
            <span className="text-sm text-foreground/70">选择打卡指标</span>
          </div>
          {activeChild && (
            <p className="text-base text-muted-foreground mb-3">
              为 <span className="font-bold text-foreground">{activeChild.name}</span> 勾选要追踪的习惯
            </p>
          )}

          <div className="flex gap-2 mb-3">
            {STARTER_PACKS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`flex-1 py-2 px-2 rounded-xl text-sm font-bold border-2 ${
                  selectedPack === p.id
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-card text-foreground'
                }`}
                onClick={() => setSelectedPack(p.id)}
              >
                {p.title}
              </button>
            ))}
          </div>

          {catalogLoading ? (
            <div className="flex justify-center py-12">
              <div className="i-mdi-loading text-4xl text-primary animate-spin" />
            </div>
          ) : packTasks.length === 0 ? (
            <div className="bg-card rounded-2xl p-6 text-center">
              <p className="text-muted-foreground">暂无预设习惯，请部署 login 云函数并初始化预设库</p>
            </div>
          ) : (
            <ScrollView scrollY style={{maxHeight: '42vh'}} className="w-full">
              <div className="space-y-2 pb-2">
                {packTasks.map((task) => {
                  const on = selectedTaskIds.has(task.id)
                  return (
                    <button
                      key={task.id}
                      type="button"
                      className={`w-full text-left p-4 rounded-2xl border-2 flex items-center gap-3 ${
                        on ? 'border-primary bg-primary/5' : 'border-border bg-card'
                      }`}
                      onClick={() => toggleTask(task.id)}
                    >
                      <div
                        className={`w-6 h-6 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
                          on ? 'border-primary bg-primary' : 'border-muted-foreground/40'
                        }`}
                      >
                        {on && <div className="i-mdi-check text-white text-lg" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-lg font-bold text-foreground">{task.name}</p>
                        <p className="text-sm text-muted-foreground">{task.category}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </ScrollView>
          )}

          <p className="text-sm text-muted-foreground mt-3 text-center">
            已选 {selectedTaskIds.size} / {packTasks.length} 项 · {pack.title}
          </p>
          <button
            type="button"
            disabled={savingHabits || catalogLoading || selectedTaskIds.size === 0}
            className="mt-3 w-full py-4 rounded-2xl text-xl font-bold text-white bg-gradient-primary shadow-elegant disabled:opacity-60"
            onClick={() => void handleApplyHabits()}
          >
            {savingHabits ? '正在保存...' : '下一步：去打卡'}
          </button>
        </div>
      )}

      {uiStep === 3 && (
        <div className="px-5 mt-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm font-bold text-primary bg-white px-3 py-1 rounded-full">第 3 步</span>
            <span className="text-sm text-foreground/70">完成首次打卡</span>
          </div>
          <div className="bg-card rounded-3xl p-6 shadow-elegant border border-white/60 text-center">
            <div className="i-mdi-clipboard-check-outline text-6xl text-primary mb-3" />
            <p className="text-xl font-bold text-foreground">习惯已就绪</p>
            <p className="text-base text-muted-foreground mt-2 leading-relaxed">
              在打卡页给好习惯 <span className="font-bold text-primary">打开开关</span> 或加分，再点
              「完成首次打卡」查看闭环演示。
            </p>
            {activeChild && (
              <p className="mt-3 text-lg font-medium text-foreground">为 {activeChild.name} 打卡</p>
            )}
            <button
              type="button"
              className="mt-6 w-full py-4 rounded-2xl text-xl font-bold text-white bg-gradient-primary shadow-elegant"
              onClick={goVillageCheckin}
            >
              开始首次打卡
            </button>
            {user?.tasks_initialized && (
              <button
                type="button"
                className="mt-3 w-full py-3 rounded-2xl text-base font-medium text-primary border-2 border-primary"
                onClick={() => {
                  stepLockedRef.current = true
                  setUiStep(2)
                }}
              >
                重新选择习惯
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default withRouteGuard(OnboardingVillagePage)
