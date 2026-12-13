import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { clearScanHistory, loadScanHistory, recordScan, type ScanHistoryEntry } from '@/features/scan/data-access/scan-history'
import { fetchTokenReport, TokenReportError } from '@/features/scan/data-access/token-report-client'
import { formatPct, formatUsd, type RiskSeverity, type TokenReport } from '@/features/scan/data-access/token-report'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

const C = { bg:'#070B14', panel:'#0E1626', border:'#1C2A44', gold:'#E8C476', teal:'#2DD4BF', text:'#F4F7FC', muted:'#8FA3BF', faint:'#5B6B84', danger:'#F87171', warning:'#FBBF24', ok:'#34D399' }
const SEVERITY: Record<RiskSeverity,{color:string;icon:'alert-circle'|'warning'|'help-circle'|'checkmark-circle'}> = {
  danger:{color:C.danger,icon:'alert-circle'}, warning:{color:C.warning,icon:'warning'},
  unknown:{color:C.faint,icon:'help-circle'}, ok:{color:C.ok,icon:'checkmark-circle'},
}
const scoreColor = (s:number) => s>=75?C.ok:s>=55?C.teal:s>=35?C.warning:C.danger

function ScoreRing({score,label}:{score:number;label:string}) {
  const size=132, stroke=10, r=(size-stroke)/2, circ=2*Math.PI*r, color=scoreColor(score)
  return (
    <View style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
      <Svg width={size} height={size} style={{position:'absolute',transform:[{rotate:'-90deg'}]}}>
        <Circle cx={size/2} cy={size/2} r={r} stroke="#1C2A44" strokeWidth={stroke} fill="none" />
        <Circle cx={size/2} cy={size/2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${score/100*circ} ${circ}`} />
      </Svg>
      <Text style={{color:C.text,fontSize:40,fontWeight:'800'}}>{score}</Text>
      <Text style={{color,fontSize:13,fontWeight:'700'}}>{label}</Text>
      <Text style={{color:C.faint,fontSize:9,letterSpacing:2}}>SAFETY SCORE 安全分</Text>
    </View>
  )
}

function Metric({label,value,accent}:{label:string;value:string;accent?:string}) {
  return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue,accent?{color:accent}:null]}>{value}</Text></View>
}

function ReportCard({report}:{report:TokenReport}) {
  const {account,connect}=useMobileWallet()
  const title=[report.name,report.symbol?`(${report.symbol})`:null].filter(Boolean).join(' ')||'Unknown token 未知代币'
  const change=report.priceChange24hPct
  return (
    <View style={styles.card}>
      <Text style={styles.tokenTitle}>{title}</Text>
      <Text style={styles.address} selectable>{report.address}</Text>
      <View style={styles.scoreRow}>
        <ScoreRing score={report.safetyScore} label={report.scoreLabel} />
        <View style={{flex:1,gap:6}}>
          <Text style={[styles.verdict,{color:scoreColor(report.safetyScore)}]}>{report.verdictLabel}</Text>
          {report.scoreFactors.slice(0,5).map(f=>(
            <View key={f.label} style={styles.factorRow}>
              <Text style={styles.factorLabel}>{f.label}</Text>
              <Text style={{color:f.points>0?C.ok:f.points<0?C.danger:C.muted,fontWeight:'700',fontSize:12}}>{f.points>0?`+${f.points}`:f.points}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.metricGrid}>
        <Metric label="PRICE 价格" value={formatUsd(report.priceUsd)} />
        <Metric label="MARKET CAP 市值" value={formatUsd(report.marketCapUsd)} />
        <Metric label="LIQUIDITY 流动性" value={formatUsd(report.liquidityUsd)} accent={C.gold} />
        <Metric label="24H VOLUME 成交量" value={formatUsd(report.volume24hUsd)} />
        <Metric label="24H CHANGE 涨跌" value={formatPct(change)} accent={change===null?undefined:change>=0?C.ok:C.danger} />
        <Metric label="POOL AGE 池龄" value={report.oldestPoolAgeDays===null?'暂无数据':`${Math.floor(report.oldestPoolAgeDays)} 天`} />
      </View>
      <View style={{gap:10}}>
        {report.signals.map(signal=>{const st=SEVERITY[signal.severity];return(
          <View key={signal.id} style={styles.signalRow}>
            <Ionicons color={st.color} name={st.icon} size={19} />
            <Text style={styles.signalText}><Text style={{fontWeight:'700',color:C.text}}>{signal.label}：</Text>{signal.detail}</Text>
          </View>)})}
      </View>
      {account
        ? <Text style={styles.muted}>Wallet connected 钱包已连接：{String(account.address).slice(0,4)}…{String(account.address).slice(-4)}</Text>
        : <WalletUiConnectButton connect={connect} size="lg">Connect wallet to buy 连接钱包购买</WalletUiConnectButton>}
      <Text style={styles.disclaimer}>Data by CoinGecko. Flags obvious on-chain danger signals only; not financial advice. 数据来源 CoinGecko；只提示明显的链上危险信号，不构成投资建议。</Text>
    </View>
  )
}

const SAMPLES=[
  {label:'USDC 示例',address:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'},
  {label:'BONK 示例',address:'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'},
]

export function ScanFeatureEntry() {
  const [input,setInput]=useState('')
  const [isLoading,setIsLoading]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const [report,setReport]=useState<TokenReport|null>(null)
  const [history,setHistory]=useState<ScanHistoryEntry[]>([])
  useEffect(()=>{setHistory(loadScanHistory())},[])

  async function handleCheck(value?:string) {
    const target=(value??input).trim()
    if(!target||isLoading) return
    if(value) setInput(value)
    setIsLoading(true); setError(null)
    try {
      const next=await fetchTokenReport(target)
      setReport(next); setHistory(recordScan(next))
    } catch(caught) {
      setReport(null)
      setError(caught instanceof TokenReportError?caught.message:'查询失败，请稍后重试')
    } finally { setIsLoading(false) }
  }

  return (
    <ScrollView style={{flex:1,backgroundColor:C.bg}} contentContainerStyle={styles.page}>
      <View style={styles.hero}>
        <View style={styles.heroBadge}><Ionicons color={C.gold} name="shield-checkmark" size={30} /></View>
        <Text style={styles.heroTitle}>ScanBeforeYouBuy</Text>
        <Text style={styles.heroSub}>扫码验币 · 买之前，先验一验</Text>
        <Text style={styles.heroDesc}>Paste a Solana token address for an instant safety score. 粘贴 Solana 合约地址，立刻得到安全评分与危险信号报告。</Text>
      </View>
      <View style={styles.card}>
        <TextInput autoCapitalize="none" autoCorrect={false} editable={!isLoading} onChangeText={setInput}
          placeholder="Solana contract address 合约地址" placeholderTextColor={C.faint} style={styles.input} value={input} />
        <View style={{flexDirection:'row',gap:8}}>
          {SAMPLES.map(s=>(
            <Pressable key={s.label} onPress={()=>void handleCheck(s.address)} style={styles.chip}>
              <Text style={styles.chipText}>{s.label}</Text>
            </Pressable>))}
        </View>
        {error?<Text style={{color:C.danger,fontWeight:'600'}}>{error}</Text>:null}
        <Pressable disabled={!input.trim()||isLoading} onPress={()=>void handleCheck()}
          style={[styles.cta,(!input.trim()||isLoading)&&{opacity:0.45}]}>
          <Ionicons color="#0A0F1C" name="scan" size={20} />
          <Text style={styles.ctaText}>{isLoading?'Checking… 查询中…':'Check safety 检查安全'}</Text>
        </Pressable>
      </View>
      {report?<ReportCard report={report}/>:null}
      {history.length>0?(
        <View style={styles.card}>
          <View style={styles.historyHead}>
            <Text style={styles.sectionTitle}>History 历史记录</Text>
            <Pressable onPress={()=>setHistory(clearScanHistory())}><Text style={{color:C.muted,fontSize:13}}>Clear 清空</Text></Pressable>
          </View>
          {history.map(entry=>(
            <Pressable key={entry.address} onPress={()=>void handleCheck(entry.address)} style={styles.historyRow}>
              <View style={[styles.historyScore,{borderColor:scoreColor(entry.safetyScore)}]}>
                <Text style={{color:scoreColor(entry.safetyScore),fontWeight:'800',fontSize:15}}>{entry.safetyScore}</Text>
              </View>
              <View style={{flex:1}}>
                <Text style={{color:C.text,fontWeight:'700'}}>{entry.name??'Unknown token'}{entry.symbol?` (${entry.symbol})`:''}</Text>
                <Text style={{color:C.faint,fontSize:12}}>{entry.address.slice(0,6)}…{entry.address.slice(-6)} · {entry.verdictLabel} · {new Date(entry.checkedAt).toLocaleString()}</Text>
              </View>
              <Ionicons color={C.faint} name="chevron-forward" size={18} />
            </Pressable>))}
        </View>
      ):null}
    </ScrollView>
  )
}

const styles=StyleSheet.create({
  page:{padding:18,paddingBottom:36,gap:16},
  hero:{alignItems:'center',gap:6,paddingVertical:14},
  heroBadge:{width:64,height:64,borderRadius:20,backgroundColor:'#12203A',borderWidth:1,borderColor:'#2A3F63',alignItems:'center',justifyContent:'center'},
  heroTitle:{color:C.text,fontSize:30,fontWeight:'800',letterSpacing:0.5},
  heroSub:{color:C.gold,fontSize:15,fontWeight:'700',letterSpacing:2},
  heroDesc:{color:C.muted,fontSize:13,lineHeight:19,textAlign:'center',paddingHorizontal:12},
  card:{backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:24,padding:18,gap:14},
  input:{backgroundColor:'#0A1220',borderWidth:1,borderColor:C.border,borderRadius:14,color:C.text,fontSize:15,paddingHorizontal:14,paddingVertical:13},
  chip:{borderWidth:1,borderColor:'#2A3F63',borderRadius:999,paddingHorizontal:12,paddingVertical:6,backgroundColor:'#0A1220'},
  chipText:{color:C.teal,fontSize:12,fontWeight:'700'},
  cta:{backgroundColor:C.gold,borderRadius:16,paddingVertical:15,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  ctaText:{color:'#0A0F1C',fontSize:16,fontWeight:'800'},
  tokenTitle:{color:C.text,fontSize:22,fontWeight:'800'},
  address:{color:C.faint,fontSize:11},
  scoreRow:{flexDirection:'row',alignItems:'center',gap:16},
  verdict:{fontSize:18,fontWeight:'800'},
  factorRow:{flexDirection:'row',justifyContent:'space-between',gap:8},
  factorLabel:{color:C.muted,fontSize:12,flex:1},
  metricGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},
  metric:{width:'47%',backgroundColor:'#0A1220',borderWidth:1,borderColor:C.border,borderRadius:16,padding:12,gap:4},
  metricLabel:{color:C.faint,fontSize:10,letterSpacing:1,fontWeight:'700'},
  metricValue:{color:C.text,fontSize:17,fontWeight:'800'},
  signalRow:{flexDirection:'row',alignItems:'flex-start',gap:9},
  signalText:{flex:1,color:C.muted,fontSize:13,lineHeight:19},
  muted:{color:C.muted,fontSize:13},
  disclaimer:{color:C.faint,fontSize:11,lineHeight:16},
  sectionTitle:{color:C.text,fontSize:17,fontWeight:'800'},
  historyHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  historyRow:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10,borderTopWidth:1,borderTopColor:'#16233C'},
  historyScore:{width:46,height:46,borderRadius:23,borderWidth:2,alignItems:'center',justifyContent:'center',backgroundColor:'#0A1220'},
})
