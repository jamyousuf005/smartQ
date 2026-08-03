# SmartQ: Clerk + MongoDB → Supabase Migration Playbook

> **Reference doc only.** Nothing here has been applied to your codebase yet. Work through the phases in order, feeding one prompt at a time to your coding agent (Claude Code, Cursor, etc.) against your actual repo.

## ⚠️ Before you do anything else

You pasted your live database password and Supabase **secret key** in plain text in a chat. Rotate both before starting this migration:

1. **Dashboard → Project Settings → Database** → reset the database password.
2. **Dashboard → Project Settings → API** → roll the `sb_secret_...` key.
3. Update `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and your DB connection string everywhere they're used (local `.env`, hosting provider, CI secrets) once rotated.
4. Never commit `.env` files. Confirm `.env*` is in `.gitignore`.

The `sb_publishable_...` key is safe to expose client-side — no action needed there.

---

## Migration overview

| Phase | What changes | Est. effort |
|---|---|---|
| 0 | Environment & package setup | 30 min |
| 1 | Schema design: Mongo collections → Postgres tables | 2–4 hrs |
| 2 | Data migration script (Mongo → Postgres) | 2–3 hrs |
| 3 | Auth replacement: Clerk → Supabase Auth (email + Google OAuth) | 3–5 hrs |
| 4 | Webhook replacement: Clerk webhooks → Supabase Auth triggers/hooks | 1–2 hrs |
| 5 | Storage: any file uploads → Supabase Storage | 1–2 hrs |
| 6 | Frontend: swap Clerk components for Supabase Auth UI, keep existing UI shell | 2–4 hrs |
| 7 | Row Level Security (RLS) policies | 2–3 hrs |
| 8 | Cleanup & verification | 1 hr |

Do not skip Phase 7 — without RLS, a Postgres table behind Supabase's public API is wide open by default.

---

## Phase 0 — Environment setup

**Prompt to give your agent:**

```
Install @supabase/supabase-js and @supabase/ssr in this Next.js project.
Add the following to .env.local (values already known to me, do not print them back):
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
- SUPABASE_SECRET_KEY (server-only, never expose to client bundles)
- SUPABASE_JWKS_URL

Do NOT remove Clerk or Mongo packages yet — we're migrating in phases and need
both stacks working side by side until Phase 6 is verified.

Create lib/supabase/client.ts (browser client using the publishable key) and
lib/supabase/server.ts (server client using @supabase/ssr for use in Server
Components, Route Handlers, and Server Actions), following the current
@supabase/ssr pattern for Next.js App Router (cookie-based session handling).
```

---

## Phase 1 — Schema design (Mongo → Postgres)

**First, have the agent audit your existing schema before writing any SQL:**

```
Scan the codebase for all Mongoose models/schemas (typically in /models or
/lib/db). For each model, output:
- Collection name
- All fields, with Mongo types
- Which fields reference other collections (populate/refs)
- Any indexes or unique constraints
- Which fields currently store the Clerk user ID

Do not write migration SQL yet — just give me the inventory first so I can
review it.
```

**Then, once you've reviewed the inventory, ask for the conversion:**

```
Using the schema inventory above, generate Postgres DDL (as a Supabase
migration file under supabase/migrations/) that:
1. Creates a `profiles` table keyed by `id uuid references auth.users(id)
   on delete cascade` — this replaces the Clerk user record. Include any
   custom fields (name, avatar_url, role, etc.) that lived on the Clerk user
   or a linked Mongo "users" collection.
2. Converts each other Mongo collection to a Postgres table:
   - Mongo ObjectId primary keys → `uuid primary key default gen_random_uuid()`
   - Mongo refs/populate relationships → proper foreign keys
   - Embedded/nested documents → either a JSONB column (if truly unstructured)
     or a normalized child table (if queried/filtered independently) — flag
     ambiguous cases for me to decide rather than guessing
   - Mongo timestamps (createdAt/updatedAt via Mongoose) → `timestamptz
     default now()`, with an updated_at trigger
3. Adds appropriate indexes (recreate any Mongo indexes found in the audit,
   plus foreign key indexes).
4. Does NOT enable RLS yet — that's a separate phase.

Output the migration as SQL only, one file per logical group of tables.
```

---

## Phase 2 — Data migration script

```
Write a one-off Node.js script (scripts/migrate-mongo-to-supabase.ts) that:
1. Connects to the existing MongoDB instance (reuse the current connection
   config from the codebase).
2. Connects to Supabase using the service role (SUPABASE_SECRET_KEY) — this
   script runs server-side only, never ships to a client.
3. For each collection identified in Phase 1, reads all documents in batches
   (e.g. 500 at a time) and inserts/upserts them into the matching Postgres
   table, mapping ObjectId → uuid (generate new uuids and keep a mapping
   table in memory so foreign keys stay consistent across collections).
4. Maps each Mongo user's Clerk ID to the corresponding new Supabase
   auth.users.id — pause here and ask me how Clerk users should be created
   in Supabase auth.users before writing this part (see Phase 3 first).
5. Logs progress and any row-level failures to a file instead of crashing
   the whole run, so partial failures can be retried.
6. Is idempotent — safe to re-run without creating duplicates (use upsert
   on a stable natural key or the mapped uuid).

Do not delete or write to MongoDB — this is read-only against Mongo.
```

> Run Phase 3 (auth) before actually executing this script, since user migration depends on how Clerk users map to `auth.users`.

---

## Phase 3 — Auth: Clerk → Supabase Auth (email + Google OAuth)

**Step 1: Configure providers in the Supabase dashboard (manual, no code):**
- Dashboard → Authentication → Providers → enable **Email** and **Google**.
- For Google: create OAuth credentials in Google Cloud Console, add the Supabase callback URL (`https://oxknlyibxncdusxqrkpw.supabase.co/auth/v1/callback`) as an authorized redirect URI, then paste the Google client ID/secret into the Supabase provider settings.

**Step 2: Prompt for the code migration:**

```
Replace Clerk authentication with Supabase Auth throughout this app, keeping
the existing UI components/layout as-is — only swap the underlying auth
mechanism, not the visual design.

1. Remove ClerkProvider from the root layout; wrap the app with a Supabase
   session provider instead (using @supabase/ssr's browser/server client
   pattern for App Router).
2. Replace every usage of Clerk's useUser()/auth()/currentUser() with the
   equivalent Supabase session lookup (supabase.auth.getUser() server-side,
   or a client hook backed by onAuthStateChange).
3. Replace Clerk's <SignIn />/<SignUp /> components with Supabase Auth calls
   (signInWithPassword, signUp, signInWithOAuth({ provider: 'google' })),
   but reuse the EXISTING form markup/styling — just rewire the submit
   handlers and remove Clerk-specific props.
4. Replace Clerk's middleware-based route protection with Supabase's
   equivalent: check the session in middleware.ts using
   createServerClient from @supabase/ssr, and redirect unauthenticated
   users the same way the current Clerk middleware does.
5. Anywhere the code currently reads a Clerk user ID (e.g. userId from
   auth()), replace it with the Supabase auth.users.id from the session.

Flag any Clerk-specific feature in use (organizations, invitations, MFA,
impersonation, etc.) that doesn't have a direct Supabase Auth equivalent,
rather than silently dropping it.
```

**Step 3 (only after Step 2 works): migrate existing users**

```
Write a script to create a Supabase auth.users entry for every existing
Clerk user, using the Supabase admin API (supabase.auth.admin.createUser),
setting email_confirm: true for already-verified Clerk emails. Store a
mapping of old Clerk user ID -> new Supabase user ID so Phase 2's data
migration script can rewrite foreign keys correctly. Users will need to
reset their password on first login since Clerk password hashes can't be
transferred — flag this so I can plan a "reset your password" email.
```

---

## Phase 4 — Replace Clerk webhooks

```
Find all existing Clerk webhook handlers (user.created, user.updated,
user.deleted, etc.) in this codebase.

Replace them with:
1. A Postgres trigger (in a new migration file) on auth.users that inserts
   a matching row into public.profiles on signup (handle_new_user()
   function + trigger), replacing whatever the user.created Clerk webhook
   used to do.
2. If the Clerk webhook did anything beyond syncing basic profile fields
   (e.g. calling a third-party API, sending a welcome email), reimplement
   that in the trigger function or, if it needs to call external HTTP
   services, as a Supabase Database Webhook (Dashboard → Database →
   Webhooks) pointing at an equivalent Next.js Route Handler.
3. Remove the old Clerk webhook route and its signing-secret verification
   code once the above is confirmed working.
```

---

## Phase 5 — Storage

```
Find every place this app uploads, stores, or serves user files (avatars,
attachments, etc.) — note current storage backend (local disk, S3, Mongo
GridFS, etc.).

Migrate to Supabase Storage:
1. Create the needed buckets via a migration or dashboard (e.g. "avatars"
   public, "attachments" private).
2. Replace upload logic with supabase.storage.from(bucket).upload(...).
3. Replace file-serving/URL logic with either public URLs (public buckets)
   or supabase.storage.from(bucket).createSignedUrl(...) for private ones.
4. Write a one-off script to copy existing files from the old storage
   location into the matching Supabase bucket, preserving paths where
   possible so the DB records referencing them still resolve.
5. Add Storage RLS policies restricting uploads/reads to the owning user
   (auth.uid() = owner) unless the bucket is intentionally public.
```

---

## Phase 6 — Frontend verification (UI must not change)

```
Do a pass over every page/component that previously depended on Clerk
(sign-in page, sign-up page, user profile menu, protected route redirects,
navbar user avatar, etc.) and confirm:
- Visual output is identical to before (same markup/classes/layout).
- Only data source and auth calls changed, per Phase 3.
- No leftover Clerk imports, env vars, or provider wrappers remain anywhere
  except where intentionally kept for rollback safety.

List any component where preserving the exact UI required a workaround,
so I can review those specifically.
```

---

## Phase 7 — Row Level Security (critical, do not skip)

```
For every table created in Phase 1, write RLS policies (as a new migration)
such that:
- Users can only select/update/delete rows they own (match against
  auth.uid(), typically via a user_id/profile_id foreign key).
- Any shared/public data (if applicable) gets an explicit "read for
  everyone" policy rather than being left open by omission.
- Enable RLS on every table with `alter table X enable row level security`
  — list any table where this was NOT enabled and why, so nothing is
  accidentally left exposed.

Also write a short test script (or SQL snippet) I can run to confirm a
user can't read another user's rows via the Supabase client.
```

---

## Phase 8 — Cleanup & verification checklist

Once Phases 1–7 are confirmed working end-to-end:

- [ ] Remove `@clerk/nextjs` and any Clerk env vars from `.env`/hosting config
- [ ] Remove MongoDB connection code, Mongoose models, and the `mongodb`/`mongoose` packages
- [ ] Remove old Clerk webhook routes
- [ ] Confirm Google OAuth sign-in works end-to-end in a fresh browser session
- [ ] Confirm RLS blocks cross-user access (run the test script from Phase 7)
- [ ] Confirm Storage bucket policies match intended public/private access
- [ ] Rotate the Supabase secret key **again** post-migration if it was ever logged anywhere during testing
- [ ] Update any deployment docs/README referencing Clerk or Mongo

---

## Notes specific to your stack

- You mentioned NestJS/TypeScript/PostgreSQL experience from your ZETSOL internship — the `@supabase/ssr` + Next.js App Router pattern above is the closest equivalent for this project, but if SmartQ's backend is actually a separate NestJS API (not Next.js Route Handlers), say so and the auth/middleware prompts in Phase 3 need to target NestJS guards instead of Next.js middleware.
- If any Mongo collection uses deeply nested/variable-shape documents that don't cleanly normalize, keep those as `jsonb` columns rather than forcing a rigid schema — Postgres handles this fine and it avoids an over-engineered migration.
