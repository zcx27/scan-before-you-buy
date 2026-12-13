/**
 * CoinGecko proxy for the Long Tail「扫码验币」app (Cloudflare Worker style).
 *
 * Why this exists: the CoinGecko Analyst API key must never ship inside the
 * APK. The app calls this proxy; the proxy holds the key in its environment
 * (COINGECKO_API_KEY secret) and forwards only two allow-listed endpoints:
 *
 *   GET /token/{solanaAddress}        -> /onchain/networks/solana/tokens/{address}
 *   GET /token/{solanaAddress}/pools  -> /onchain/networks/solana/tokens/{address}/pools
 *
 * Anything else is rejected, so the proxy cannot be used as a general
 * CoinGecko relay on our quota. No key is stored in this file or the repo.
 */

const COINGECKO_BASE = 'https://pro-api.coingecko.com/api/v3'
const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      // Short cache: judges re-checking the same token should not burn quota,
      // but prices must not look stale.
      'cache-control': status === 200 ? 'public, max-age=60' : 'no-store',
    },
  })
}

export function parseProxyPath(pathname) {
  const match = pathname.match(/^\/token\/([^/]+)(\/pools)?\/?$/)
  if (!match) return null
  const address = decodeURIComponent(match[1])
  if (!BASE58_ADDRESS.test(address)) return null
  return { address, pools: Boolean(match[2]) }
}

export async function handleRequest(request, env, fetchImpl = fetch) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'content-type',
      },
    })
  }
  if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405)

  const parsed = parseProxyPath(new URL(request.url).pathname)
  if (!parsed) return json({ error: 'not_found' }, 404)
  if (!env || !env.COINGECKO_API_KEY) return json({ error: 'proxy_not_configured' }, 500)

  const upstreamPath = `/onchain/networks/solana/tokens/${parsed.address}${parsed.pools ? '/pools' : ''}`
  let upstream
  try {
    upstream = await fetchImpl(`${COINGECKO_BASE}${upstreamPath}`, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': env.COINGECKO_API_KEY },
    })
  } catch {
    return json({ error: 'upstream_unreachable' }, 502)
  }

  const body = await upstream.text()
  if (!upstream.ok) {
    // Pass through the status (e.g. 404 unknown token) but not upstream
    // internals beyond a generic error code.
    return json({ error: upstream.status === 404 ? 'token_not_found' : 'upstream_error' }, upstream.status)
  }
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=60',
    },
  })
}

export default {
  fetch(request, env) {
    return handleRequest(request, env)
  },
}
