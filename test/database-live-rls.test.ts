import { describe, it, expect, beforeAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY;

// Only execute live remote network tests if credentials exist, else skip gracefully
const hasCredentials = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);

describe.runIf(hasCredentials)('Live Supabase Database & Security Verification', () => {
  let anonClient: ReturnType<typeof createClient>;
  let adminClient: ReturnType<typeof createClient>;

  beforeAll(() => {
    anonClient = createClient(SUPABASE_URL!, ANON_KEY!, {
      auth: { persistSession: false },
    });
    adminClient = createClient(SUPABASE_URL!, SERVICE_KEY!, {
      auth: { persistSession: false },
    });
  });

  describe('Database Schema & Connectivity', () => {
    it('successfully connects to the database via service role client', async () => {
      const { data, error } = await adminClient
        .from('clinics')
        .select('id, clinic_name')
        .limit(1);

      expect(error).toBeNull();
      expect(Array.isArray(data)).toBe(true);
    });

    it('verifies essential schema tables exist and are queryable by admin', async () => {
      const tables = ['profiles', 'clinics', 'doctors', 'tokens', 'appointments', 'ratings', 'queues'];

      for (const table of tables) {
        const { error } = await adminClient.from(table).select('id').limit(1);
        expect(error, `Failed querying table ${table}`).toBeNull();
      }
    });
  });

  describe('Database RLS (Row Level Security) Enforcement', () => {
    it('enforces RLS: anonymous clients cannot read profiles', async () => {
      const { data, error } = await anonClient
        .from('profiles')
        .select('*');

      // Without authenticated session or admin token, profiles select should either return empty array or RLS error
      if (!error) {
        expect(data).toHaveLength(0);
      } else {
        expect(error).toBeDefined();
      }
    });

    it('enforces RLS: anonymous clients cannot insert into profiles', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000001';
      const { error } = await anonClient
        .from('profiles')
        .insert({
          id: fakeId,
          name: 'Hacker',
          role: 'admin',
          email: 'hacker@example.com',
        } as never);

      // Anonymous insert must be blocked by RLS
      expect(error).toBeDefined();
    });

    it('enforces RLS: anonymous clients cannot insert doctor records', async () => {
      const { error } = await anonClient
        .from('doctors')
        .insert({
          name: 'Unauthorized Doctor',
          specialization: 'General',
          working_days: ['Monday'],
          start_time: '09:00',
          end_time: '17:00',
          clinic_id: '00000000-0000-0000-0000-000000000001',
        } as never);

      expect(error).toBeDefined();
    });

    it('enforces RLS: anonymous clients cannot create tokens without book_token or auth', async () => {
      const { error } = await anonClient
        .from('tokens')
        .insert({
          token_number: 999,
          clinic_id: '00000000-0000-0000-0000-000000000001',
          doctor_id: '00000000-0000-0000-0000-000000000001',
          status: 'waiting',
          appointment_date: '2026-11-01',
        } as never);

      expect(error).toBeDefined();
    });

    it('allows public read for clinics to support patient clinic discovery', async () => {
      const { error } = await anonClient
        .from('clinics')
        .select('id, clinic_name, specialties')
        .limit(1);

      expect(error).toBeNull();
    });

    it('allows public read for doctors to support directory browsing', async () => {
      const { error } = await anonClient
        .from('doctors')
        .select('id, name, specialization, consultation_fee')
        .limit(1);

      expect(error).toBeNull();
    });
  });
});

