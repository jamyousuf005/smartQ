import express from 'express';
import { z } from 'zod';
import { createAdminClient, requireAuth, requireAdmin } from '../supabase.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { getSafepay, verifyWebhook, paymentHoldMinutes } from '../config/safepay.js';
import { createCheckout, resumeCheckout, paymentRpc, pendingPrefix, processPaymentWebhook, emitPaymentResult } from '../services/payments.js';
import { paymentDateSchema as dateSchema, paymentHoldSchema as holdSchema } from '../schemas.js';
import { getActiveShiftDate, getLocalDate } from '../utils/time.js';

export const paymentsRouter = express.Router();
export const paymentLandings = express.Router();
const uuid = z.string().uuid();
const statuses = { DOCTOR_NOT_FOUND:404, PAYMENT_NOT_FOUND:404, FORBIDDEN:403, PAYMENT_NOT_REQUIRED:409, HOLD_EXISTS:409, QUEUE_FULL:409, SHIFT_LIMIT_REACHED:409, SHIFT_ENDED:409, DATE_OUT_OF_RANGE:400, DOCTOR_ON_BREAK:409, DOCTOR_NOT_WORKING_ON_DAY:409, CLINIC_CLOSED:409, DOCTOR_ON_LEAVE:409, QUEUE_PAUSED:409, QUEUE_CLOSED:409, INVALID_FEE:400, INVALID_SCHEDULE:400, PATIENT_DOCTOR_LIMIT_REACHED:409, PATIENT_TOTAL_LIMIT_REACHED:409, QUEUE_UNAVAILABLE:409, PAYMENT_NOT_ACTIONABLE:409, PAYMENT_AMOUNT_MISMATCH:409, PAYMENT_UNAVAILABLE:503 };
const messages = {
  SHIFT_LIMIT_REACHED:'No booking capacity remains for this shift. Please try the next available day.',
  SHIFT_ENDED:'This shift has ended. Please choose the next available day.',
  QUEUE_FULL:'The daily token capacity is full. Please choose another day.',
  QUEUE_UNAVAILABLE:'This queue cannot accept the patient. The case remains unresolved; arrange a manual refund.',
};
const sendError = (res, code, data) => res.status(statuses[code] || 500).json({ success:false, error:messages[code] || code.replaceAll('_',' ').toLowerCase(), errorCode:code, ...(data ? {data} : {}) });
const queueDateFor = (doctor,date) => date===getLocalDate()?getActiveShiftDate(doctor.start_time,doctor.end_time,doctor.working_days):date;
const route = (handler) => async (req,res) => {
  try { await handler(req,res); }
  catch (err) {
    console.error('Payment endpoint failed', { requestId:req.requestId, code:err.errorCode || 'PAYMENT_ERROR' });
    if (!res.headersSent) sendError(res,err.errorCode || 'PAYMENT_ERROR');
  }
};
export const requirePatient = async (req,res,next) => {
  try {
    const {data,error} = await createAdminClient().from('profiles').select('id,role').eq('id',req.user.id).single();
    if (error || data?.role !== 'patient') return sendError(res,'FORBIDDEN');
    req.profile=data;
    next();
  } catch { sendError(res,'FORBIDDEN'); }
};
const holdLimiter = createRateLimiter({ windowMs:60000,max:6,errorCode:'RATE_LIMIT_EXCEEDED',message:'Too many checkout attempts. Try again in a minute.',keyGenerator:(req)=>`payment-hold:${req.user.id}` });
const checkoutResumeLimiter = createRateLimiter({ windowMs:60000,max:6,errorCode:'RATE_LIMIT_EXCEEDED',message:'Too many checkout resume attempts. Wait briefly and try again.',keyGenerator:(req)=>`payment-checkout-resume:${req.user.id}` });
const checkoutRetryDelayMs = 20000;

async function loadPatientHoldPayment(holdId, patientId) {
  const {data,error}=await createAdminClient().from('payments')
    .select('id,tracker,status,amount_pkr,created_at,updated_at,hold:slot_holds(id,status,expires_at,appointment_date,slot_time,reserved_minutes,estimated_at)')
    .eq('hold_id',holdId).eq('patient_id',patientId).maybeSingle();
  if (error) throw new Error('Could not retrieve checkout state.');
  return data;
}

function holdResponseData(payment, overrides={}) {
  const hold=payment.hold || {};
  return {
    holdId:overrides.holdId || hold.id,
    tracker:overrides.tracker ?? payment.tracker ?? null,
    checkoutUrl:overrides.checkoutUrl ?? null,
    checkoutStatus:overrides.checkoutStatus || 'preparing',
    canResume:true,
    expiresAt:overrides.expiresAt || hold.expires_at,
    amountPkr:overrides.amountPkr ?? payment.amount_pkr,
    date:overrides.date || hold.appointment_date,
    slotTime:overrides.slotTime || hold.slot_time,
    reservedMinutes:overrides.reservedMinutes ?? hold.reserved_minutes,
    estimatedAt:overrides.estimatedAt || hold.estimated_at,
    ...(overrides.estimatedWaitMinutes !== undefined ? {estimatedWaitMinutes:overrides.estimatedWaitMinutes} : {}),
    retryAfterSeconds:overrides.retryAfterSeconds ?? 3,
  };
}

function sendCheckoutPreparing(res,payment,overrides={}) {
  const data=holdResponseData(payment,overrides);
  res.set('Cache-Control','no-store').set('Retry-After',String(data.retryAfterSeconds));
  return res.status(202).json({success:true,data});
}

function checkoutRetryAfter(payment) {
  const lastAttempt=Date.parse(payment.updated_at || payment.created_at || '');
  if (!Number.isFinite(lastAttempt)) return Math.ceil(checkoutRetryDelayMs/1000);
  return Math.max(1,Math.ceil((checkoutRetryDelayMs-(Date.now()-lastAttempt))/1000));
}

async function claimTrackerlessCheckout(payment, patientId) {
  const cutoff=new Date(Date.now()-checkoutRetryDelayMs).toISOString();
  const {data,error}=await createAdminClient().from('payments').update({updated_at:new Date().toISOString()})
    .eq('id',payment.id).eq('patient_id',patientId).eq('status','created').is('tracker',null)
    .lt('updated_at',cutoff).select('id').maybeSingle();
  if (error) throw new Error('Could not claim checkout retry.');
  return Boolean(data);
}

function holdIsLive(payment) {
  const hold=payment.hold || {};
  const expiresAt=hold.expires_at;
  return hold.status==='active' && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt)>Date.now();
}

async function prepareExistingHold(req,res,payment) {
  const base=holdResponseData(payment);
  if (payment.status!=='created' || !holdIsLive(payment)) {
    return sendError(res,'PAYMENT_NOT_ACTIONABLE',{...base,checkoutStatus:!holdIsLive(payment)?'expired':payment.status,canResume:false});
  }

  if (payment.tracker) {
    try {
      const checkoutUrl=await resumeCheckout(payment.tracker);
      return res.set('Cache-Control','no-store').status(200).json({success:true,data:holdResponseData(payment,{checkoutUrl,checkoutStatus:'ready',retryAfterSeconds:0})});
    } catch {
      return sendCheckoutPreparing(res,payment,{retryAfterSeconds:3});
    }
  }

  let claimed;
  try { claimed=await claimTrackerlessCheckout(payment,req.user.id); }
  catch { return sendCheckoutPreparing(res,payment,{retryAfterSeconds:checkoutRetryAfter(payment)}); }
  if (!claimed) return sendCheckoutPreparing(res,payment,{retryAfterSeconds:checkoutRetryAfter(payment)});

  try {
    const checkout=await createCheckout({paymentId:payment.id,amountPkr:payment.amount_pkr},payment.hold.id);
    return res.set('Cache-Control','no-store').status(200).json({success:true,data:holdResponseData(payment,{tracker:checkout.tracker,checkoutUrl:checkout.checkoutUrl,checkoutStatus:'ready',retryAfterSeconds:0})});
  } catch {
    let latest=payment;
    try { latest=await loadPatientHoldPayment(payment.hold.id,req.user.id) || payment; } catch { /* The client can retry by hold ID after the cooldown. */ }
    if (latest.status!=='created' || !holdIsLive(latest)) {
      return sendError(res,'PAYMENT_NOT_ACTIONABLE',{...holdResponseData(latest),checkoutStatus:!holdIsLive(latest)?'expired':latest.status,canResume:false});
    }
    return sendCheckoutPreparing(res,latest,{retryAfterSeconds:latest.tracker?3:checkoutRetryAfter(latest)});
  }
}

async function prepareNewHold(req,res,result) {
  try {
    const checkout=await createCheckout(result,result.holdId);
    return res.set('Cache-Control','no-store').status(201).json({success:true,data:{holdId:result.holdId,tracker:checkout.tracker,checkoutUrl:checkout.checkoutUrl,checkoutStatus:'ready',canResume:true,expiresAt:result.expiresAt,amountPkr:result.amountPkr,date:result.date,slotTime:result.slotTime,reservedMinutes:result.reservedMinutes,estimatedAt:result.estimatedAt,estimatedWaitMinutes:result.estimatedWaitMinutes}});
  } catch (err) {
    let payment;
    try { payment=await loadPatientHoldPayment(result.holdId,req.user.id); } catch { /* Keep the known reservation and let the resume endpoint read it later. */ }
    const fallback={
      holdId:result.holdId,tracker:payment?.tracker ?? null,checkoutUrl:null,checkoutStatus:'preparing',canResume:true,
      expiresAt:result.expiresAt,amountPkr:result.amountPkr,date:result.date,slotTime:result.slotTime,
      reservedMinutes:result.reservedMinutes,estimatedAt:result.estimatedAt,
      ...(result.estimatedWaitMinutes !== undefined ? {estimatedWaitMinutes:result.estimatedWaitMinutes} : {}),
      retryAfterSeconds:payment?.tracker?3:checkoutRetryAfter(payment || {created_at:new Date().toISOString()}),
    };
    console.warn('Checkout preparation deferred; hold remains resumable',{requestId:req.requestId,holdId:result.holdId,hasTracker:Boolean(fallback.tracker),error:err?.message || String(err)});
    res.set('Cache-Control','no-store').set('Retry-After',String(fallback.retryAfterSeconds));
    return res.status(202).json({success:true,data:fallback});
  }
}

export const listDoctorCapacity = route(async (req,res) => {
  const doctorId=req.params.doctorId || req.params.id;
  if (!uuid.safeParse(doctorId).success || !dateSchema.safeParse(req.query.date).success) return res.status(400).json({success:false,error:'Provide doctorId and date (YYYY-MM-DD).',errorCode:'VALIDATION_ERROR'});
  const {data:doctor,error}=await createAdminClient().from('doctors').select('start_time,end_time,working_days').eq('id',doctorId).maybeSingle();
  if (error) throw new Error('Could not load doctor.');
  if (!doctor) return sendError(res,'DOCTOR_NOT_FOUND');
  const capacity=await paymentRpc('payment_capacity',{p_doctor:doctorId,p_date:queueDateFor(doctor,req.query.date)});
  delete capacity.queueEstimatedAt;
  // Retire the fixed-time grid; retain the path and empty array for rollout.
  res.set('Cache-Control','no-store').json({success:true,data:{...capacity,slots:[],message:capacity.reason?(messages[capacity.reason] || capacity.reason.replaceAll('_',' ').toLowerCase()):null}});
});

paymentsRouter.post('/hold',requireAuth,requirePatient,holdLimiter,route(async(req,res)=>{
  const parsed=holdSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({success:false,error:'Provide doctorId and date (YYYY-MM-DD). ETA and consultation minutes are calculated by the server.',errorCode:'VALIDATION_ERROR'});
  const {doctorId,date}=parsed.data;
  const {data:doctor,error:doctorError}=await createAdminClient().from('doctors').select('start_time,end_time,working_days,clinics(online_payment_required)').eq('id',doctorId).maybeSingle();
  if (doctorError) throw new Error('Could not load doctor.');
  if (!doctor) return sendError(res,'DOCTOR_NOT_FOUND');
  if (!doctor.clinics?.online_payment_required) return sendError(res,'PAYMENT_NOT_REQUIRED');
  getSafepay(); // Fail before reserving capacity if provider settings are incomplete.
  const result=await paymentRpc('payment_create_hold',{p_patient:req.user.id,p_doctor:doctorId,p_date:queueDateFor(doctor,date),p_minutes:paymentHoldMinutes()});
  if (result.errorCode) {
    if (result.errorCode==='HOLD_EXISTS' && result.holdId) {
      const payment=await loadPatientHoldPayment(result.holdId,req.user.id);
      if (payment) return prepareExistingHold(req,res,payment);
    }
    return sendError(res,result.errorCode,result);
  }
  return prepareNewHold(req,res,result);
}));

paymentsRouter.post('/holds/:holdId/checkout',requireAuth,requirePatient,checkoutResumeLimiter,route(async(req,res)=>{
  if (!uuid.safeParse(req.params.holdId).success) return res.status(400).json({success:false,error:'Invalid hold ID.',errorCode:'VALIDATION_ERROR'});
  const payment=await loadPatientHoldPayment(req.params.holdId,req.user.id);
  if (!payment) return sendError(res,'PAYMENT_NOT_FOUND');
  return prepareExistingHold(req,res,payment);
}));

// Mounted on the app BEFORE express.json(). Only exact raw bytes are verified.
export const paymentWebhook = route(async(req,res)=>{
  let event;
  try { event=verifyWebhook(req.body,req.get('X-SFPY-SIGNATURE')); }
  catch { return res.status(400).json({success:false,error:'Invalid webhook signature.',errorCode:'INVALID_SIGNATURE'}); }
  if (!['payment.succeeded','payment.failed'].includes(event.type)) return res.sendStatus(200);
  const tracker=typeof event.data?.tracker==='string'?event.data.tracker:event.data?.tracker?.token;
  if (!tracker || typeof tracker!=='string') return res.sendStatus(200);
  // A small durable write before ACK prevents losing a verified event if the
  // process stops after replying. All provider/booking work happens after ACK.
  const db=createAdminClient();
  const {data:payment,error:readError}=await db.from('payments').select('id,status,resolution').eq('tracker',tracker).maybeSingle().abortSignal(AbortSignal.timeout(5000));
  if (readError) return res.sendStatus(503);
  if (!payment) { console.warn('Webhook for unknown Safepay tracker',{tracker}); return res.sendStatus(200); }
  if (payment.status==='paid' || payment.status==='needs_attention' || payment.resolution) return res.sendStatus(200);
  const {error}=await db.from('payments').update({failure_reason:`${pendingPrefix}${event.type}`,updated_at:new Date().toISOString()})
    .eq('id',payment.id).in('status',['created','expired','failed']).is('resolution',null).abortSignal(AbortSignal.timeout(2500));
  if (error) return res.sendStatus(503);
  res.sendStatus(200);
  void processPaymentWebhook(tracker,event.type,req.app.get('io')).catch(()=>console.error('Verified webhook processing deferred to retry job',{tracker}));
});

paymentsRouter.get('/alerts',requireAuth,requireAdmin,route(async(req,res)=>{
  if (!req.profile.clinic_id) return sendError(res,'FORBIDDEN');
  const query=createAdminClient().from('payments')
    .select('*,patient:profiles!payments_patient_id_fkey(name,phone),doctor:doctors!payments_doctor_id_fkey(name),hold:slot_holds(appointment_date,slot_time,estimated_at,reserved_minutes)')
    .eq('clinic_id',req.profile.clinic_id).eq('status','needs_attention').is('resolution',null).order('paid_at').order('id');
  const data=[];
  for (let offset=0; ;offset+=500) {
    const page=await query.range(offset,offset+499);
    if (page.error) throw new Error('Could not retrieve payment alerts.');
    data.push(...(page.data || []));
    if (!page.data || page.data.length<500) break;
  }
  res.set('Cache-Control','no-store').json({success:true,count:data.length,data});
}));

paymentsRouter.post('/:paymentId/book-token',requireAuth,requireAdmin,route(async(req,res)=>{
  if (!uuid.safeParse(req.params.paymentId).success) return res.status(400).json({success:false,error:'Invalid payment ID.',errorCode:'VALIDATION_ERROR'});
  const result=await paymentRpc('payment_rebook',{p_payment:req.params.paymentId,p_clinic:req.profile.clinic_id});
  if (result.errorCode) return sendError(res,result.errorCode);
  if (result.payment.status !== 'paid') return sendError(res,'PAYMENT_NOT_ACTIONABLE');
  await emitPaymentResult(req.app.get('io'),result);
  res.json({success:true,data:{status:result.payment.status,tokenId:result.payment.token_id,appointmentId:result.payment.appointment_id,tokenNumber:result.token?.token_number,resolution:result.payment.resolution,estimatedAt:result.token?.estimated_time,reservedMinutes:result.reservedMinutes}});
}));

paymentsRouter.post('/:paymentId/notify-manual-refund',requireAuth,requireAdmin,route(async(req,res)=>{
  if (!uuid.safeParse(req.params.paymentId).success) return res.status(400).json({success:false,error:'Invalid payment ID.',errorCode:'VALIDATION_ERROR'});
  const db=createAdminClient();
  const {data:p,error}=await db.from('payments').update({resolution:'manual_refund_notified',resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()})
    .eq('id',req.params.paymentId).eq('clinic_id',req.profile.clinic_id).eq('status','needs_attention').is('resolution',null)
    .select('*,doctor:doctors(name)').maybeSingle();
  if (error) throw new Error('Could not resolve payment.');
  if (!p) return sendError(res,'PAYMENT_NOT_ACTIONABLE');
  const io=req.app.get('io');
  io.to(`patient:${p.patient_id}`).emit('notification',{type:'manual_refund_notified',paymentId:p.id,message:`Your payment of PKR ${p.amount_pkr} for ${p.doctor?.name || 'your doctor'} could not be booked. The clinic will refund you manually. Please contact the clinic if you do not receive it.`});
  io.to(`clinic:${p.clinic_id}`).emit('queue:updated',{clinicId:p.clinic_id,doctorId:p.doctor_id,actionExecuted:'payment-resolved'});
  res.json({success:true,data:{resolution:p.resolution,resolvedAt:p.resolved_at}});
}));

paymentsRouter.get('/:tracker/status',requireAuth,requirePatient,route(async(req,res)=>{
  const {data:p,error}=await createAdminClient().from('payments').select('status,resolution,resolved_at,amount_pkr,appointment_id,token_id,hold:slot_holds(appointment_date,slot_time,estimated_at,reserved_minutes,status,expires_at),token:tokens(token_number,estimated_time)')
    .eq('tracker',req.params.tracker).eq('patient_id',req.user.id).maybeSingle();
  if (error) throw new Error('Could not retrieve payment.');
  if (!p) return sendError(res,'PAYMENT_NOT_FOUND');
  const status=p.status==='created' && (p.hold?.status==='expired' || Date.parse(p.hold?.expires_at)<=Date.now())?'expired':p.status;
  res.set('Cache-Control','no-store').json({success:true,data:{status,tokenNumber:p.token?.token_number ?? null,tokenId:p.token_id,appointmentId:p.appointment_id,date:p.hold?.appointment_date,slotTime:p.hold?.slot_time,estimatedAt:p.token?.estimated_time ?? p.hold?.estimated_at,reservedMinutes:p.hold?.reserved_minutes,amountPkr:p.amount_pkr,resolution:p.resolution,resolvedAt:p.resolved_at}});
}));

for (const path of ['/redirect','/cancel']) paymentLandings.get(path,(_req,res)=>res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ClinicQ payment</title><main><h1>Return to ClinicQ</h1><p>You can close this page and check your booking status in the app. This page does not confirm payment.</p></main></html>'));
