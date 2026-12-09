# Thamaka office deployment

- Production site: https://pea-thamaka-car.vercel.app
- Production branch: `thamaka` (not `main`).
- Database project: `dqwemzjmzowyxyhbljoe`.
- Vercel project: `pea-thamaka-car`.

The website uses the shared application's current UI and workflows with its own
Thamaka branding, campus layout, data, environment and administrator accounts.
Never point this project at the Kamphaeng Saen database or promote its branch to
the original site's production project.

## Initial import on 9 December 2026

The supplied office workbooks contributed 64 staff, 25 vehicles and 8 departments.
No source-office accounts, trips, signatures, vehicle photos, webhook credentials
or notification schedules were copied. No test trips were retained.

Staff identifiers remain strings, including supported six- and seven-digit codes.
61 source phone numbers were valid; three incomplete numbers remain blank.
Vehicle fuel and department assignments are intentionally unset because the
source codes could not be verified. The original unresolved values and source-row
provenance are available only to the database owner in private import tables.
No mileage or past trip history was invented. New vehicles start as available
registry entries without an activity history; confirm their operational condition
and missing metadata before service.

The staff directory and phone lookup are not public. The QR workflow retains the
narrow staff-code lookup; phone access requires an authenticated administrator.
Staff codes are identifiers, not strong authentication credentials.

## Administration and configuration

Create a separate office administrator through the database project's Auth
dashboard. The owner sets the password; trusted server-side configuration must
assign `app_metadata.role = admin`. Never rely on user-editable metadata.

The `car-images` bucket is reserved for vehicle images, limited to 5 MiB and
JPEG/PNG/WebP/AVIF. Existing administrator-only write policies remain in force.
Until photographs are uploaded, local illustrations are explicitly examples by
vehicle type, not photographs of the imported vehicles.

LINE and Discord are intentionally unconfigured for this office. Do not reuse the
other office's contact link or webhook. Empty task/area catalogs still permit
explicit custom task and location entries; the administrator can add the actual
office catalogs later.

Keep `.env.local`, `.vercel`, private workbook extracts and import SQL out of Git.
Database writes and imports must be pinned to this project, checked for duplicate
records and performed transactionally. The initial import rejects nonempty
targets rather than overwriting an office's existing records.
