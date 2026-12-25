# AgentPay — pay-per-call AI agent services on Stellar

**Stellar Hacks: Full Orbit submission.** 2026 is the year agents got wallets
(x402 / MPP agent payments went live on Stellar). AgentPay is a minimal,
working implementation of that idea: an AI-agent service that charges
**per call**, issuing an HTTP 402 invoice that the client settles in XLM on
Stellar, and only serving the result after the payment is **verified
on-chain** via Horizon.

## Who it is for

- **Agent operators** who want to sell a tool/API to other agents or humans
  without accounts, API keys, or card payments — payment *is* the auth.
- **Agent developers** who need a reference for the 402 → pay → verify →
  serve loop on Stellar, including replay protection.

## How it works

1. Client calls `GET /service?input=...` unpaid → server replies **HTTP 402**
   with an invoice `{ id, payTo, amount }`.
2. Client pays `amount` XLM to `payTo` with **memo = invoice id**
   (one Stellar payment operation, ~5s finality, fraction-of-a-cent fee).
3. Client retries with headers `x-invoice-id` + `x-payment-tx`.
4. Server fetches the transaction from Horizon and checks: successful,
   memo matches the invoice, native payment to `payTo`, amount ≥ price.
5. Each invoice can be redeemed **exactly once** — replays get HTTP 409.

## How to run

Requires Node.js 18+. No secrets or env vars needed for the demo
(it creates and friendbot-funds fresh **testnet** wallets):

```bash
npm install
npm run demo
```

Expected output: 402 invoice → real testnet payment tx hash → HTTP 200 with
the service result and verified payment details → replay rejected with 409.

To run the server standalone:

```bash
AGENT_PUBLIC_KEY=G... PRICE_XLM=0.5 npm start   # listens on :4021
curl localhost:4021/health
curl "localhost:4021/service?input=hello"        # -> 402 + invoice
```

Env vars: `AGENT_PUBLIC_KEY` (receiving wallet; random if unset),
`PRICE_XLM` (default `0.5`), `PORT` (default `4021`),
`HORIZON_URL` (default testnet Horizon).

## Proof it runs on Stellar (testnet)

Demo run on 2026-12-25, payment transaction:
`c378fe3b004523994cecf52b462a78c93d116eca3151384ebbb6b0a632f613aa`
(ledger 6427210, 0.5 XLM, memo `ap-4079a80642e8`)
https://stellar.expert/explorer/testnet/tx/c378fe3b004523994cecf52b462a78c93d116eca3151384ebbb6b0a632f613aa

## Code map

- `server.mjs` — HTTP 402 invoice server + one-time redemption
- `lib.mjs` — invoice ids, Horizon payment verification, client payment helper
- `demo.mjs` — full end-to-end testnet demo (agent + client wallets)

## Honest scope / what's next

Working today: invoice issuance, on-chain settlement + verification,
replay protection, per-call pricing. Not yet: mainnet deployment,
stablecoin (USDC) pricing, invoice persistence across restarts (in-memory
map), refunds, and x402/MPP wire-format compatibility — the natural next
steps. The demo service itself (text stats) is a placeholder for any real
agent tool.

## Why Stellar

~5s finality and fraction-of-a-cent fees make per-call micropayments viable; text memos carry the invoice id natively; Horizon gives a simple verification API; USDC on Stellar is the natural pricing asset next.

## Security notes

The server never holds client keys; payment is verified from Horizon (not trusted from the client); each invoice is single-use (replay → 409); underpayment and wrong-memo/wrong-destination payments are rejected. Invoices are in-memory in this MVP — use persistent storage + expiry in production.
