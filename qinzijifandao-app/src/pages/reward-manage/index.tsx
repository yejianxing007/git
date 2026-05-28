import {useState, useCallback, useEffect, useRef} from 'react'
import Taro, {useDidShow} from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {getAllRewards, createReward, updateReward, deleteReward} from '@/db/api'
import type {Reward} from '@/db/types'

function RewardManagePage() {
  const {user} = useAuth()
  const {currentChild} = useChild()
  const [rewards, setRewards] = useState<Reward[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editingReward, setEditingReward] = useState<Reward | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [pointsCost, setPointsCost] = useState('10')
  const [saving, setSaving] = useState(false)

  const loadData = useCallback(async () => {
    if (!user) return
    const list = await getAllRewards(user.id)
    setRewards(list)
  }, [user])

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

  const openAdd = () => {
    setEditingReward(null)
    setName('')
    setDescription('')
    setPointsCost('10')
    setShowForm(true)
  }

  const openEdit = (reward: Reward) => {
    setEditingReward(reward)
    setName(reward.name)
    setDescription(reward.description || '')
    setPointsCost(String(reward.points_cost))
    setShowForm(true)
  }

  const handleSave = async () => {
    if (!name.trim()) {
      Taro.showToast({title: '请输入奖励名称', icon: 'none'})
      return
    }
    const cost = parseInt(pointsCost)
    if (isNaN(cost) || cost < 1) {
      Taro.showToast({title: '积分消耗需大于0', icon: 'none'})
      return
    }
    if (!user) return
    setSaving(true)
    try {
      if (editingReward) {
        await updateReward(editingReward.id, {
          name: name.trim(),
          description: description.trim() || null,
          points_cost: cost,
        })
      } else {
        await createReward(user.id, currentChild?.id || null, name.trim(), description.trim() || null, cost)
      }
      setShowForm(false)
      await loadData()
      Taro.showToast({title: '保存成功', icon: 'success'})
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (reward: Reward) => {
    Taro.showModal({
      title: '删除奖励',
      content: `确认删除"${reward.name}"？`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (res.confirm) {
          await deleteReward(reward.id)
          await loadData()
        }
      },
    })
  }

  const handleToggleEnabled = async (reward: Reward) => {
    await updateReward(reward.id, {enabled: !reward.enabled})
    await loadData()
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      {/* 顶部 */}
      <div className="bg-gradient-hero px-5 py-5">
        <p className="text-2xl font-bold text-foreground">奖励池管理</p>
        <p className="text-xl text-foreground/60 mt-1">设置孩子可兑换的奖励项目</p>
      </div>

      {/* 内容 */}
      <div className="px-4 mt-4">
        {rewards.length === 0 && !showForm && (
          <div className="flex flex-col items-center py-12">
            <div className="i-mdi-gift-outline text-6xl text-muted-foreground mb-4" />
            <p className="text-xl text-muted-foreground mb-6">还没有设置任何奖励</p>
          </div>
        )}

        {rewards.map((reward) => (
          <div key={reward.id} className="bg-card rounded-2xl px-4 py-4 mb-3 shadow-card">
            <div className="flex items-start gap-3">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${reward.enabled ? 'bg-gradient-primary' : 'bg-muted'}`}>
                <div className={`i-mdi-gift text-2xl ${reward.enabled ? 'text-white' : 'text-muted-foreground'}`} />
              </div>
              <div className="flex-1">
                <p className={`text-xl font-bold ${reward.enabled ? 'text-foreground' : 'text-muted-foreground'}`}>{reward.name}</p>
                {reward.description && (
                  <p className="text-base text-muted-foreground">{reward.description}</p>
                )}
                <div className="flex items-center gap-1 mt-1">
                  <div className="i-mdi-star text-xl text-primary" />
                  <span className="text-xl font-bold text-primary">{reward.points_cost} 积分</span>
                </div>
              </div>
              <div className="flex flex-col gap-2 flex-shrink-0">
                <button
                  type="button"
                  className="w-11 h-11 rounded-xl bg-muted flex items-center justify-center leading-none"
                  onClick={() => openEdit(reward)}
                >
                  <div className="i-mdi-pencil text-xl text-foreground" />
                </button>
                <button
                  type="button"
                  className="w-11 h-11 rounded-xl bg-destructive/10 flex items-center justify-center leading-none"
                  onClick={() => handleDelete(reward)}
                >
                  <div className="i-mdi-delete text-xl text-destructive" />
                </button>
              </div>
            </div>
          </div>
        ))}

        {/* 添加/编辑表单 */}
        {showForm && (
          <div className="bg-card rounded-2xl px-5 py-5 mb-4 shadow-card border-2 border-primary/20">
            <p className="text-xl font-bold text-foreground mb-4">{editingReward ? '编辑奖励' : '添加新奖励'}</p>
            <div className="mb-4">
              <p className="text-xl text-muted-foreground mb-2">奖励名称</p>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-background">
                <input
                  className="w-full text-xl text-foreground bg-transparent outline-none"
                  placeholder="例如：多玩30分钟、买小玩具"
                  value={name}
                  onInput={(e) => {
                    const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                    setName(ev.detail?.value ?? ev.target?.value ?? '')
                  }}
                  maxLength={30}
                />
              </div>
            </div>
            <div className="mb-4">
              <p className="text-xl text-muted-foreground mb-2">描述（可选）</p>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-background">
                <input
                  className="w-full text-xl text-foreground bg-transparent outline-none"
                  placeholder="奖励详情"
                  value={description}
                  onInput={(e) => {
                    const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                    setDescription(ev.detail?.value ?? ev.target?.value ?? '')
                  }}
                  maxLength={50}
                />
              </div>
            </div>
            <div className="mb-5">
              <p className="text-xl text-muted-foreground mb-2">所需积分</p>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-background flex items-center gap-3">
                <div className="i-mdi-star text-2xl text-primary" />
                <input
                  className="flex-1 text-xl text-foreground bg-transparent outline-none"
                  placeholder="10"
                  value={pointsCost}
                  type="number"
                  onInput={(e) => {
                    const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                    setPointsCost(ev.detail?.value ?? ev.target?.value ?? '')
                  }}
                />
              </div>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                className="flex-1 py-4 rounded-2xl text-xl font-medium text-muted-foreground border-2 border-border flex items-center justify-center leading-none"
                onClick={() => setShowForm(false)}
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                className={`flex-1 py-4 rounded-2xl text-xl font-bold text-primary-foreground flex items-center justify-center leading-none ${saving ? 'bg-primary/50' : 'bg-gradient-primary'}`}
                onClick={handleSave}
              >
                {saving ? '保存中' : '保存'}
              </button>
            </div>
          </div>
        )}

        {/* 添加按钮 */}
        {!showForm && (
          <button
            type="button"
            className="w-full py-4 rounded-2xl text-xl font-bold text-primary-foreground bg-gradient-primary flex items-center justify-center leading-none shadow-elegant mb-6"
            onClick={openAdd}
          >
            <div className="i-mdi-plus text-2xl mr-2" />
            添加新奖励
          </button>
        )}
      </div>
    </div>
  )
}

export default withRouteGuard(RewardManagePage)
