// Display 4 · UI 1.0（深圳地铁 17 号线风格）固定文案
//
// 该显示端的设计是「中英双语同时显示」，因此每条固定文案拆成 ...Cn / ...En 两个键，
// 由显示端按原布局分别渲染（而不是随界面语言只显示一种）。
// 这些文案与界面语言无关：index.js 会把它合并进每一种语言的 messages，
// 保证切换 zh-CN / zh-TW / en / ja / ko 时显示端仍是同一套双语内容。
export const displayUi1 = {
  // 头部：品牌 + 终点站
  metroCn: '深圳地铁',
  metroEn: 'SHENZHEN METRO',
  terminusCn: '终点站',
  terminusEn: 'Terminus',

  // 下一站屏
  nextStationCn: '下一站',
  nextStationEn: 'Next Station',
  transferToCn: '可换乘',
  transferToEn: 'Transfer to',
  // 换乘徽标缺少线路号/线路名时的占位
  transferCn: '换乘',
  transferEn: 'Transfer',

  // 停靠站屏
  thisStationCn: '停靠站',
  thisStationEn: 'This Station',
  exitCn: '出口',
  exitEn: 'Exit',
  // 出口代码后缀，例如「A口」
  exitSuffixCn: '口',
  exitSuffixEn: 'Exit',
  doorsOpenSideCn: '本侧开门',
  doorsOpenSideEn: 'Doors open this side',
  // 换乘线路中文单位，例如「5 / 号线」
  lineSuffixCn: '号线',
  lineSuffixEn: 'Line',

  // 线路全图屏
  startingStationCn: '始发站',
  startingStationEn: 'Starting Station',

  // 空数据
  noDataCn: '暂无线路数据',
  noDataEn: 'No line data',
  // 线路全图空数据副标题：原稿为纯英文大写一行，单独保留原文
  noDataWaitingEn: 'WAITING FOR LINE DATA…'
}

export default displayUi1
