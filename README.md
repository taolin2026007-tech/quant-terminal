# 跨市场宏观 & 量化看盘终端 2.0 (Web / H5)

零外部 npm 依赖、免 API Key、零模拟行情的纯结构化跨市场量化终端。  
支持 **Windows 双击启动**、**PC 宽屏 / H5 手机自适应**，以及直接推送至 **GitHub** 后部署到 Render / Railway / Fly.io / 自建服务器。

## 核心模块与实盘数据源（全部免费公开接口直连）

| 分区 | 模块 | 上游真实数据源 |
| --- | --- | --- |
| **全景风向** | 跨市场恐慌与贪婪（含 CNN 7 维拆解 & 60 日曲线） | CNN Markets / Alternative.me |
| **全景风向** | 波动率期限结构（VIX9D / VIX / VIX3M / SKEW / BTC & ETH DVOL） | Yahoo Finance / Deribit |
| **全景风向** | 跨资产宏观黄金比值（金银比 / 铜金比 / 纳指标普比 / ETH/BTC） | Yahoo Finance / Hyperliquid |
| **全景风向** | 稳定币印钞机与市值统治力（含 Top 8 明细） | DeFiLlama |
| **全景风向** | 美联储 FOMC 利率路径 + 美债 2Y/10Y/30Y 收益率曲线 + 全球真金预测 | Polymarket / Yahoo Finance |
| **全景风向** | 美股 12 大行业 ETF 资金轮动 + 实时龙头成分股下钻 | Yahoo Finance |
| **合约大户** | 合约聚合 OI / 24h OI 变化 / 量价四象限 / 8h 资金费率 | Hyperliquid / OKX |
| **合约大户** | 实时爆仓雷达（BTC / ETH / SOL 强平样本流） | OKX |
| **合约大户** | 顶级交易员持仓比 / 账户比 / 全市场散户比 / 1H 主动买卖比 | OKX Rubik |
| **合约大户** | 华尔街机构期货持仓周报（NQ / ES / CME BTC / 6E / 10Y Note） | 美国 CFTC COT 官方接口 |
| **期权交割** | 期权最大痛点 (Max Pain) / Call 阻力墙 / Put 支撑墙 / 跨市场交割倒计时 | Deribit + 规则引擎 |
| **行情中心** | 49 个跨市场核心标的实时报价 + 交互式 K 线图（15m/1H/4H/1D/1W、MA7/MA25、十字光标） | OKX / Hyperliquid / Yahoo Finance |

## 跨模块联动跳转

- **全景风向 → 行情中心**：点击 VIX9D/VIX/VIX3M、BTC/ETH DVOL、金银比/铜金比/纳指标普比/ETH-BTC、2Y/10Y/30Y 美债、美元 DXY、美股 12 大板块 ETF 及其龙头成分股、FOMC 弹窗中的 10Y 美债/现货黄金 K 线按钮，均可直接跳转到「行情中心」加载对应实时 K 线，并支持一键返回来源页。
- **合约大户 → 行情中心**：点击 OI 矩阵中的任意币种、爆仓雷达中的任意强平标的、大户多空比右上角「看K线」、以及 CFTC 机构周报中的任意 CME/CBOT 期货合约，均可直接跳转「行情中心」。

## Windows 双击启动

1. 确保本机已安装 [Node.js 20+](https://nodejs.org/)（无需运行 `npm install`，零第三方依赖）。
2. 双击项目根目录下的 **`start-windows.bat`**。
3. 脚本会自动启动本地行情聚合服务并打开浏览器访问 `http://localhost:3000`。

## macOS / Linux 启动

```bash
chmod +x start.sh
./start.sh
```

## 部署到 GitHub & 云端托管

```bash
git init
git add .
git commit -m "feat: quant terminal 2.0 with live Market Center"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

推送到 GitHub 后，可直接在 **Render**（已内置 `render.yaml`）或 **Railway** 导入仓库，启动命令填 `node server.js` 即可全自动上线。
