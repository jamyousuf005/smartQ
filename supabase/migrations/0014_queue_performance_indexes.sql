-- supabase/migrations/0014_queue_performance_indexes.sql
-- High-Performance Composite Indexes for Live Queue, ETA Calculation, and Clinic Polling

-- 1. Optimized Next-Patient & Realtime Queue Ordering
-- Eliminates in-memory sorting for next-patient selection and waiting queue displays
-- Query: WHERE doctor_id = $1 AND appointment_date = $2 AND status = 'waiting' ORDER BY token_number ASC
CREATE INDEX IF NOT EXISTS idx_tokens_queue_ordering 
ON tokens (doctor_id, appointment_date, status, token_number ASC);

-- 2. Optimized Clinic-Wide Live Dashboard Polling
-- Speeds up receptionist calendar view when loading all tokens across doctors for a selected date
-- Query: WHERE clinic_id = $1 AND appointment_date = $2 ORDER BY token_number ASC
CREATE INDEX IF NOT EXISTS idx_tokens_clinic_date_token_ordering
ON tokens (clinic_id, appointment_date, token_number ASC);

-- 3. Optimized Patient Active Booking Lookup (Self-service Flutter & Portal)
-- Speeds up active appointment checks and duplicate booking validations
-- Query: WHERE patient_id = $1 AND status IN ('waiting', 'in_progress') AND appointment_date >= $2
CREATE INDEX IF NOT EXISTS idx_tokens_patient_active_bookings
ON tokens (patient_id, appointment_date, status)
WHERE status IN ('waiting', 'in_progress');

-- 4. Optimized Analytics & Completed Consultations
-- Accelerates revenue stats, historical reporting, and daily stats
-- Query: WHERE clinic_id = $1 AND status = 'completed' AND created_at >= $2
CREATE INDEX IF NOT EXISTS idx_tokens_clinic_completed_stats
ON tokens (clinic_id, status, created_at DESC)
WHERE status = 'completed';

