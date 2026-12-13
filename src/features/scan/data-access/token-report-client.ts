/**
 * Fetches token data through the server-side proxy (see /proxy/worker.mjs)
 * and builds the safety report. The CoinGecko API key lives only on the
 * proxy; the app knows just the proxy base URL, configured at build time
 * via EXPO_PUBLIC_REPORT_PROXY_URL (not a secret).
 */
import { buildTokenReport, extractSolanaAddress, type TokenReport } from './token-report'

export type TokenReportErrorCode = 'invalid-address' | 'proxy-not-configured' | 'token-not-found' | 'network'

export class TokenReportError extends Error {
  readonly code: TokenReportErrorCode

  constructor(code: TokenReportErrorCode, message: string) {
    super(message)
    this.name = 'TokenReportError'
    this.code = code
  }
}

export interface FetchTokenReportOptions {
  /** Defaults to process.env.EXPO_PUBLIC_REPORT_PROXY_URL. */
  proxyBaseUrl?: string
  fetchImpl?: typeof fetch
}

async function fetchJson(fetchImpl: typeof fetch, url: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetchImpl(url, { headers: { accept: 'application/json' } })
  } catch {
    throw new TokenReportError('network', '网络连接失败，请检查网络后重试')
  }
  if (response.status === 404) {
    throw new TokenReportError('token-not-found', '没有查到这个合约地址的数据')
  }
  if (!response.ok) {
    throw new TokenReportError('network', `数据服务暂时不可用（${response.status}）`)
  }
  return response.json()
}

/**
 * Accepts a bare address, a solana: URI, or pasted text containing one
 * address (same rules as extractSolanaAddress).
 */
export async function fetchTokenReport(input: string, options: FetchTokenReportOptions = {}): Promise<TokenReport> {
  const address = extractSolanaAddress(input)
  if (!address) {
    throw new TokenReportError('invalid-address', '没有识别出有效的 Solana 合约地址')
  }

  // Public proxy URL (not a secret; the CoinGecko key stays on the Worker).
  // Hardcoded fallback because CI bundles JS in the Gradle step, where the
  // EXPO_PUBLIC_ env var from the prebuild step is not present.
  const proxyBaseUrl = (
    options.proxyBaseUrl ??
    process.env.EXPO_PUBLIC_REPORT_PROXY_URL ??
    'https://scan-proxy.2361400092.workers.dev'
  ).replace(/\/+$/, '')
  if (!proxyBaseUrl) {
    throw new TokenReportError('proxy-not-configured', '数据代理尚未配置')
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const [tokenResponse, poolsResponse] = await Promise.all([
    fetchJson(fetchImpl, `${proxyBaseUrl}/token/${address}`),
    // Pools are best-effort: a report without pool data still shows the
    // liquidity danger signal instead of failing outright.
    fetchJson(fetchImpl, `${proxyBaseUrl}/token/${address}/pools`).catch(() => null),
  ])

  return buildTokenReport({ address, tokenResponse, poolsResponse })
}
