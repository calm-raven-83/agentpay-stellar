// Offline smoke tests (no network / no chain): invoice ids + HTTP 402 flow.
// Run: npm test
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { newInvoiceId } from './lib.mjs';

// Invoice ids must fit Stellar's 28-byte text memo and be unique.
const ids = new Set(Array.from({ length: 1000 }, () => newInvoiceId()));
assert.equal(ids.size, 1000, 'invoice ids must be unique');
for (const id of ids) {
  assert.match(id, /^ap-[0-9a-f]{12}$/);
  assert.ok(Buffer.byteLength(id) <= 28, 'memo length limit');
}

const srv = spawn('node', ['server.mjs'], {
  env: { ...process.env, PORT: '4022', PRICE_XLM: '0.5' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((r) => srv.stdout.once('data', r));
const base = 'http://localhost:4022';
try {
  const health = await (await fetch(`${base}/health`)).json();
  assert.equal(health.ok, true);
  assert.match(health.payTo, /^G[A-Z2-7]{55}$/);

  const unpaid = await fetch(`${base}/service?input=hello`);
  assert.equal(unpaid.status, 402, 'unpaid call must get HTTP 402');
  const { invoice } = await unpaid.json();
  assert.match(invoice.id, /^ap-[0-9a-f]{12}$/);
  assert.equal(invoice.payTo, health.payTo);
  assert.equal(invoice.amount, '0.5');
  assert.equal(invoice.redeemed, false);

  const unknown = await fetch(`${base}/service?input=hello`, {
    headers: { 'x-invoice-id': 'ap-000000000000', 'x-payment-tx': 'deadbeef' },
  });
  assert.equal(unknown.status, 400, 'unknown invoice must be rejected');

  console.log('all tests passed: invoice ids, /health, 402 invoice, unknown-invoice rejection');
} finally {
  srv.kill();
}
