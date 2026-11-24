// Isolated real PostgreSQL tests. Never point this at Supabase or a live database.
// Requires a NEW temporary PostgreSQL instance on 127.0.0.1:55437 and a database
// named clinicq_payment_test. PAYMENT_TEST_PSQL is the path to psql.exe / psql.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const exec = promisify(execFile);
const psql = process.env.PAYMENT_TEST_PSQL;
if (!psql) throw new Error('Set PAYMENT_TEST_PSQL. Use only a disposable local PostgreSQL instance on port 55437.');
const args = ['-X','-h','127.0.0.1','-p','55437','-U','postgres','-d','clinicq_payment_test','-v','ON_ERROR_STOP=1','-A','-t'];
async function sql(query) {
  const {stdout} = await exec(psql,[...args,'-c',query],{maxBuffer:4*1024*1024});
  return stdout.trim();
}
async function json(query) { return JSON.parse((await sql(query)).split(/\r?\n/).find(line=>line.startsWith('{'))); }
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const owner = id(1), clinic = id(2);
const patient = n => id(100+n), doctor = n => id(200+n);
const date = "((now() AT TIME ZONE 'Asia/Karachi')::date+1)";
const hold = (p,d,when=date) => json(`SELECT payment_create_hold('${patient(p)}','${doctor(d)}',${when},p_minutes=>5)`);
const capacity = (d,when=date) => json(`SELECT payment_capacity('${doctor(d)}',${when})`);
const tag = async (h,tracker) => sql(`UPDATE payments SET tracker='${tracker}' WHERE hold_id='${h.holdId}'`);
const confirm = tracker => json(`SELECT payment_confirm('${tracker}')`);
const count = async table => Number(await sql(`SELECT count(*) FROM ${table}`));
const results = [];
async function test(name,fn) { await fn(); results.push(name); console.log(`PASS ${name}`); }

await sql(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS 'SELECT ''service_role''::text';
CREATE PUBLICATION supabase_realtime;`);
for (const migration of ['0000_initial_schema.sql','0002_tokens_queues_ratings.sql','0004_doctor_availability.sql','0007_enforce_unique_token_number.sql','0011_clinic_leaves_table.sql','0013_capacity_limits.sql','0016_allow_active_overnight_shift_bookings.sql','0017_clinic_settings.sql','0018_safepay_payments.sql','0019_payment_recovery_guards.sql']) {
  await sql(await readFile(new URL(`../../supabase/migrations/${migration}`,import.meta.url),'utf8'));
}
await sql(`INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES('${owner}','owner@test.invalid','{"role":"admin","name":"Test Owner"}');
INSERT INTO clinics(id,owner_id,clinic_name,address,city,phone,email,specialties,online_payment_required)
VALUES('${clinic}','${owner}','Payment test clinic','Test','Test','0','clinic@test.invalid','General',true);`);
for(let p=1;p<=80;p++) await sql(`INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES('${patient(p)}','p${p}@test.invalid','{"role":"patient","name":"Test Patient ${p}"}');`);
for(let d=1;d<=22;d++) await sql(`INSERT INTO doctors(id,clinic_id,name,qualification,specialization,consultation_fee,avg_service_duration,working_days,start_time,end_time,max_tokens_per_day)
VALUES('${doctor(d)}','${clinic}','Doctor ${d}','MBBS','General',1500,15,ARRAY['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],'09:00','17:00',3);`);

await test('migration preserves an existing checkout and backfills its ETA/minute reservation',async()=>{
  const old=await json(`SELECT payment_create_hold('${patient(80)}','${doctor(22)}',${date},'09:30:00',5)`);
  await tag(old,'track_before_eta_migration');
  await sql(await readFile(new URL('../../supabase/migrations/0020_eta_capacity_holds.sql',import.meta.url),'utf8'));
  const row=await json(`SELECT to_jsonb(h) FROM slot_holds h WHERE id='${old.holdId}'`);
  assert.equal(row.status,'active'); assert.equal(row.reserved_minutes,15);
  assert.equal(new Date(row.expires_at).getTime(),new Date(old.expiresAt).getTime());
  assert.equal(await sql(`SELECT status||':'||amount_pkr FROM payments WHERE tracker='track_before_eta_migration'`),'created:1500');
  assert.equal(await count('tokens'),0);
});

await test('capacity race: 10 concurrent transactions, 3 holds / 7 QUEUE_FULL / zero tokens',async()=>{
  const responses = await Promise.all(Array.from({length:10},(_,i)=>hold(i+1,1)));
  assert.equal(responses.filter(r=>r.holdId).length,3);
  assert.equal(responses.filter(r=>r.errorCode==='QUEUE_FULL').length,7);
  assert.equal(await count('tokens'),0);
});
await test('patients need no chosen time: concurrent holds receive automatic ETAs',async()=>{
  const r=await Promise.all([hold(11,2),hold(12,2)]);
  assert.equal(r.filter(x=>x.holdId).length,2);
  assert.deepEqual(r.map(x=>x.slotTime).sort(),['09:00:00','09:15:00']);
  assert.ok(r.every(x=>x.reservedMinutes===15));
});
await test('normal walk-ins cannot consume capacity already reserved by holds',async()=>{
  await assert.rejects(sql(`SELECT book_token('${clinic}','${doctor(1)}',NULL,'Walk-in','0','waiting',NULL,NULL,${date},false)`),/DAILY_CAP_REACHED/);
  assert.equal(await count('tokens'),0);
});
await test('database partial unique indexes reject duplicate active holds',async()=>{
  await assert.rejects(sql(`INSERT INTO slot_holds(patient_id,clinic_id,doctor_id,appointment_date,slot_time,expires_at,reserved_minutes,estimated_at)
    SELECT patient_id,clinic_id,doctor_id,appointment_date,slot_time,expires_at,reserved_minutes,estimated_at FROM slot_holds WHERE status='active' LIMIT 1`),/slot_holds_one_active_per_patient/);
});
await test('HOLD_EXISTS returns the same durable hold and expiry',async()=>{
  const h=await hold(13,3); const repeat=await hold(13,3);
  assert.equal(repeat.errorCode,'HOLD_EXISTS'); assert.equal(repeat.holdId,h.holdId); assert.equal(repeat.expiresAt,h.expiresAt);
  assert.equal(repeat.reservedMinutes,15); assert.equal(repeat.estimatedAt,h.estimatedAt);
});
await test('normal confirmation: one token, one appointment, paid / consumed; duplicate makes no second token',async()=>{
  const repeat=await hold(13,3); await tag(repeat,'track_normal');
  const r=await confirm('track_normal'); assert.equal(r.payment.status,'paid'); assert.equal(r.token.token_number,1);
  assert.equal(await sql(`SELECT status FROM slot_holds WHERE id='${repeat.holdId}'`),'consumed');
  assert.equal(await sql(`SELECT appointment_time FROM appointments WHERE id='${r.payment.appointment_id}'`),'09:00:00');
  const again=await confirm('track_normal'); assert.equal(again.duplicate,true); assert.equal(await count('tokens'),1); assert.equal(await count('appointments'),1);
});
await test('expired checkout releases slot/capacity, marks payment expired, and creates no token',async()=>{
  const h=await hold(14,4); await tag(h,'track_late_free');
  await sql(`UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE id='${h.holdId}'`);
  assert.equal((await capacity(4)).heldMinutes,0);
  await sql('SELECT payment_expire_holds()');
  assert.equal(await sql(`SELECT status FROM payments WHERE tracker='track_late_free'`),'expired');
  assert.equal((await capacity(4)).availableTokens,3);
  assert.equal(await count('tokens'),1);
});
await test('late paid / slot free confirms with next number and consumed hold',async()=>{
  const r=await confirm('track_late_free'); assert.equal(r.payment.status,'paid'); assert.equal(r.token.token_number,1);
});
let alert;
await test('late paid / all capacity held becomes tokenless needs_attention',async()=>{
  const h=await hold(15,5); await tag(h,'track_late_taken');
  await sql(`UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE id='${h.holdId}'`);
  const replacement=await hold(16,5); assert.ok(replacement.holdId);
  assert.ok((await hold(26,5)).holdId); assert.ok((await hold(27,5)).holdId);
  const r=await confirm('track_late_taken'); alert=r.payment;
  assert.equal(alert.status,'needs_attention'); assert.equal(alert.token_id,null); assert.equal(alert.appointment_id,null);
});
await test('alert rebook stays in same doctor/date with an automatically calculated queue ETA',async()=>{
  await sql(`UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE doctor_id='${doctor(5)}' AND patient_id='${patient(27)}'`);
  const r=await json(`SELECT payment_rebook('${alert.id}','${clinic}')`);
  assert.equal(r.payment.status,'paid'); assert.equal(r.payment.resolution,'rebooked'); assert.equal(r.token.doctor_id,doctor(5));
  assert.equal(await sql(`SELECT appointment_time FROM appointments WHERE id='${r.payment.appointment_id}'`),'09:00:00');
});
await test('full/closed alert resolution fails and keeps the case unresolved',async()=>{
  const h=await hold(17,6); await tag(h,'track_closed');
  await sql(`UPDATE queues SET is_paused=true WHERE doctor_id='${doctor(6)}'`);
  const r=await confirm('track_closed'); assert.equal(r.payment.status,'needs_attention');
  const rebook=await json(`SELECT payment_rebook('${r.payment.id}','${clinic}')`); assert.equal(rebook.errorCode,'QUEUE_UNAVAILABLE');
  assert.equal(await sql(`SELECT resolution IS NULL FROM payments WHERE id='${r.payment.id}'`),'t');
  const wrong=await json(`SELECT payment_rebook('${r.payment.id}','${id(999)}')`); assert.equal(wrong.errorCode,'PAYMENT_NOT_FOUND');
});
await test('manual refund resolution stays audited and is excluded from paid revenue',async()=>{
  await sql(`UPDATE payments SET resolution='manual_refund_notified',resolved_at=now() WHERE tracker='track_closed' AND status='needs_attention' AND resolution IS NULL`);
  assert.equal(await sql(`SELECT token_id IS NULL AND resolved_at IS NOT NULL FROM payments WHERE tracker='track_closed'`),'t');
  assert.equal(await sql(`SELECT count(*) FROM payments WHERE tracker='track_closed' AND status='paid'`),'0');
});
await test('failed payment expires its hold and leaves no token',async()=>{
  const h=await hold(18,7); await tag(h,'track_failed'); await sql(`SELECT payment_fail('track_failed','fixture failure')`);
  assert.equal(await sql(`SELECT status FROM payments WHERE tracker='track_failed'`),'failed');
  assert.equal(await sql(`SELECT status FROM slot_holds WHERE id='${h.holdId}'`),'expired');
  assert.equal(await sql(`SELECT count(*) FROM tokens WHERE doctor_id='${doctor(7)}'`),'0');
});
await test('legacy payment bypass blocked when enabled; switch off preserves normal booking',async()=>{
  const q=`SELECT (book_token('${clinic}','${doctor(8)}','${patient(19)}',NULL,NULL,'waiting',NULL,NULL,${date},false)).id`;
  await assert.rejects(sql(q),/PAYMENT_REQUIRED/);
  await sql(`UPDATE clinics SET online_payment_required=false WHERE id='${clinic}'`);
  assert.ok(await sql(q));
  assert.equal(await sql(`SELECT count(*) FROM payments WHERE doctor_id='${doctor(8)}'`),'0');
  await sql(`UPDATE clinics SET online_payment_required=true WHERE id='${clinic}'`);
});
await test('paid-at-desk token and server-fee payment are committed together',async()=>{
  await sql(`SELECT payment_walk_in('${clinic}','${doctor(9)}',NULL,'Walk-in','0','waiting',NULL,NULL,${date},false)`);
  assert.equal(await sql(`SELECT amount_pkr||':'||provider||':'||status FROM payments WHERE doctor_id='${doctor(9)}'`),'1500:cash_desk:paid');
});
await test('concurrent duplicate confirmations produce one additional token',async()=>{
  const h=await hold(20,9); await tag(h,'track_concurrent');
  const responses=await Promise.all([confirm('track_concurrent'),confirm('track_concurrent')]);
  assert.equal(responses.filter(r=>r.token).length,1); assert.equal(responses.filter(r=>r.duplicate).length,1);
  assert.equal(await sql(`SELECT count(*) FROM tokens WHERE doctor_id='${doctor(9)}'`),'2');
});
await test('abandoned holds do not consume token numbers',async()=>{
  const abandoned=await hold(21,4);
  await sql(`UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE id='${abandoned.holdId}'; SELECT payment_expire_holds()`);
  const paid=await hold(22,4); await tag(paid,'track_no_gap');
  const result=await confirm('track_no_gap'); assert.equal(result.token.token_number,2);
});
await test('checkout setup failure releases only an attempt with no stored tracker',async()=>{
  const h=await hold(23,10);
  assert.equal(await sql(`SELECT payment_abandon_checkout('${h.paymentId}')`),'t');
  assert.equal(await sql(`SELECT status||':'||failure_reason FROM payments WHERE id='${h.paymentId}'`),'failed:CHECKOUT_SETUP_FAILED');
  assert.equal(await sql(`SELECT status FROM slot_holds WHERE id='${h.holdId}'`),'cancelled');
  assert.equal(await sql(`SELECT count(*) FROM tokens WHERE doctor_id='${doctor(10)}'`),'0');
  const resumed=await hold(23,10); await tag(resumed,'track_resume');
  assert.equal(await sql(`SELECT payment_abandon_checkout('${resumed.paymentId}')`),'f');
  assert.equal(await sql(`SELECT status FROM slot_holds WHERE id='${resumed.holdId}'`),'active');
  assert.equal((await confirm('track_resume')).payment.status,'paid');
});
await test('a later walk-in follows the existing queue workload instead of a requested clock time',async()=>{
  await sql(`SELECT book_token('${clinic}','${doctor(10)}',NULL,'Walk-in','0','waiting',(${date}+'09:00'::time) AT TIME ZONE 'Asia/Karachi',NULL,${date},false)`);
  assert.equal(await sql(`SELECT to_char(estimated_time AT TIME ZONE 'Asia/Karachi','HH24:MI:SS') FROM tokens WHERE doctor_id='${doctor(10)}' AND patient_id IS NULL`),'09:15:00');
  assert.equal(await sql(`SELECT count(*) FROM tokens WHERE doctor_id='${doctor(10)}'`),'2');
});
await test('an amount mismatch stays tokenless and cannot be resolved by rebooking',async()=>{
  const h=await hold(24,11); await tag(h,'track_mismatch');
  const attention=await json("SELECT payment_confirm('track_mismatch',NULL,NULL,false,'PAYMENT_AMOUNT_MISMATCH')");
  assert.equal(attention.payment.status,'needs_attention');
  const result=await json(`SELECT payment_rebook('${h.paymentId}','${clinic}')`);
  assert.equal(result.errorCode,'PAYMENT_AMOUNT_MISMATCH');
  assert.equal(await sql(`SELECT token_id IS NULL AND resolution IS NULL FROM payments WHERE id='${h.paymentId}'`),'t');
});
await test('overnight payment keeps the shift date and reserves the next calendar day time',async()=>{
  await sql(`UPDATE doctors SET start_time='22:00',end_time='02:00',max_tokens_per_day=20 WHERE id='${doctor(12)}'`);
  await sql(`SELECT book_token('${clinic}','${doctor(12)}',NULL,'Walk-in','0','waiting',NULL,NULL,${date},false) FROM generate_series(1,9)`);
  const h=await hold(25,12); assert.ok(h.holdId); assert.equal(h.slotTime,'00:15:00'); await tag(h,'track_overnight');
  const result=await confirm('track_overnight'); assert.equal(result.payment.status,'paid');
  assert.equal(await sql(`SELECT appointment_date=${date} AND appointment_time='00:15:00' FROM appointments WHERE id='${result.payment.appointment_id}'`),'t');
  assert.equal(await sql(`SELECT (estimated_time AT TIME ZONE 'Asia/Karachi')::date=${date}+1 FROM tokens WHERE id='${result.token.id}'`),'t');
});

let etaHolds;
await test('60-minute shift / doctor ETA 20: ten concurrent requests yield three holds and seven SHIFT_LIMIT_REACHED',async()=>{
  await sql(`UPDATE doctors SET start_time='09:00',end_time='10:00',avg_service_duration=20,max_tokens_per_day=99 WHERE id='${doctor(13)}'`);
  const responses=await Promise.all(Array.from({length:10},(_,i)=>hold(28+i,13)));
  etaHolds=responses.filter(r=>r.holdId);
  assert.equal(etaHolds.length,3); assert.equal(responses.filter(r=>r.errorCode==='SHIFT_LIMIT_REACHED').length,7);
  const c=await capacity(13); assert.equal(c.heldMinutes,60); assert.equal(c.availableMinutes,0); assert.equal(c.availableTokens,0);
  assert.ok(etaHolds.every(h=>h.reservedMinutes===20));
  assert.equal(await sql(`SELECT count(*) FROM tokens WHERE doctor_id='${doctor(13)}'`),'0');
});
await test('each doctor uses their own profile: ETA 10 allows six, ETA 30 allows two',async()=>{
  for (const [d,minutes,first,size] of [[14,10,38,6],[15,30,45,2]]) {
    await sql(`UPDATE doctors SET start_time='09:00',end_time='10:00',avg_service_duration=${minutes},max_tokens_per_day=99 WHERE id='${doctor(d)}'`);
    const holds=await Promise.all(Array.from({length:size},(_,i)=>hold(first+i,d)));
    assert.ok(holds.every(h=>h.holdId && h.reservedMinutes===minutes));
    assert.equal((await hold(first+size,d)).errorCode,'SHIFT_LIMIT_REACHED');
    assert.equal((await capacity(d)).heldMinutes,60);
  }
});
await test('a partial consultation cannot be sold: ETA 7 reserves 56 of 60 minutes for eight patients',async()=>{
  await sql(`UPDATE doctors SET start_time='09:00',end_time='10:00',avg_service_duration=7,max_tokens_per_day=99 WHERE id='${doctor(16)}'`);
  const holds=await Promise.all(Array.from({length:8},(_,i)=>hold(57+i,16)));
  assert.ok(holds.every(h=>h.holdId && h.reservedMinutes===7));
  const c=await capacity(16); assert.equal(c.availableMinutes,4); assert.equal(c.availableTokens,0);
  assert.equal((await hold(65,16)).errorCode,'SHIFT_LIMIT_REACHED');
});
await test('walk-ins cannot steal minutes reserved for checkout even when the token cap has room',async()=>{
  await assert.rejects(sql(`SELECT book_token('${clinic}','${doctor(13)}',NULL,'Walk-in','0','waiting',NULL,NULL,${date},false)`),/SHIFT_LIMIT_REACHED/);
  assert.equal((await capacity(13)).activeHolds,3);
});
await test('expired minutes are free before cleanup; coinciding ETA estimates never create a slot conflict',async()=>{
  const middle=etaHolds.find(h=>h.slotTime==='09:20:00'); assert.ok(middle);
  await tag(middle,'track_eta_late');
  await sql(`UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE id='${middle.holdId}'`);
  const c=await capacity(13); assert.equal(c.heldMinutes,40); assert.equal(c.availableTokens,1);
  const next=await hold(49,13); assert.ok(next.holdId); assert.equal(next.reservedMinutes,20);
  assert.equal((await capacity(13)).heldMinutes,60);
  assert.equal(await sql(`SELECT count(*)-count(DISTINCT slot_time) FROM slot_holds WHERE doctor_id='${doctor(13)}' AND status='active'`),'1');
  assert.equal(await sql("SELECT to_regclass('public.slot_holds_one_active_per_slot') IS NULL"),'t');
  const late=await confirm('track_eta_late'); assert.equal(late.payment.status,'needs_attention');
  assert.equal(late.payment.failure_reason,'SHIFT_LIMIT_REACHED'); assert.equal(late.payment.token_id,null);
});

const currentShiftDate="((now() AT TIME ZONE 'Asia/Karachi'-interval '60 minutes')::date)";
await sql(`UPDATE doctors SET start_time=to_char(now() AT TIME ZONE 'Asia/Karachi'-interval '60 minutes','HH24:MI'),
  end_time=to_char(now() AT TIME ZONE 'Asia/Karachi'+interval '62 minutes','HH24:MI'),avg_service_duration=20,max_tokens_per_day=99
  WHERE id IN ('${doctor(17)}','${doctor(18)}')`);
await test('current shift subtracts existing queued work as well as active hold minutes',async()=>{
  await sql(`SELECT book_token('${clinic}','${doctor(17)}',NULL,'Queued patient','0','waiting',NULL,NULL,${currentShiftDate},false)`);
  const before=await capacity(17,currentShiftDate); assert.equal(before.queuedMinutes,20); assert.equal(before.availableTokens,2);
  assert.ok((await hold(50,17,currentShiftDate)).holdId); assert.ok((await hold(51,17,currentShiftDate)).holdId);
  assert.equal((await hold(52,17,currentShiftDate)).errorCode,'SHIFT_LIMIT_REACHED');
  const after=await capacity(17,currentShiftDate); assert.equal(after.heldMinutes,40); assert.equal(after.availableTokens,0);
});
await test('in-progress elapsed minutes are accounted for, and completed patients keep only their daily cap unit',async()=>{
  await sql(`SELECT book_token('${clinic}','${doctor(18)}',NULL,'Serving','0','in_progress',NULL,NULL,${currentShiftDate},true);
    UPDATE tokens SET updated_at=now()-interval '10 minutes' WHERE doctor_id='${doctor(18)}';
    UPDATE queues SET updated_at=now()-interval '10 minutes' WHERE doctor_id='${doctor(18)}'`);
  assert.equal((await capacity(18,currentShiftDate)).queuedMinutes,10);
  await sql(`UPDATE queues SET is_paused=true,updated_at=now() WHERE doctor_id='${doctor(18)}'`);
  assert.equal((await capacity(18,currentShiftDate)).reason,'QUEUE_PAUSED');
  await sql(`UPDATE queues SET is_paused=false,updated_at=now() WHERE doctor_id='${doctor(18)}'`);
  assert.equal((await capacity(18,currentShiftDate)).queuedMinutes,20);
  await sql(`UPDATE tokens SET status='completed',updated_at=now() WHERE doctor_id='${doctor(18)}';
    UPDATE doctors SET max_tokens_per_day=1 WHERE id='${doctor(18)}'`);
  const c=await capacity(18,currentShiftDate); assert.equal(c.queuedMinutes,0); assert.equal(c.issuedTokens,1); assert.equal(c.reason,'QUEUE_FULL');
});
await test('concurrent walk-ins and checkouts share one minute budget',async()=>{
  await sql(`UPDATE doctors SET start_time='09:00',end_time='10:00',avg_service_duration=20,max_tokens_per_day=99 WHERE id='${doctor(19)}'`);
  const responses=await Promise.all(Array.from({length:10},(_,i)=>i%2===0?hold(66+i,19):
    sql(`SELECT book_token('${clinic}','${doctor(19)}',NULL,'Walk-in','0','waiting',NULL,NULL,${date},false)`)
      .then(()=>({booked:true}),error=>{ assert.match(error.message,/SHIFT_LIMIT_REACHED/); return {errorCode:'SHIFT_LIMIT_REACHED'}; })));
  assert.equal(responses.filter(r=>r.holdId || r.booked).length,3);
  assert.equal(responses.filter(r=>r.errorCode==='SHIFT_LIMIT_REACHED').length,7);
  const c=await capacity(19); assert.equal(c.queuedMinutes+c.heldMinutes,60); assert.equal(c.availableTokens,0);
});
await test('three held consultations become three tokens without releasing or double-counting their minutes',async()=>{
  await sql(`UPDATE doctors SET start_time='09:00',end_time='10:00',avg_service_duration=20,max_tokens_per_day=99 WHERE id='${doctor(21)}'`);
  const holds=await Promise.all([hold(75,21),hold(76,21),hold(77,21)]);
  for(let i=0;i<holds.length;i++) { await tag(holds[i],`track_all_reserved_${i}`); assert.equal((await confirm(`track_all_reserved_${i}`)).payment.status,'paid'); }
  const c=await capacity(21); assert.equal(c.heldMinutes,0); assert.equal(c.queuedMinutes,60); assert.equal(c.availableTokens,0);
  assert.equal(await sql(`SELECT string_agg(token_number::text,',' ORDER BY token_number) FROM tokens WHERE doctor_id='${doctor(21)}'`),'1,2,3');
});
await test('existing holds keep their quoted minutes when the doctor profile changes',async()=>{
  await sql(`UPDATE doctors SET avg_service_duration=25 WHERE id='${doctor(14)}'`);
  const c=await capacity(14); assert.equal(c.consultationMinutes,25); assert.equal(c.heldMinutes,60);
  assert.equal(await sql(`SELECT count(*) FROM slot_holds WHERE doctor_id='${doctor(14)}' AND reserved_minutes=10`),'6');
  const old=await hold(38,14); assert.equal(old.errorCode,'HOLD_EXISTS'); await tag(old,'track_eta_changed');
  const confirmed=await confirm('track_eta_changed'); assert.equal(confirmed.payment.status,'needs_attention');
  assert.equal(confirmed.payment.failure_reason,'SHIFT_LIMIT_REACHED'); assert.equal(confirmed.payment.token_id,null);
});
await test('an invalid doctor ETA fails before creating a hold or payment',async()=>{
  await sql(`UPDATE doctors SET avg_service_duration=0 WHERE id='${doctor(20)}'`);
  await assert.rejects(hold(78,20),/INVALID_SCHEDULE/);
  assert.equal(await sql(`SELECT count(*) FROM slot_holds WHERE doctor_id='${doctor(20)}'`),'0');
});
await test('an ended shift rejects before checkout',async()=>{
  await sql(`UPDATE doctors SET avg_service_duration=20 WHERE id='${doctor(20)}'`);
  const ended=await hold(79,20,"((now() AT TIME ZONE 'Asia/Karachi')::date-1)");
  assert.equal(ended.errorCode,'SHIFT_ENDED');
  assert.equal(await sql(`SELECT count(*) FROM payments WHERE doctor_id='${doctor(20)}'`),'0');
});
await test('reopening a stale current queue keeps token and appointment ETA aligned',async()=>{
  await sql(`UPDATE doctors SET start_time=to_char(now() AT TIME ZONE 'Asia/Karachi'-interval '60 minutes','HH24:MI'),
    end_time=to_char(now() AT TIME ZONE 'Asia/Karachi'+interval '62 minutes','HH24:MI'),max_tokens_per_day=99 WHERE id='${doctor(20)}';
    SELECT book_token('${clinic}','${doctor(20)}',NULL,'Serving','0','in_progress',NULL,NULL,${currentShiftDate},true);
    UPDATE tokens SET updated_at=now()-interval '10 minutes' WHERE doctor_id='${doctor(20)}';
    UPDATE queues SET is_active=false,updated_at=now()-interval '10 minutes' WHERE doctor_id='${doctor(20)}'`);
  const h=await hold(78,20,currentShiftDate); assert.ok(h.holdId); await tag(h,'track_reopened');
  const r=await confirm('track_reopened'); assert.equal(r.payment.status,'paid');
  assert.equal(await sql(`SELECT a.appointment_time=to_char(t.estimated_time AT TIME ZONE 'Asia/Karachi','HH24:MI:SS')
    FROM appointments a JOIN tokens t ON t.id=a.token_id WHERE a.id='${r.payment.appointment_id}'`),'t');
  assert.equal(await sql(`SELECT is_active FROM queues WHERE doctor_id='${doctor(20)}' AND date=${currentShiftDate}`),'t');
});
await test('concurrent multi-doctor cleanup and late confirmation preserve paid bookings',async()=>{
  await sql("UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE status='active'");
  const h=await hold(1,7); await tag(h,'track_cleanup_race');
  await sql(`UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE id='${h.holdId}'`);
  await Promise.all([sql('SELECT payment_expire_holds()'),confirm('track_cleanup_race'),sql('SELECT payment_expire_holds()')]);
  assert.equal(await sql("SELECT status FROM payments WHERE tracker='track_cleanup_race'"),'paid');
  assert.equal(await sql(`SELECT count(*) FROM tokens WHERE patient_id='${patient(1)}' AND doctor_id='${doctor(7)}'`),'1');
  assert.equal(await sql("SELECT count(*) FROM slot_holds WHERE status='active' AND expires_at<=now()"),'0');
});
await test('client roles cannot read the ledger or invoke confirmation RPC',async()=>{
  await assert.rejects(sql('SET ROLE authenticated; SELECT * FROM payments'),/permission denied/);
  await assert.rejects(sql("SET ROLE authenticated; SELECT payment_confirm('track_normal')"),/permission denied/);
  await assert.rejects(sql(`SET ROLE authenticated; SELECT payment_abandon_checkout('${id(999)}')`),/permission denied/);
  await assert.rejects(sql(`SET ROLE authenticated; SELECT payment_rebook('${id(999)}','${clinic}')`),/permission denied/);
  await assert.rejects(sql(`SET ROLE authenticated; SELECT payment_capacity('${doctor(1)}',${date})`),/permission denied/);
});
const audit = { tokens:await count('tokens'), appointments:await count('appointments'), payments:await count('payments'), holds:await count('slot_holds') };
await test('commented rollback removes the module while preserving original tokens and appointments',async()=>{
  const migration = await readFile(new URL('../../supabase/migrations/0018_safepay_payments.sql', import.meta.url),'utf8');
  const rollback = migration.slice(migration.indexOf('-- BEGIN;', migration.indexOf('-- Rollback'))).replace(/^-- ?/gm,'');
  await sql('DROP FUNCTION payment_abandon_checkout(uuid); DROP FUNCTION payment_rebook(uuid,uuid); DROP FUNCTION payment_capacity(uuid,date)');
  await sql(rollback);
  assert.equal(await count('tokens'),audit.tokens); assert.equal(await count('appointments'),audit.appointments);
  assert.equal(await sql("SELECT to_regclass('public.payments') IS NULL AND to_regclass('public.slot_holds') IS NULL"),'t');
});
console.log(JSON.stringify({ passed:results.length, ...audit, rollbackPreservedTokensAndAppointments:true }));
