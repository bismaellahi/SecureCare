
# SecureCare Backend

SecureCare uses Supabase as its backend service.

## Backend Services

- Supabase Authentication: Staff login and password reset.
- Supabase Database: Stores patient intake records and staff profiles.
- Row Level Security (RLS): Protects patient information.
- Supabase Policies: Controls who can view, insert, and update records.

## Database Tables

- profiles
- patient_intakes
- activity_logs
- camp_messages

## Configuration

The frontend connects to Supabase through:

frontend/config.js

The frontend uses the Supabase JavaScript client.

## Security

- Public visitors can submit health intake forms.
- Only authenticated staff and admins can access patient records.
- Never expose the Supabase service role key in frontend files.
