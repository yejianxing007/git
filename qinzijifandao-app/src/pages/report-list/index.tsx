import Taro, {useDidShow} from '@tarojs/taro'
import {useCallback, useEffect, useMemo, useState, useRef} from 'react'
import {Picker} from '@tarojs/components'
import {
  getReportConfig,
  saveReportConfig,
  getReports,
  generateReport,
  deleteReport,
  updateReportConfigLastGenerated,
} from '@/db/api'
import {useChild} from '@/contexts/ChildContext'
import type {Report, ReportConfig, Child} from '@/db/types'
import {localDateStr} from '@/utils/date'

// ---- 工具函数 ----
function getThisWeekRange(): {start: string; end: string} {
  const now = new Date()
  const dow = now.getDay() === 0 ? 6 : now.getDay() - 1
  const mon = new Date(now); mon.setDate(now.getDate() - dow)
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
  return {start: localDateStr(mon), end: localDateStr(sun)}
}

function getLastWeekRange(): {start: string; end: string} {
  const now = new Date()
  const dow = now.getDay() === 0 ? 6 : now.getDay() - 1
  const mon = new Date(now); mon.setDate(now.getDate() - dow - 7)
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
  return {start: localDateStr(mon), end: localDateStr(sun)}
}

function getThisMonthRange(): {start: string; end: string} {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return {start: localDateStr(start), end: localDateStr(end)}
}

function getLastMonthRange(): {start: string; end: string} {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const end = new Date(now.getFullYear(), now.getMonth(), 0)
  return {start: localDateStr(start), end: localDateStr(end)}
}

function fmtDate(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function fmtDateTime(str: string) {
  const d = new Date(str)
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

// ---- 组件 ----
export default function ReportListPage() {
  const {children} = useChild()
  const [reports, setReports] = useState<Report[]>([])
  const [config, setConfig] = useState<ReportConfig | null>(null)
  const [filterChildId, setFilterChildId] = useState<string>('')

  // 配置面板
  const [showConfig, setShowConfig] = useState(false)
  const [cfgPeriod, setCfgPeriod] = useState<'weekly' | 'monthly'>('weekly')
  const [cfgChildIds, setCfgChildIds] = useState<string[]>([])
  const [cfgEnabled, setCfgEnabled] = useState(true)
  const [savingCfg, setSavingCfg] = useState(false)

  // 手动生成面板
  const [showGenerate, setShowGenerate] = useState(false)
  const [genChildId, setGenChildId] = useState<string>('')
  const [genStart, setGenStart] = useState('')
  const [genEnd, setGenEnd] = useState('')
  const [generating, setGenerating] = useState(false)

  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [cfg, rpts] = await Promise.all([
        getReportConfig(),
        getReports(),
      ])
      setConfig(cfg)
      setReports(Array.isArray(rpts) ? rpts : [])
      if (cfg) {
        setCfgPeriod(cfg.period)
        setCfgChildIds(cfg.child_ids)
        setCfgEnabled(cfg.enabled)
      } else if (children.length > 0) {
        setCfgChildIds(children.map((c) => c.id))
      }
      if (children.length > 0 && !genChildId) {
        setGenChildId(children[0].id)
      }
      // 定期自动生成检查
      if (cfg && cfg.enabled && cfg.child_ids.length > 0) {
        await checkAutoGenerate(cfg, children)
      }
    } catch (err) {
      console.error('Failed to load report list:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [children])

  useEffect(() => { loadData() }, [loadData])
  const didShowMounted = useRef(false)
  useDidShow(() => {
    if (didShowMounted.current) {
      loadData()
    } else {
      didShowMounted.current = true
    }
  })

  // 当 children 加载好后初始化孩子选择器默认值
  useEffect(() => {
    if (children.length > 0 && !genChildId) {
      setGenChildId(children[0].id)
    }
  }, [children, genChildId])

  /** 定期自动生成检查 */
  async function checkAutoGenerate(cfg: ReportConfig, kids: Child[]) {
    const now = new Date()
    const lastGen = cfg.last_generated_at ? new Date(cfg.last_generated_at) : null
    let shouldGen = false
    let range: {start: string; end: string} | null = null

    if (cfg.period === 'weekly') {
      // 周一检查，上周未生成则生成
      if (now.getDay() === 1) {
        const lastWeek = getLastWeekRange()
        if (!lastGen || localDateStr(lastGen) < lastWeek.end) {
          shouldGen = true
          range = lastWeek
        }
      }
    } else {
      // 每月1日检查，上月未生成则生成
      if (now.getDate() === 1) {
        const lastMonth = getLastMonthRange()
        if (!lastGen || localDateStr(lastGen) < lastMonth.end) {
          shouldGen = true
          range = lastMonth
        }
      }
    }

    if (!shouldGen || !range) return
    const targetKids = kids.filter((k) => cfg.child_ids.includes(k.id))
    for (const kid of targetKids) {
      await generateReport(kid.id, range.start, range.end, cfg.period === 'weekly' ? 'weekly' : 'monthly')
    }
    await updateReportConfigLastGenerated(cfg.id)
    // 重新加载
    const rpts = await getReports()
    setReports(Array.isArray(rpts) ? rpts : [])
  }

  // 保存配置
  async function handleSaveConfig() {
    if (cfgChildIds.length === 0) {
      Taro.showToast({title: '请至少选择一个孩子', icon: 'none'}); return
    }
    setSavingCfg(true)
    const saved = await saveReportConfig({id: config?.id, child_ids: cfgChildIds, period: cfgPeriod, enabled: cfgEnabled})
    setSavingCfg(false)
    if (saved) {
      setConfig(saved)
      setShowConfig(false)
      Taro.showToast({title: '配置已保存', icon: 'success'})
    }
  }

  // 手动生成
  async function handleGenerate() {
    if (!genChildId) { Taro.showToast({title: '请选择孩子', icon: 'none'}); return }
    if (!genStart || !genEnd) { Taro.showToast({title: '请选择时间范围', icon: 'none'}); return }
    if (genStart > genEnd) { Taro.showToast({title: '开始日期不能晚于结束日期', icon: 'none'}); return }
    setGenerating(true)
    const rpt = await generateReport(genChildId, genStart, genEnd, 'manual')
    setGenerating(false)
    if (rpt) {
      setReports((prev) => [rpt, ...prev])
      setShowGenerate(false)
      Taro.showToast({title: '报告已生成', icon: 'success'})
    } else {
      Taro.showToast({title: '报告生成失败，请稍后重试', icon: 'none'})
    }
  }

  // 删除报告
  async function handleDelete(id: string) {
    Taro.showModal({
      title: '确认删除',
      content: '删除后不可恢复，确定吗？',
      success: async (res) => {
        if (res.confirm) {
          const ok = await deleteReport(id)
          if (ok) setReports((prev) => prev.filter((r) => r.id !== id))
        }
      },
    })
  }

  const filteredReports = useMemo(
    () => (filterChildId ? reports.filter((r) => r.child_id === filterChildId) : reports),
    [reports, filterChildId],
  )

  const childName = (id: string) => children.find((c) => c.id === id)?.name ?? '未知'

  const typeLabel = (t: string) => ({manual: '手动生成', weekly: '每周自动', monthly: '每月自动'}[t] ?? t)

  // 快捷时间范围
  const presets = [
    {label: '本周', ...getThisWeekRange()},
    {label: '上周', ...getLastWeekRange()},
    {label: '本月', ...getThisMonthRange()},
    {label: '上月', ...getLastMonthRange()},
  ]

  const childPickerRange = children.map((c) => c.name)
  const genChildIdx = children.findIndex((c) => c.id === genChildId)

  return (
    <div className="min-h-screen bg-background pb-8">
      {/* 顶部操作栏 */}
      <div className="bg-gradient-primary px-5 pt-5 pb-6">
        <div className="flex items-center justify-between mb-4">
          <p className="text-2xl font-bold text-white">行为报告</p>
          <div className="flex gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center"
              onClick={() => setShowConfig(true)}
            >
              <div className="i-mdi-cog-outline text-xl text-white" />
            </div>
            <div
              className="px-3 h-9 rounded-xl bg-white flex items-center gap-1"
              onClick={() => setShowGenerate(true)}
            >
              <div className="i-mdi-plus text-xl text-primary" />
              <span className="text-xl font-bold text-primary">生成报告</span>
            </div>
          </div>
        </div>
        {/* 孩子筛选 */}
        {children.length > 1 && (
          <div className="flex gap-2 flex-wrap">
            <div
              className={`px-3 py-1 rounded-full text-xl ${!filterChildId ? 'bg-white text-primary font-bold' : 'bg-white/20 text-white'}`}
              onClick={() => setFilterChildId('')}
            >
              全部
            </div>
            {children.map((c) => (
              <div
                key={c.id}
                className={`px-3 py-1 rounded-full text-xl ${filterChildId === c.id ? 'bg-white text-primary font-bold' : 'bg-white/20 text-white'}`}
                onClick={() => setFilterChildId(c.id)}
              >
                {c.name}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 配置提示 */}
      {config && config.enabled && (
        <div className="mx-4 mt-4 bg-card rounded-2xl px-4 py-3 shadow-card flex items-center gap-3">
          <div className="i-mdi-calendar-clock text-2xl text-primary" />
          <div className="flex-1">
            <p className="text-xl text-foreground">
              已开启{config.period === 'weekly' ? '每周' : '每月'}自动生成
            </p>
            <p className="text-base text-muted-foreground">
              孩子：{config.child_ids.map((id) => childName(id)).join('、')}
            </p>
          </div>
        </div>
      )}

      {/* 报告列表 */}
      <div className="px-4 mt-4">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="i-mdi-loading text-5xl text-primary animate-spin" />
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="i-mdi-file-chart-outline text-5xl text-muted-foreground" />
            <p className="text-xl text-muted-foreground">暂无报告</p>
            <p className="text-base text-muted-foreground">点击「生成报告」手动生成一份</p>
          </div>
        ) : (
          filteredReports.map((rpt) => {
            const child = children.find((c) => c.id === rpt.child_id)
            return (
              <div
                key={rpt.id}
                className="bg-card rounded-2xl px-4 py-4 mb-3 shadow-card"
                onClick={() => Taro.navigateTo({url: `/pages/report-detail/index?id=${rpt.id}`})}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{backgroundColor: child?.avatar_color ? `${child.avatar_color}20` : '#FF8C4220'}}
                  >
                    <div className="i-mdi-file-chart text-2xl" style={{color: child?.avatar_color ?? '#FF8C42'}} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="text-xl font-bold text-foreground">{childName(rpt.child_id)}</p>
                      <span className="text-base text-muted-foreground px-2 py-0.5 bg-muted rounded-full">
                        {typeLabel(rpt.report_type)}
                      </span>
                    </div>
                    <p className="text-xl text-foreground">
                      {fmtDate(rpt.period_start)} — {fmtDate(rpt.period_end)}
                    </p>
                    <div className="flex items-center gap-4 mt-2">
                      <span className="text-base text-muted-foreground">积分 <span className="text-secondary font-bold">{rpt.summary?.total_score ?? 0}</span></span>
                      <span className="text-base text-muted-foreground">打卡 <span className="text-foreground font-bold">{rpt.summary?.checkin_days ?? 0}</span> 天</span>
                      <span className="text-base text-muted-foreground">游戏 <span className="text-foreground font-bold">{rpt.summary?.game_minutes ?? 0}</span> 分钟</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <div className="i-mdi-chevron-right text-2xl text-muted-foreground" />
                    <p className="text-base text-muted-foreground">{fmtDateTime(rpt.generated_at)}</p>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* 配置弹窗 */}
      {showConfig && (
        <div className="fixed inset-0 z-50 flex items-end" style={{backgroundColor: 'rgba(0,0,0,0.4)'}}>
          <div className="w-full bg-background rounded-t-3xl px-5 pt-5 pb-10">
            <div className="flex items-center justify-between mb-5">
              <p className="text-2xl font-bold text-foreground">报告配置</p>
              <div className="i-mdi-close text-2xl text-muted-foreground" onClick={() => setShowConfig(false)} />
            </div>

            {/* 开启开关 */}
            <div className="flex items-center justify-between mb-4">
              <p className="text-xl text-foreground">自动定期生成</p>
              <div
                className="w-14 h-8 rounded-full flex items-center px-1 transition"
                style={{background: cfgEnabled ? 'var(--primary)' : '#d1d5db'}}
                onClick={() => setCfgEnabled(!cfgEnabled)}
              >
                <div className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${cfgEnabled ? 'translate-x-6' : ''}`} />
              </div>
            </div>

            {/* 周期 */}
            <p className="text-xl text-foreground mb-2">报告周期</p>
            <div className="flex gap-3 mb-5">
              {(['weekly', 'monthly'] as const).map((p) => (
                <div
                  key={p}
                  className={`flex-1 py-3 rounded-xl flex items-center justify-center text-xl font-bold transition ${cfgPeriod === p ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}
                  onClick={() => setCfgPeriod(p)}
                >
                  {p === 'weekly' ? '每周' : '每月'}
                </div>
              ))}
            </div>

            {/* 孩子选择 */}
            <p className="text-xl text-foreground mb-2">包含孩子</p>
            <div className="flex gap-3 flex-wrap mb-6">
              {children.map((c) => {
                const sel = cfgChildIds.includes(c.id)
                return (
                  <div
                    key={c.id}
                    className={`px-4 py-2 rounded-xl text-xl font-bold transition ${sel ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}
                    onClick={() =>
                      setCfgChildIds(sel ? cfgChildIds.filter((id) => id !== c.id) : [...cfgChildIds, c.id])
                    }
                  >
                    {c.name}
                  </div>
                )
              })}
            </div>

            <button
              type="button"
              className="w-full bg-primary rounded-2xl flex items-center justify-center leading-none text-xl font-bold text-white"
              onClick={handleSaveConfig}
            >
              <div className="py-4">{savingCfg ? '保存中…' : '保存配置'}</div>
            </button>
          </div>
        </div>
      )}

      {/* 手动生成弹窗 */}
      {showGenerate && (
        <div className="fixed inset-0 z-50 flex items-end" style={{backgroundColor: 'rgba(0,0,0,0.4)'}}>
          <div className="w-full bg-background rounded-t-3xl px-5 pt-5 pb-10">
            <div className="flex items-center justify-between mb-5">
              <p className="text-2xl font-bold text-foreground">生成报告</p>
              <div className="i-mdi-close text-2xl text-muted-foreground" onClick={() => setShowGenerate(false)} />
            </div>

            {/* 孩子选择 */}
            <p className="text-xl text-foreground mb-2">选择孩子</p>
            <Picker
              mode="selector"
              range={childPickerRange}
              value={genChildIdx >= 0 ? genChildIdx : 0}
              onChange={(e) => {
                const ev = e as any
                const idx = Number(ev.detail?.value ?? ev.target?.value ?? 0)
                setGenChildId(children[idx]?.id ?? '')
              }}
            >
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-background mb-4 flex items-center justify-between">
                <span className="text-xl text-foreground">{children.find((c) => c.id === genChildId)?.name ?? '请选择'}</span>
                <div className="i-mdi-chevron-down text-xl text-muted-foreground" />
              </div>
            </Picker>

            {/* 快捷范围 */}
            <p className="text-xl text-foreground mb-2">快捷范围</p>
            <div className="flex gap-2 flex-wrap mb-4">
              {presets.map((p) => (
                <div
                  key={p.label}
                  className={`px-3 py-2 rounded-xl text-xl font-bold transition ${genStart === p.start && genEnd === p.end ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}
                  onClick={() => { setGenStart(p.start); setGenEnd(p.end) }}
                >
                  {p.label}
                </div>
              ))}
            </div>

            {/* 自定义日期 */}
            <p className="text-xl text-foreground mb-2">自定义时间范围</p>
            <div className="flex gap-3 mb-6">
              <Picker mode="date" value={genStart || localDateStr()} onChange={(e) => { const ev = e as any; setGenStart(ev.detail?.value ?? ev.target?.value ?? '') }}>
                <div className="flex-1 border-2 border-input rounded-xl px-3 py-3 bg-background flex items-center gap-2">
                  <div className="i-mdi-calendar text-xl text-primary" />
                  <span className="text-xl text-foreground">{genStart || '开始日期'}</span>
                </div>
              </Picker>
              <Picker mode="date" value={genEnd || localDateStr()} onChange={(e) => { const ev = e as any; setGenEnd(ev.detail?.value ?? ev.target?.value ?? '') }}>
                <div className="flex-1 border-2 border-input rounded-xl px-3 py-3 bg-background flex items-center gap-2">
                  <div className="i-mdi-calendar text-xl text-primary" />
                  <span className="text-xl text-foreground">{genEnd || '结束日期'}</span>
                </div>
              </Picker>
            </div>

            <button
              type="button"
              className="w-full bg-primary rounded-2xl flex items-center justify-center leading-none text-xl font-bold text-white"
              onClick={handleGenerate}
            >
              <div className="py-4">{generating ? '生成中…' : '立即生成'}</div>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
