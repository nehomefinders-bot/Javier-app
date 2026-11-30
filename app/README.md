# Javier Rosa Photography: business app

The real app (Next.js + Supabase + Stripe), deployed as the Vercel project
`javier-dashboard-preview` (Root Directory: `app`).

The static demo dashboard still lives in `/src` and is still served at the
homepage: `scripts/copy-demo.mjs` copies it into `public/` on every build.
Edit the demo in `/src`, not in `public/`. The real app is at `/login`,
`/admin` and `/portal`.

## Who owns what

- **Aileen:** auth and roles, the central access check, storage and signed URLs, customers, dashboard, galleries, invoices, Stripe and the payment lock (A1 to A8).
- **Peter:** booking form, services and settings, availability, travel time, calendar sync, admin calendar, watermark and mileage (P1 to P8).

See `docs/HANDOFFS.md` for the six integration points.

## One-time setup

1. **Supabase project.** Create one at supabase.com (US region, close to the client).
   Under SQL Editor, run `supabase/migrations/0001_foundation.sql`.
   Peter then runs his `0002_booking.sql`.
2. **Auth settings** (Supabase > Authentication > URL Configuration):
   - Site URL: the production URL of this app
   - Redirect URLs: `http://localhost:3000/auth/callback`, `https://*-<team>.vercel.app/auth/callback`, `https://<prod-domain>/auth/callback`
3. **Make the photographer an admin.** Javier signs in once with a magic link, then run:
   ```sql
   update public.profiles set role = 'admin' where email = 'javier@example.com';
   ```
4. **Vercel** (project `javier-dashboard-preview`):
   - Root Directory: `app`, Framework: Next.js
   - Environment variables: every key from `.env.example`, for Preview and Production.
   - Each branch push gets its own preview URL. `main` deploys to production.

## Local dev

```bash
cd app
cp .env.example .env.local   # fill in the Supabase keys
npm install
npm run dev
```

## Rules that keep photos safe

- The `photos` bucket is private and has no storage policies. Nobody reads files directly.
- Every file goes through `GET /api/files/{photoId}?v=original|preview|thumb`. That route runs
  `canAccessPhoto()` in `src/lib/access.ts`, then redirects to a URL that expires
  in `SIGNED_URL_TTL_SECONDS`.
- While a gallery is locked (any unpaid balance and no manual release), customers only get
  the watermarked `preview`. Originals and thumbs are refused with a 403.
- RLS is on for every table as a second layer. Customers can read only their own rows and
  can't write anything directly.
- `SUPABASE_SERVICE_ROLE_KEY` is only used in files marked `server-only`.

## Database test

`supabase/tests/` documents the checks run against the migration: the lock rules,
cross-customer isolation and the private bucket.
