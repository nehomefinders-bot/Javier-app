/**
 * The user manual shown on /admin/help (same text as the "Photography Business App: User Manual" doc).
 * Plain markdown: edit the text between the backticks.
 */
export const USER_MANUAL_MD = `## About this manual

This manual shows you how to run your photography business in the app, from the first client inquiry to the final photo download. It is written for the business owner (the **admin**). Section 10 covers what your **clients** see.

The app has two kinds of users:

| Role | Who | What they can do |
| --- | --- | --- |
| Admin | You, the photographer | Everything: bookings, clients, galleries, invoices, delivery, mileage and settings |
| Client | People you shoot for | See only their own projects, invoices and galleries; pay and download |

Every job follows the same seven steps, and each step moves the job on to the next by itself:

1. **Inquiry.** A client fills in your inquiry form and picks a service.
2. **Booking.** The request lands on your calendar as an appointment.
3. **Shoot.** After the shoot, the job joins the upload queue and the trip is logged for mileage.
4. **Upload.** You upload the photos to the client’s private gallery.
5. **Invoice.** You send an invoice with a secure card-payment link.
6. **Paid.** Stripe confirms the payment and the invoice marks itself paid.
7. **Delivered.** The gallery unlocks, the client gets a “photos ready” email and downloads in full resolution.

The golden rule: **clients only get full-resolution photos once every invoice for that project is paid**, unless you release the gallery early yourself (section 8).

## 1. Getting started

Sign in at [javier-dashboard-preview.vercel.app/login](https://javier-dashboard-preview.vercel.app/login). After you sign in, you land on the dashboard.

**Sign in with a password**

1. Enter your email and password.
2. Click **Sign in**.

**Sign in without a password (magic link)**

1. Under *Email me a sign-in link*, enter your email.
2. Click **Send magic link**.
3. Open the email and click the link. It signs you straight in.

**Forgot your password?**

1. Click **Forgot password?** on the sign-in page.
2. Enter your email and click **Send reset link**.
3. Open the email, click the link and choose a new password.

**Finding your way around**

The sidebar on the left (a menu button on a phone) holds every section. A small **teal dot** next to an item means it works with live data from your business:

| Sidebar item | What it is for |
| --- | --- |
| Dashboard | Today’s numbers and what needs you (section 3) |
| Photos | Client galleries and uploads (section 6) |
| Clients | Your client list and their projects (section 5) |
| Invoices | Creating, sending and tracking invoices (section 7) |
| Appointments | Bookings, requests and the calendar (section 4) |
| Mileage | Business trips and totals (section 9) |
| Settings | Business profile, services, scheduling, notifications, booking form and watermark (section 2) |
| Help & Tutorial | This manual and the video tutorial |

**Sign out** sits at the bottom of the sidebar. On a shared computer, always sign out when you finish.

## 2. First-time setup (Settings)

Do this once before your first client. Open **Settings** in the sidebar; the tabs along the top hold each part.

### Business Profile

What you enter here prints on every invoice and email, and shows in the client portal.

1. **General Information:** friendly business name, legal name, email, phone, website, niche, currency and time zone. Click **Update Information**.
2. **Business Logo:** click **Change logo** and pick a PNG, JPG or WebP file under 2.5 MB (about 350 × 180 px). Use a logo with dark lettering: a white logo disappears on white invoices.
3. **Business Physical Address** and **Authorized Representative:** fill in and click **Update Information** under each box.
4. Check **How it looks on an invoice** at the bottom of the page.

### Services & job times

Your service list feeds the inquiry form, the booking calendar and invoice line items.

- For each service set the **name**, **price** and **base time** (minutes on site).
- For real estate services you can add size rules: square feet included, extra minutes per extra 1,000 sq ft, and minutes per bedroom and bathroom. The form then works out the job time from the property details.
- Add-ons (for example drone or twilight photos) add their own minutes and price.
- Use the calculator on the page to test a job before you save.

### Scheduling

These rules decide which times clients can book.

- **Business hours** for each day of the week.
- **Days off** (holidays, vacations).
- **Buffers** between jobs and preparation time.
- **Maximum travel radius**, and **Google Maps travel time** so drive time between shoots is counted.

### Notifications

- **Admin notification email:** where new booking alerts go.
- **Auto-confirm online bookings:** off by default. When off, a time a client picks arrives as a *request* for you to approve. Turn it on only if you want picked times confirmed straight away.
- **Email delivery** shows whether email sending is set up and lists recent emails.

### Booking form

- Copy your **share link** to send to clients or put in your social bios.
- Copy the **embed code** to place the form on your website.
- Recent requests from the form are listed here too.

### Watermark

- Choose **logo** or **text**, then set the opacity, size and position (centre, a corner, or tiled).
- The live preview updates as you change settings.
- Click **Regenerate previews** after a change to update existing galleries. Original photos are never changed.

## 3. The dashboard

The dashboard is your home screen: it shows this month’s numbers and what needs your attention today. Every card is clickable and opens the page behind it. Times and months follow US Eastern time.

**Top row**

| Card | What it shows | Opens |
| --- | --- | --- |
| Shoots booked | Appointments this month, compared with last month | Appointments |
| Collected | Payments received this month, by the date they came in | Invoices |
| Owed to you | Money still owed on sent invoices; overdue amounts show in red | Invoices |
| Miles driven | Business miles logged this month | Mileage |

**Today at a Glance** (marked *Live*)

- **Today’s shoots:** how many shoots today, and when the next one is.
- **Deliveries:** galleries still to upload, to invoice, waiting on payment, or unlocked but not yet downloaded.
- **Unpaid invoices:** the total owed and how many are overdue.

**Details below**

- **Upcoming shoots** for the next 7 days. Requests that still need your approval carry a *request* tag.
- **Unpaid invoices:** the five oldest, with days overdue. Click a number to open it.
- **Revenue, last 6 months:** money collected each month, with shoots and miles for the last three.
- **Project pipeline:** how many projects sit at each stage, from Booked to Delivered, plus new inquiries this week.

If the live numbers can’t load (for example, a bad connection), the page shows its standard layout instead. Refresh to try again.

## 4. Inquiries, bookings and the calendar

New work arrives through your public inquiry form and lands on the **Appointments** page, already linked to a client and a project.

### How a client books

1. The client opens your form link (*Check your date*).
2. They enter their name and email, and choose **what they’re planning** (wedding, real estate, studio and so on) plus any add-ons.
3. For real estate they add the property type, square footage, bedrooms and bathrooms. The **estimated time** updates as they type.
4. They pick a date and, where offered, a time slot. Only times that fit your hours, days off, buffers and drive time are shown.
5. They send the form. The app matches or creates the client (by email), creates a project and adds the appointment.

Both you and the client get an email. With auto-confirm off, the client is told their request was **received**, not confirmed.

### The Appointments page

- **Requests:** new bookings waiting for you. Click **Confirm** to accept, or **Reschedule** to offer another time.
- **Upcoming:** confirmed shoots in date order.
- **Calendar:** month, week and agenda views. Click an appointment to open it, or click a day to add one.
- **New appointment:** add a booking yourself (a phone call, a repeat client). Pick the client and the project.
- **Block time:** mark time as unavailable (a personal appointment, travel) so clients can’t book it.
- **Slot override:** open a slot outside your usual rules for one booking.

### After the shoot

1. Open the appointment and click **Mark complete**.
2. The job moves to **Ready for upload**, and the drive is logged in Mileage.
3. It leaves the queue by itself as soon as you upload the first photo.

**Other actions:** **Cancel appointment** keeps it for your records; **Reopen** brings a cancelled or completed one back; **Resend email** sends the booking email again.

### Google Calendar

Appointments sync with your connected Google Calendar. **Sync with Google now** pulls changes straight away; otherwise the app syncs on its own. The appointment shows when it was last synced and links to it in Google.

## 5. Clients and projects

Each **client** can have many **projects** (one per job). A project holds the property address, the job details, its invoices and its gallery.

**Find a client:** open **Clients** and type a name, email or phone number in the search box.

**Add a client yourself**

1. Click **New client**.
2. Enter their name, email and phone, then save.
3. If the email already belongs to a client, the app opens that client and doesn’t make a duplicate.

**Edit client info:** open the client, change the details and save. From a gallery you can also click **Edit client info**.

**Edit a project or property address:** open the project (from the client page, or **Edit project & address** on a gallery). You can change the title, address and job details, and see the project’s invoices.

**Delete a client:** open the client and click delete, then confirm. This removes their projects, invoices, galleries **and their photo files** for good. It can’t be undone.

Forms and bookings match clients by email, so ask repeat clients to use the same email each time.

## 6. Galleries and uploads

Every project gets one private gallery. Photos go straight to private storage, so large files don’t slow anything down.

**Open or create a gallery**

- Open **Photos**. **Ready for upload** lists finished shoots; click **Upload photos** next to one.
- Or, under **New gallery**, choose a client’s project and click **Create gallery**.

**Upload photos**

1. Drag photos onto the drop area, or click it to choose files. JPG, PNG, WebP and TIFF files up to 50 MB each are accepted.
2. Wait for each photo to finish. Thumbnails and watermarked previews are made automatically.
3. The gallery status changes from *Not uploaded* to *Uploaded*.

**Invoice samples:** click the ★ on a photo to mark it as a sample. Samples appear, watermarked, with the invoice so the client sees what they’re paying for.

**Watermarked previews:** each photo gets one automatically. The gallery header counts how many are ready. After you change watermark settings, click **Regenerate previews**.

**Delete photos**

- One photo: click **Delete** under it.
- Many photos: click **Select**, tick the photos (Shift-click selects a range, **Select all** takes them all), then **Delete selected** and confirm.

**Client access:** **Remove access** hides the gallery from the client completely; **Give access** brings it back. Every change is logged.

**Gallery status at a glance**

| Status | Meaning |
| --- | --- |
| Not uploaded | No photos yet |
| Uploaded | Photos in, no invoice sent yet |
| Locked | Invoice sent and unpaid: the client sees watermarked previews only |
| Released | Unlocked: the client can download full resolution |
| Downloaded | The client has downloaded the photos |

## 7. Invoices and payments

Invoices are paid **in full only**: by card through Stripe, or marked paid by you for cash, check or bank transfer. There are no partial payments.

**Create an invoice**

1. Open the project (from the client page) and click **New invoice**, or **Create invoice** under Invoices.
2. Add line items: a description, quantity and price. Prices from your services list fill in for you. The total updates as you go.
3. Set the due date and add a note for the client if you like (for example, “Photos unlock as soon as this invoice is paid”).
4. Click **Save invoice**. It stays a **draft**, invisible to the client, until you send it.

**Send it**

1. Click **Send**. The invoice gets a number (INV-1001, INV-1002 and so on) and the gallery for that project **locks**.
2. Under **Payment link**, click **Copy** and send the link to your client by email or text. They can pay by card with no login. **Open payment page** shows you what they see.
3. The invoice also appears in the client’s portal with a **Pay now** button.

**When the client pays by card**, Stripe confirms the payment to the app, and the invoice marks itself **Paid**. You don’t need to do anything (section 8 covers what happens next).

**Cash, check or bank transfer**

1. Open the invoice.
2. Under *Paid another way?*, choose the method and add a note (a check number, for example).
3. Click **Mark paid in full**.

**Fix or cancel an invoice**

- A **draft** can be edited or deleted freely.
- A **sent** invoice that’s wrong: click **Void**, then create a new one. A voided invoice no longer counts as owed.

**Find invoices:** the Invoices page shows what’s outstanding, overdue and paid this month. Use the filters (Drafts, Outstanding, Overdue, Paid) to narrow the list.

## 8. Delivering photos

Delivery happens by itself: when every invoice on a project is paid, the gallery unlocks and the client is emailed. You only step in for exceptions.

**What happens automatically when the last invoice is paid**

1. The project changes to **Paid**.
2. The gallery unlocks (**Released**). The client now sees clean, full-resolution photos with download buttons.
3. The client gets a **“Your photos are ready”** email with a link to their gallery.
4. When they download, the gallery changes to **Downloaded** and the project to **Delivered**.

**The Delivery box** sits at the top of each gallery page and shows:

- the status (Locked, Unlocked or Downloaded), with the amount still owed when locked;
- when the “photos ready” email went out;
- the first download date and how many downloads so far;
- **History**: every unlock, release, email and first download, with dates.

**Release early** (cash on the day, a VIP, a reshoot)

1. In the Delivery box, type a reason (for example “paid cash”).
2. Leave **Email the client** ticked to send the ready email.
3. Click **Release now** and confirm.

**Undo a manual release:** click **Undo manual release**. The client goes back to watermarked previews, unless every invoice is already paid (paid galleries always stay open).

**Send the email again:** click **Resend “photos ready” email**.

**Remove access completely:** use **Remove access** on the gallery (section 6). The client then can’t open it at all, paid or not.

## 9. Mileage

The Mileage page logs your business driving and works out the estimated tax deduction. Most trips log themselves from your calendar.

**Set it up once:** under **Auto-log settings**, set your **home base** (your starting address) and choose the rate: the **IRS standard rate** for each trip’s date, or a **custom fixed rate**.

**Automatic trips:** after a shoot, the app adds a trip from your home base to the shoot address, using driving distance. Trips it isn’t sure about are flagged for you to review.

**Add a trip yourself**, choosing one of these ways:

| Way | How it works |
| --- | --- |
| Address to address | Enter the start and end addresses and click **Calculate driving miles** |
| Live GPS | Start tracking on your phone at the start of the drive and stop at the end |
| Odometer | Enter the starting and ending odometer readings |
| Manual | Type the miles yourself |

Add the date and purpose (for example “Photo shoot”), then click **Save trip**.

**Fix or remove a trip:** click **Edit trip**, change it and save, or **Remove trip**. A trip you’ve edited is never overwritten by the automatic sync.

**Totals:** the page shows total miles and the estimated deduction. This month’s miles also appear on the dashboard. Check deductions with your tax professional.

## 10. The client portal

Clients have their own private portal where they see only their own galleries, projects and invoices. Share this section with clients who need help.

**Signing in (clients)**

1. Click the link in the “photos ready” email, or go to the app’s sign-in page.
2. Under *Email me a sign-in link*, enter the same email used for the booking and click **Send magic link**.
3. Open the email and click the link. No password is needed.

**What clients see**

- **Your galleries:** a card for each gallery with a cover photo and its status: *Locked*, *Ready* or *Downloaded*.
- **Your projects:** each job and its status.
- **Your invoices:** each invoice with a **Pay now** button while it’s due.

**Paying an invoice**

1. Click **Pay now** (or open the payment link you sent).
2. Click **Pay securely**. Stripe’s checkout page opens.
3. Enter card details and pay. The invoice shows as paid within moments.

**Viewing and downloading photos**

- **Before payment:** watermarked previews only, a note that the gallery unlocks after payment, and a Pay button.
- **After payment:** clean photos. Click a photo to open it larger, **Download** to save one, or **Download all** to save the whole gallery as a single zip file.
- On Chrome and Edge, Download all asks where to save the zip and writes it straight to disk. On Safari and Firefox, the zip is built first and then saved, which can take a minute for large galleries.

## 11. Troubleshooting and FAQ

| Problem | What to do |
| --- | --- |
| The magic link email doesn’t arrive | Check spam and promotions. Wait a minute and send again; only the newest link works. Make sure the email matches the booking. |
| A magic link opens the sign-in page again | The link was already used or has expired. Request a new one and open it in the same browser. |
| Clients aren’t getting emails | Until your own email domain is verified with the email service, emails only reach the account owner. **Settings › Notifications** shows whether email is set up. |
| The client paid but the gallery is still locked | Check the project for another unpaid invoice: every invoice must be paid. Payments can take a minute to arrive from Stripe. |
| “Online payment isn’t available right now” | Card payments aren’t connected. Your app administrator needs to check the Stripe keys. |
| A client can’t see their gallery | Check that **Give access** is on for that gallery, and that they signed in with the email on their client record. |
| Watermarks don’t show on old photos | Click **Regenerate previews** on the gallery. |
| My logo is invisible on invoices | It’s probably white. Upload a version with dark lettering. |
| A booking time I expected isn’t offered | Check business hours, days off, buffers and blocked time, or use **Slot override**. |
| A trip has the wrong miles | Click **Edit trip** and fix it; edited trips are never overwritten. |

**Can a client pay part of an invoice?** No. Invoices are paid in full. For a deposit, send it as its own invoice.

**Can I delete a sent invoice?** No; **Void** it instead so there is a record. Drafts can be deleted.

**Do clients need an account or password?** No. They sign in with a one-time link sent to their email.

**Are my original photos ever changed?** No. Watermarks are applied to separate preview copies only.

**Can I use the app on my phone?** Yes. Every page works on a phone; the sidebar becomes a menu button.
`;
