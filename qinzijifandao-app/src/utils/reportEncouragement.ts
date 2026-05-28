import type {ReportInsights, PerformanceLevel} from '@/utils/reportInsights'

const MESSAGES: Record<PerformanceLevel, string[]> = {
  excellent: [
    '你太棒了！每一份坚持都在闪闪发光',
    '爸爸妈妈为你骄傲，继续勇敢向前吧',
    '你是家里的小太阳，温暖又努力',
  ],
  good: [
    '你在稳稳进步，真了不起',
    '好习惯正在悄悄长大，继续保持',
    '每一次打卡，都是送给未来的礼物',
  ],
  growing: [
    '起步就是胜利，我们陪你一起走',
    '慢慢来，比较快，你已经很棒了',
    '每天一点点，都会汇成大大的惊喜',
  ],
  start: [
    '冒险刚刚开始，一起种下第一颗习惯种子',
    '相信你一定可以，爸爸妈妈永远支持你',
    '今天的一小步，是明天的一大步',
  ],
}

const SUB_MESSAGES: Record<PerformanceLevel, string> = {
  excellent: '继续发光，成为更好的自己',
  good: '坚持的路上，我们一直为你鼓掌',
  growing: '成长没有标准答案，你的节奏最好',
  start: '迈出第一步的孩子，最值得掌声',
}

export function pickEncouragement(childName: string, insights: ReportInsights): {
  main: string
  sub: string
} {
  const name = childName || '宝贝'
  const pool = MESSAGES[insights.performanceLevel]
  const idx = Math.abs(name.charCodeAt(0) + insights.checkinRate) % pool.length
  const main = `${name}，${pool[idx]}`
  return {main, sub: SUB_MESSAGES[insights.performanceLevel]}
}
