/**
 * @swagger
 * /api/admin/queue/control:
 *   patch:
 *     summary: Live Queue Control Operations (Admin Web Dashboard) [EXPRESS NODE] [Updated 2026-09-26 11:44 PM]
 *     description: Receptionist queue management operations (next-patient, skip-patient, pause-queue, resume-queue, start-queue). Automatically advances active patient token, recalculates ETAs, and broadcasts Socket.io events. Make sure to call this on the Express server base URL. [Updated 2026-09-26 11:44 PM - 'resume-queue' now automatically calculates pause duration and shifts 'estimated_time' for all waiting tokens to prevent overlaps]
 *     tags:
 *       - Admin / Receptionist APIs
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - doctorId
 *               - action
 *             properties:
 *               doctorId:
 *                 type: string
 *                 format: uuid
 *                 example: 'd3030303-0000-0000-0000-000000000003'
 *               action:
 *                 type: string
 *                 enum: [next-patient, skip-patient, pause-queue, resume-queue, start-queue]
 *                 example: 'next-patient'
 *               tokenId:
 *                 type: string
 *                 format: uuid
 *                 description: "Optional specific token ID for skip-patient action"
 *     responses:
 *       200:
 *         description: Queue control operation executed successfully
 *
 * /api/patient/queue/live/{doctorId}:
 *   get:
 *     summary: Real-Time Doctor Live Queue Tracking Snapshot (Patient App / Public Screen) [EXPRESS NODE]
 *     description: Retrieves the complete real-time live queue snapshot for a doctor today. Shows doctor availability, currently serving token number, current patient name, count of waiting and completed tokens, and full token list. Public endpoint for patient live tracking.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: path
 *         name: doctorId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Doctor UUID
 *     responses:
 *       200:
 *         description: Live queue snapshot retrieved successfully
 *
 * /api/admin/tokens/walk-in:
 *   post:
 *     summary: Issue Manual Walk-In Token (Admin Web Dashboard) [EXPRESS NODE]
 *     description: Receptionist issues a manual walk-in token for a patient. If no pending or active tokens exist for this doctor today, the token automatically starts serving (in_progress) immediately. Broadcasts Socket.io events (token:created, queue:updated, TOKEN_CALLED, ETA_UPDATED).
 *     tags:
 *       - Admin / Receptionist APIs
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - doctorId
 *               - patientName
 *             properties:
 *               doctorId:
 *                 type: string
 *                 format: uuid
 *                 example: 'd3030303-0000-0000-0000-000000000003'
 *               patientName:
 *                 type: string
 *                 example: 'Tariq Mehmood'
 *               patientPhone:
 *                 type: string
 *                 example: '+92 300 1112233'
 *               notes:
 *                 type: string
 *                 example: 'Walk-in emergency checkup'
 *     responses:
 *       201:
 *         description: Walk-in token issued successfully
 *
 * /api/patient/tokens:
 *   post:
 *     summary: Book Patient Appointment Token (Patient App) [EXPRESS NODE]
 *     description: Patient books a queue token for today's consultation. If no pending or active tokens exist for the doctor today, the token automatically starts serving (in_progress) immediately. Broadcasts Socket.io events (token:created, queue:updated, TOKEN_CALLED, ETA_UPDATED).
 *     tags:
 *       - Patient APIs
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - doctorId
 *               - clinicId
 *             properties:
 *               doctorId:
 *                 type: string
 *                 format: uuid
 *               clinicId:
 *                 type: string
 *                 format: uuid
 *               notes:
 *                 type: string
 *     responses:
 *       201:
 *         description: Token booked successfully
 *   get:
 *     summary: Retrieve Doctor, Clinic, or Patient Tokens List (Patient App) [EXPRESS NODE]
 *     description: Retrieve today's tokens. Specify doctorId to view all tokens for a doctor for live queue tracking, clinicId for all clinic tokens, or userId for patient's own tokens.
 *     tags:
 *       - Patient APIs
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: doctorId
 *         required: false
 *         schema:
 *           type: string
 *         description: Doctor UUID to retrieve live queue tokens
 *       - in: query
 *         name: clinicId
 *         required: false
 *         schema:
 *           type: string
 *         description: Clinic UUID to retrieve clinic tokens
 *       - in: query
 *         name: userId
 *         required: false
 *         schema:
 *           type: string
 *         description: Patient UUID to retrieve patient's own tokens
 *     responses:
 *       200:
 *         description: Tokens retrieved successfully
 *
 * /api/patient/tokens/{id}:
 *   get:
 *     summary: Live Token Queue Tracking (Patient App) [EXPRESS NODE]
 *     description: Real-time tracking of single patient token showing position in line, count of patients ahead, current doctor token number, and updated estimated wait time.
 *     tags:
 *       - Patient APIs
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Token UUID
 *     responses:
 *       200:
 *         description: Live token tracking details retrieved successfully
 *
 * /api/patient/tokens/{id}/cancel:
 *   patch:
 *     summary: Cancel Active Token (Patient App) [EXPRESS NODE]
 *     description: Patient cancels an active waiting token before consultation. Recalculates ETAs for remaining queue and broadcasts ETA_UPDATED WebSocket event.
 *     tags:
 *       - Patient APIs
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Token cancelled successfully
 *
 * /api/admin/doctors/{id}/availability:
 *   patch:
 *     summary: Toggle Doctor Availability Status (Admin Dashboard) [EXPRESS NODE] [Updated 2026-09-26 11:44 PM]
 *     description: Receptionist temporarily toggles doctor available / unavailable status during operating hours. Emits real-time Socket.io events. [Updated 2026-09-26 11:44 PM - Now automatically invalidates the Redis doctor cache for the clinic upon update]
 *     tags:
 *       - Admin / Receptionist APIs
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - isAvailable
 *             properties:
 *               isAvailable:
 *                 type: boolean
 *                 example: false
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Doctor availability status updated successfully
 * */
