/**
 * Token safety report logic for the Long Tail「扫码验币」app.
 *
 * Pure functions only: no network, no API keys. The app fetches CoinGecko
 * onchain data through the server-side proxy (key stays on the proxy) and
 * passes the raw responses in here.
 *
 * Verified CoinGecko fields (2026-12-10, Analyst plan):
 * - GET /onchain/networks/solana/tokens/{address}
 *     data.attributes: name, symbol, price_usd, fdv_usd, market_cap_usd,
 *     total_supply, volume_usd.h24
 * - GET /onchain/networks/solana/tokens/{address}/pools
 *     data[].attributes: reserve_in_usd, pool_created_at,
 *     price_change_percentage.h24, volume_usd.h24
 *
 * Holder distribution and mint/freeze authority are NOT returned by these
 * endpoints, so the report says "no data" for them instead of guessing.
 */

export type RiskSeverity = 'danger' | 'warning' | 'unknown' | 'ok'

export interface RiskSignal {
  id: 'liquidity' | 'pool-age' | 'price-swing' | 'holders' | 'mint-freeze'
  severity: RiskSeverity
  /** Short label for the report row. */
  label: string
  /** Human-readable detail; missing data is stated, never invented. */
  detail: string
}

export type ReportVerdict = 'high-risk' | 'caution' | 'no-obvious-danger'

export interface TokenReport {
  address: string
  name: string | null
  symbol: string | null
  priceUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  volume24hUsd: number | null
  /** Sum of reserve_in_usd across pools; null when no pool data. */
  liquidityUsd: number | null
  poolCount: number
  /** Age in days of the oldest pool; null when unknown. */
  oldestPoolAgeDays: number | null
  priceChange24hPct: number | null
  signals: RiskSignal[]
  verdict: ReportVerdict
  verdictLabel: string
  /** Safety score 0-100; higher is safer. Explainable via scoreFactors. */
  safetyScore: number
  scoreLabel: string
  scoreFactors: ScoreFactor[]
}

export interface ScoreFactor {
  label: string
  /** Points added (positive) or deducted (negative) from the base score. */
  points: number
}

/** Thresholds from DEV-PLAN.md section 4. */
export const RISK_THRESHOLDS = {
  minLiquidityUsd: 10_000,
  minPoolAgeDays: 7,
  maxPriceSwing24hPct: 50,
} as const

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function isSolanaAddress(value: string): boolean {
  return BASE58_ADDRESS.test(value.trim())
}

/**
 * Extract a Solana address from pasted text or a scanned QR payload.
 * Accepts a bare address, a `solana:<address>` URI (Solana Pay style,
 * possibly with query params), or text containing one address.
 * Returns null when nothing address-shaped is found.
 */
export function extractSolanaAddress(input: string): string | null {
  const text = input.trim()
  if (isSolanaAddress(text)) return text

  const uriMatch = text.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})/)
  if (uriMatch) return uriMatch[1]

  const embedded = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []
  const candidates = embedded.filter(isSolanaAddress)
  return candidates.length === 1 ? candidates[0] : null
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function attributesOf(node: unknown): Record<string, unknown> {
  if (node && typeof node === 'object') {
    const attrs = (node as Record<string, unknown>).attributes
    if (attrs && typeof attrs === 'object') return attrs as Record<string, unknown>
  }
  return {}
}

function nestedNumber(attrs: Record<string, unknown>, key: string, subKey: string): number | null {
  const nested = attrs[key]
  if (nested && typeof nested === 'object') {
    return toNumber((nested as Record<string, unknown>)[subKey])
  }
  return null
}

export interface BuildReportInput {
  address: string
  /** Raw JSON from /onchain/networks/solana/tokens/{address}, or null. */
  tokenResponse: unknown
  /** Raw JSON from /onchain/networks/solana/tokens/{address}/pools, or null. */
  poolsResponse: unknown
  /** Injectable clock for tests. */
  now?: Date
}

export function buildTokenReport(input: BuildReportInput): TokenReport {
  const now = input.now ?? new Date()
  const tokenAttrs = attributesOf(
    input.tokenResponse && typeof input.tokenResponse === 'object'
      ? (input.tokenResponse as Record<string, unknown>).data
      : null,
  )

  const poolNodes: unknown[] =
    input.poolsResponse &&
    typeof input.poolsResponse === 'object' &&
    Array.isArray((input.poolsResponse as Record<string, unknown>).data)
      ? ((input.poolsResponse as Record<string, unknown>).data as unknown[])
      : []
  const pools = poolNodes.map(attributesOf)

  const reserves = pools.map((pool) => toNumber(pool.reserve_in_usd)).filter((value): value is number => value !== null)
  const liquidityUsd = reserves.length > 0 ? reserves.reduce((sum, v) => sum + v, 0) : null

  const poolCreatedTimes = pools
    .map((pool) => (typeof pool.pool_created_at === 'string' ? Date.parse(pool.pool_created_at) : NaN))
    .filter((time) => Number.isFinite(time))
  const oldestPoolAgeDays =
    poolCreatedTimes.length > 0 ? Math.max(0, (now.getTime() - Math.min(...poolCreatedTimes)) / 86_400_000) : null

  // Price swing: prefer the deepest pool's 24h change (least noisy).
  let priceChange24hPct: number | null = null
  let deepestReserve = -1
  for (const pool of pools) {
    const reserve = toNumber(pool.reserve_in_usd) ?? 0
    const change = nestedNumber(pool, 'price_change_percentage', 'h24')
    if (change !== null && reserve >= deepestReserve) {
      deepestReserve = reserve
      priceChange24hPct = change
    }
  }

  const signals: RiskSignal[] = []

  if (liquidityUsd === null) {
    signals.push({
      id: 'liquidity',
      severity: 'danger',
      label: '流动性',
      detail: '没有查到交易池数据，可能无法正常卖出',
    })
  } else if (liquidityUsd < RISK_THRESHOLDS.minLiquidityUsd) {
    signals.push({
      id: 'liquidity',
      severity: 'danger',
      label: '流动性极低',
      detail: `池子总流动性约 ${formatUsd(liquidityUsd)}，低于 ${formatUsd(RISK_THRESHOLDS.minLiquidityUsd)} 警戒线`,
    })
  } else {
    signals.push({
      id: 'liquidity',
      severity: 'ok',
      label: '流动性',
      detail: `池子总流动性约 ${formatUsd(liquidityUsd)}（${pools.length} 个池）`,
    })
  }

  if (oldestPoolAgeDays === null) {
    signals.push({
      id: 'pool-age',
      severity: 'unknown',
      label: '上线时长',
      detail: '暂无数据',
    })
  } else if (oldestPoolAgeDays < RISK_THRESHOLDS.minPoolAgeDays) {
    signals.push({
      id: 'pool-age',
      severity: 'danger',
      label: '刚上线',
      detail: `最早的池子只建了约 ${oldestPoolAgeDays.toFixed(1)} 天，不到 ${RISK_THRESHOLDS.minPoolAgeDays} 天`,
    })
  } else {
    signals.push({
      id: 'pool-age',
      severity: 'ok',
      label: '上线时长',
      detail: `最早的池子已运行约 ${Math.floor(oldestPoolAgeDays)} 天`,
    })
  }

  if (priceChange24hPct === null) {
    signals.push({
      id: 'price-swing',
      severity: 'unknown',
      label: '24 小时涨跌',
      detail: '暂无数据',
    })
  } else if (Math.abs(priceChange24hPct) > RISK_THRESHOLDS.maxPriceSwing24hPct) {
    signals.push({
      id: 'price-swing',
      severity: 'warning',
      label: '价格波动极大',
      detail: `24 小时涨跌 ${formatPct(priceChange24hPct)}，超过 ±${RISK_THRESHOLDS.maxPriceSwing24hPct}%`,
    })
  } else {
    signals.push({
      id: 'price-swing',
      severity: 'ok',
      label: '24 小时涨跌',
      detail: formatPct(priceChange24hPct),
    })
  }

  // CoinGecko onchain endpoints do not return these; say so plainly.
  signals.push({
    id: 'holders',
    severity: 'unknown',
    label: '持有人分布',
    detail: '暂无数据（数据源不提供）',
  })
  signals.push({
    id: 'mint-freeze',
    severity: 'unknown',
    label: '增发 / 冻结权限',
    detail: '暂无数据（数据源不提供）',
  })

  const { safetyScore, scoreLabel, scoreFactors } = computeSafetyScore({
    liquidityUsd,
    oldestPoolAgeDays,
    priceChange24hPct,
    volume24hUsd: nestedNumber(tokenAttrs, 'volume_usd', 'h24'),
    marketCapUsd: toNumber(tokenAttrs.market_cap_usd),
    poolCount: pools.length,
  })

  const hasDanger = signals.some((signal) => signal.severity === 'danger')
  const hasWarning = signals.some((signal) => signal.severity === 'warning')
  const verdict: ReportVerdict = hasDanger ? 'high-risk' : hasWarning ? 'caution' : 'no-obvious-danger'
  const verdictLabel = verdict === 'high-risk' ? '高风险' : verdict === 'caution' ? '需谨慎' : '暂未发现明显危险信号'

  return {
    address: input.address,
    name: typeof tokenAttrs.name === 'string' ? tokenAttrs.name : null,
    symbol: typeof tokenAttrs.symbol === 'string' ? tokenAttrs.symbol : null,
    priceUsd: toNumber(tokenAttrs.price_usd),
    marketCapUsd: toNumber(tokenAttrs.market_cap_usd),
    fdvUsd: toNumber(tokenAttrs.fdv_usd),
    volume24hUsd: nestedNumber(tokenAttrs, 'volume_usd', 'h24'),
    liquidityUsd,
    poolCount: pools.length,
    oldestPoolAgeDays,
    priceChange24hPct,
    signals,
    verdict,
    verdictLabel,
    safetyScore,
    scoreLabel,
    scoreFactors,
  }
}

/**
 * Explainable safety score: start at 50, add/subtract for each observable
 * factor, clamp to 0-100. Missing data scores neutral-negative (unknown is
 * not safe), never positive.
 */
export function computeSafetyScore(input: {
  liquidityUsd: number | null
  oldestPoolAgeDays: number | null
  priceChange24hPct: number | null
  volume24hUsd: number | null
  marketCapUsd: number | null
  poolCount: number
}): { safetyScore: number; scoreLabel: string; scoreFactors: ScoreFactor[] } {
  const factors: ScoreFactor[] = []
  const add = (label: string, points: number) => factors.push({ label, points })

  if (input.liquidityUsd === null) add('无流动性数据', -25)
  else if (input.liquidityUsd >= 1_000_000) add('流动性充足（≥$1M）', 20)
  else if (input.liquidityUsd >= 100_000) add('流动性较好（≥$100K）', 14)
  else if (input.liquidityUsd >= RISK_THRESHOLDS.minLiquidityUsd) add('流动性过警戒线', 6)
  else add('流动性极低', -25)

  if (input.oldestPoolAgeDays === null) add('上线时长未知', -8)
  else if (input.oldestPoolAgeDays >= 180) add('上线半年以上', 15)
  else if (input.oldestPoolAgeDays >= 30) add('上线超过一个月', 10)
  else if (input.oldestPoolAgeDays >= RISK_THRESHOLDS.minPoolAgeDays) add('上线超过一周', 4)
  else add('刚上线不到一周', -20)

  if (input.priceChange24hPct === null) add('涨跌数据缺失', -5)
  else if (Math.abs(input.priceChange24hPct) <= 10) add('24h 波动平稳', 8)
  else if (Math.abs(input.priceChange24hPct) <= RISK_THRESHOLDS.maxPriceSwing24hPct) add('24h 波动偏大', 0)
  else add('24h 剧烈波动', -12)

  if (input.poolCount >= 5) add('多个交易池', 5)
  else if (input.poolCount >= 2) add('不止一个交易池', 2)
  else if (input.poolCount === 1) add('只有一个交易池', -3)

  if (input.volume24hUsd !== null && input.liquidityUsd !== null && input.liquidityUsd > 0) {
    const turnover = input.volume24hUsd / input.liquidityUsd
    if (turnover > 5) add('成交量远超流动性（疑似刷量）', -8)
    else if (turnover >= 0.05) add('成交活跃度正常', 4)
    else add('几乎无人交易', -6)
  }

  if (input.marketCapUsd !== null && input.liquidityUsd !== null && input.marketCapUsd > 0) {
    if (input.liquidityUsd / input.marketCapUsd < 0.01) add('流动性不足市值的 1%', -8)
  }

  // Holders / mint-freeze authority are not in the data source: small
  // deduction so a perfect 100 is impossible without that evidence.
  add('持有人与权限数据缺失', -5)

  const raw = 50 + factors.reduce((sum, f) => sum + f.points, 0)
  const safetyScore = Math.max(0, Math.min(100, Math.round(raw)))
  const scoreLabel =
    safetyScore >= 75 ? '相对安全' : safetyScore >= 55 ? '中性' : safetyScore >= 35 ? '风险偏高' : '高风险'
  return { safetyScore, scoreLabel, scoreFactors: factors }
}

export function formatUsd(value: number | null): string {
  if (value === null) return '暂无数据'
  if (Math.abs(value) >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (Math.abs(value) >= 1_000) return `$${(value / 1_000).toFixed(1)}K`
  if (Math.abs(value) >= 1) return `$${value.toFixed(2)}`
  return `$${value.toPrecision(3)}`
}

export function formatPct(value: number | null): string {
  if (value === null) return '暂无数据'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(1)}%`
}
