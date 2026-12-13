# ScanBeforeYouBuy — 扫码验币 (Token Safety Check)

Before you buy a Solana token on your phone, check it. Paste the token's
contract address and ScanBeforeYouBuy pulls live CoinGecko on-chain data
into a one-screen safety report: an explainable 0–100 safety score, price,
market cap, total liquidity, 24h volume, 24h price change and oldest pool
age, with danger signals flagged. Past checks are kept in on-device history.
If the report looks acceptable, connect your Solana mobile wallet and
continue from there.

中文：买 Solana 代币前先验一验。粘贴合约地址，一屏出安全报告（0–100
可解释安全分、价格、市值、流动性、24h 成交量与涨跌、池龄，危险信号
标出），查过的代币保存在本地历史记录；没问题再连手机钱包继续。

## Install 安装

1. Download the APK from the GitHub Release: https://github.com/zcx27/scan-before-you-buy/releases
2. Install it on any Android phone (allow installs from your browser/files
   app when prompted). No Seeker device required; the wallet flow works
   with any Mobile Wallet Adapter wallet, or the official Fake Wallet.

中文：从 GitHub Release 下载 APK 装到任意安卓手机即可，不需要 Seeker
真机；钱包流程可用任意支持 MWA 的钱包或官方 Fake Wallet。

Demo video 演示视频: [VIDEO_URL — to be filled after public upload]

## How CoinGecko API is used

- The app never ships a CoinGecko API key. It calls a small proxy
  (`proxy/worker.mjs`, deployed at https://scan-proxy.2361400092.workers.dev)
  that holds the key as a server-side secret and forwards exactly two
  CoinGecko on-chain endpoints:
  - `GET /onchain/networks/solana/tokens/{address}` — price, FDV/market cap,
    24h volume, top pools
  - `GET /onchain/networks/solana/tokens/{address}/pools` — per-pool
    liquidity (`reserve_in_usd`, summed for total liquidity), pool creation
    time (oldest pool = pool age), 24h price change
- The proxy validates the address format, rejects every other path, and
  caches responses for 60 seconds.
- The safety score is computed on-device from liquidity, pool age, 24h
  volatility, pool count and turnover, with each factor shown in the
  report. Holder distribution and mint/freeze authority are not returned
  by these endpoints, so the report does not guess them.
- Attribution: "Data by CoinGecko" is shown on the report screen.

中文：App 不带密钥，走自建小代理转发 CoinGecko 两条 onchain 接口；
安全分在手机本地按流动性、池龄、24h 波动、池数、换手计算并逐项展示；
持有人/mint 权限接口不给，不编造；报告页有 Data by CoinGecko 署名。

## How Solana Mobile is used

- Built on the official Expo Kit Wallet template (Expo + React Native +
  Solana Kit), a native Android app — not a web wrapper.
- Wallet connection uses Mobile Wallet Adapter (MWA) via
  `@wallet-ui/react-native-kit`: the Wallet tab hands off to the user's
  wallet app for connection and signing; keys never leave the wallet.
  Verified on a physical Android phone with the official Fake Wallet.

中文：基于官方 Expo Kit Wallet 模板的原生安卓应用；钱包页经 MWA 调起
用户钱包完成连接与签名，私钥不出钱包；已在真机用官方 Fake Wallet 验证。

## Screenshots 截图

| Home 首页 | USDC report 报告（76 分） | Wallet connected 钱包已连接 |
|---|---|---|
| ![Home](docs/screenshots/01-home.jpg) | ![USDC report](docs/screenshots/02-usdc-report.jpg) | ![Wallet](docs/screenshots/03-wallet-connected.jpg) |

## Disclaimer

ScanBeforeYouBuy flags obvious on-chain danger signals only. It is not
financial advice, and a clean report does not guarantee a token is safe.

中文：只提示明显危险信号，不构成投资建议，报告干净不等于代币安全。
