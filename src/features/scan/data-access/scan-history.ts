import { createMMKV } from 'react-native-mmkv'

import type { TokenReport } from './token-report'

export interface ScanHistoryEntry {
  address: string
  name: string | null
  symbol: string | null
  safetyScore: number
  verdictLabel: string
  checkedAt: number
}

const STORAGE_KEY = 'scan-history-v1'
const MAX_ENTRIES = 20

const storage = createMMKV({ id: 'scan-before-you-buy' })

export function loadScanHistory(): ScanHistoryEntry[] {
  try {
    const raw = storage.getString(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (entry): entry is ScanHistoryEntry =>
        !!entry && typeof entry === 'object' && typeof (entry as ScanHistoryEntry).address === 'string',
    )
  } catch {
    return []
  }
}

export function recordScan(report: TokenReport): ScanHistoryEntry[] {
  const entry: ScanHistoryEntry = {
    address: report.address,
    name: report.name,
    symbol: report.symbol,
    safetyScore: report.safetyScore,
    verdictLabel: report.verdictLabel,
    checkedAt: Date.now(),
  }
  const next = [entry, ...loadScanHistory().filter((item) => item.address !== report.address)].slice(0, MAX_ENTRIES)
  storage.set(STORAGE_KEY, JSON.stringify(next))
  return next
}

export function clearScanHistory(): ScanHistoryEntry[] {
  storage.remove(STORAGE_KEY)
  return []
}
