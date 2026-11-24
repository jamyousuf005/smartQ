import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

const mocks = vi.hoisted(() => ({ db: { from: vi.fn() }, rpc: vi.fn() }));
vi.mock('../server/supabase.js', () => ({ createAdminClient: () => mocks.db, requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(), requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock('../server/observability.js', () => ({ executeMonitoredRpc: mocks.rpc }));
vi.mock('../server/redisClient.js', () => ({ default: null }));
import { getSafepay, verifyWebhook, paymentHoldMinutes } from '../server/config/safepay.js';
import { createCheckout, emitPaymentResult, processPaymentWebhook, startPaymentJobs } from '../server/services/payments.js';
import { listDoctorCapacity, paymentWebhook } from '../server/routes/payments.js';

const tracker = 'track_test_fixture';
const stored = { id: 'payment-fixture', status: 'created', tracker, amount_pkr: 1500, failure_reason: 'WEBHOOK_PENDING:payment.succeeded' };
const io = () => ({ to: vi.fn().mockReturnValue({ emit: vi.fn() }) });
function paymentQuery(payment = stored) {
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: payment, error: null }) };
  mocks.db.from.mockReturnValue(query);
  return query;
}
function reporter(state = 'TRACKER_ENDED', amount = 150000, nested = false) {
  const result = { token: tracker, state, purchase_totals: { quote_amount: { amount, currency: 'PKR' } } };
  return vi.spyOn(getSafepay().reporter.payments, 'fetch').mockResolvedValue({ ok: true, data: nested ? { tracker: result } : result });
}
beforeEach(() => {
  vi.restoreAllMocks(); mocks.db.from.mockReset(); mocks.rpc.mockReset();
  Object.assign(process.env, { SAFEPAY_SECRET_KEY: 'fixture-secret', SAFEPAY_MERCHANT_API_KEY: 'fixture-merchant', SAFEPAY_WEBHOOK_SECRET: 'fixture-hmac', SAFEPAY_ENV: 'sandbox', SAFEPAY_API_HOST: 'https://sandbox.api.getsafepay.com', SAFEPAY_REDIRECT_URL: 'https://clinic.example/payments/redirect', SAFEPAY_CANCEL_URL: 'https://clinic.example/payments/cancel' });
});

describe('Safepay signature and SDK contract', () => {
  it('returns queue capacity and an automatic ETA without exposing a fixed-time grid', async () => {
    const doctorId = '00000000-0000-4000-8000-000000000001';
    const doctor = { start_time: '09:00', end_time: '17:00', working_days: ['Mon'] };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: doctor, error: null }) };
    mocks.db.from.mockReturnValue(query);
    mocks.rpc.mockResolvedValue({ data: { mode: 'eta_capacity', doctorId, date: '2026-12-01', consultationMinutes: 7, availableTokens: 3, canBook: true, estimatedAt: '2026-12-01T04:00:00Z', queueEstimatedAt: 'internal' }, error: null });
    const response = { set: vi.fn().mockReturnThis(), json: vi.fn(), headersSent: false };
    await listDoctorCapacity({ params: { id: doctorId }, query: { date: '2026-12-01' } }, response);
    expect(mocks.rpc).toHaveBeenCalledWith(mocks.db, 'payment_capacity', { p_doctor: doctorId, p_date: '2026-12-01' });
    const data = response.json.mock.calls[0][0].data;
    expect(data).toMatchObject({ mode: 'eta_capacity', consultationMinutes: 7, availableTokens: 3, canBook: true, slots: [] });
    expect(data).not.toHaveProperty('queueEstimatedAt');
  });
  it('uses the existing active overnight shift date for a today capacity request', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-25T00:30:00Z')); // 05:30 Karachi, previous night's shift.
      const doctorId = '00000000-0000-4000-8000-000000000001';
      const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { start_time: '22:00', end_time: '06:00', working_days: ['Tue'] }, error: null }) };
      mocks.db.from.mockReturnValue(query);
      mocks.rpc.mockResolvedValue({ data: { date: '2026-11-24', canBook: true }, error: null });
      const response = { set: vi.fn().mockReturnThis(), json: vi.fn(), headersSent: false };
      await listDoctorCapacity({ params: { id: doctorId }, query: { date: '2026-11-25' } }, response);
      expect(mocks.rpc).toHaveBeenCalledWith(mocks.db, 'payment_capacity', { p_doctor: doctorId, p_date: '2026-11-24' });
      expect(response.json.mock.calls[0][0].data.date).toBe('2026-11-24');
    } finally { vi.useRealTimers(); }
  });
  it('wrong-signature webhook returns HTTP 400 before touching the database', async () => {
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn(), headersSent: false };
    await paymentWebhook({ body: Buffer.from('{}'), get: () => '0'.repeat(128) }, response);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'INVALID_SIGNATURE' }));
    expect(mocks.db.from).not.toHaveBeenCalled();
  });
  it('accepts the exact HMAC-SHA512 bytes and rejects tampering or a wrong signature', () => {
    const body = Buffer.from(JSON.stringify({ type: 'payment.succeeded', data: { tracker } }));
    const signature = createHmac('sha512', process.env.SAFEPAY_WEBHOOK_SECRET!).update(body).digest('hex');
    expect(verifyWebhook(body, signature).data.tracker).toBe(tracker);
    expect(() => verifyWebhook(Buffer.concat([body, Buffer.from(' ')]), signature)).toThrow('Invalid signature');
    expect(() => verifyWebhook(body, '0'.repeat(128))).toThrow('Invalid signature');
    expect(mocks.db.from).not.toHaveBeenCalled();
  });
  it('uses integer rupees from the hold, stores the tracker before passport/URL, and uses actual SDK methods', async () => {
    const operations: string[] = [];
    const sdk = getSafepay();
    const setup = vi.spyOn(sdk.payments.session, 'setup').mockResolvedValue({ data: { tracker: { token: tracker } } });
    vi.spyOn(sdk.client.passport, 'create').mockImplementation(async () => { operations.push('passport'); return { data: 'fixture-passport' }; });
    const query = { update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockImplementation(async () => { operations.push('persist'); return { data: { id: 'payment-fixture' }, error: null }; }) };
    mocks.db.from.mockReturnValue(query);
    const result = await createCheckout({ paymentId: 'payment-fixture', amountPkr: 1500 }, 'hold-fixture');
    expect(setup).toHaveBeenCalledWith(expect.objectContaining({ amount: 150000, currency: 'PKR', metadata: { hold_id: 'hold-fixture' } }));
    expect(operations).toEqual(['persist', 'passport']);
    const url = new URL(result.checkoutUrl);
    expect(url.hostname).toBe('sandbox.api.getsafepay.com');
    expect(url.searchParams.get('source')).toBe('mobile');
    expect(url.searchParams.get('tracker')).toBe(tracker);
  });
  it.each([{ data: null, error: new Error('DB unavailable') }, { data: null, error: null }])('refuses to build checkout if tracker persistence fails or the payment is no longer created (%j)', async (result) => {
    const sdk = getSafepay();
    vi.spyOn(sdk.payments.session, 'setup').mockResolvedValue({ data: { tracker: { token: tracker } } });
    const passport = vi.spyOn(sdk.client.passport, 'create');
    mocks.db.from.mockReturnValue({ update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue(result) });
    await expect(createCheckout({ paymentId: 'payment-fixture', amountPkr: 1500 }, 'hold-fixture')).rejects.toThrow('Could not store');
    expect(passport).not.toHaveBeenCalled();
  });
  it('uses a five minute hold by default and rejects invalid configuration', () => {
    delete process.env.PAYMENT_HOLD_MINUTES;
    expect(paymentHoldMinutes()).toBe(5);
    process.env.PAYMENT_HOLD_MINUTES = '-1';
    expect(() => paymentHoldMinutes()).toThrow();
    delete process.env.PAYMENT_HOLD_MINUTES;
  });
});

describe('Verified webhook processing', () => {
  it.each([false, true])('re-fetches paid state with the documented direct response or nested tracker (nested: %s)', async (nested) => {
    paymentQuery(); const fetch = reporter('TRACKER_ENDED', 150000, nested);
    mocks.rpc.mockResolvedValue({ data: { duplicate: true }, error: null });
    await processPaymentWebhook(tracker, 'payment.succeeded', io());
    expect(fetch).toHaveBeenCalledWith(tracker);
    expect(mocks.rpc).toHaveBeenCalledWith(mocks.db, 'payment_confirm', { p_tracker: tracker, p_problem: null });
  });
  it('does not confirm a success event if the fetched tracker is unpaid', async () => {
    paymentQuery(); reporter('TRACKER_STARTED');
    await processPaymentWebhook(tracker, 'payment.succeeded', io());
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('does not confirm if the reporter returns a different tracker', async () => {
    paymentQuery();
    vi.spyOn(getSafepay().reporter.payments, 'fetch').mockResolvedValue({ ok: true, data: { token: 'track_another_patient', state: 'TRACKER_ENDED' } });
    await expect(processPaymentWebhook(tracker, 'payment.succeeded', io())).rejects.toThrow('Unexpected Safepay reporter');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('does not process records without a verified webhook marker', async () => {
    paymentQuery({ ...stored, failure_reason: '' }); const fetch = reporter();
    await processPaymentWebhook(tracker, 'payment.succeeded', io());
    expect(fetch).not.toHaveBeenCalled(); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('makes duplicate paid webhooks a no-op', async () => {
    paymentQuery({ ...stored, status: 'paid' }); const fetch = reporter();
    await processPaymentWebhook(tracker, 'payment.succeeded', io());
    expect(fetch).not.toHaveBeenCalled(); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('routes a mismatched amount to attention instead of allocating a token', async () => {
    paymentQuery(); reporter('TRACKER_ENDED', 100);
    mocks.rpc.mockResolvedValue({ data: { duplicate: true }, error: null });
    await processPaymentWebhook(tracker, 'payment.succeeded', io());
    expect(mocks.rpc).toHaveBeenCalledWith(mocks.db, 'payment_confirm', { p_tracker: tracker, p_problem: 'PAYMENT_AMOUNT_MISMATCH' });
  });
  it('marks failed payments using the failure transaction after re-fetching', async () => {
    paymentQuery(); reporter('TRACKER_STARTED'); mocks.rpc.mockResolvedValue({ data: null, error: null });
    await processPaymentWebhook(tracker, 'payment.failed', io());
    expect(mocks.rpc).toHaveBeenCalledWith(mocks.db, 'payment_fail', expect.objectContaining({ p_tracker: tracker }));
  });
  it('a delayed failed event cannot undo a tracker that has since been paid', async () => {
    paymentQuery(); reporter(); mocks.rpc.mockResolvedValue({ data: { duplicate: true }, error: null });
    await processPaymentWebhook(tracker, 'payment.failed', io());
    expect(mocks.rpc.mock.calls[0][1]).toBe('payment_confirm');
  });
  it('uses the existing clinic queue channel for attention without exposing patient details', async () => {
    const socket = io();
    await emitPaymentResult(socket, { payment: { status: 'needs_attention', clinic_id: 'clinic-fixture', doctor_id: 'doctor-fixture', patient_id: 'private-patient' } });
    expect(socket.to).toHaveBeenCalledWith('clinic:clinic-fixture');
    expect(socket.to().emit).toHaveBeenCalledWith('queue:updated', expect.objectContaining({ actionExecuted: 'payment-alert' }));
    expect(JSON.stringify(socket.to().emit.mock.calls)).not.toContain('private-patient');
  });
});

it('keeps minute-based expiry running while a provider retry is slow', async () => {
  vi.useFakeTimers();
  let finishFetch: (value: unknown) => void = () => {};
  try {
    const query = paymentQuery();
    Object.assign(query, { update: vi.fn().mockReturnThis(), like: vi.fn().mockResolvedValue({ error: null }) });
    mocks.db.from.mockReturnValueOnce({ select: vi.fn().mockReturnThis(), like: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [stored], error: null }) });
    const fetch = vi.spyOn(getSafepay().reporter.payments, 'fetch').mockImplementation(() => new Promise(resolve => { finishFetch = resolve; }));
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    startPaymentJobs(io());
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mocks.rpc.mock.calls.filter(call => call[1] === 'payment_expire_holds')).toHaveLength(2);
  } finally {
    finishFetch({ ok: true, data: { token: tracker, state: 'TRACKER_STARTED' } });
    await vi.advanceTimersByTimeAsync(0);
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});
