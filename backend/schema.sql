-- SecureCare database schema (Supabase / PostgreSQL)
-- Structure and security rules only: no patient or staff data.
-- For a NEW empty Supabase project. Do not run on the existing database.

-- ===== Tables =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  email text,
  role text not null default 'staff' check (role in ('admin','staff')),
  job_title text not null default 'Doctor',
  created_at timestamptz default now()
);

create table public.patient_intakes (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  full_name text not null check (full_name ~ '^[A-Za-z ]{3,50}$'),
  age integer not null check (age between 0 and 120),
  gender text not null check (gender in ('Male','Female','Other')),
  phone text not null check (phone ~ '^03[0-9]{9}$'),
  symptoms text[] not null check (cardinality(symptoms) > 0),
  notes text,
  duration text not null check (duration in ('Less than 24 hours','1–3 days','4–7 days','More than 1 week')),
  severity text not null check (severity in ('Low','Medium','High')),
  status text not null default 'Waiting' check (status in ('Waiting','In Review','Completed')),
  integrity_hash text,
  created_at timestamptz default now()
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  actor_email text,
  action text not null,
  details text,
  user_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  username text not null,
  action text not null,
  details text,
  created_at timestamptz default now()
);

create table public.failed_login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  reason text,
  attempted_at timestamptz default now()
);

create table public.camp_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact text not null,
  topic text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact text not null,
  topic text,
  message text not null,
  created_at timestamptz default now()
);

-- ===== Functions =====
create or replace function public.current_staff_role()
returns text language sql stable security definer set search_path to 'public' as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;

-- Creates a staff profile for a new auth user.
-- No trigger on auth.users appeared in the export, so none is created here.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.profiles (id, username, email, role, job_title)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'username',''), split_part(new.email,'@',1)),
    new.email,
    'staff',
    case when new.raw_user_meta_data->>'job_title' = 'Nurse' then 'Nurse' else 'Doctor' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ===== Row Level Security =====
alter table public.profiles enable row level security;
alter table public.patient_intakes enable row level security;
alter table public.activity_logs enable row level security;
alter table public.audit_logs enable row level security;
alter table public.failed_login_attempts enable row level security;
alter table public.camp_messages enable row level security;
alter table public.contact_messages enable row level security;

create policy profiles_read_self_or_admin on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_staff_role() = 'admin');
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin' and role in ('staff','admin'));

create policy patient_intake_public_submit on public.patient_intakes for insert to anon, authenticated
  with check (true);
create policy patient_intake_staff_read on public.patient_intakes for select to authenticated
  using (public.current_staff_role() in ('staff','admin'));
create policy patient_intake_staff_update on public.patient_intakes for update to authenticated
  using (public.current_staff_role() in ('staff','admin'))
  with check (public.current_staff_role() in ('staff','admin'));
create policy patient_intake_admin_delete on public.patient_intakes for delete to authenticated
  using (public.current_staff_role() = 'admin');

create policy activity_logs_staff_insert on public.activity_logs for insert to authenticated
  with check (actor_id = auth.uid());
create policy activity_logs_admin_read on public.activity_logs for select to authenticated
  using (public.current_staff_role() = 'admin');

create policy "Staff create audit logs" on public.audit_logs for insert to authenticated
  with check (public.current_staff_role() in ('admin','staff'));
create policy "Staff read audit logs" on public.audit_logs for select to authenticated
  using (public.current_staff_role() in ('admin','staff'));

-- Rows are written by the "log-failed-login" Edge Function, so there is no public insert policy.
create policy "Admins can view failed login attempts" on public.failed_login_attempts for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

create policy camp_messages_public_submit on public.camp_messages for insert to anon, authenticated
  with check (true);
create policy camp_messages_admin_read on public.camp_messages for select to authenticated
  using (public.current_staff_role() = 'admin');

create policy "Submit contact message" on public.contact_messages for insert to anon, authenticated
  with check (true);
create policy "Staff read contact messages" on public.contact_messages for select to authenticated
  using (public.current_staff_role() in ('admin','staff'));
