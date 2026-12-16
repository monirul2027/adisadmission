# Automatic Admission Date (database-set, shown on print form and dashboard)

## What you will get

- Every admission application carries an Admission Date that the database fills in by itself at the moment of submission.
- Nobody types it: it does not appear while filling the form, and it cannot be changed afterwards from the app.
- It appears on the submitted / printed Admission Form and as a new "Admission Date" column right after "Phone Number" in the Admin Dashboard, in DD/MM/YYYY format. It is also added to the Excel export after "Mobile".
- The 35 existing applications get their original submission date as their Admission Date.

## Three corrections to the prompt (recommended, included in this plan)

1. **Existing applications would all get today's date.** The prompt adds the column with `DEFAULT CURRENT_DATE` first and then backfills `WHERE admission_date IS NULL`. Adding a column with a default fills every existing row immediately, so the backfill would change nothing and all 35 old applications would show today's date. Fix: add the column empty, backfill from the submission time, and only then add the default and NOT NULL.
2. **Wrong day between midnight and 5:30 AM India time.** The database clock runs in UTC (confirmed: `TimeZone = UTC`). `CURRENT_DATE` would stamp an application submitted at 00:41 IST with the previous day. Fix: compute the date in `Asia/Kolkata`, for new rows and for the backfill.
3. **The types file must not be edited by hand.** `src/integrations/supabase/types.ts` is regenerated automatically after the migration; it will gain `admission_date` on its own.

Also, the prompt's `new Date(app.admission_date).toLocaleDateString("en-GB")` reads a plain date as UTC midnight and can shift a day on devices in other time zones. The plan formats the stored `YYYY-MM-DD` text directly, in line with the project rule of no UTC conversion for calendar dates.

## Steps

1. **Database migration** (one migration, nothing existing is dropped or altered)
   - Add `admission_date date` to `public.applications` (nullable, no default yet).
   - Backfill: `admission_date = (created_at AT TIME ZONE 'Asia/Kolkata')::date` for all existing rows.
   - Set default `(now() AT TIME ZONE 'Asia/Kolkata')::date` and `NOT NULL`.
   - New function `public.set_admission_date()` and two new triggers on `public.applications`:
     - BEFORE INSERT: always overwrite `admission_date` with today's India date for any signed-in user (applicant or admin), so a value sent from the browser console is ignored.
     - BEFORE UPDATE: keep `admission_date` equal to its old value, so it can never be edited through the app.
     - Only the trusted service role / SQL Editor (no signed-in user) is exempt, so you can still correct a date manually in Supabase if ever needed.
   - Revoke execute on the function from public/anon, as with the other trigger functions.

2. **Shared formatter** `src/lib/date-entry.ts`
   - Add `formatISODate(value)` that turns `2026-12-17` into `17/12/2026` by splitting the text, returning "—" for an empty or malformed value.

3. **Print / submitted form** `src/pages/PrintAdmission.tsx`
   - Header line: replace `Date: …` with `Admission Date: 17/12/2026`.
   - Add an "Admission Date" row to the first details table.

4. **Admin Dashboard** `src/pages/AdminDashboard.tsx` (Admissions tab only)
   - Add the "Admission Date" header after "Phone Number" and the matching cell after the phone cell.
   - Change the Admissions loading / empty rows from `colSpan={7}` to `colSpan={8}`. The Admission Tests table stays at 7.
   - Excel export: add "Admission Date" right after "Mobile".
   - Edit dialog: no change needed. It only saves a fixed list of fields, which does not include `admission_date`, and the database trigger blocks changes regardless.

5. **Admission form** `src/pages/NewAdmissionForm.tsx`
   - No change. It sends no date, and the database assigns it.

6. **Tests and checks**
   - Unit test for `formatISODate` (valid date, empty, malformed).
   - Run the full test suite (currently 35 tests) and confirm the build.
   - Database check after the migration: all existing rows have a date matching their submission day, and a test insert/update inside a rolled-back transaction shows a supplied date being ignored and an edit being reverted.
   - Open the dashboard and a print page in the browser to confirm the column and the header line.

## Technical details

- Current state confirmed by query: `applications` has 35 rows, no `admission_date` column, DB timezone UTC; UTC and IST dates of `created_at` currently agree for all 35 rows.
- Existing BEFORE INSERT triggers on `applications`: `applications_pending_on_insert`, `enforce_admin_application_permissions`, `trg_a_enforce_active_session`, `trg_assign_application_id`. The new triggers (`trg_set_admission_date_ins`, `trg_lock_admission_date_upd`) touch only `admission_date`, so firing order relative to these does not matter.
- `enforce_admin_application_permissions` treats any non-workflow column change as a content edit. Because the new UPDATE trigger runs after it alphabetically, an attempt to change `admission_date` is either rejected there (no edit permission) or silently reverted by the new trigger. Normal edits are unaffected.
- RLS policies, student code generation, application ID sequence, active-session lock, EduNest / Fee Portal sync payloads, Date of Birth input and camera capture are untouched.

## Optional ideas

- Show the Admission Date on the student's own dashboard card.
- Add the same column to the Admission Tests table.
