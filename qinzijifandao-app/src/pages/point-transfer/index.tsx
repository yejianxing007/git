import {useCallback, useEffect, useMemo, useRef, useState} from 'react'

import Taro, {useDidShow} from '@tarojs/taro'

import {ScrollView} from '@tarojs/components'

import {useChild} from '@/contexts/ChildContext'

import {withRouteGuard} from '@/components/RouteGuard'

import {
  ensurePointTransfersCollection,
  getChildrenSpendableBalances,
  getPointTransfers,
  transferPointsBetweenChildren,
} from '@/db/api'

import type {Child, PointTransfer} from '@/db/types'



function formatTime(iso: string) {

  const d = new Date(iso)

  if (Number.isNaN(d.getTime())) return iso

  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

}



function PointTransferPage() {

  const {children} = useChild()

  const [fromId, setFromId] = useState<string | null>(null)

  const [toId, setToId] = useState<string | null>(null)

  const [amountStr, setAmountStr] = useState('')

  const [balances, setBalances] = useState<Record<string, number>>({})

  const [transfers, setTransfers] = useState<PointTransfer[]>([])

  const [loading, setLoading] = useState(false)

  const [submitting, setSubmitting] = useState(false)

  const [loadError, setLoadError] = useState<string | null>(null)



  const childIdsKey = children.map((c) => c.id).join(',')

  const loadingRef = useRef(false)
  const childrenRef = useRef(children)
  childrenRef.current = children

  const fromChild = useMemo(() => children.find((c) => c.id === fromId) ?? null, [children, fromId])

  const toChild = useMemo(() => children.find((c) => c.id === toId) ?? null, [children, toId])



  const loadPageData = useCallback(async (childIds: string[]) => {

    if (childIds.length === 0 || loadingRef.current) return

    loadingRef.current = true

    setLoading(true)

    setLoadError(null)

    try {
      const ensured = await ensurePointTransfersCollection()
      if (!ensured.ok) {
        setLoadError(ensured.message ?? '数据库未初始化')
        if (ensured.needManualCreate) {
          Taro.showModal({
            title: '需要创建数据库集合',
            content:
              '云数据库缺少 point_transfers 集合。\n\n请按以下步骤操作：\n1. 微信开发者工具 → 云开发 → 数据库\n2. 点击「添加集合」\n3. 名称填写：point_transfers\n4. 右键 cloudfunctions/points → 上传并部署\n5. 回到本页重试',
            showCancel: false,
          })
        }
      }

      const map = await getChildrenSpendableBalances(childIds)

      setBalances(map)

      const list = await getPointTransfers(30)

      setTransfers(list)

    } catch (err) {

      console.error('point-transfer load failed:', err)

      const msg = err instanceof Error ? err.message : '加载失败'

      setLoadError(msg)

      const fallback: Record<string, number> = {}

      for (const c of childrenRef.current) {
        if (childIds.includes(c.id)) fallback[c.id] = c.total_points ?? 0
      }

      setBalances(fallback)

      Taro.showToast({title: '积分加载异常，请部署 points 云函数', icon: 'none', duration: 3000})

    } finally {

      setLoading(false)

      loadingRef.current = false

    }

  }, [])



  useEffect(() => {

    if (children.length >= 2 && !fromId) {

      setFromId(children[0].id)

      setToId(children[1].id)

    }

  }, [children, fromId])



  useEffect(() => {

    if (children.length < 2) return

    const ids = children.map((c) => c.id)

    void loadPageData(ids)

  }, [childIdsKey, children.length, loadPageData])



  const didShowMounted = useRef(false)

  useDidShow(() => {

    if (!didShowMounted.current) {

      didShowMounted.current = true

      return

    }

    if (children.length < 2) return

    void loadPageData(children.map((c) => c.id))

  })



  const amount = Math.floor(Number(amountStr))

  const fromBalance = fromId != null && balances[fromId] != null ? balances[fromId] : null



  const handleSwap = () => {

    if (!fromId || !toId) return

    setFromId(toId)

    setToId(fromId)

  }



  const handleSubmit = () => {

    if (loading || fromBalance === null) {

      Taro.showToast({

        title: loading ? '正在加载积分，请稍候' : '未能读取转出方积分',

        icon: 'none',

      })

      return

    }

    if (!fromChild || !toChild) {

      Taro.showToast({title: '请选择转出和转入孩子', icon: 'none'})

      return

    }

    if (fromChild.id === toChild.id) {

      Taro.showToast({title: '不能转给自己', icon: 'none'})

      return

    }

    if (!Number.isFinite(amount) || amount <= 0) {

      Taro.showToast({title: '请输入正整数积分', icon: 'none'})

      return

    }

    if (amount > fromBalance) {

      Taro.showToast({title: `转出方仅 ${fromBalance} 积分可用`, icon: 'none'})

      return

    }



    Taro.showModal({

      title: '确认转送',

      content: `由「${fromChild.name}」向「${toChild.name}」转出 ${amount} 积分？\n转出后约剩 ${fromBalance - amount} 积分。`,

      confirmText: '确认转送',

      success: async (res) => {

        if (!res.confirm) return

        setSubmitting(true)

        try {

          const result = await transferPointsBetweenChildren(fromChild.id, toChild.id, amount)

          if (!result.success) {

            Taro.showToast({title: result.message, icon: 'none', duration: 3000})

            return

          }

          Taro.showToast({title: '转送成功', icon: 'success'})

          setAmountStr('')

          if (result.fromBalance != null && result.toBalance != null) {

            setBalances((prev) => ({

              ...prev,

              [fromChild.id]: result.fromBalance!,

              [toChild.id]: result.toBalance!,

            }))

          }

          const list = await getPointTransfers(30)

          setTransfers(list)

        } finally {

          setSubmitting(false)

        }

      },

    })

  }



  const childName = (id: string) => children.find((c) => c.id === id)?.name ?? '—'



  const balanceText = (childId: string) => {

    if (loading && balances[childId] == null) return '加载中…'

    if (balances[childId] != null) return `${balances[childId]} 积分`

    return '—'

  }



  if (children.length < 2) {

    return (

      <div className="min-h-screen bg-[#FFF8F0] flex flex-col items-center justify-center px-8">

        <p className="text-xl text-muted-foreground text-center">请至少添加两个孩子后再使用积分互送</p>

        <button

          type="button"

          className="mt-6 px-6 py-3 rounded-2xl bg-primary text-white text-xl font-bold"

          onClick={() => Taro.navigateBack()}

        >

          返回设置

        </button>

      </div>

    )

  }



  return (

    <ScrollView scrollY className="h-screen box-border bg-[#FFF8F0]" style={{height: '100vh'}}>

      <div className="bg-gradient-hero px-5 pb-6 pt-1">

        <p className="text-lg text-white/90">在家庭成员之间分享积分</p>

        {loading && <p className="text-sm text-white/70 mt-2">正在加载积分…</p>}

        {!loading && loadError && (

          <p className="text-sm text-white/80 mt-2">加载异常，已显示缓存积分。请重新部署 points 云函数。</p>

        )}

      </div>



      <div className="px-4 pb-10" style={{marginTop: '-8px'}}>

        <div className="bg-card rounded-2xl shadow-card p-5 mb-4">

          <p className="text-2xl font-bold text-foreground mb-5">发起转送</p>



          <p className="text-lg text-muted-foreground mb-3">从谁转出</p>

          <div className="flex flex-row gap-3 mb-2">

            {children.map((c) => (

              <ChildSelectCard

                key={`from-${c.id}`}

                child={c}

                selected={fromId === c.id}

                disabled={toId === c.id}

                balanceText={balanceText(c.id)}

                onClick={() => {

                  if (toId === c.id) return

                  setFromId(c.id)

                }}

              />

            ))}

          </div>



          <div className="flex justify-center py-4">

            <button

              type="button"

              className="w-11 h-11 rounded-full bg-primary flex items-center justify-center shadow-md"

              onClick={handleSwap}

              aria-label="交换转出与转入"

            >

              <div className="i-mdi-arrow-down text-2xl text-white" />

            </button>

          </div>



          <p className="text-lg text-muted-foreground mb-3">转入给谁</p>

          <div className="flex flex-row gap-3 mb-5">

            {children.map((c) => (

              <ChildSelectCard

                key={`to-${c.id}`}

                child={c}

                selected={toId === c.id}

                disabled={fromId === c.id}

                balanceText={balanceText(c.id)}

                onClick={() => {

                  if (fromId === c.id) return

                  setToId(c.id)

                }}

              />

            ))}

          </div>



          <p className="text-lg text-muted-foreground mb-3">转送数量</p>

          {fromChild && fromBalance !== null && (

            <p className="text-base text-muted-foreground mb-2">

              {fromChild.name} 当前可用 <span className="text-primary font-bold">{fromBalance}</span> 积分

            </p>

          )}

          <div className="rounded-2xl px-4 py-4 bg-[#F5F0E8]">

            <input

              className="w-full text-2xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground/60"

              type="number"

              placeholder="输入积分数量"

              value={amountStr}

              onInput={(e) => {

                const ev = e as {detail?: {value?: string}; target?: {value?: string}}

                setAmountStr(ev.detail?.value ?? ev.target?.value ?? '')

              }}

            />

          </div>



          <button

            type="button"

            disabled={submitting || loading || fromBalance === null}

            className={`w-full mt-6 py-4 rounded-2xl text-xl font-bold text-white ${

              submitting || loading || fromBalance === null ? 'bg-primary/50' : 'bg-primary'

            }`}

            onClick={handleSubmit}

          >

            {submitting ? '处理中…' : loading ? '加载积分中…' : '确认转送'}

          </button>

        </div>



        <div className="bg-card rounded-2xl shadow-card p-5">

          <p className="text-2xl font-bold text-foreground mb-4">转送记录</p>

          {transfers.length === 0 ? (

            <div className="flex flex-col items-center py-10">

              <div className="i-mdi-swap-horizontal text-5xl text-muted-foreground/40 mb-3" />

              <p className="text-lg text-muted-foreground">暂无转送记录</p>

            </div>

          ) : (

            transfers.map((t) => (

              <div key={t.id} className="py-4 border-b border-border last:border-0">

                <div className="flex items-center justify-between">

                  <p className="text-lg text-foreground">

                    <span className="font-medium">{childName(t.from_child_id)}</span>

                    <span className="text-muted-foreground mx-2">→</span>

                    <span className="font-medium">{childName(t.to_child_id)}</span>

                  </p>

                  <span className="text-lg font-bold text-primary">{t.amount} 积分</span>

                </div>

                <p className="text-sm text-muted-foreground mt-2">{formatTime(t.created_at)}</p>

              </div>

            ))

          )}

        </div>

      </div>

    </ScrollView>

  )

}



function ChildSelectCard({

  child,

  selected,

  disabled,

  balanceText,

  onClick,

}: {

  child: Child

  selected: boolean

  disabled: boolean

  balanceText: string

  onClick: () => void

}) {

  return (

    <div

      className={`flex-1 min-w-0 flex items-center gap-3 rounded-2xl px-4 py-4 bg-[#F5F0E8] ${

        disabled ? 'opacity-40' : ''

      } ${selected ? 'ring-2 ring-primary' : ''}`}

      onClick={disabled ? undefined : onClick}

    >

      <div

        className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0"

        style={{background: child.avatar_color}}

      >

        <span className="text-xl font-bold text-white">{child.name[0]}</span>

      </div>

      <div className="min-w-0">

        <p className="text-xl font-medium text-foreground truncate">{child.name}</p>

        <p className="text-base text-muted-foreground mt-0.5">{balanceText}</p>

      </div>

    </div>

  )

}



export default withRouteGuard(PointTransferPage)


