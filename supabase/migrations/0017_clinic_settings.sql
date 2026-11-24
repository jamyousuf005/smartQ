  ALTER TABLE clinics
    ADD COLUMN IF NOT EXISTS clinic_type TEXT NOT NULL DEFAULT 'general',
    ADD COLUMN IF NOT EXISTS license_number TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS emergency_phone TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS saturday_open_time TEXT NOT NULL DEFAULT '09:00',
    ADD COLUMN IF NOT EXISTS saturday_close_time TEXT NOT NULL DEFAULT '18:00',
    ADD COLUMN IF NOT EXISTS sunday_open_time TEXT NOT NULL DEFAULT '10:00',
    ADD COLUMN IF NOT EXISTS sunday_close_time TEXT NOT NULL DEFAULT '16:00',
    ADD COLUMN IF NOT EXISTS avg_visit_duration INTEGER NOT NULL DEFAULT 15,
    ADD COLUMN IF NOT EXISTS appointment_buffer_minutes INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS no_show_grace_period_minutes INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN IF NOT EXISTS notification_settings JSONB NOT NULL DEFAULT '{"notifyBooking":true,"notifyReminder":true,"notifyTurn":true,"notifyDelay":true,"requestFeedback":false}'::jsonb;
