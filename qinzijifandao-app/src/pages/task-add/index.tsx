import Taro from '@tarojs/taro'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {buildPageQuery} from '@/utils/pageQuery'

function buildEditUrl(childId: string) {
  return `/pages/task-edit/index?${buildPageQuery({childId})}`
}

function TaskAddPage() {
  const {currentChild, children} = useChild()
  const childId = currentChild?.id || children[0]?.id

  const goPresetLibrary = () => {
    if (!children.length) {
      Taro.showToast({title: '请先添加孩子', icon: 'none'})
      Taro.navigateTo({url: '/pages/child-setup/index'})
      return
    }
    Taro.navigateTo({url: '/pages/task-setup/index?mode=add'})
  }

  const goCustomDimension = () => {
    if (!children.length) {
      Taro.showToast({title: '请先添加孩子', icon: 'none'})
      Taro.navigateTo({url: '/pages/child-setup/index'})
      return
    }
    const id = childId || children[0].id
    Taro.navigateTo({url: buildEditUrl(id)})
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      <div className="bg-gradient-hero px-5 py-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="w-10 h-10 rounded-xl bg-black/10 flex items-center justify-center"
            onClick={() => Taro.navigateBack()}
          >
            <div className="i-mdi-arrow-left text-2xl text-foreground" />
          </button>
          <div className="flex-1">
            <p className="text-2xl font-bold text-foreground">新增打卡维度</p>
            {currentChild && (
              <p className="text-base text-foreground/60 mt-0.5">{currentChild.name} 的维度体系</p>
            )}
          </div>
        </div>
        <p className="text-sm text-foreground/55 mt-3 leading-relaxed">
          可从程序推荐库按大类勾选，也可完全自定义大类与指标
        </p>
      </div>

      <div className="px-4 mt-4 pb-8">
        <button
          type="button"
          className="w-full bg-card rounded-3xl shadow-card p-5 mb-4 text-left border-2 border-primary/20 active:scale-[0.99] transition-transform"
          onClick={goPresetLibrary}
        >
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-primary/15 flex items-center justify-center flex-shrink-0">
              <div className="i-mdi-library-plus text-3xl text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xl font-bold text-foreground">从推荐库添加</p>
              <p className="text-base text-muted-foreground mt-1 leading-relaxed">
                按程序预设的维度大类（早晨习惯、学习习惯等）逐步勾选常用指标，快速搭建体系
              </p>
            </div>
            <div className="i-mdi-chevron-right text-2xl text-primary flex-shrink-0 mt-1" />
          </div>
        </button>

        <button
          type="button"
          className="w-full bg-card rounded-3xl shadow-card p-5 text-left border border-border active:scale-[0.99] transition-transform"
          onClick={goCustomDimension}
        >
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-secondary/15 flex items-center justify-center flex-shrink-0">
              <div className="i-mdi-shape-plus text-3xl text-secondary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xl font-bold text-foreground">自定义维度</p>
              <p className="text-base text-muted-foreground mt-1 leading-relaxed">
                新建或选择维度大类，并添加打卡指标（名称、计分规则等）
              </p>
            </div>
            <div className="i-mdi-chevron-right text-2xl text-secondary flex-shrink-0 mt-1" />
          </div>
        </button>
      </div>
    </div>
  )
}

export default withRouteGuard(TaskAddPage)
