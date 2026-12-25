// End-to-end demo on Stellar testnet:
// 1) start AgentPay server with a fresh agent wallet (friendbot-funded)
// 2) client calls /service unpaid -> gets 402 invoice
// 3) client pays the invoice on-chain (real testnet tx)
// 4) client retries with tx hash -> server verifies on Horizon -> result
// 5) replaying the same invoice is rejected
import { spawn } from 'node:child_process';
import * as StellarSdk from '@stellar/stellar-sdk';
import { payInvoice, fundTestnetAccount } from './lib.mjs';

const agent = StellarSdk.Keypair.random();
const client = StellarSdk.Keypair.random();
console.log('agent wallet :', agent.publicKey());
console.log('client wallet:', client.publicKey());
await fundTestnetAccount(agent.publicKey());
await fundTestnetAccount(client.publicKey());
console.log('both funded via friendbot (testnet)');

const srv = spawn('node', ['server.mjs'], {
  env: { ...process.env, PORT: '4021', AGENT_PUBLIC_KEY: agent.publicKey(), PRICE_XLM: '0.5' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((r) => srv.stdout.once('data', r));
const base = 'http://localhost:4021';

try {
  const unpaid = await fetch(`${base}/service?input=hello stellar agents`);
  const { invoice } = await unpaid.json();
  console.log(`\n1) unpaid call -> HTTP ${unpaid.status}, invoice`, invoice);

  const txHash = await payInvoice(client, invoice);
  console.log(`\n2) client paid on-chain, tx: ${txHash}`);
  console.log(`   explorer: https://stellar.expert/explorer/testnet/tx/${txHash}`);

  const paid = await fetch(`${base}/service?input=hello stellar agents`, {
    headers: { 'x-invoice-id': invoice.id, 'x-payment-tx': txHash },
  });
  console.log(`\n3) paid call -> HTTP ${paid.status}`, await paid.json());

  const replay = await fetch(`${base}/service?input=hello stellar agents`, {
    headers: { 'x-invoice-id': invoice.id, 'x-payment-tx': txHash },
  });
  console.log(`\n4) replay same invoice -> HTTP ${replay.status}`, await replay.json());
} finally {
  srv.kill();
}
