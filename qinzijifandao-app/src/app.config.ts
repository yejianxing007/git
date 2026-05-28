import {APP_NAME} from './constants/brand'

const pages = [
  'pages/index/index',
  'pages/welcome/index',
  'pages/onboarding-first-success/index',
  'pages/onboarding-village/index',
  'pages/checkin/index',
  'pages/history/index',
  'pages/manage/index',
  'pages/config/index',
  'pages/point-transfer/index',
  'pages/child-setup/index',
  'pages/day-detail/index',
  'pages/reward-manage/index',
  'pages/task-edit/index',
  'pages/task-manage/index',
  'pages/scheme-apply/index',
  'pages/task-add/index',
  'pages/task-setup/index',
  'pages/report/index',
  'pages/report-list/index',
  'pages/report-detail/index',
  'pages/login/index',
  'pages/login2/index',
  'pages/user-manage/index',
]

export default defineAppConfig({
  pages,
  /** 按需注入：仅加载当前页面所需自定义组件代码，降低启动耗时与内存（基础库 ≥ 2.11.1） */
  lazyCodeLoading: 'requiredComponents',
  tabBar: {
    color: '#999999',
    selectedColor: '#FF8C42',
    backgroundColor: '#FFFFFF',
    borderStyle: 'white',
    list: [
      {
        pagePath: 'pages/index/index',
        text: '首页',
        iconPath: './assets/icons/family-home_unselected.png',
        selectedIconPath: './assets/icons/family-home_selected.png',
      },
      {
        pagePath: 'pages/history/index',
        text: '统计',
        iconPath: './assets/icons/history_unselected.png',
        selectedIconPath: './assets/icons/history_selected.png',
      },
      {
        pagePath: 'pages/manage/index',
        text: '奖励',
        iconPath: './assets/icons/reward_unselected.png',
        selectedIconPath: './assets/icons/reward_selected.png',
      },
      {
        pagePath: 'pages/config/index',
        text: '设置',
        iconPath: './assets/icons/config_unselected.png',
        selectedIconPath: './assets/icons/config_selected.png',
      },
    ],
  },
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#FF8C42',
    navigationBarTitleText: APP_NAME,
    navigationBarTextStyle: 'white',
  },
})
