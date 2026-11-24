import './env.js';
import Safepay from '@sfpy/node-core';
import { createHmac, timingSafeEqual } from 'node:crypto';

let client;
export function getSafepay() {
  const required = ['SAFEPAY_SECRET_KEY','SAFEPAY_MERCHANT_API_KEY','SAFEPAY_WEBHOOK_SECRET','SAFEPAY_REDIRECT_URL','SAFEPAY_CANCEL_URL'];
  if (required.some((key) => !process.env[key])) throw Object.assign(new Error('Payment service is not configured.'), { errorCode: 'PAYMENT_UNAVAILABLE' });
  const environment = process.env.SAFEPAY_ENV || 'sandbox';
  const hosts = { sandbox: 'https://sandbox.api.getsafepay.com', production: 'https://api.getsafepay.com' };
  const host = process.env.SAFEPAY_API_HOST || hosts[environment];
  if (!hosts[environment] || host !== hosts[environment]) throw Object.assign(new Error('Invalid Safepay environment/host configuration.'), { errorCode: 'PAYMENT_UNAVAILABLE' });
  for (const key of ['SAFEPAY_REDIRECT_URL','SAFEPAY_CANCEL_URL']) {
    const url = new URL(process.env[key]);
    if (url.protocol !== 'https:' && !(environment === 'sandbox' && url.hostname === 'localhost')) throw new Error('Payment landing URLs must use HTTPS.');
  }
  client ??= Safepay(process.env.SAFEPAY_SECRET_KEY, { authType: 'secret', host, timeout: 12000 });
  return client;
}

export function verifyWebhook(rawBody, signature) {
  const sdk = getSafepay();
  if (sdk.webhooks?.constructEvent) return sdk.webhooks.constructEvent(rawBody, signature, process.env.SAFEPAY_WEBHOOK_SECRET);
  // @sfpy/node-core 0.3.7 has no webhooks resource. Official documented fallback.
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[a-f\d]{128}$/i.test(signature)) throw new Error('Invalid signature');
  const expected = createHmac('sha512', process.env.SAFEPAY_WEBHOOK_SECRET).update(rawBody).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw new Error('Invalid signature');
  return JSON.parse(rawBody.toString('utf8'));
}

export function paymentHoldMinutes() {
  const value = Number(process.env.PAYMENT_HOLD_MINUTES || 5);
  if (!Number.isInteger(value) || value < 1 || value > 2147483647) throw new Error('PAYMENT_HOLD_MINUTES must be a positive integer.');
  return value;
}

export function checkoutParameters(tracker, tbt) {
  return { tracker, tbt, env: process.env.SAFEPAY_ENV || 'sandbox', source: 'mobile', redirect_url: process.env.SAFEPAY_REDIRECT_URL, cancel_url: process.env.SAFEPAY_CANCEL_URL };
}
