import {useState, useCallback, useEffect, useRef} from 'react'
import Taro, {useDidShow, useShareTimeline} from '@tarojs/taro'
import {useDimensionSchemeShare} from '@/hooks/useDimensionSchemeShare'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {RouteGuard} from '@/components/RouteGuard'
import {TaskDimensionManagePanel} from '@/components/TaskDimensionManagePanel'
import {TaskEditSheet} from '@/components/TaskEditSheet'
import {PresetPickerSheet} from '@/components/PresetPickerSheet'
import {FullTemplateApplySheet} from '@/components/FullTemplateApplySheet'
import {DimensionSchemeSheet} from '@/components/DimensionSchemeSheet'
import {SaveDimensionSchemePrompt} from '@/components/SaveDimensionSchemePrompt'
import {openDimensionAddMenu} from '@/utils/openDimensionAddMenu'
import {getTasksForChildManage, updateTaskEnabled, deleteTask, ensureCloudUserSession} from '@/db/api'
import type {Task} from '@/db/types'
import {groupTasks} from '@/utils/taskUtils'
import {TASK_MANAGE_THEME} from '@/components/TaskDimensionManagePanel'
import {shareTitle} from '@/constants/brand'
import {normalizeChildAccent, applyChildNavBar} from '@/utils/childTheme'
import {promptRenameCategory, promptDeleteCategory} from '@/utils/categoryManage'

function TaskManagePage() {
  useShareTimeline(() => ({title: shareTitle('维度管理')}))

  const {user, signInWithWechat, refreshUserProfile} = useAuth()
  const {currentChild, children} = useChild()
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(false)
  const [editSheet, setEditSheet] = useState<{
    open: boolean
    taskId?: string
    category?: string
  }>({open: false})
  const [presetSheetOpen, setPresetSheetOpen] = useState(false)
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false)
  const [schemeSheetOpen, setSchemeSheetOpen] = useState(false)
  const [saveSchemePromptOpen, setSaveSchemePromptOpen] = useState(false)

  const child = currentChild || children[0]
  const childId = child?.id || ''
  const childName = child?.name || '孩子'

  const loadData = useCallback(async () => {
    if (!user?.id || !childId) return
    setLoading(true)
    try {
      const taskList = await getTasksForChildManage(user.id, childId)
      setTasks(taskList)
    } catch (err) {
      console.error('Failed to load tasks:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [user?.id, childId])

  useEffect(() => {
    loadData()
  }, [loadData])

  const accentColor = normalizeChildAccent(child?.avatar_color)

  useEffect(() => {
    if (!child) return
    applyChildNavBar(accentColor, '打卡维度管理')
  }, [child?.id, accentColor])

  const didShowMounted = useRef(false)
  useDidShow(() => {
    if (didShowMounted.current) {
      loadData()
    } else {
      didShowMounted.current = true
    }
  })

  const ensureLoggedIn = async (): Promise<boolean> => {
    if (!user?.id) {
      const ok = await signInWithWechat()
      if (!ok) {
        Taro.showModal({
          title: '无法操作',
          content: '未获取到登录信息，请关闭小程序后重新打开',
          showCancel: false,
        })
        return false
      }
    }
    const session = await ensureCloudUserSession(user?.id || '')
    if (!session.ok) {
      Taro.showModal({title: '云开发未就绪', content: session.message || '请部署云函数', showCancel: false})
      return false
    }
    if (session.needsProfileRefresh) await refreshUserProfile()
    return true
  }

  const showMutationError = (title: string, message?: string) => {
    Taro.showModal({
      title,
      content: message || '操作失败',
      showCancel: false,
    })
  }

  const handleToggleTask = async (task: Task) => {
    if (!(await ensureLoggedIn())) return
    const result = await updateTaskEnabled(task.id, !task.enabled)
    if (!result.ok) {
      showMutationError('无法切换', result.message)
      return
    }
    await loadData()
  }

  const handleRemoveTask = (task: Task) => {
    Taro.showModal({
      title: '删除指标',
      content: `确认删除「${task.name}」？`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (!res.confirm) return
        if (!(await ensureLoggedIn())) return
        const result = await deleteTask(task.id)
        if (!result.ok) {
          showMutationError('无法删除', result.message)
          return
        }
        Taro.showToast({title: '已删除', icon: 'success'})
        await loadData()
      },
    })
  }

  const openAddMenu = async () => {
    if (!(await ensureLoggedIn())) return
    openDimensionAddMenu({
      onApplyFullTemplate: () => setTemplateSheetOpen(true),
      onPickFromLibrary: () => setPresetSheetOpen(true),
      onDimensionScheme: () => setSchemeSheetOpen(true),
      onCustomTask: () => setEditSheet({open: true}),
    })
  }

  const groupedTasks = groupTasks(tasks)

  const handleEditCategory = (category: string) => {
    promptRenameCategory(category, tasks, () => void loadData(), (msg) =>
      showMutationError('无法修改大类', msg),
    )
  }

  const handleRemoveCategory = (category: string) => {
    promptDeleteCategory(category, tasks, () => void loadData(), (msg) =>
      showMutationError('无法删除大类', msg),
    )
  }

  if (!child) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center px-6"
        style={{background: TASK_MANAGE_THEME.pageBg}}
      >
        <p className="text-xl text-muted-foreground mb-6">请先添加孩子</p>
        <button
          type="button"
          className="px-8 py-4 rounded-2xl text-xl font-bold text-white"
          style={{background: TASK_MANAGE_THEME.accent}}
          onClick={() => Taro.navigateTo({url: '/pages/child-setup/index'})}
        >
          添加孩子
        </button>
      </div>
    )
  }

  return (
    <div className="w-full overflow-hidden" style={{minHeight: '100vh'}}>
      <TaskDimensionManagePanel
        childName={childName}
        accentColor={accentColor}
        groupedTasks={groupedTasks}
        loading={loading}
        onBack={() => Taro.navigateBack()}
        onAdd={() => void openAddMenu()}
        onEdit={(task) => setEditSheet({open: true, taskId: task.id})}
        onRemove={handleRemoveTask}
        onToggle={(task) => void handleToggleTask(task)}
        onPublish={() => setSaveSchemePromptOpen(true)}
        onEditCategory={(category) => {
          void (async () => {
            if (!(await ensureLoggedIn())) return
            handleEditCategory(category)
          })()
        }}
        onRemoveCategory={(category) => {
          void (async () => {
            if (!(await ensureLoggedIn())) return
            handleRemoveCategory(category)
          })()
        }}
      />
      <TaskEditSheet
        open={editSheet.open}
        taskId={editSheet.taskId}
        initialCategory={editSheet.category}
        childId={childId}
        accentColor={TASK_MANAGE_THEME.accent}
        onClose={() => setEditSheet({open: false})}
        onSaved={() => void loadData()}
      />
      <PresetPickerSheet
        open={presetSheetOpen}
        accentColor={TASK_MANAGE_THEME.accent}
        onClose={() => setPresetSheetOpen(false)}
        onSaved={() => void loadData()}
      />
      <FullTemplateApplySheet
        open={templateSheetOpen}
        accentColor={TASK_MANAGE_THEME.accent}
        onClose={() => setTemplateSheetOpen(false)}
        onSaved={() => void loadData()}
      />
      <DimensionSchemeSheet
        open={schemeSheetOpen}
        accentColor={accentColor}
        applyScope="child"
        childId={childId}
        childName={childName}
        onClose={() => setSchemeSheetOpen(false)}
        onSaved={() => void loadData()}
      />
      <SaveDimensionSchemePrompt
        open={saveSchemePromptOpen}
        childId={childId}
        childName={childName}
        accentColor={accentColor}
        onClose={() => setSaveSchemePromptOpen(false)}
        onSaved={() => {
          setSaveSchemePromptOpen(false)
          Taro.navigateBack()
        }}
      />
    </div>
  )
}

export default function TaskManagePageEntry() {
  useDimensionSchemeShare(() => ({title: shareTitle('维度管理')}))
  return (
    <RouteGuard>
      <TaskManagePage />
    </RouteGuard>
  )
}
