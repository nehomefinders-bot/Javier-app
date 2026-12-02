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

## 4. Services to Invoice (Peter provides). WAITING ON P2

Aileen reads `services (id, name, price_cents, currency)`. Please add the FK in `0002_booking.sql`:

```sql
alter table projects add constraint projects_service_fk foreign key (service_id) references services(id);
alter table projects add constraint projects_appointment_fk foreign key (appointment_id) references appointments(id);
```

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
- Distances: Google Routes API when `GOOGLE_MAPS_API_KEY` is set; otherwise free US Census
  geocoding + OpenStreetMap (OSRM) routing. Cached per address pair.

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
- **P2/P3:** please extend this table (e.g. `prep_buffer_minutes`) instead of
  making a second services table. For the slot length use
  `estimateJob()` from `@/lib/job-time` (same result the client saw) or
  `projects.estimated_minutes`, which intake requests already have.
- Admin UI: Settings > Services & job times (`/admin/settings/services`).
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
- **Override a recommended slot:** if the chosen time is outside Mon–Sat 9am–5pm
  Eastern, overlaps a block, or overlaps another appointment, the save is
  rejected (HTTP 409) until the admin ticks "Override the recommended slots and
  book this time anyway" (`appointments.slot_override`).

### Recommended slots for the booking / inquiry form

`GET /api/appointments/slots?date=YYYY-MM-DD&minutes=60` — public, no login.
Returns only free `{ starts_at, ends_at }` times in the calendar timezone. No
client names. Default hours: Monday–Saturday 9:00–17:00 America/New_York,
Sunday closed, 30-minute starts. Migration: `0012_admin_calendar.sql`.
