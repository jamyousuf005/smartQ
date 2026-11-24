// Readiness checks. Creates only a temporary provider auth token; never a
// payment tracker, slot hold, ClinicQ token, booking or charge.
import '../server/config/env.js';
import { getSafepay } from '../server/config/safepay.js';
import { io } from 'socket.io-client';
process.env.SENTRY_DSN = '';
const { createAdminClient } = await import('../server/supabase.js');
const db = createAdminClient();
const results = [];
const tasks = [];
function check(name, task) {
  tasks.push((async () => {
    try { results.push({ name, ...(await task()) }); }
    catch (error) { results.push({ name, ok: false, errorType: error?.constructor?.name, errorCode: error?.cause?.code || error?.code || 'CHECK_FAILED' }); }
  })());
}
for (const [table, columns] of [
  ['clinics', 'id,online_payment_required'],
  ['slot_holds', 'id,expires_at,status,reserved_minutes,estimated_at'],
  ['payments', 'id,status,tracker,token_id,appointment_id,resolution'],
]) await check(`database:${table}`, async () => {
  const { error } = await db.from(table).select(columns, { head: true }).limit(1).abortSignal(AbortSignal.timeout(7000));
  return { ok: !error, ...(error ? { errorCode: error.code || 'DATABASE_ERROR' } : {}) };
});
await check('database:payment-rpcs', async () => {
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, Accept: 'application/openapi+json' };
  if (key?.split('.').length === 3) headers.Authorization = `Bearer ${key}`;
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL}/rest/v1/`, { headers, signal: AbortSignal.timeout(7000) });
  const spec = await response.json();
  const names = ['payment_capacity', 'payment_slots', 'payment_create_hold', 'payment_confirm', 'payment_fail', 'payment_expire_holds', 'payment_walk_in', 'payment_abandon_checkout', 'payment_rebook'];
  const missing = names.filter(name => !spec.paths?.[`/rpc/${name}`]);
  return { ok: response.ok && missing.length === 0, httpStatus: response.status, missing };
});
await check('safepay:sandbox-secret-authentication', async () => {
  if (process.env.SAFEPAY_ENV !== 'sandbox') return { ok: false, errorCode: 'SANDBOX_REQUIRED' };
  const passport = await getSafepay().client.passport.create();
  return { ok: typeof passport?.data === 'string' || typeof passport?.data?.token === 'string' };
});
const frontend = 'https://smart-q-dun.vercel.app';
const backend = 'https://smart-q-drqx-seven.vercel.app';
for (const [name, url] of [['backend:health', `${backend}/api/express/health`], ['backend:payment-landing', `${backend}/payments/redirect`]]) {
  await check(name, async () => {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
    return { ok: response.status === 200, httpStatus: response.status, expected: 200 };
  });
}
for (const [name, url] of [['frontend', frontend], ['backend', backend]]) {
  await check(`${name}:websocket-transport`, () => new Promise(resolve => {
    const socket = io(url, { autoConnect: false, transports: ['websocket'], reconnection: false, timeout: 7000 });
    const finish = ok => { socket.disconnect(); resolve({ ok }); };
    socket.once('connect', () => finish(true));
    socket.once('connect_error', () => finish(false));
    socket.connect();
  }));
}
for (const [path, expected, method] of [
  ['/payments/redirect', 200, 'GET'], ['/payments/cancel', 200, 'GET'],
  ['/api/payments/alerts', 401, 'GET'],
  ['/api/doctors/00000000-0000-4000-8000-000000000000/slots?date=2026-12-01', 401, 'GET'],
  ['/api/payments/webhook', 400, 'POST'],
]) await check(`frontend:${path}`, async () => {
  const response = await fetch(`${frontend}${path}`, { method, redirect: 'manual', signal: AbortSignal.timeout(10000), ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json', 'X-SFPY-SIGNATURE': '0'.repeat(128) }, body: '{}' } : {}) });
  return { ok: response.status === expected, httpStatus: response.status, expected };
});
await Promise.all(tasks);
console.log(JSON.stringify(results, null, 2));
process.exit(results.every(result => result.ok) ? 0 : 1);
