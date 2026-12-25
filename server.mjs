// AgentPay server: sells an AI-agent service per call.
// Unpaid request -> HTTP 402 + invoice. Paid (verified on Stellar) -> result.
// Replay protection: each invoice id can be redeemed exactly once.
import http from 'node:http';
import * as StellarSdk from '@stellar/stellar-sdk';
import { newInvoiceId, verifyPayment } from './lib.mjs';

const PRICE_XLM = process.env.PRICE_XLM || '0.5';
const payTo = process.env.AGENT_PUBLIC_KEY || StellarSdk.Keypair.random().publicKey();
const invoices = new Map(); // id -> {id, payTo, amount, redeemed}

function serviceResult(input) {
  // The paid service: a tiny deterministic "agent" task (word stats + hash).
  const words = String(input || '').trim().split(/\s+/).filter(Boolean);
  let h = 0;
  for (const c of String(input || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { words: words.length, chars: String(input || '').length, fingerprint: h.toString(16) };
}

const app = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const json = (code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj, null, 2));
  };
  if (url.pathname === '/health') return json(200, { ok: true, payTo, price: PRICE_XLM + ' XLM' });
  if (url.pathname !== '/service') return json(404, { error: 'not found' });

  const invoiceId = req.headers['x-invoice-id'];
  const txHash = req.headers['x-payment-tx'];
  if (!invoiceId || !txHash) {
    const invoice = { id: newInvoiceId(), payTo, amount: PRICE_XLM, redeemed: false };
    invoices.set(invoice.id, invoice);
    return json(402, {
      error: 'payment required',
      invoice,
      how: 'Pay amount XLM to payTo with memo = invoice.id, then retry with headers x-invoice-id and x-payment-tx.',
    });
  }
  const invoice = invoices.get(invoiceId);
  if (!invoice) return json(400, { error: 'unknown invoice' });
  if (invoice.redeemed) return json(409, { error: 'invoice already redeemed (replay blocked)' });
  try {
    const check = await verifyPayment(txHash, invoice);
    if (!check.ok) return json(402, { error: 'payment not verified', reason: check.reason });
    invoice.redeemed = true;
    return json(200, {
      result: serviceResult(url.searchParams.get('input')),
      payment: { tx: txHash, payer: check.payer, amount: check.amount + ' XLM', ledger: check.ledger },
    });
  } catch (e) {
    return json(502, { error: 'verification failed', reason: String(e.message || e) });
  }
});

const port = process.env.PORT || 4021;
app.listen(port, () => console.log(`AgentPay listening on :${port}  payTo=${payTo} price=${PRICE_XLM} XLM/call`));
