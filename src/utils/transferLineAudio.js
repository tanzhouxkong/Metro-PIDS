// 换乘线路动态音频：用户在占位符“站名”里手填线路名，这里把它展开成多语言候选，
// 再交给现有的“按站名匹配”算法（findAudioByStationName）去找音频文件。
//
// 支持：
// - 数字线路：5号线 / 5号線 / 5號線 / Line 5 / 5호선
// - 非数字线路：磁浮线 / 机场联络线 / 浦江线 / 金山铁路（内置常用翻译，也支持 xfer 里写的 lineEn/lineJa/lineKo）
// - 一条线路的多个候选名（中/英/日/韩/繁），匹配时依次尝试

const CN_DIGITS = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9
}

// 常用非数字线路的多语言名（上海为例，可按需补充）
const LINE_TRANSLATIONS = {
  磁浮线: { en: 'Maglev', ja: 'マグレブ', ko: '자기부상선', aliases: ['磁悬浮', 'Maglev Line', 'Shanghai Maglev'] },
  磁悬浮: { en: 'Maglev', ja: 'マグレブ', ko: '자기부상선', aliases: ['磁浮线', 'Maglev Line'] },
  机场联络线: { en: 'Airport Link Line', ja: '空港連絡線', ko: '공항 연결선', aliases: ['Airport Link', 'Airport Link Line'] },
  浦江线: { en: 'Pujiang Line', ja: '浦江線', ko: '푸장선', aliases: ['Pujiang'] },
  金山铁路: { en: 'Jinshan Railway', ja: '金山鉄道', ko: '진산 철도', aliases: ['Jinshan Railway'] },
  沪宁线: { en: 'Huning Line', ja: '滬寧線', ko: '후닝선', aliases: [] }
}

function pushCandidates(out, value) {
  if (Array.isArray(value)) {
    for (const v of value) pushCandidates(out, v)
    return
  }
  const s = String(value === undefined || value === null ? '' : value).trim()
  if (!s) return
  if (!out.includes(s)) out.push(s)
}

/** 把 xfer 统一成 [{ raw, en, ja, ko, color, suspended }] */
function chineseNumberToInt(text) {
  const s = String(text || '').trim()
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  let total = 0
  let current = 0
  for (const ch of s) {
    if (ch === '十') {
      total += (current || 1) * 10
      current = 0
      continue
    }
    const d = CN_DIGITS[ch]
    if (d === undefined) return null
    current = d
  }
  return total + current
}

/** 从 "5号线" / "Line 5" / "5号線" 里解析线路号；非数字线路返回 null */
export function parseLineNumber(raw) {
  const s = String(raw || '').trim()
  if (!s) return null
  const m = s.match(/(\d+)/)
  if (m) return Number(m[1])
  const cn = s.match(/([一二两三四五六七八九十]+)\s*号[线線]/)
  if (cn) {
    const n = chineseNumberToInt(cn[1])
    if (Number.isInteger(n)) return n
  }
  return null
}

/**
 * 生成一条换乘线路在当前语音版本下的候选名称（按优先级）。
 * @param {{raw:string, en?:string, ja?:string, ko?:string}} line
 * @param {string} dialectKey 语音版本（cmn/en/ja/ko/zhtw…）
 * @param {string} [languageKey] 界面语言（回退）
 */
export function buildTransferLineCandidates(line, dialectKey, languageKey) {
  const out = []
  const raw = String(line && line.raw ? line.raw : '').trim()
  const d = String(dialectKey || languageKey || 'cmn').toLowerCase()
  const en = String(line && line.en ? line.en : '').trim()
  const ja = String(line && line.ja ? line.ja : '').trim()
  const ko = String(line && line.ko ? line.ko : '').trim()
  const tr = LINE_TRANSLATIONS[raw]
  const isEn = d === 'en' || d.startsWith('en')
  const isJa = d === 'ja' || d.startsWith('ja')
  const isKo = d === 'ko' || d.startsWith('ko')
  const isZhTw = d.includes('zhtw') || d.includes('zh-tw') || d.includes('hant')

  const isChineseDialect = !(isEn || isJa || isKo)
  // 中文语音版本优先原始中文线路名；英/日/韩版本把原文放最后做兜底，
  // 避免先用中文名命中中文音频，导致英文/日文/韩文播报串语种。
  if (raw && isChineseDialect) pushCandidates(out, raw)

  const num = parseLineNumber(raw)
  if (Number.isInteger(num)) {
    if (isEn) {
      pushCandidates(out, en)
      pushCandidates(out, `Line ${num}`)
      pushCandidates(out, `Line No. ${num}`)
      pushCandidates(out, `Metro Line ${num}`)
    } else if (isJa) {
      pushCandidates(out, ja)
      pushCandidates(out, `${num}号線`)
      pushCandidates(out, `${num}號線`)
      pushCandidates(out, `Line ${num}`)
    } else if (isKo) {
      pushCandidates(out, ko)
      pushCandidates(out, `${num}호선`)
      pushCandidates(out, `Line ${num}`)
    } else if (isZhTw) {
      pushCandidates(out, `${num}號線`)
      pushCandidates(out, `${num}号线`)
    } else {
      pushCandidates(out, `${num}号线`)
      pushCandidates(out, `${num}号線`)
      pushCandidates(out, `${num}號線`)
    }
    pushCandidates(out, tr?.aliases)
    if (raw && !isChineseDialect) pushCandidates(out, raw)
    return out
  }

  // 非数字线路：优先数据里显式给出的多语言名，其次内置翻译，最后原文
  if (isEn) {
    pushCandidates(out, en)
    pushCandidates(out, tr?.en)
    pushCandidates(out, tr?.aliases)
  } else if (isJa) {
    pushCandidates(out, ja)
    pushCandidates(out, tr?.ja)
  } else if (isKo) {
    pushCandidates(out, ko)
    pushCandidates(out, tr?.ko)
  } else {
    pushCandidates(out, raw)
  }
  pushCandidates(out, tr?.aliases)
  if (raw && !isChineseDialect) pushCandidates(out, raw)
  return out
}

/** 用户在“站名”里手填的换乘线路名 -> 多语言候选（数字线路自动生成中/英/日/韩变体） */
export function buildTransferNameCandidates(name, dialectKey, languageKey) {
  const raw = String(name === undefined || name === null ? '' : name).trim()
  if (!raw) return []
  return buildTransferLineCandidates({ raw }, dialectKey, languageKey)
}

/** 把 xfer 统一成 [{ raw, en, ja, ko, color, suspended }] */
export function normalizeTransferLines(xfer, options = {}) {
  const includeSuspended = options.includeSuspended === true
  const list = Array.isArray(xfer) ? xfer : (xfer ? [xfer] : [])
  const out = []
  const seen = new Set()
  for (const item of list) {
    let raw = '', en = '', ja = '', ko = '', color = '', suspended = false
    if (typeof item === 'string') {
      raw = item
    } else if (item && typeof item === 'object') {
      raw = item.line || item.name || item.lineName || item.cn || item.zh || ''
      en = item.lineEn || item.en || item.nameEn || ''
      ja = item.lineJa || item.ja || ''
      ko = item.lineKo || item.ko || ''
      color = item.color || ''
      suspended = item.suspended === true
    }
    raw = String(raw).trim()
    if (!raw) continue
    if (suspended && !includeSuspended) continue
    const key = raw + '|' + en
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ raw, en: String(en).trim(), ja: String(ja).trim(), ko: String(ko).trim(), color: String(color).trim(), suspended })
  }
  return out
}

/** 车站的全部换乘线路 + 候选 */
export function buildStationTransferLineCandidates(station, dialectKey, languageKey) {
  return normalizeTransferLines(station?.xfer).map((line) => ({
    line,
    candidates: buildTransferLineCandidates(line, dialectKey, languageKey)
  }))
}
