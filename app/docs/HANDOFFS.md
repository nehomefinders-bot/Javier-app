# Integration handoffs: Aileen and Peter

Status of each handoff point from the Technical Scope. Build against
the contract below, and use mock data until the other side is ready.

## 1. Booking to Customer (Aileen provides). READY

Inside the app, call the function directly from the booking form's server action:

```ts
import { matchOrCreateCustomer } from "@/lib/customers";

const { customer_id, project_id, matched } = await matchOrCreateCustomer({
  name, email, phone, address,
  service_id,       // your services.id
  service_name,     // used for the project title
  appointment_id,   // your appointments.id, if already created
});
```

Over HTTP: `POST /api/customers/match-or-create` with header
`x-internal-secret: $INTERNAL_API_SECRET`. Server side only. Never put the secret in the browser.

- Returns `201` when a new customer was created, `200` when one was matched (by email, then by phone).
- Always creates a new project with status `booked`.
- Returns `422` with field errors for bad input.

## 2. Appointments to Dashboard (Peter provides). READY (P6 feed + admin calendar)

Aileen needs: `getUpcomingAppointments({ from, to, customerId?, readyForUpload?, limit? })`
returning `{ id, type, service_name, title, starts_at, ends_at, all_day, status, customer_id, project_id, address, ready_for_upload }[]`.
Used on the dashboard and in the customer profile's "Appointment history" section.
(`type` is the same as `service_name`.) Cancelled appointments are left out.

HTTP feed: `GET /api/appointments/upcoming?days=14&limit=50&ready_for_upload=1`
(optional `from` / `to` ISO timestamps). Auth: signed-in admin, or header
`x-internal-secret: $INTERNAL_API_SECRET`.

```json
{
  "from": "…",
  "to": "…",
  "count": 2,
  "appointments": [
    {
      "id": "…",
      "type": "Real Estate Photos",
      "service_name": "Real Estate Photos",
      "title": "Real Estate Photos – 12 Elm St",
      "starts_at": "2026-12-10T15:00:00.000Z",
      "ends_at": "2026-12-10T17:00:00.000Z",
      "all_day": false,
      "status": "scheduled",
      "customer_id": "…",
      "project_id": "…",
      "address": "12 Elm St, Fall River, MA",
      "ready_for_upload": false
    }
  ]
}
```

Built: `getUpcomingAppointments` in `src/lib/calendar/appointments.ts`. Table
`appointments` (migrations 0008, 0012); customers can read their own rows through
RLS (`appointments_own`).

## 3. Job complete to Upload queue (Peter writes, Aileen reads). READY (P6)

When the admin marks an appointment complete (Appointments page, or the edit
panel): the appointment gets `status = 'completed'` and `ready_for_upload = true`,
the linked project gets `ready_for_upload = true`, and if the project is still
`booked` its status becomes `shot`. Mileage auto-log still runs.

The A5 gallery queue lists `projects where ready_for_upload and status = 'shot'`.
The Appointments page can also filter by "Ready for upload".

Aileen can clear the flag when a gallery is created:

`POST /api/appointments/ready-for-upload`
Auth: signed-in admin, or `x-internal-secret: $INTERNAL_API_SECRET`.
Body: `{ "appointment_id": "…", "ready_for_upload": false }` or `{ "project_id": "…", "ready_for_upload": false }`.

The flag is also cleared automatically when the first photo is uploaded to the
project's gallery (`refreshGalleryStatus`).

## 4. Services to Invoice (Peter provides). READY (P2 / Contract G)

Pricing lives on the existing `public.services` catalog (`base_price_cents`, `currency`, default `usd`).
Prices are **not** invented: current rows are $0 until Jackie fills them in on
Settings > Services & job times (`/admin/settings/services`). Treat `price_cents = 0`
as “not set,” not as a free service.

Aileen (or any other module) can read the catalog two ways:

1. **Same app:** `import { listServiceCatalog, getServiceCatalogItem } from "@/lib/services"`.
2. **HTTP:** `GET /api/services` and `GET /api/services/[id]`.

Auth for the HTTP endpoints: signed-in admin session, **or** header
`x-internal-secret` matching `INTERNAL_API_SECRET`. Query `?active=1` on the
list endpoint returns only active services.

Response shape (list wraps `{ services: [...] }`, one wraps `{ service: {...} }`):

```json
{
  "id": "uuid",
  "name": "Real Estate",
  "description": null,
  "category": "real_estate",
  "price_cents": 0,
  "base_price_cents": 0,
  "currency": "usd",
  "duration_minutes": 60,
  "base_minutes": 60,
  "prep_buffer_minutes": 0,
  "active": true,
  "sort_order": 6
}
```

`price_cents` is the contract field (alias of `base_price_cents`).
`duration_minutes` is the catalog job length (alias of `base_minutes`).
`prep_buffer_minutes` is added to that length (or to a passed estimate) when
building recommended booking slots; it is not on-site time.

The `projects.service_id` foreign key already exists (Aileen, 0013). The
appointment FK is also in place. Migration for prep buffer, currency, and
scheduling settings: `0014_scheduling_settings.sql`.

## 5. Marked photos to Watermark to Invoice and locked gallery. READY (P7 built)

- Aileen's gallery sets `photos.is_sample = true` on the photos the admin marks
  (star toggle on `/admin/galleries/{id}`).
- Peter's watermark service reads the original at `photos.original_path` with the service role,
  writes the preview to `storagePaths.preview(customerId, projectId, photoId)` (from `@/lib/storage`),
  and sets `photos.preview_path`. The original is never overwritten.
- Previews are made for **every** uploaded photo (on upload, and when you press
  Regenerate), because a locked gallery shows watermarked previews only. Samples
  are the subset used in the invoice email.
- Everyone serves files through `/api/files/{photoId}?v=preview` in the app.
  Never sign original URLs from UI code. Invoice emails may use the signed
  preview URLs from the endpoint below (preview files only).

### Watermark settings and regenerate

- Admin: Settings > Watermark (`/admin/settings/watermark`). Logo or text, opacity,
  position (center, four corners, tiled), size. Live preview uses a stand-in image.
  Default logo is the Javier Rosa Photography logo (replaceable). Changing settings
  does not rewrite existing previews until you press **Regenerate**.
- Per-gallery regenerate is on the gallery page. Migration: `0010_watermark.sql`
  (`watermark_settings`, plus `photos.watermarked_at` / `watermark_hash`).
- Code: `src/lib/watermark/{apply,generate,samples,settings,types}.ts`.

### Internal API (invoice email) — preview URLs only

`GET /api/watermark/samples?gallery_id=` *or* `project_id=` *or* `customer_id=`

Optional: `samples_only=1` (default: invoice samples only), `samples_only=0` (every
photo that has a watermarked preview, for a locked gallery), `ttl=3600` (seconds,
max 3600), `limit=40`.

Auth: signed-in admin, **or** header `x-internal-secret: $INTERNAL_API_SECRET`.

Response:

```json
{
  "ok": true,
  "kind": "preview",
  "ttl_seconds": 3600,
  "samples_only": true,
  "galleries": [
    {
      "gallery_id": "…",
      "project_id": "…",
      "customer_id": "…",
      "title": "…",
      "photos": [
        { "photo_id": "…", "filename": "front.jpg", "is_sample": true, "url": "https://…signed-preview-only…" }
      ]
    }
  ]
}
```

`url` is a short-lived signed URL of the **watermarked preview** (`preview_path`).
Original and thumbnail paths are never signed or returned.

### Helper for the locked customer gallery view

```ts
import { getLockedGalleryPreviewLinks } from "@/lib/watermark/samples";
const photos = await getLockedGalleryPreviewLinks(galleryId);
// [{ photo_id, filename, is_sample, href: "/api/files/{id}?v=preview" }]
```

`/api/files/{id}?v=preview` already refuses originals and thumbs while the
gallery is locked. Aileen can also keep using `sampleUrlsForProject(projectId)`
from `@/lib/invoices` (now backed by the same helper).


## 6. Trips to Activity overview (Peter provides). READY (P8 built)

Inside the app (server side, after the admin check):

```ts
import { getMonthlyMileage } from "@/lib/mileage/data";
const months = await getMonthlyMileage({ year: 2026 }); // [{ month: "2026-01", miles: 0 }, ... 12 rows]
```

Over HTTP: `GET /api/mileage/monthly?year=2026` (signed-in admin, or header
`x-internal-secret: $INTERNAL_API_SECRET`) returns
`{ year, rate_per_mile, months: [{ month, miles }], total_miles, deduction }`.
SQL: `select * from mileage_monthly` (view, admin RLS).

### Mileage tracker notes (P8)

- Page: `/admin/mileage` (sidebar "Mileage"). Tables in `supabase/migrations/0004_mileage.sql` and `0006_mileage_irs_rates.sql` (Peter: next even number is 0008).
- Deductions use the IRS rate on each trip date by default (2026: 72.5c Jan-Jun, 76c Jul-Dec), from `IRS_BUSINESS_RATES` in `src/lib/mileage/types.ts`.
- Auto-log: every completed appointment with a street address becomes a trip
  (home base -> shoot(s) -> home, chained per day), measured with driving distance.
  Sources: the shoot calendar's iCal feed (set on the Mileage page), Peter's
  `appointments` table once P6 exists (`status = 'completed'`, `address`, `starts_at`,
  `ends_at`), and `POST /api/mileage/appointment-complete`
  (`{ appointment_id, address, starts_at, ends_at?, title? }`, `x-internal-secret`).
  P6 "mark complete" should call that endpoint (or `syncMileage()` from `@/lib/mileage/sync`).
- Runs: daily Vercel cron (`app/vercel.json`, needs `CRON_SECRET`), on opening the page, and "Sync now".
- Distances and travel times: see **Travel time integration (P4)** below. Same
  cache, cap, and fallback chain as the availability engine. The UI labels
  times as estimates (Google / OSRM / default).

## Shared rules

- Every protected route calls `getSession()` plus a check from `@/lib/access` (or `requireAdmin()` in admin pages and actions).
- `createAdminClient()` bypasses RLS. Only use it after the access check passes.
- Migrations are numbered: Aileen uses odd numbers (0001, 0003, ...) and Peter uses even numbers (0002, 0004, ...), so the two of you never clash.

## Note for new tables (Peter too)

This Supabase project does NOT auto-grant table access to API roles. Every
new table needs, besides RLS:

```sql
grant select, insert, update, delete on public.<table> to authenticated, service_role;
```

Without it, queries fail with "permission denied for table".

## Business Profile (Aileen). READY

Settings > Business Profile (`/admin/settings`) stores the business name, legal
name, email, phone, website, logo, address and authorized representative in
`public.business_profile` (one row). Read it on the server with:

```ts
import { getBusinessProfile, addressLines } from "@/lib/business-profile";
const profile = await getBusinessProfile(); // profile.logo_url, profile.email, ...
```

The logo is in the public `branding` bucket, so `logo_url` works in emails.
Use it for any email or document that needs the business details (e.g. booking
confirmations).

## Galleries and uploads (A5, Aileen). READY

- Photos page: `/admin/galleries`. Gallery page: `/admin/galleries/{id}`.
- Upload queue shows projects with `ready_for_upload = true` or status `shot`
  that have no photos yet (handoff 3).
- Photos upload straight to the private `photos` bucket; each finished photo
  has `status = 'uploaded'`, a thumbnail (`thumb_path`) and `is_sample`.
- **Watermark (P7, Peter). READY:** watermarked previews for each uploaded
  photo, written to `storagePaths.preview(...)` (`photos.preview_path`).
  Settings at `/admin/settings/watermark`. Locked galleries show customers only
  `preview_path` files. Contract: see handoff 5 above.

## Invoices and Stripe (A6, Aileen). READY

- Admin: `/admin/invoices`, `/admin/invoices/{id}`. Client pay page: `/pay/{pay_token}` (no login).
- Full payment only. Paid in full (Stripe webhook or "Mark paid") -> invoice
  `paid`, project `paid`, gallery `released` (photos unlock).
- Handoff 4 (Services -> Invoice): once `services` exists, the invoice editor
  can prefill a line from the project's service price.

## Services, job times and the intake form (Aileen). READY. Peter, please read

- `public.services` is the single list of services (created in 0013). It
  has the fields from handoff 4 (`id`, `name`, `base_price_cents`) plus
  job-time rules: `base_minutes`, `uses_property_details`, `sqft_included`,
  `minutes_per_extra_1000_sqft`, `minutes_per_bedroom`, `minutes_per_bathroom`.
  `service_addons` holds add-ons with their own minutes/price.
- **P2:** extended this table with `prep_buffer_minutes` and `currency`
  (migration `0014_scheduling_settings.sql`). No second services table.
  Slot length is the job duration (`minutes` query, otherwise
  `services.base_minutes`, or `estimateJob()` / `projects.estimated_minutes`
  when the caller passes them) plus `prep_buffer_minutes`.
- Admin UI: Settings > Services & job times (`/admin/settings/services`)
  and Settings > Scheduling (`/admin/settings/scheduling`).
- Public intake form: `/start` (`?embed=1` for iframes). It matches/creates
  the client and creates a `booked` project with `source = 'intake'`,
  `estimated_minutes` and `property_details`. Requests: Settings > Intake form.
- `projects.service_id` now has a foreign key to `services`.

### Update: inquiry form ("Check your date")
- `/start` now matches Javier's website inquiry design and allows several
  services per inquiry (`answers.services`, `property_details.services`).
  The project gets the first chosen service as `service_id`; estimates add up.
- Services on the form: Wedding Photos, Wedding Film, Elopement, Engagement,
  Studio Session, Real Estate, Commercial Video (0015). New category `wedding`.
- Wedding fields saved in `projects.property_details`: `partner_name`,
  `event_date`, `venue`, `guest_count`. Use `event_date` for the booking calendar.


## Google Calendar sync (Peter, P5/P6). READY IN CODE, TEMP CALENDAR, NEEDS JACKIE'S SETUP

**TEMP:** the app syncs with a calendar in New England Home Finders' Google account
(nehomefinders@gmail.com) until Javier's own Google account is ready. The UI shows a
"TEMP – using New England Home Finders calendar; will switch to Javier's own Google
account" badge on Appointments and Mileage.

**One place to switch (env vars only, no code change):**

| Env var | TEMP value | Later |
|---|---|---|
| `GOOGLE_CALENDAR_ID` | id of the "Javier Bookings (TEMP)" calendar in nehomefinders@gmail.com | Javier's calendar id |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | service account key; calendar shared with its email ("Make changes to events") | same key, Javier shares his calendar with the same email |
| `GOOGLE_CALENDAR_ICS_URL` | optional read-only fallback (secret iCal address) | Javier's |
| `CALENDAR_ACCOUNT_LABEL` | default "New England Home Finders (nehomefinders@gmail.com)" | "Javier Rosa (…)" |
| `CALENDAR_TEMP` | default `true` (shows the badge) | `false` |

Code: `src/lib/calendar/{config,google,appointments,sync,types}.ts`, page `/admin/appointments`,
API `/api/appointments`, `/api/appointments/:id`, `/api/calendar/sync`.

How it flows:

- **Inquiry form → calendar.** `submitIntake()` calls `createRequestFromIntake()` after
  saving. A request with a date becomes an appointment with status `requested` and an
  all-day *tentative* event "REQUEST – service – names" on the calendar. It never throws,
  so the client's form can't fail because of the calendar. Requests without a date stay
  in intake_submissions only.
- **Dashboard → calendar.** New / edited / confirmed / completed / cancelled appointments
  are written to Google right away (insert or patch). Nothing is ever deleted: cancelled
  shows as "CANCELLED – …" and free time. `sendUpdates=none`, no attendees, so Google never
  sends invitations.
- **Calendar → dashboard.** Events added straight in Google become appointments
  (`source = 'google'`). Events made by the app carry `extendedProperties.private.jrAppointmentId`;
  if moved or edited in Google, the new time/place/title comes back; deleted in Google →
  marked cancelled. Local unsynced edits win over the calendar copy.
- **When it runs:** "Sync with Google now" button, the daily cron (`/api/mileage/sync`
  runs calendar sync first, then mileage), every mileage sync, and instantly on each change
  made in the dashboard. Hobby plan = cron once a day.
- **Mileage.** The mileage auto-log reads `appointments` that are completed, or scheduled
  and already over, with an address (all-day ones are skipped). When a calendar is connected
  the mileage-only "calendar feed URL" setting is ignored so trips aren't logged twice.
- **Modes:** `google` (service account + calendar id: two-way), `ics` (secret iCal URL only:
  read-only), `off` (nothing set: dashboard-only, everything still works locally).

### Status (Dec 1, 2026): TEMP calendar connected VIEW-ONLY
`GOOGLE_CALENDAR_ICS_URL` (secret iCal address of "Javier Bookings (TEMP)" on
nehomefinders@gmail.com) and `GOOGLE_CALENDAR_ID` are set in Vercel, so the app runs in
`ics` mode: Google → dashboard only. Dashboard-made appointments and inquiry requests stay
in the dashboard until `GOOGLE_SERVICE_ACCOUNT_JSON` is added (then it switches to two-way).


## Admin calendar, blocked time and recommended slots (Peter, P6). READY

The Appointments page (`/admin/appointments`) has Day, Week, Month and Agenda
views (TEMP badge and Google read-sync unchanged). The admin can:

- **Block time** (creates an `availability_blocks` row). Blocks show on the
  calendar and are omitted from recommended booking slots. Removing a block is
  a soft remove (`deleted_at`); the row is kept.
- **Reschedule or cancel** from the calendar/edit panel (cancel never deletes
  the appointment).
- **Override a recommended slot:** if the chosen time is outside the hours
  (or on a day off) from Settings > Scheduling, overlaps a block, does not
  leave enough travel time between jobs, or overlaps another appointment,
  the save is rejected (HTTP 409) until the admin ticks "Override the
  recommended slots and book this time anyway" (`appointments.slot_override`).
  That flag may bypass hours, days off, blocks, and travel-time rules. It
  may also double-book, but only when it is ticked — two customers cannot
  silently take the same slot. A Postgres trigger with a transaction
  advisory lock enforces this on every save (admin create/edit/reschedule,
  public/booking, and intake). Google Calendar imports are stored even if
  they already overlap in the feed, so they still block new bookings.
- A travel-radius **warning** (not a hard block) is returned on create/update
  as `travel_warning` when the appointment address is farther than
  `scheduling_settings.max_travel_miles` from the mileage home address. If
  either value is unset, nothing is shown.

### Recommended slots for the booking / inquiry form

Public, no login. Always computed live from current data (no stale cache;
`Cache-Control: no-store`). No client names.

- One day: `GET /api/appointments/slots?date=YYYY-MM-DD&minutes=60&service_id=<uuid>&address=`
- A window (inclusive, max 31 days): `GET /api/appointments/slots?from=YYYY-MM-DD&to=YYYY-MM-DD&minutes=60&service_id=<uuid>&address=`

The range response is `{ from, to, duration_minutes, timezone, days: [ ...one-day payloads ] }`.
Each day includes `slots: [{ starts_at, ends_at, travel_minutes_before, travel_minutes_after, travel_assumed }]`,
plus `closed`, `buffer_minutes`, `default_travel_minutes`, and a day-level `travel_assumed` flag.

Hours, days off, the gap between jobs, the start interval, and the default
travel time come from `public.scheduling_settings`. Slot length is the service
duration (or `minutes`) plus `prep_buffer_minutes` when `service_id` is given.
Busy times include existing scheduled/completed appointments (including events
synced from the connected Google Calendar into `appointments`) and P6
availability blocks. Requested all-day inquiry holds do not block a clock time.

Migrations: `0012_admin_calendar.sql`, `0014_scheduling_settings.sql`,
`0016_availability_engine.sql`.

### Scheduling settings (Peter, P2 / Contract G). READY

- Admin UI: Settings > Scheduling (`/admin/settings/scheduling`) and the
  existing Services & job times page (prep buffer + price + deactivate).
- `scheduling_settings` is a single row (`id = 1`): per-weekday hours, days
  off (dates or inclusive ranges), `buffer_minutes` between jobs,
  `default_travel_minutes`, `use_google_maps`, `google_routes_daily_cap`,
  `slot_interval_minutes`, `max_travel_miles`, and timezone.
- Travel radius is stored even when the mileage home address is not set yet.
  The warning uses the existing mileage geocoder and a straight-line distance
  when both a home address and a radius are present.

### Availability engine (Peter, P3 / Contract D). READY

Open slots are the times that fit all of: service duration + prep buffer,
business hours and days off, existing appointments (including the connected
calendar's busy events already synced into `appointments`), blocked time,
the default buffer between jobs, and travel time from the previous job and
to the next job.

**Travel / buffer rule:** the gap kept after a job (and before the next job)
is `max(buffer_minutes, travel_minutes)`. The two are never added together.
Example: a shoot at 2:00 PM lasting 2 hours ends at 4:00 PM; with 1 hour of
travel the next slot is 5:00 PM; with 30 minutes of travel it is 4:30 PM.
Travel uses the P4 travel service (below). If there is no previous job, drive
time from the mileage home address is used as the “before” leg when a home
address is set. If an address is missing or cannot be routed,
`default_travel_minutes` is used and the result is flagged `travel_assumed`.
Each slot also includes `travel_source_before` / `travel_source_after`
(`google` | `osrm` | `default`).

Saving a booking runs a server-side overlap check (Postgres trigger +
advisory lock) so two customers cannot take the same slot. Conflicts return
HTTP 409 with a clear message. The admin override from P6 still works as
described above.

### Travel time integration (Peter, P4 / Contract D). READY

Drive time is estimated between job addresses and from the mileage home
address (`mileage_settings.home_address`).

**Fallback order:** (1) a fresh cache row for the normalized address pair,
(2) Google Routes API if a key is set, “Use Google Maps for travel time” is
on, and the daily cap is not reached, (3) OSRM via the existing Census /
OpenStreetMap geocoder, (4) `default_travel_minutes`, flagged `assumed`.
The source (`google` | `osrm` | `default`) is recorded on the result and
shown in the UI as an estimate, e.g. `~25 min est.` with the tooltip
“Estimated drive time; source: Google/OSRM/default”. Default-only estimates
are labeled `~30 min est. (default)`.

**Google call (when the key is present):**
`POST https://routes.googleapis.com/directions/v2:computeRoutes` with
`routingPreference: TRAFFIC_UNAWARE` (cheapest Compute Routes SKU; no live
traffic), field mask `routes.duration,routes.distanceMeters` only, 8-second
timeout, and a concurrency limit of 2. Do not use `TRAFFIC_AWARE`.

**Cache and cost guards:** reuse and extend `mileage_route_cache` (plus
`mileage_geocode_cache`). `fetched_at` is the freshness timestamp. A pair
is not sent to Google again within **30 days**. Daily Google calls are
counted in `mileage_google_routes_usage` (America/New_York date) and capped
by `scheduling_settings.google_routes_daily_cap` (default 200) via
`claim_google_routes_call`. The toggle is `use_google_maps` (default on,
effective only if a key exists). Settings > Scheduling shows whether a key
is **configured** or **not configured** — never the key value — and today’s
call count.

`POST /api/travel/estimate` `{ from?, to, from_home? }` (admin or
`x-internal-secret`) returns minutes, source, assumed, cached, and the
display label. Mileage `POST /api/mileage/distance` uses the same service.
The availability engine and `drivingLeg()` share this path.

Migration: `0018_travel_time.sql`.

**How Jackie turns Google on** (the key can incur cost; do not add a key
in code):

1. In Google Cloud, create or pick a project and enable the **Routes API**
   (not the legacy Directions API).
2. Create an API key and **restrict it to the Routes API only**.
3. Set a Cloud billing budget and a quota cap so a bug cannot run up charges.
4. In Vercel (project `javier-dashboard-preview`), add
   `GOOGLE_MAPS_API_KEY` for Preview and Production. The app starts using
   Google automatically; no code change is needed.
5. Leave **Use Google Maps for travel time** on in Settings > Scheduling,
   and review the daily cap (default 200).

Local development: same variable in `.env.local` (see `.env.example`).

### Public booking form (Peter, P1 / Contracts D, A)

`/start` is the public "Check your date" form. After the customer chooses
service(s) (and a property address when the service needs one) and a date,
it loads open times from `GET /api/appointments/slots` for that day. Times
are shown in Eastern. The date picker looks 14 days ahead. If a day has no
open times, the form says so and invites another date. If slots cannot be
loaded, the customer can still send a date request (no timed appointment)
and the copy makes that clear.

On submit the server re-validates the slot, then creates a customer, a
project (status Booked), an intake row, and a real appointment via the P3
path (no slot override). The appointment is `requested` unless
**Auto-confirm online bookings** is on in Settings > Notifications, in
which case it is `scheduled`. Customer email wording matches that
("request received" vs "confirmed"). A 409 / overlap returns
"That time was just taken, please pick another." and the form reloads
times. When a timed slot is booked, the all-day inquiry REQUEST is not
also created. `POST /api/bookings` is the same save path as the form.

**Email (Resend):** `RESEND_API_KEY` and optional `EMAIL_FROM` (default
`Javier Rosa Photography <onboarding@resend.dev>`). The customer gets a
confirmation (service, date/time Eastern, address, what happens next,
reply-to the admin notification address). The admin gets a notice at
Settings > Notifications (default `nehomefinders@gmail.com`) with a link
to `/admin/appointments`. Email failure never fails the booking; status is
stored on `email_log` and on the appointment (`sent`, `partial`, `failed`,
or `skipped_no_key`) and shown on the Appointments board. With no key,
emails are skipped and marked "not sent (no key)".

**Important:** `onboarding@resend.dev` can only deliver to the Resend
account owner's email. To email real customers, verify a domain in Resend
and set `EMAIL_FROM` to an address on that domain (local `.env.local` and
Vercel Preview + Production).

New settings (Settings > Notifications): notification email and
auto-confirm (default off). Migration: `0020_public_booking.sql`. Timed
`requested` appointments now count as busy (all-day inquiry holds still
do not block a clock time).

## A7 Payment-controlled delivery (Aileen), migration 0023

- **Client gallery:** `/portal/galleries/{id}`. Locked = your watermarked previews only (`photos.preview_path`) plus Pay buttons. Unlocked = clean thumbnails, per-photo download, and **Download all** (browser-side zip via `client-zip`; files come from short-lived signed URLs returned by `GET /api/galleries/{id}/download`).
- **Unlock rule unchanged:** `gallery_is_unlocked()` (every invoice paid, or `released_at` set). `settleIfPaid` now calls `releaseGallery()` in `src/lib/delivery.ts`.
- **"Your photos are ready" email:** `sendGalleryReadyEmail()` sends through Resend and logs to your `email_log` with the new kind `gallery_ready` and new column `email_log.gallery_id`. Reuses `emailFromAddress()`, `resendConfigured()`, `publicSiteUrl()` from `src/lib/email/send.ts`.
- **Manual release / undo / resend email:** Delivery panel on `/admin/galleries/{id}`. Logged in `gallery_access_log` (new actions `download`, `ready_email`).
- **Downloaded:** a client download sets `galleries.delivery_status = 'downloaded'`, `first_downloaded_at`, `download_count`, and the project to `delivered`. Admin downloads are not counted.

## A4 Business dashboard (Aileen)

- `GET /api/dashboard/summary` (admin only) → `getDashboardSummary()` in `src/lib/dashboard.ts`. Eastern time for "today" and "this month".
- Reads your tables: `appointments` (bookings per month, next 7 days, `ready_for_upload` queue), `mileage_trips` (miles per month, `deleted_at` excluded), `intake_submissions` (new inquiries this week).
- The dashboard home (`/index.html`) gets `public/dashboard-live.js`, injected by `scripts/copy-demo.mjs` like `app-bridge.js`. It swaps the top stats and "Today at a Glance" for live numbers and hides the DEMO appointments panel. If the API fails, the original design stays.

## Removing DEMO sample data

Sample rows added so every live admin tab looks populated are flagged `is_demo = true` (migration `0024_demo_flag.sql`) and labeled **DEMO** in names, titles, notes, and a tan DEMO badge in the UI.

They use blank emails, `email_status` null, appointment `source = admin`, and `sync_state = local_only`. Calendar sync and resend skip `is_demo` so these rows are never pushed to Google Calendar and never emailed.

To remove them (after a SELECT to confirm you are only touching demo rows), run this in the Supabase SQL editor. It never deletes `is_demo = false` rows, the four real customers, Google-imported events, or `TEST - TEMP`.

```sql
-- Preview first
select 'customers' as t, id, full_name as label from public.customers where is_demo
union all select 'projects', id, title from public.projects where is_demo
union all select 'appointments', id, title from public.appointments where is_demo
union all select 'galleries', id, title from public.galleries where is_demo
union all select 'invoices', id, number from public.invoices where is_demo
union all select 'mileage', id, purpose from public.mileage_trips where is_demo
union all select 'intake', id, coalesce(answers->>'name','') from public.intake_submissions where is_demo
union all select 'blocks', id, title from public.availability_blocks where is_demo;

-- Then delete, FK-safe order
update public.projects set appointment_id = null where is_demo;

delete from public.payments
  where invoice_id in (select id from public.invoices where is_demo)
     or invoice_id in (select i.id from public.invoices i
                       join public.customers c on c.id = i.customer_id where c.is_demo);

delete from public.invoice_items
  where invoice_id in (select id from public.invoices where is_demo);

delete from public.photos
  where gallery_id in (select id from public.galleries where is_demo);

delete from public.email_log
  where appointment_id in (select id from public.appointments where is_demo)
     or submission_id in (select id from public.intake_submissions where is_demo)
     or gallery_id in (select id from public.galleries where is_demo);

delete from public.gallery_access_log
  where gallery_id in (select id from public.galleries where is_demo);

delete from public.invoices where is_demo;
delete from public.galleries where is_demo;
delete from public.mileage_trips where is_demo;
delete from public.availability_blocks where is_demo;
delete from public.appointments where is_demo;
delete from public.intake_submissions where is_demo;
delete from public.projects where is_demo;
delete from public.customer_addresses
  where customer_id in (select id from public.customers where is_demo);
delete from public.customers where is_demo;
```

Seed SQL (idempotent, fixed UUIDs) lives at `supabase/demo_seed.sql`. Do not re-apply it unless you intend to restore the sample rows.

Static dashboard sections in `src/index.html` (Pricing Sheets, Contracts, Demo proof, Storage, and any hidden static tabs) already show built-in sample/DEMO UI and are not stored in Supabase. The dashboard home now also shows live counts from `GET /api/dashboard/summary` (demo appointments and trips are excluded).

## Help & Tutorial page (Aileen)

- `/admin/help` (admin only): the video tutorial (`public/help/app-tutorial.mp4`, with poster) and the user manual rendered from `src/content/user-manual.ts` (markdown, via `marked`). "Help & Tutorial" is the last sidebar item on every page (`HELP_ITEM` in nav-items.ts, and app-bridge.js on the dashboard).
- `.mp4` files are now skipped by the middleware matcher, like images.

## Live Map (`/admin/map`), migration 0026

- 3D map (MapLibre GL JS + OpenFreeMap vector tiles, no API key) showing Javier's last shared location, the next shoot, and stops for today, the next 7 days, and DEMO appointments.
- Location is opt-in only: it is saved to `location_pings` only while an admin presses **Share my location** with the page open (at most once every 20 s). Nothing is tracked in the background.
- With no real ping, the latest DEMO ping (or a built-in DEMO Fall River position) is shown and labeled DEMO.
- Demo cleanup: `delete from public.location_pings where is_demo; delete from public.appointments where id in ('c4444444-4444-4444-8444-444444444441','c4444444-4444-4444-8444-444444444442');`
