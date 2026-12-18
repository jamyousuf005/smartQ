# ClinicQ (SmartQ)

A real-time clinic queue and appointment management system built for small outpatient clinics. It pairs a **Next.js** receptionist/admin dashboard with an **Express + Socket.IO** queue server, **Supabase (PostgreSQL)** for atomic token allocation and Row-Level Security, **Redis** for caching and WebSocket scaling, and **Safepay** for online booking payments.

## Core Features

- **Unified Live Queue:** Combines online patient bookings and receptionist-issued walk-in tokens in a single queue per doctor and shift (including overnight shifts).
- **Real-Time Synchronization:** Room-scoped Socket.IO broadcasts (`clinic:<id>`, `doctor:<id>`, `token:<id>`, `patient:<id>`) powered by `@socket.io/redis-adapter`.
- **Atomic Token & Capacity Enforcement:** PostgreSQL RPCs with transaction-level advisory locks (`pg_advisory_xact_lock`) prevent duplicate token numbers and enforce daily token caps, working days, and dynamic ETA shift capacity.
- **Safepay Payment Integration:** 5-minute temporary slot holds during checkout, HMAC-SHA512 webhook verification with Safepay Reporter API re-verification, background reconciliation, and an admin **Payment Alerts** recovery workflow.
- **Clinic Analytics & Multi-Tenancy:** Daily queue stats, revenue tracking (`paymentStats`), doctor performance metrics, and strict clinic-level tenant isolation via Supabase RLS and backend checks.

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, `shadcn/ui`, Recharts
- **Backend & Real-Time:** Node.js, Express 5, Socket.IO, Zod
- **Database & Auth:** Supabase (PostgreSQL, Auth, Storage, RLS, RPCs)
- **Cache & Pub/Sub:** Redis (`ioredis`, `@socket.io/redis-adapter`)
- **Payments & Monitoring:** Safepay (`@sfpy/node-core`), Resend, Sentry
- **Testing:** Vitest, Testing Library

## Project Structure

```text
├── app/                   # Next.js App Router pages, auth flows, and API routes
├── components/            # Admin dashboard, live queue, payment alerts, and UI components
├── backend/
│   ├── server/            # Express 5 + Socket.IO server, routes, services, and Safepay config
│   └── tests/             # Payment capacity, stats, webhook, and PostgreSQL integration tests
├── lib/                   # Supabase helpers, Redis client, Zod schemas, rate limiting, utilities
├── supabase/migrations/   # PostgreSQL schema, RLS policies, and atomic RPC migrations
└── test/                  # Unit, security, queue logic, and live RLS Vitest suites
```

## Getting Started

### 1. Install Dependencies

```bash
npm install
npm --prefix backend install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials (Supabase, Redis, Safepay, and Sentry):

```bash
cp .env.example .env.local
```

> **Note:** Never commit `.env.local` or secret keys.

### 3. Run Locally

Start the Next.js web app and the Express/Socket.IO server in separate terminals:

```bash
# Terminal 1: Next.js dashboard & API (http://localhost:3000)
npm run dev

# Terminal 2: Express + Socket.IO backend (http://localhost:8001)
npm run dev:backend
```

## Running Tests

Run the Vitest unit and integration suite:

```bash
npm test
```

- Tests in `test/` and `backend/tests/*.test.ts` run with mocked services where needed.
- `test/database-live-rls.test.ts` runs against a live Supabase instance only when `NEXT_PUBLIC_SUPABASE_URL` and Supabase keys are present in `.env.local`; otherwise it skips automatically.
- `backend/tests/payments.database.mjs` runs SQL-level concurrency and migration tests against a disposable local PostgreSQL database (`PAYMENT_TEST_PSQL`).
