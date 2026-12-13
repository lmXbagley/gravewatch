# 🪦 GraveWatch — the Solana revival index

**Which dead Solana tokens come back from the grave — and which stay buried.**

GraveWatch answers one question traders keep asking: when a Solana token is down 95%+ from its all-time high, is it a bargain or a grave? It scans the Solana ecosystem, classifies every token into grave / resting / reviving, computes live graveyard statistics, and pairs each price signal with **on-chain holder concentration** read live from Solana RPC — because a "revival" controlled by 3 wallets is a different animal from one with a distributed float.

Built for the CoinGecko × Superteam **Long Tail** hackathon (Analytics, Data & Media track).

![GraveWatch — the Graveyard view](screenshots/graveyard.png)

## Run it

No build, no backend, no API keys:

```sh
# any static server works
python3 -m http.server 8000
# open http://localhost:8000
```

Or just open `index.html` in a browser. Deployed copy: *(GitHub Pages URL — see below)*.

## How the CoinGecko API is used

CoinGecko data **is the product** — every number on the page is sourced from it:

| Data | Endpoint |
|---|---|
| Token universe + ATH drawdowns + 7d/30d changes | `/coins/markets?category=solana-ecosystem&price_change_percentage=7d,30d` (3 pages, 300 tokens) |
| 90-day price history for the detail sparkline | `/coins/{id}/market_chart` |
| Solana mint address per token (to query the chain) | `/coins/{id}` (`platforms.solana`) |

- Responses are cached in `localStorage` for 12h so the free tier (~30 calls/min) is never hammered; the app makes **3 calls** on load.
- Attribution is shown in the header, the footer, and the detail dialog.

## How Solana is used

Real on-chain reads straight from the browser via Solana mainnet JSON-RPC — no wallet, no keys:

- `getTokenLargestAccounts` — top-10 holders for the token's mint
- `getTokenSupply` — total supply, to compute holder concentration

The detail dialog shows the top-10 holder share of supply as a distribution bar, with a plain-language verdict (low / moderate / high concentration) and the raw mint address. This is the "should you touch this revival" layer that pure price dashboards don't give you.

## Demo video

A 40-second walkthrough: [docs/demo.mp4](docs/demo.mp4) — or watch it at the deployed site link above.

## What's inside

- **Insight cards** — computed, not raw: what % of the ecosystem is buried, this month's revival rate, early 7d signals, biggest current resurrection.
- **Graveyard / Resurrections / All** tabs with filters (min drawdown, min market cap, exclude stables & majors) and sortable columns.
- **Detail dialog** — 90-day sparkline (SVG, hand-rolled), full drawdown stats, live on-chain holder distribution.
- **Zero dependencies** — vanilla HTML/CSS/JS, single page, deploys anywhere as-is.
- **Responsive** — works from phone to widescreen.

## Status classification

| Class | Rule |
|---|---|
| ✅ Alive | less than 80% below ATH |
| 🪦 Resting | 80–95% below ATH |
| ☠️ In the grave | 95%+ below ATH, 30d bounce < +50% |
| ⚡ Reviving | 95%+ below ATH **and** +50% or more in the last 30 days |

*Not financial advice. Prices may lag up to 12 hours (cache).*

MIT licensed.
