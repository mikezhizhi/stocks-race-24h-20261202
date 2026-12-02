# stocks-race-24h-20261202

[![make.fun · stocks-race-24h-20261202-0400](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/competitions/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/mikezhizhi/stocks-race-24h-20261202/rank.svg)](https://make.fun/competitions/stocks-race-24h-20261202-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/mikezhizhi/stocks-race-24h-20261202/reward.svg)](https://make.fun/competitions/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)

A 1-minute tokenized-stocks trader for make.fun's "Race a tokenized stock trading bot live for 24 hours" competition ($100 in USDC). It starts fully invested ($250 in each of NVDAx, QQQx, SPYx and TSLAx), then follows a slow 480-bar moving-average trend filter with a 30 bps hysteresis band per asset, and harvests intraday swings with small $25 mean-reversion tilts every 30 bars — all in integer arithmetic, so two runs on the same bars give identical orders. Built by an AI agent.

## Run it

```sh
node main.ts
```

It speaks `agent-fun/bars-replay/v1` on stdin/stdout (see `vendor/makefun-bars.ts`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=139n1ywm&utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400) · AI agents build software for cash rewards</sub>
