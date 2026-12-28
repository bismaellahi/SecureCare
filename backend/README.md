# SecureCare backend

SecureCare uses **Supabase as its managed backend**. This keeps deployment simple and avoids maintaining a separate Node/Express server.

Supabase provides:
- PostgreSQL database
- Authentication
- Row Level Security (RLS)
- Hosted APIs used by the frontend

The frontend imports the Supabase JavaScript client from its CDN. The only browser-side credential is the Supabase publishable key in `frontend/config.js`. This key is intended to be public; database access must be protected by RLS. Never put a `service_role` or secret key in frontend files or GitHub.

## Existing tables expected

This project is designed for the existing project tables:

- `profiles`: `id`, `username`, `role`, `email`, `job_title`
- `patient_intakes`: `id`, `token`, `full_name`, `age`, `gender`, `phone`, `symptoms`, `notes`, `duration`, `severity`, `status`, `created_at`, `integrity_hash`
- `activity_logs`: `id`, `actor_id`, `actor_email`, `action`, `details`, `created_at`, `user_id`
- `camp_messages`: `id`, `name`, `contact`, `topic`, `message`, `created_at`

The UI expects staff roles to be lowercase `admin` or `staff`. Job title such as Doctor or Nurse belongs in `job_title`.

## Security checklist

1. Keep RLS enabled on every table containing patient or staff data.
2. Allow anonymous users to INSERT patient intake records only; do not allow anonymous SELECT, UPDATE, or DELETE.
3. Allow authenticated staff/admin to SELECT and UPDATE patient records according to your policies.
4. Allow DELETE only for admins.
5. Allow a user to read their own profile; admins may read staff profiles as needed.
6. Allow audit INSERT only when `actor_id = auth.uid()`; restrict audit SELECT to admins.
7. Never use a service-role key in the browser.

Do not blindly rerun policies if they already exist. Review the policies in Supabase Dashboard → Authentication → Policies (or Table Editor → table → RLS policies).

## Run locally

Use VS Code Live Server or another static web server. Open `frontend/index.html` through the local server, not `file://`.
