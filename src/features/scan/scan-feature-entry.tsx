import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { fetchTokenReport, TokenReportError } from '@/features/scan/data-access/token-report-client'
import { formatPct, formatUsd, type RiskSeverity, type TokenReport } from '@/features/scan/data-access/token-report'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

const SEVERITY_STYLE: Record<
  RiskSeverity,
  { color: string; icon: 'alert-circle' | 'warning' | 'help-circle' | 'checkmark-circle' }
> = {
  danger: { color: '#DC2626', icon: 'alert-circle' },
  warning: { color: '#D97706', icon: 'warning' },
  unknown: { color: '#6B7280', icon: 'help-circle' },
  ok: { color: '#16A34A', icon: 'checkmark-circle' },
}

const VERDICT_COLOR: Record<TokenReport['verdict'], string> = {
  'high-risk': '#DC2626',
  caution: '#D97706',
  'no-obvious-danger': '#16A34A',
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-sm text-neutral-500 dark:text-neutral-400">{label}</Text>
      <Text className="text-base font-semibold text-neutral-900 dark:text-white">{value}</Text>
    </View>
  )
}

function ReportCard({ report }: { report: TokenReport }) {
  const { account, connect } = useMobileWallet()
  const title = [report.name, report.symbol ? `(${report.symbol})` : null].filter(Boolean).join(' ') || 'Unknown token'

  return (
    <Card className="w-full gap-3 p-4">
      <Card.Body className="gap-4">
        <View className="gap-1">
          <Card.Title className="text-xl font-bold">{title}</Card.Title>
          <Text className="text-xs text-neutral-500 dark:text-neutral-400" selectable>
            {report.address}
          </Text>
          <Text className="text-lg font-bold" style={{ color: VERDICT_COLOR[report.verdict] }}>
            {report.verdictLabel}
          </Text>
        </View>

        <View className="gap-2">
          <MetricRow label="Price 价格" value={formatUsd(report.priceUsd)} />
          <MetricRow label="Market cap 市值" value={formatUsd(report.marketCapUsd)} />
          <MetricRow label="Liquidity 流动性" value={formatUsd(report.liquidityUsd)} />
          <MetricRow label="24h volume 24h成交量" value={formatUsd(report.volume24hUsd)} />
          <MetricRow label="24h change 24h涨跌" value={formatPct(report.priceChange24hPct)} />
          <MetricRow
            label="Oldest pool 最早池龄"
            value={report.oldestPoolAgeDays === null ? '暂无数据' : `${Math.floor(report.oldestPoolAgeDays)} 天`}
          />
        </View>

        <View className="gap-2">
          {report.signals.map((signal) => {
            const style = SEVERITY_STYLE[signal.severity]
            return (
              <View className="flex-row items-start gap-2" key={signal.id}>
                <Ionicons color={style.color} name={style.icon} size={18} />
                <Text className="flex-1 text-sm leading-5 text-neutral-700 dark:text-neutral-200">
                  <Text className="font-semibold">{signal.label}：</Text>
                  {signal.detail}
                </Text>
              </View>
            )
          })}
        </View>

        {account ? (
          <Text className="text-sm text-neutral-500 dark:text-neutral-400">
            Wallet connected 钱包已连接：{String(account.address).slice(0, 4)}…{String(account.address).slice(-4)}
          </Text>
        ) : (
          <WalletUiConnectButton connect={connect} size="lg">
            Connect wallet to buy 连接钱包购买
          </WalletUiConnectButton>
        )}

        <Text className="text-xs leading-5 text-neutral-500 dark:text-neutral-400">
          Data by CoinGecko. This report flags obvious on-chain danger signals only; it is not financial advice.
          数据来源 CoinGecko；本报告只提示明显的链上危险信号，不构成投资建议。
        </Text>
      </Card.Body>
    </Card>
  )
}

export function ScanFeatureEntry() {
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<TokenReport | null>(null)

  async function handleCheck() {
    if (!input.trim() || isLoading) return
    setIsLoading(true)
    setError(null)
    try {
      setReport(await fetchTokenReport(input))
    } catch (caught) {
      setReport(null)
      setError(caught instanceof TokenReportError ? caught.message : '查询失败，请稍后重试')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <ShellUiPage>
      <Card className="w-full gap-3 p-4">
        <Card.Body className="gap-4">
          <View className="gap-1">
            <Card.Title className="text-xl font-bold">Token safety check 扫码验币</Card.Title>
            <Card.Description className="leading-relaxed">
              Paste a Solana token contract address to get a safety report before you buy. 粘贴 Solana
              合约地址，买之前先出一份安全报告。
            </Card.Description>
          </View>
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isLoading}
            onChangeText={setInput}
            placeholder="Solana contract address 合约地址"
            value={input}
          />
          {error ? <Text className="text-sm font-medium text-red-600 dark:text-red-400">{error}</Text> : null}
          <Button isDisabled={!input.trim() || isLoading} onPress={() => void handleCheck()} size="lg">
            {isLoading ? 'Checking… 查询中…' : 'Check 检查'}
          </Button>
        </Card.Body>
      </Card>
      {report ? <ReportCard report={report} /> : null}
    </ShellUiPage>
  )
}
