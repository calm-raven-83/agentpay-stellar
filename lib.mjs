// AgentPay core: invoice creation + on-chain payment verification on Stellar.
import * as StellarSdk from '@stellar/stellar-sdk';
import { randomBytes } from 'node:crypto';

export const HORIZON = process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org';
export const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;
export const server = new StellarSdk.Horizon.Server(HORIZON);

export function newInvoiceId() {
  // Stellar text memo limit is 28 bytes; keep ids short.
  return 'ap-' + randomBytes(6).toString('hex');
}

// Verify a payment transaction settles `invoice`: right destination,
// right amount (or more), native XLM, memo matches the invoice id.
export async function verifyPayment(txHash, invoice) {
  const tx = await server.transactions().transaction(txHash).call();
  if (!tx.successful) return { ok: false, reason: 'transaction failed on-chain' };
  if ((tx.memo || '') !== invoice.id) return { ok: false, reason: 'memo does not match invoice id' };
  const ops = await server.operations().forTransaction(txHash).call();
  const pay = ops.records.find(
    (op) => op.type === 'payment' && op.to === invoice.payTo && op.asset_type === 'native'
  );
  if (!pay) return { ok: false, reason: 'no native payment to invoice address' };
  if (parseFloat(pay.amount) < parseFloat(invoice.amount)) {
    return { ok: false, reason: `underpaid: got ${pay.amount}, need ${invoice.amount}` };
  }
  return { ok: true, payer: pay.from, amount: pay.amount, ledger: tx.ledger_attr };
}

// Client side: pay an invoice from a funded keypair, return tx hash.
export async function payInvoice(keypair, invoice) {
  const account = await server.loadAccount(keypair.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.payment({
        destination: invoice.payTo,
        asset: StellarSdk.Asset.native(),
        amount: invoice.amount,
      })
    )
    .addMemo(StellarSdk.Memo.text(invoice.id))
    .setTimeout(120)
    .build();
  tx.sign(keypair);
  const body = new URLSearchParams({ tx: tx.toXDR() });
  const r = await fetch(`${HORIZON}/transactions`, { method: 'POST', body });
  const res = await r.json();
  if (!r.ok) throw new Error(`submit failed ${r.status}: ${JSON.stringify(res.extras || res)}`);
  return res.hash;
}

export async function fundTestnetAccount(publicKey) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${publicKey}`);
  if (!r.ok) throw new Error(`friendbot failed: ${r.status}`);
  return r.json();
}
