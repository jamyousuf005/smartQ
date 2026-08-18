/**
 * @swagger
 * /api/admin/queue/control:
 *   patch:
 *     summary: Live Queue Control Operations (Admin Web Dashboard) [EXPRESS NODE]
 *     description: Receptionist queue management operations (next-patient, skip-patient, pause-queue, resume-queue, start-queue). Automatically advances active patient token, recalculates ETAs, and broadcasts Socket.io events (QUEUE_STARTED, QUEUE_PAUSED, QUEUE_RESUMED, TOKEN_SKIPPED, TOKEN_COMPLETED, TOKEN_CALLED, QUEUE_COMPLETED). Make sure to call this on the Express server base URL.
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
 * /api/admin/tokens/walk-in:
 *   post:
 *     summary: Issue Manual Walk-In Token (Admin Web Dashboard) [EXPRESS NODE]
 *     description: Receptionist issues a manual walk-in token for a patient visiting the clinic physically without using the mobile app. Emits ETA_UPDATED event. Make sure to call this on the Express server base URL.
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
 *     description: Patient selects a doctor and books a sequential queue token for today's consultation. Calculates initial ETA and broadcasts ETA_UPDATED WebSocket event.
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
 *     description: Patients can view tokens by specifying doctorId, clinicId, or userId.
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
 *       - in: query
 *         name: clinicId
 *         required: false
 *         schema:
 *           type: string
 *       - in: query
 *         name: userId
 *         required: false
 *         schema:
 *           type: string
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
 *     summary: Toggle Doctor Availability Status (Admin Dashboard) [EXPRESS NODE]
 *     description: Receptionist temporarily toggles doctor available / unavailable status during operating hours. Emits real-time Socket.io events (DOCTOR_AVAILABLE, DOCTOR_UNAVAILABLE).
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
 */
