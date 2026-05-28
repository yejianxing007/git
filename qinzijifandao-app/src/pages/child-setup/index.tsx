import {useState, useMemo, useCallback, useEffect} from 'react'
import Taro, {useShareAppMessage} from '@tarojs/taro'
import {Image, Button} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {createChild, updateChild, deleteChild, ensureChildShareCode, removeGuardian} from '@/db/api'
import {withRouteGuard} from '@/components/RouteGuard'
import {selectMediaFiles} from '@/utils/upload'
import {ConfettiBurst} from '@/components/ConfettiBurst'
import {playStepSfx, playSuccessSfx} from '@/utils/feedbackSfx'
import type {Child} from '@/db/types'
import type {MiniProgramFileInput} from '@/utils/upload'
import {navigateToAppPage} from '@/utils/navigation'

const AVATAR_COLORS = [
  '#FF7A00', '#FF3B30', '#FF9500', '#FFCC00',
  '#34C759', '#00C7BE', '#007AFF', '#5856D6',
  '#AF52DE', '#FF2D55', '#A2845E', '#636366',
]

function ChildSetupPage() {
  const {user} = useAuth()
  const {children, currentChild, setCurrentChild, refreshChildren} = useChild()
  const childId = useMemo(() => Taro.getCurrentInstance().router?.params?.id || '', [])
  const isOnboarding = useMemo(() => {
    const p = Taro.getCurrentInstance().router?.params?.onboarding || ''
    return p === '1' || p === 'true'
  }, [])
  const isEdit = !!childId
  const [entered, setEntered] = useState(false)
  const [confettiBurst, setConfettiBurst] = useState(0)

  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 50)
    return () => clearTimeout(t)
  }, [])

  const editingChild = useMemo(
    () => (isEdit ? children.find((c) => c.id === childId) || null : null),
    [isEdit, childId, children],
  )

  const [name, setName] = useState('')
  const [avatarColor, setAvatarColor] = useState('#FF7A00')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [pendingFile, setPendingFile] = useState<MiniProgramFileInput | File | null>(null)
  const [shareCode, setShareCode] = useState<string | null>(null)
  const [shareCodeLoading, setShareCodeLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)

  const isOwner = !!(user && editingChild && editingChild.user_id === user.id)

  const loadShareCode = useCallback(async () => {
    if (!editingChild || !user || editingChild.user_id !== user.id) {
      setShareCode(null)
      return
    }
    setShareCodeLoading(true)
    try {
      const code = await ensureChildShareCode(editingChild.id, user.id)
      setShareCode(code)
      if (!code) {
        Taro.showToast({title: '邀请码生成失败，请稍后重试', icon: 'none'})
      }
    } finally {
      setShareCodeLoading(false)
    }
  }, [editingChild, user])

  useShareAppMessage(() => {
    if (!shareCode || !editingChild) {
      return {title: '亲子积分岛 - 邀请家庭成员'}
    }
    return {
      title: `邀请你加入「${editingChild.name}」的家庭打卡，邀请码：${shareCode}`,
      path: '/pages/config/index',
    }
  })

  const loadData = useCallback(() => {
    if (editingChild) {
      setName(editingChild.name)
      setAvatarColor(editingChild.avatar_color)
      setAvatarUrl(editingChild.avatar_url ?? null)
      const cached = editingChild.share_code
        ? String(editingChild.share_code).trim().toUpperCase()
        : null
      if (cached && /^[A-Z0-9]{6}$/.test(cached)) {
        setShareCode(cached)
      }
      loadShareCode()
    }
  }, [editingChild, loadShareCode])

  useEffect(() => {
    loadData()
  }, [loadData])

  // 选择头像图片
  const handlePickAvatar = async () => {
    try {
      const files = await selectMediaFiles({count: 1, mediaType: ['image']})
      if (files.length === 0) return
      const file = files[0]
      setPendingFile(file)
      // 预览（小程序端直接用 tempFilePath）
      const preview =
        (file as MiniProgramFileInput).tempFilePath ||
        (file instanceof File ? URL.createObjectURL(file) : '')
      setAvatarUrl(preview)
    } catch {
      Taro.showToast({title: '选择图片失败', icon: 'none'})
    }
  }

  // 上传头像到微信云存储，返回 fileID
  const uploadAvatar = async (): Promise<string | null> => {
    if (!pendingFile || !user) return avatarUrl
    setUploading(true)
    setUploadProgress(30)
    try {
      const file = pendingFile as MiniProgramFileInput
      if (!file.tempFilePath) {
        // Web 环境的 File 对象暂时不支持，跳过上传
        return null
      }
      const cloudPath = `avatars/${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`
      const uploadRes = await Taro.cloud.uploadFile({
        cloudPath,
        filePath: file.tempFilePath,
      })
      setUploadProgress(100)
      return uploadRes.fileID
    } catch (e) {
      console.error('Avatar upload failed:', e)
      Taro.showToast({title: '头像上传失败，将使用纯色头像', icon: 'none'})
      return null
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const handleSave = async () => {
    if (!name.trim()) {
      Taro.showToast({title: '请输入孩子的名字', icon: 'none'})
      return
    }
    if (!user) return

    setSaving(true)
    try {
      // 先上传头像（如有新选择的）
      const finalAvatarUrl = await uploadAvatar()

      if (isEdit && editingChild) {
        const ok = await updateChild(editingChild.id, {
          name: name.trim(),
          avatar_color: avatarColor,
          avatar_url: finalAvatarUrl ?? undefined,
        })
        if (!ok) {
          Taro.showToast({title: '保存失败', icon: 'none'})
          return
        }
        Taro.showToast({title: '保存成功', icon: 'success'})
        await refreshChildren()
      } else {
        const child = await createChild(user.id, name.trim(), avatarColor, finalAvatarUrl)
        if (!child) {
          Taro.showToast({title: '创建失败', icon: 'none'})
          return
        }
        Taro.showToast({title: '创建成功', icon: 'success'})
        await refreshChildren()
        setCurrentChild(child)
        if (isOnboarding) {
          playSuccessSfx()
          setConfettiBurst((n) => n + 1)
        }
      }
      if (isOnboarding && !isEdit) {
        setTimeout(() => navigateToAppPage('/pages/onboarding-village/index'), 750)
      } else {
        setTimeout(() => Taro.navigateBack(), 500)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!editingChild) return
    Taro.showModal({
      title: '确认删除',
      content: `删除"${editingChild.name}"的所有数据？此操作不可恢复。`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (res.confirm) {
          const ok = await deleteChild(editingChild.id)
          if (ok) {
            await refreshChildren()
            if (currentChild?.id === editingChild.id) {
              const remaining = children.filter((c) => c.id !== editingChild.id)
              if (remaining.length > 0) setCurrentChild(remaining[0])
            }
            Taro.navigateBack()
          } else {
            Taro.showToast({title: '删除失败', icon: 'none'})
          }
        }
      },
    })
  }

  const handleRemoveGuardian = (guardianId: string) => {
    if (!editingChild) return
    Taro.showModal({
      title: '移除守护人',
      content: '确认移除该守护人的访问权限？',
      confirmText: '移除',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (!res.confirm) return
        const ok = await removeGuardian(editingChild.id, guardianId)
        if (ok) {
          await refreshChildren()
          Taro.showToast({title: '已移除', icon: 'success'})
        } else {
          Taro.showToast({title: '操作失败', icon: 'none'})
        }
      },
    })
  }

  const previewSrc = avatarUrl || ''

  return (
    <div className="min-h-screen bg-gradient-subtle relative overflow-hidden">
      {isOnboarding && <ConfettiBurst burstId={confettiBurst} intensity="medium" />}
      {isOnboarding && (
        <>
          <div className="pointer-events-none absolute -top-12 -right-8 w-36 h-36 rounded-full bg-primary/20 blur-2xl animate-setup-float" />
          <div className="pointer-events-none absolute top-1/2 -left-10 w-28 h-28 rounded-full bg-secondary/20 blur-2xl animate-setup-float-delay" />
        </>
      )}

      {isOnboarding && !isEdit && (
        <div className={`px-5 pt-5 ${entered ? 'animate-setup-pop' : 'opacity-0'}`}>
          <div className="flex items-center gap-2 mb-2">
            <span className="text-sm font-bold text-primary bg-white/90 px-3 py-1 rounded-full shadow-card">
              第 1 步
            </span>
            <span className="text-sm text-foreground/70">添加孩子</span>
          </div>
          <p className="text-2xl font-bold text-foreground">先认识一下小朋友</p>
          <p className="text-base text-muted-foreground mt-1">添加头像和名字，下一步挑选打卡习惯</p>
          <div className="flex gap-1.5 mt-4">
            <div className="h-2 flex-1 rounded-full bg-primary animate-setup-progress-glow" />
            <div className="h-2 flex-1 rounded-full bg-black/10" />
          </div>
        </div>
      )}

      {/* 头像预览区 */}
      <div className={`flex flex-col items-center py-8 px-6 relative ${entered ? 'animate-setup-card-in' : 'opacity-0'}`}>
        <div className="relative mb-3">
          <div
            className={`w-28 h-28 rounded-3xl overflow-hidden flex items-center justify-center shadow-elegant ${
              isOnboarding ? 'ring-4 ring-primary/30' : ''
            }`}
            style={{background: avatarColor}}
            onClick={handlePickAvatar}
          >
            {previewSrc ? (
              <Image
                src={previewSrc}
                mode="aspectFill"
                className="w-full"
                style={{height: '112px'}}
              />
            ) : (
              <span className="text-5xl text-white font-bold">
                {name ? name[0].toUpperCase() : '?'}
              </span>
            )}
          </div>
          {/* 上传图标覆盖层 */}
          <div
            className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-primary flex items-center justify-center shadow-elegant"
            onClick={handlePickAvatar}
          >
            <div className="i-mdi-camera text-xl text-white" />
          </div>
        </div>

        {/* 上传进度 */}
        {uploading && (
          <div className="w-32 h-2 bg-muted rounded-full overflow-hidden mb-2">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{width: `${uploadProgress}%`}}
            />
          </div>
        )}

        <button
          type="button"
          className="text-xl text-primary flex items-center gap-1 mt-1"
          onClick={handlePickAvatar}
        >
          <div className="i-mdi-image-plus text-2xl" />
          <span>{previewSrc ? '更换照片' : '上传头像照片'}</span>
        </button>
        <span className="text-2xl font-bold text-foreground mt-3">{name || '未命名'}</span>
      </div>

      {/* 名字输入 */}
      <div className="bg-card rounded-2xl mx-4 px-5 py-5 shadow-card mb-4">
        <p className="text-xl font-medium text-muted-foreground mb-3">孩子的名字</p>
        <div className="border-2 border-input rounded-xl px-4 py-3 bg-background flex items-center gap-3">
          <div className="i-mdi-account-child text-2xl text-primary" />
          <input
            className="flex-1 text-2xl text-foreground bg-transparent outline-none"
            placeholder="输入名字"
            value={name}
            onInput={(e) => {
              const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
              setName(ev.detail?.value ?? ev.target?.value ?? '')
            }}
            maxLength={10}
          />
        </div>
      </div>

      {/* 背景颜色选择（无头像时使用） */}
      <div className="bg-card rounded-2xl mx-4 px-5 py-5 shadow-card mb-6">
        <p className="text-xl font-medium text-muted-foreground mb-4">头像背景色</p>
        <div className="flex flex-wrap gap-3">
          {AVATAR_COLORS.map((color) => (
            <div
              key={color}
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{background: color}}
              onClick={() => setAvatarColor(color)}
            >
              {avatarColor === color && (
                <div className="i-mdi-check text-white text-2xl" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 保存按钮 */}
      <div className="px-4 mb-4">
        <button
          type="button"
          disabled={saving || uploading}
          className={`w-full py-4 rounded-2xl text-2xl font-bold text-primary-foreground flex items-center justify-center leading-none ${(saving || uploading) ? 'bg-primary/50' : 'bg-gradient-primary shadow-elegant'}`}
          onClick={() => {
            if (isOnboarding && !isEdit) playStepSfx()
            handleSave()
          }}
        >
          {saving || uploading ? '保存中...' : isEdit ? '保存修改' : isOnboarding ? '下一步：选习惯' : '添加孩子'}
        </button>
      </div>

      {/* 邀请码 + 守护人（主账号编辑时显示） */}
      {isEdit && editingChild && isOwner && (
        <div className="px-4 mb-4">
          {/* 邀请码卡片 */}
          <div className="bg-card rounded-2xl p-5 shadow-card mb-3">
            <div className="flex items-center gap-2 mb-3">
              <div className="i-mdi-account-multiple-plus text-2xl text-primary" />
              <span className="text-xl font-bold text-foreground">邀请家庭成员</span>
            </div>
            <p className="text-base text-muted-foreground mb-3">
              复制或转发邀请码给其他家长，对方在「设置 → 加入家庭」中输入即可共同管理打卡
            </p>
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-1 bg-muted rounded-2xl px-5 py-3 flex items-center justify-center min-h-[56px]">
                <span className="text-4xl font-bold tracking-widest text-primary">
                  {shareCodeLoading ? '…' : shareCode || '------'}
                </span>
              </div>
              <button
                type="button"
                className="bg-primary rounded-2xl px-4 py-3 flex items-center justify-center leading-none"
                disabled={!shareCode || shareCodeLoading}
                onClick={() => {
                  if (!shareCode) {
                    loadShareCode()
                    return
                  }
                  Taro.setClipboardData({
                    data: shareCode,
                    success: () => Taro.showToast({title: '邀请码已复制', icon: 'success'}),
                  })
                }}
              >
                <div className="i-mdi-content-copy text-2xl text-white" />
              </button>
            </div>
            <div className="flex gap-3">
              <Button
                openType="share"
                className="flex-1 py-3 rounded-2xl text-xl font-bold bg-secondary text-white flex items-center justify-center leading-none m-0 border-0"
                disabled={!shareCode || shareCodeLoading}
              >
                发给微信好友
              </Button>
              {!shareCode && !shareCodeLoading && (
                <button
                  type="button"
                  className="px-4 py-3 rounded-2xl text-base font-medium text-primary border-2 border-primary/30"
                  onClick={loadShareCode}
                >
                  重新生成
                </button>
              )}
            </div>
          </div>

          {/* 守护人列表 */}
          {editingChild.guardian_user_ids && editingChild.guardian_user_ids.length > 0 && (
            <div className="bg-card rounded-2xl p-5 shadow-card">
              <div className="flex items-center gap-2 mb-3">
                <div className="i-mdi-shield-account text-2xl text-secondary" />
                <span className="text-xl font-bold text-foreground">
                  已加入的守护人（{editingChild.guardian_user_ids.length}）
                </span>
              </div>
              {editingChild.guardian_user_ids.map((gid, idx) => (
                <div key={gid} className="flex items-center gap-3 py-3 border-b border-border last:border-0">
                  <div className="w-10 h-10 rounded-xl bg-secondary/10 flex items-center justify-center flex-shrink-0">
                    <div className="i-mdi-account text-2xl text-secondary" />
                  </div>
                  <span className="flex-1 text-xl text-foreground">守护人 {idx + 1}</span>
                  <button
                    type="button"
                    className="px-3 py-1.5 rounded-xl bg-destructive/10 flex items-center justify-center leading-none"
                    onClick={() => handleRemoveGuardian(gid)}
                  >
                    <div className="i-mdi-account-remove text-xl text-destructive" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 删除按钮（编辑时显示） */}
      {isEdit && (
        <div className="px-4 mb-8">
          <button
            type="button"
            className="w-full py-4 rounded-2xl text-2xl font-bold text-destructive border-2 border-destructive flex items-center justify-center leading-none"
            onClick={handleDelete}
          >
            删除此孩子数据
          </button>
        </div>
      )}
    </div>
  )
}

export default withRouteGuard(ChildSetupPage)
