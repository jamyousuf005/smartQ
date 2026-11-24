import { createAdminClient } from '../supabase.js';
import { executeMonitoredRpc } from '../observability.js';
import redis from '../redisClient.js';
import { getSafepay, checkoutParameters } from '../config/safepay.js';
import { format12HourTime } from '../utils/time.js';

export const pendingPrefix = 'WEBHOOK_PENDING:';
export async function paymentRpc(name, params) {
  const { data, error } = await executeMonitoredRpc(createAdminClient(), name, params);
  if (error) {
    const known = ['DOCTOR_NOT_FOUND', 'INVALID_SCHEDULE'].find((code) => error.message?.includes(code));
    throw Object.assign(new Error('Payment database operation failed.'), { errorCode: known || 'PAYMENT_DATABASE_ERROR', dbCode: error.code });
  }
  return data;
}

let loggedContract = false;
export async function createCheckout(payment, holdId) {
  const sdk = getSafepay();
  const session = await sdk.payments.session.setup({
    merchant_api_key: process.env.SAFEPAY_MERCHANT_API_KEY,
    intent: 'CYBERSOURCE', mode: 'payment', currency: 'PKR', amount: payment.amountPkr * 100,
    metadata: { hold_id: holdId },
  });
  const tracker = session?.data?.tracker?.token;
  if (typeof tracker !== 'string' || !tracker.startsWith('track_')) throw new Error('Unexpected Safepay session response.');
  // Persist before obtaining any URL, so a checkout is never untraceable.
  const db = createAdminClient();
  const { data: stored, error } = await db.from('payments').update({ tracker, updated_at: new Date().toISOString() })
    .eq('id', payment.paymentId).eq('status', 'created').is('tracker', null).select('id').maybeSingle();
  if (error || !stored) throw new Error('Could not store payment tracker.');
  return { tracker, checkoutUrl: await resumeCheckout(tracker, session) };
}

export async function resumeCheckout(tracker, session) {
  const sdk = getSafepay();
  const passport = await sdk.client.passport.create();
  const tbt = typeof passport?.data === 'string' ? passport.data : passport?.data?.token;
  if (!tbt) throw new Error('Unexpected Safepay passport response.');
  const checkoutUrl = sdk.checkout.createCheckoutUrl(checkoutParameters(tracker, tbt));
  if (!loggedContract && session && (process.env.SAFEPAY_ENV || 'sandbox') === 'sandbox') {
    // Response structure only: tracker.client, passport, URL queries contain credentials.
    console.info('Safepay sandbox SDK contract', { sessionDataKeys: Object.keys(session.data ?? {}), trackerKeys: Object.keys(session.data?.tracker ?? {}), trackerPath: 'data.tracker.token', passportPath: typeof passport.data === 'string' ? 'data' : 'data.token', checkout: { type: typeof checkoutUrl, origin: new URL(checkoutUrl).origin, path: new URL(checkoutUrl).pathname } });
    loggedContract = true;
  }
  return checkoutUrl;
}

export async function emitPaymentResult(io, result) {
  const p = result?.payment;
  if (!p || result.duplicate) return;
  const token = result.token;
  const event = { clinicId: p.clinic_id, doctorId: p.doctor_id, appointmentDate: token?.appointment_date, actionExecuted: token ? 'token-created' : 'payment-alert' };
  io.to(`clinic:${p.clinic_id}`).emit('queue:updated', event);
  if (token) {
    const payload = { ...event, tokenNumber: token.token_number, status: token.status, estimatedTime: format12HourTime(token.estimated_time) };
    io.to(`doctor:${p.doctor_id}`).emit('queue:updated', payload);
    for (const room of [`clinic:${p.clinic_id}`, `doctor:${p.doctor_id}`, `token:${token.id}`]) {
      io.to(room).emit('token:created', payload);
      io.to(room).emit('ETA_UPDATED', event);
    }
    io.to(`patient:${p.patient_id}`).emit('notification', { type: 'booking_confirmed', message: 'Booking confirmed', tokenNumber: token.token_number, tokenId: token.id, appointmentId: p.appointment_id, date: token.appointment_date, estimatedAt: token.estimated_time });
  }
  if (redis?.status === 'ready') {
    const date = token?.appointment_date;
    if (date) await redis.del(`tokens:doctor:${p.doctor_id}:${date}`, `tokens:clinic:${p.clinic_id}:${date}`, `tokens:clinic:${p.clinic_id}:doctor:${p.doctor_id}:${date}`, `stats:clinic:${p.clinic_id}:${date}`).catch(() => {});
  }
}

// Only called for a signature-verified webhook, or its durable pending DB marker.
export async function processPaymentWebhook(tracker, type, io) {
  const db = createAdminClient();
  const { data: payment, error } = await db.from('payments').select('*').eq('tracker', tracker).maybeSingle();
  if (error) throw new Error('Could not retrieve payment.');
  if (!payment || payment.status === 'paid' || payment.status === 'needs_attention' || payment.resolution) return;
  if (!payment.failure_reason?.startsWith(pendingPrefix)) return;
  const report = await getSafepay().reporter.payments.fetch(tracker);
  // Reporter fetch returns data.token/state; session setup uses data.tracker.
  const fetched = report?.data?.tracker ?? report?.data;
  if (report?.ok === false || !fetched || fetched.token !== tracker) throw new Error('Unexpected Safepay reporter response.');
  if (fetched.state === 'TRACKER_ENDED') {
    const money = fetched.purchase_totals?.quote_amount;
    const problem = money?.currency !== 'PKR' || Number(money?.amount) / 100 !== payment.amount_pkr ? 'PAYMENT_AMOUNT_MISMATCH' : null;
    const result = await paymentRpc('payment_confirm', { p_tracker: tracker, p_problem: problem });
    await emitPaymentResult(io, result);
  } else if (type === 'payment.failed') {
    await paymentRpc('payment_fail', { p_tracker: tracker, p_reason: 'Safepay reported a failed payment attempt.' });
  }
}

let jobStarted = false;
export function startPaymentJobs(io) {
  if (jobStarted) return;
  jobStarted = true;
  let cleaning = false;
  const cleanup = async () => {
    if (cleaning) return;
    cleaning = true;
    try {
      await paymentRpc('payment_expire_holds', {});
    } catch { console.error('Payment cleanup failed; check migration and database availability.'); }
    finally { cleaning = false; }
  };
  let retrying = false;
  const retry = async () => {
    if (retrying) return;
    retrying = true;
    try {
      const { data, error } = await createAdminClient().from('payments').select('tracker,failure_reason')
        .like('failure_reason', `${pendingPrefix}%`).in('status', ['created','expired','failed']).order('updated_at').limit(100);
      if (error) throw new Error('Could not read pending payment webhooks.');
      for (const p of data || []) {
        try { await processPaymentWebhook(p.tracker, p.failure_reason.slice(pendingPrefix.length), io); }
        catch { console.error('Pending verified payment retry failed; will retry', { tracker: p.tracker }); }
        await createAdminClient().from('payments').update({ updated_at: new Date().toISOString() })
          .eq('tracker', p.tracker).like('failure_reason', `${pendingPrefix}%`);
      }
    } catch { console.error('Payment retry job failed; check migration and database availability.'); }
    finally { retrying = false; }
  };
  // A slow provider backlog must never delay the minute-based expiry sweep.
  const run = () => { void cleanup(); void retry(); };
  run();
  const timer = setInterval(run, 60000);
  timer.unref();
}
