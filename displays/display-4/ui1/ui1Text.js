// UI 1.0（深圳地铁风格）显示端文案读取
//
// 设计是「中英双语同时显示」：每个固定文案有两个键，...Cn 与 ...En 都由模板分别渲染，
// 因此这里不跟随界面语言只取一种，而是按后缀分别读取。
//
// 显示窗口没有 app.use(i18n)，这里直接使用 src/locales 的单例。
// 回退策略：当前语言未合并 displayUi1（或某个键缺失）时返回 displayUi1.js 里的原文；
// 连原文也没有时返回空串，绝不输出键名、不抛错。
import { i18n } from '../../../src/locales/index.js'
import { displayUi1 } from '../../../src/locales/displayUi1.js'

const PREFIX = 'displayUi1'

function rawText(key) {
  const value = displayUi1[key]
  return typeof value === 'string' ? value : ''
}

function translate(fullKey, fallback) {
  try {
    const global = i18n.global
    if (!global || typeof global.t !== 'function') return fallback
    if (typeof global.te === 'function' && !global.te(fullKey)) return fallback
    const value = global.t(fullKey)
    return typeof value === 'string' && value && value !== fullKey ? value : fallback
  } catch (e) {
    return fallback
  }
}

/** 中文文案，例如 ui1Cn('transferTo') -> 可换乘 */
export function ui1Cn(key) {
  return translate(`${PREFIX}.${key}Cn`, rawText(`${key}Cn`))
}

/** 英文文案，例如 ui1En('transferTo') -> Transfer to */
export function ui1En(key) {
  return translate(`${PREFIX}.${key}En`, rawText(`${key}En`))
}
