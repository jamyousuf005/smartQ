import express from 'express';
import { z } from 'zod';
import { createAdminClient, requireAuth, requireAdmin } from '../supabase.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { getSafepay, verifyWebhook, paymentHoldMinutes } from '../config/safepay.js';
import { createCheckout, resumeCheckout, paymentRpc, pendingPrefix, processPaymentWebhook, emitPaymentResult } from '../services/payments.js';

export const paymentsRouter = express.Router();
export const paymentLandings = express.Router();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value;
});
const holdSchema = z.object({ doctorId: z.string().uuid(), date: dateSchema, slotTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/) });
const uuid = z.string().uuid();
const statuses = { DOCTOR_NOT_FOUND:404, PAYMENT_NOT_FOUND:404, FORBIDDEN:403, PAYMENT_NOT_REQUIRED:409, HOLD_EXISTS:409, QUEUE_FULL:409, SLOT_TAKEN:409, SLOT_UNAVAILABLE:409, INVALID_SLOT:400, INVALID_FEE:400, INVALID_SCHEDULE:400, PATIENT_DOCTOR_LIMIT_REACHED:409, PATIENT_TOTAL_LIMIT_REACHED:409, QUEUE_UNAVAILABLE:409, PAYMENT_NOT_ACTIONABLE:409, PAYMENT_AMOUNT_MISMATCH:409, PAYMENT_UNAVAILABLE:503 };
const sendError = (res, code, data) => res.status(statuses[code] || 500).json({ success:false, error: code === 'QUEUE_UNAVAILABLE' ? 'This queue cannot accept the patient. The case remains unresolved; arrange a manual refund.' : code.replaceAll('_',' ').toLowerCase(), errorCode:code, ...(data ? {data} : {}) });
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

export const listDoctorSlots = route(async (req,res) => {
  const doctorId=req.params.doctorId || req.params.id;
  if (!uuid.safeParse(doctorId).success || !dateSchema.safeParse(req.query.date).success) return res.status(400).json({success:false,error:'Provide doctorId and date (YYYY-MM-DD).',errorCode:'VALIDATION_ERROR'});
  const {data:doctor,error}=await createAdminClient().from('doctors').select('consultation_fee,clinics(online_payment_required)').eq('id',doctorId).maybeSingle();
  if (error) throw new Error('Could not load doctor.');
  if (!doctor) return sendError(res,'DOCTOR_NOT_FOUND');
  const slots=await paymentRpc('payment_slots',{p_doctor:doctorId,p_date:req.query.date});
  res.set('Cache-Control','no-store').json({success:true,data:{doctorId,date:req.query.date,amountPkr:doctor.consultation_fee,onlinePaymentRequired:doctor.clinics?.online_payment_required ?? false,slots:slots.map(s=>({slotTime:s.slot_time,startsAt:s.slot_at,status:s.status}))}});
});

paymentsRouter.post('/hold',requireAuth,requirePatient,holdLimiter,route(async(req,res)=>{
  const parsed=holdSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({success:false,error:'Provide doctorId, date and slotTime (HH:MM or HH:MM:00).',errorCode:'VALIDATION_ERROR'});
  const {doctorId,date,slotTime}=parsed.data;
  const {data:doctor,error:doctorError}=await createAdminClient().from('doctors').select('clinics(online_payment_required)').eq('id',doctorId).maybeSingle();
  if (doctorError) throw new Error('Could not load doctor.');
  if (!doctor) return sendError(res,'DOCTOR_NOT_FOUND');
  if (!doctor.clinics?.online_payment_required) return sendError(res,'PAYMENT_NOT_REQUIRED');
  getSafepay(); // Fail before reserving capacity if provider settings are incomplete.
  const result=await paymentRpc('payment_create_hold',{p_patient:req.user.id,p_doctor:doctorId,p_date:date,p_slot:slotTime.length===5?`${slotTime}:00`:slotTime,p_minutes:paymentHoldMinutes()});
  if (result.errorCode) {
    if (result.errorCode==='HOLD_EXISTS' && result.tracker) {
      try { result.checkoutUrl=await resumeCheckout(result.tracker); } catch { /* Existing hold stays resumable. */ }
    }
    return sendError(res,result.errorCode,result);
  }
  try {
    const checkout=await createCheckout(result,result.holdId);
    return res.status(201).json({success:true,data:{holdId:result.holdId,tracker:checkout.tracker,checkoutUrl:checkout.checkoutUrl,expiresAt:result.expiresAt,amountPkr:result.amountPkr,date:result.date,slotTime:result.slotTime}});
  } catch {
    // No stored tracker means checkout was never returned: release this hold.
    // If a tracker exists, leave it resumable and never create another session.
    try { await paymentRpc('payment_abandon_checkout',{p_payment:result.paymentId}); }
    catch { console.error('Checkout recovery deferred to hold expiry',{paymentId:result.paymentId}); }
    return res.status(502).json({success:false,error:'Checkout could not be prepared. Retry this request; an existing checkout will be resumed if available.',errorCode:'CHECKOUT_FAILED',data:{holdId:result.holdId,expiresAt:result.expiresAt}});
  }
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
    .select('*,patient:profiles!payments_patient_id_fkey(name,phone),doctor:doctors!payments_doctor_id_fkey(name),hold:slot_holds(appointment_date,slot_time)')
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
  res.json({success:true,data:{status:result.payment.status,tokenId:result.payment.token_id,appointmentId:result.payment.appointment_id,tokenNumber:result.token?.token_number,resolution:result.payment.resolution}});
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
  const {data:p,error}=await createAdminClient().from('payments').select('status,resolution,resolved_at,amount_pkr,appointment_id,token_id,hold:slot_holds(appointment_date,slot_time,status,expires_at),token:tokens(token_number)')
    .eq('tracker',req.params.tracker).eq('patient_id',req.user.id).maybeSingle();
  if (error) throw new Error('Could not retrieve payment.');
  if (!p) return sendError(res,'PAYMENT_NOT_FOUND');
  const status=p.status==='created' && (p.hold?.status==='expired' || Date.parse(p.hold?.expires_at)<=Date.now())?'expired':p.status;
  res.set('Cache-Control','no-store').json({success:true,data:{status,tokenNumber:p.token?.token_number ?? null,tokenId:p.token_id,appointmentId:p.appointment_id,date:p.hold?.appointment_date,slotTime:p.hold?.slot_time,amountPkr:p.amount_pkr,resolution:p.resolution,resolvedAt:p.resolved_at}});
}));

for (const path of ['/redirect','/cancel']) paymentLandings.get(path,(_req,res)=>res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ClinicQ payment</title><main><h1>Return to ClinicQ</h1><p>You can close this page and check your booking status in the app. This page does not confirm payment.</p></main></html>'));
