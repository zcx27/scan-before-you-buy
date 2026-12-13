# 扫码验币数据代理（部署说明）

App 不能把 CoinGecko 密钥打进 APK，所以数据走这个小代理：App → 代理（持有密钥）→ CoinGecko。
代理只转发两个接口，其他路径一律拒绝，不会被人拿去蹭额度：

- `GET /token/{合约地址}`（代币基本数据）
- `GET /token/{合约地址}/pools`（交易池/流动性数据）

## 部署（Cloudflare Workers 免费版，约 5 分钟）

1. 注册/登录 Cloudflare（免费），进 Workers & Pages → Create → Worker。
2. 把 `worker.mjs` 的内容粘进去部署，记下分配的 `*.workers.dev` 地址。
3. 在该 Worker 的 Settings → Variables 里加一个 **Secret**：名字 `COINGECKO_API_KEY`，值填保险库里的 CoinGecko 密钥（只填在 Cloudflare 后台，不进代码仓库）。
4. 验证：浏览器打开 `https://<你的地址>/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`，能看到 USDC 的 JSON 数据即通。
5. 打包 App 前把代理地址写进环境变量：`EXPO_PUBLIC_REPORT_PROXY_URL=https://<你的地址>`（这只是公开地址，不是密钥）。

## 注意

- 密钥免费额度到 2026-12-31，比赛结果 12-22 公布，在有效期内。
- 提交前必须在外网实测代理可达（评委装 APK 时报告页要有数据）。
- 代理带 60 秒缓存，重复查同一代币不重复烧额度。
