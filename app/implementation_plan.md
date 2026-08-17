# SRS Core Functionality Verification

I have meticulously reviewed the current backend implementation against the **ClinicQ — Software Requirements Specification v4.0.md**.

### Verification Results
1. **Architecture (Sec 7.2):** ✅ Passed. The custom Node.js + Express WebSocket server is built.
2. **Real-time Scaling:** ✅ Passed. Redis Pub/Sub successfully ensures Vercel scaling works.
3. **Queue Logic (Sec 6.4 - 6.6):** ✅ Passed. All state changes correctly update the PostgreSQL database.
4. **WebSocket Event Names (Sec 6.5):** ❌ **Failed.**

### The Problem
In **Section 6.5** of your SRS, you explicitly defined the exact event names that the Flutter app is expecting to receive:
```text
QUEUE_STARTED, TOKEN_CALLED, TOKEN_COMPLETED, TOKEN_SKIPPED, QUEUE_PAUSED, QUEUE_RESUMED, DOCTOR_UNAVAILABLE, ETA_UPDATED, QUEUE_COMPLETED
```

Right now, our Express server is emitting generic events like `queue:updated` and `patient:called`. If your Flutter developer wrote their app according to the SRS, **their app will break** because it is listening for `TOKEN_CALLED` instead of `patient:called`.

## Proposed Fix (Implementation Plan)

I need to update the Socket.io emitters inside the Express routes to strictly match your SRS event names. 

### [MODIFY] `server/routes/queue.js`
- Change `pause-queue` to emit `QUEUE_PAUSED`.
- Change `resume-queue` to emit `QUEUE_RESUMED`.
- Change `start-queue` to emit `QUEUE_STARTED`.
- Change `skip-patient` to emit `TOKEN_SKIPPED`.
- Change `next-patient` to emit both `TOKEN_COMPLETED` (for the old patient) and `TOKEN_CALLED` (for the new patient).
- If the queue is empty, emit `QUEUE_COMPLETED`.

### [MODIFY] `server/routes/tokens.js`
- When a token is booked, emit `ETA_UPDATED`.
- When a token is cancelled, emit `ETA_UPDATED`.

### [MODIFY] `server/routes/doctors.js`
- When a doctor toggles availability, emit `DOCTOR_UNAVAILABLE` or `DOCTOR_AVAILABLE`.

## User Action Required
Please review this discrepancy. If your Flutter developer is strictly relying on the event names listed in the SRS, click **Proceed** and I will immediately fix the backend to emit the correct SRS event names!
