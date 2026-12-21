create extension if not exists btree_gist;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  role text not null default 'client' check (role in ('client', 'barber', 'owner')),
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id text primary key,
  name text not null,
  description text not null default '',
  price_clp integer not null check (price_clp >= 0),
  duration_minutes integer not null check (duration_minutes between 5 and 240),
  icon text not null default '✂',
  sort_order integer not null default 0,
  active boolean not null default true
);

create table if not exists public.barbers (
  id text primary key,
  name text not null,
  specialty text not null default '',
  image_url text,
  instagram_url text,
  tiktok_url text,
  facebook_url text,
  user_id uuid unique references public.profiles (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.barbers add column if not exists instagram_url text;
alter table public.barbers add column if not exists tiktok_url text;
alter table public.barbers add column if not exists facebook_url text;

create table if not exists public.schedules (
  barber_id text primary key references public.barbers (id),
  opens_at time not null default '10:00',
  closes_at time not null default '20:00',
  check (opens_at < closes_at)
);

create table if not exists public.barber_shifts (
  barber_id text not null references public.barbers (id),
  shift_date date not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_at timestamptz,
  primary key (barber_id, shift_date)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id),
  client_name text not null,
  barber_id text not null references public.barbers (id),
  service_id text not null references public.services (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  booking_period tstzrange not null,
  duration_minutes integer not null,
  price_clp integer not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint appointments_no_overlap exclude using gist (
    barber_id with =,
    booking_period with &&
  ) where (status in ('pending', 'confirmed', 'completed'))
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  author_name text not null,
  barber_id text not null references public.barbers (id),
  rating integer not null check (rating between 1 and 5),
  text text not null check (char_length(text) between 1 and 400),
  photo_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.barber_posts (
  id uuid primary key default gen_random_uuid(),
  barber_id text not null references public.barbers (id),
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  caption text not null default '' check (char_length(caption) <= 400),
  created_at timestamptz not null default now()
);

insert into public.services (id, name, description, price_clp, duration_minutes, icon, sort_order)
values
  ('corte', 'Corte clásico', 'Corte a tijera o máquina, terminado a tu pinta.', 12000, 35, '✂', 1),
  ('degradado', 'Fade / degradado', 'Degradado preciso, de bajo a alto. Tú eliges.', 15000, 45, '◒', 2),
  ('barba', 'Arreglo de barba', 'Perfilado, toalla caliente y productos de calidad.', 9000, 25, '♧', 3),
  ('corte-barba', 'Corte + barba', 'El combo completo para salir renovado.', 20000, 60, '✳', 4),
  ('afeitado', 'Afeitado clásico', 'Ritual tradicional con navaja y toalla caliente.', 10000, 30, '⌁', 5),
  ('diseno', 'Diseño y líneas', 'Detalles y líneas para darle el toque final.', 5000, 15, '〰', 6)
on conflict (id) do nothing;

delete from public.schedules s
using public.barbers b
where s.barber_id = b.id
  and (
    (b.id = 'matias' and b.name = 'Matías Rojas' and b.image_url = 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=700&q=80')
    or (b.id = 'benja' and b.name = 'Benjamín Soto' and b.image_url = 'https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=700&q=80')
    or (b.id = 'nico' and b.name = 'Nicolás Vera' and b.image_url = 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=700&q=80')
  )
  and b.user_id is null
  and not exists (select 1 from public.appointments a where a.barber_id = b.id)
  and not exists (select 1 from public.reviews r where r.barber_id = b.id)
  and not exists (select 1 from public.barber_posts p where p.barber_id = b.id)
  and not exists (select 1 from public.barber_shifts sh where sh.barber_id = b.id);

delete from public.barbers b
where (
    (b.id = 'matias' and b.name = 'Matías Rojas' and b.image_url = 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=700&q=80')
    or (b.id = 'benja' and b.name = 'Benjamín Soto' and b.image_url = 'https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=700&q=80')
    or (b.id = 'nico' and b.name = 'Nicolás Vera' and b.image_url = 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=700&q=80')
  )
  and b.user_id is null
  and not exists (select 1 from public.appointments a where a.barber_id = b.id)
  and not exists (select 1 from public.reviews r where r.barber_id = b.id)
  and not exists (select 1 from public.barber_posts p where p.barber_id = b.id)
  and not exists (select 1 from public.barber_shifts sh where sh.barber_id = b.id);

insert into public.schedules (barber_id)
select id from public.barbers
on conflict (barber_id) do nothing;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    new.email,
    'client'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = (select auth.uid())
$$;

create or replace function public.current_barber_id()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select id from public.barbers
  where user_id = (select auth.uid()) and active
  limit 1
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_profile_role() = 'owner', false)
$$;

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (select auth.uid()) is null or public.is_owner() then
    return new;
  end if;
  if new.id is distinct from old.id
    or new.email is distinct from old.email
    or new.role is distinct from old.role
    or new.created_at is distinct from old.created_at then
    raise exception 'Solo el jefe puede cambiar roles o datos de acceso.';
  end if;
  return new;
end;
$$;

drop trigger if exists profile_guard_update on public.profiles;
create trigger profile_guard_update
  before update on public.profiles
  for each row execute procedure public.guard_profile_update();

create or replace function public.is_barber_of(p_barber_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_barber_id() = p_barber_id, false)
$$;

create or replace function public.update_barber_social_links(
  p_barber_id text,
  p_instagram_url text,
  p_tiktok_url text,
  p_facebook_url text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  instagram_link text := nullif(trim(p_instagram_url), '');
  tiktok_link text := nullif(trim(p_tiktok_url), '');
  facebook_link text := nullif(trim(p_facebook_url), '');
begin
  if not public.is_owner() and not public.is_barber_of(p_barber_id) then
    raise exception 'Solo puedes cambiar los enlaces de tu propio perfil de barbero.';
  end if;
  if char_length(coalesce(instagram_link, '')) > 300
    or char_length(coalesce(tiktok_link, '')) > 300
    or char_length(coalesce(facebook_link, '')) > 300 then
    raise exception 'Los enlaces no pueden superar los 300 caracteres.';
  end if;
  if instagram_link is not null and instagram_link !~* '^https://(www\.)?instagram\.com(/|$)' then
    raise exception 'El enlace de Instagram no es válido.';
  end if;
  if tiktok_link is not null and tiktok_link !~* '^https://(www\.)?tiktok\.com(/|$)' then
    raise exception 'El enlace de TikTok no es válido.';
  end if;
  if facebook_link is not null and facebook_link !~* '^https://(www\.)?facebook\.com(/|$)|^https://m\.facebook\.com(/|$)|^https://fb\.com(/|$)' then
    raise exception 'El enlace de Facebook no es válido.';
  end if;

  update public.barbers
  set instagram_url = instagram_link,
      tiktok_url = tiktok_link,
      facebook_url = facebook_link
  where id = p_barber_id;
  if not found then
    raise exception 'No se encontró el perfil de barbero.';
  end if;
end;
$$;

create or replace function public.assign_barber(p_user_id uuid, p_barber_id text, p_specialty text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_owner() then
    raise exception 'Solo el jefe puede asignar barberos.';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id and role <> 'owner') then
    raise exception 'No se encontró una cuenta de cliente asignable.';
  end if;
  if not exists (select 1 from public.barbers where id = p_barber_id) then
    raise exception 'No se encontró el perfil de barbero.';
  end if;

  update public.profiles set role = 'client'
  where role = 'barber'
    and id in (
      select user_id from public.barbers
      where id = p_barber_id or user_id = p_user_id
    );
  update public.barbers set user_id = null
  where id = p_barber_id or user_id = p_user_id;
  update public.profiles set role = 'barber' where id = p_user_id;
  update public.barbers
  set user_id = p_user_id,
      active = true,
      specialty = coalesce(nullif(trim(p_specialty), ''), specialty)
  where id = p_barber_id;
end;
$$;

create or replace function public.create_barber_profile(p_name text, p_specialty text default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_barber_id text;
begin
  if not public.is_owner() then
    raise exception 'Solo el jefe puede agregar perfiles de barbero.';
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'El nombre del barbero debe tener al menos 2 caracteres.';
  end if;

  new_barber_id := 'barber-' || replace(gen_random_uuid()::text, '-', '');
  insert into public.barbers (id, name, specialty)
  values (new_barber_id, trim(p_name), coalesce(nullif(trim(p_specialty), ''), 'Barbero'));
  insert into public.schedules (barber_id) values (new_barber_id);
  return new_barber_id;
end;
$$;

create or replace function public.remove_barber(p_barber_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  linked_user uuid;
begin
  if not public.is_owner() then
    raise exception 'Solo el jefe puede retirar barberos.';
  end if;
  select user_id into linked_user from public.barbers where id = p_barber_id;
  if not found then
    raise exception 'No se encontró el perfil de barbero.';
  end if;
  update public.barbers set active = false, user_id = null where id = p_barber_id;
  if linked_user is not null then
    update public.profiles set role = 'client' where id = linked_user and role = 'barber';
  end if;
end;
$$;

create or replace function public.delete_inactive_barber(p_barber_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  linked_user uuid;
begin
  if not public.is_owner() then
    raise exception 'Solo el jefe puede eliminar perfiles de barbero.';
  end if;
  select user_id into linked_user
  from public.barbers
  where id = p_barber_id and not active;
  if not found then
    raise exception 'El perfil debe estar inactivo antes de eliminarlo.';
  end if;

  if linked_user is not null then
    update public.profiles set role = 'client'
    where id = linked_user and role = 'barber';
  end if;
  delete from public.appointments where barber_id = p_barber_id;
  delete from public.reviews where barber_id = p_barber_id;
  delete from public.barber_posts where barber_id = p_barber_id;
  delete from public.barber_shifts where barber_id = p_barber_id;
  delete from public.schedules where barber_id = p_barber_id;
  delete from public.barbers where id = p_barber_id;
end;
$$;

create or replace function public.set_appointment_values()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  service_row public.services%rowtype;
begin
  select * into service_row from public.services where id = new.service_id and active;
  if not found then
    raise exception 'El servicio seleccionado no está disponible.';
  end if;
  new.duration_minutes := service_row.duration_minutes;
  new.price_clp := service_row.price_clp;
  new.ends_at := new.starts_at + make_interval(mins => service_row.duration_minutes);
  new.booking_period := tstzrange(new.starts_at, new.ends_at, '[)');
  return new;
end;
$$;

drop trigger if exists appointment_set_values on public.appointments;
create trigger appointment_set_values
  before insert or update of service_id, starts_at on public.appointments
  for each row execute procedure public.set_appointment_values();

create or replace function public.validate_appointment_slot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  local_start timestamp;
  slot_date date;
  slot_time time;
  open_time time;
  close_time time;
begin
  if not exists (select 1 from public.barbers where id = new.barber_id and active) then
    raise exception 'Este barbero no está aceptando reservas.';
  end if;
  local_start := new.starts_at at time zone 'America/Santiago';
  slot_date := local_start::date;
  slot_time := local_start::time;

  if extract(dow from slot_date) not between 2 and 6 or slot_date < (now() at time zone 'America/Santiago')::date then
    raise exception 'La fecha no está dentro de los días de atención.';
  end if;
  if slot_date = (now() at time zone 'America/Santiago')::date
    and slot_time <= (now() at time zone 'America/Santiago')::time then
    raise exception 'No se pueden reservar horas que ya pasaron.';
  end if;
  if extract(minute from slot_time)::integer % 30 <> 0 or extract(second from slot_time) <> 0 then
    raise exception 'La hora debe comenzar en un bloque de 30 minutos.';
  end if;
  select opens_at, closes_at into open_time, close_time
  from public.schedules where barber_id = new.barber_id;
  if not found or slot_time < open_time or slot_time + make_interval(mins => new.duration_minutes) > close_time then
    raise exception 'La hora está fuera del horario del barbero.';
  end if;
  if exists (
    select 1 from public.barber_shifts
    where barber_id = new.barber_id and shift_date = slot_date and status = 'closed'
  ) then
    raise exception 'El barbero ya cerró su jornada para ese día.';
  end if;
  return new;
end;
$$;

drop trigger if exists appointment_validate_slot on public.appointments;
create trigger appointment_validate_slot
  before insert or update of starts_at, barber_id on public.appointments
  for each row execute procedure public.validate_appointment_slot();

create or replace function public.guard_appointment_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.ends_at is distinct from new.starts_at + make_interval(mins => new.duration_minutes) then
    raise exception 'La hora de término debe coincidir con la duración del servicio.';
  end if;
  if new.booking_period is distinct from tstzrange(new.starts_at, new.ends_at, '[)') then
    raise exception 'El rango de la reserva no coincide con su horario.';
  end if;
  if public.is_owner() then
    return new;
  end if;
  if public.current_profile_role() = 'client' and old.client_id = (select auth.uid()) then
    if old.status not in ('pending', 'confirmed')
      or new.status <> 'cancelled'
      or row(new.id, new.created_at, new.client_id, new.client_name, new.barber_id, new.service_id, new.starts_at, new.ends_at, new.booking_period, new.duration_minutes, new.price_clp)
       is distinct from
         row(old.id, old.created_at, old.client_id, old.client_name, old.barber_id, old.service_id, old.starts_at, old.ends_at, old.booking_period, old.duration_minutes, old.price_clp) then
      raise exception 'Los clientes solo pueden cancelar sus propias reservas.';
    end if;
    return new;
  end if;
  if public.current_profile_role() = 'barber' and public.is_barber_of(old.barber_id) then
    if row(new.id, new.created_at, new.client_id, new.client_name, new.barber_id, new.service_id, new.duration_minutes, new.price_clp)
       is distinct from
         row(old.id, old.created_at, old.client_id, old.client_name, old.barber_id, old.service_id, old.duration_minutes, old.price_clp) then
      raise exception 'No puedes modificar los datos del cliente ni el servicio.';
    end if;
    if new.status is distinct from old.status and not (
      (old.status = 'pending' and new.status in ('confirmed', 'cancelled'))
      or (old.status = 'confirmed' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception 'Ese cambio de estado no está permitido.';
    end if;
    if new.starts_at is distinct from old.starts_at and old.status not in ('pending', 'confirmed') then
      raise exception 'No puedes cambiar la hora de una reserva finalizada.';
    end if;
    return new;
  end if;
  raise exception 'No tienes permiso para modificar esta reserva.';
end;
$$;

drop trigger if exists appointment_guard_update on public.appointments;
drop trigger if exists appointment_z_guard_update on public.appointments;
create trigger appointment_z_guard_update
  before update on public.appointments
  for each row execute procedure public.guard_appointment_update();

create or replace function public.get_available_slots(p_barber_id text, p_date date, p_duration_minutes integer)
returns table (slot time)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select generated.slot_start::time
  from public.barbers b
  join public.schedules s on s.barber_id = b.id
  cross join lateral generate_series(
    p_date + s.opens_at,
    p_date + s.closes_at - make_interval(mins => p_duration_minutes),
    interval '30 minutes'
  ) as generated(slot_start)
  where b.id = p_barber_id
    and b.active
    and p_duration_minutes between 5 and 240
    and extract(dow from p_date) between 2 and 6
    and p_date >= (now() at time zone 'America/Santiago')::date
    and (p_date > (now() at time zone 'America/Santiago')::date
      or generated.slot_start::time > (now() at time zone 'America/Santiago')::time)
    and not exists (
      select 1 from public.barber_shifts sh
      where sh.barber_id = b.id and sh.shift_date = p_date and sh.status = 'closed'
    )
    and not exists (
      select 1 from public.appointments a
      where a.barber_id = b.id
        and a.status in ('pending', 'confirmed', 'completed')
        and tstzrange(
          a.starts_at,
          a.ends_at,
          '[)'
        ) && tstzrange(
          generated.slot_start at time zone 'America/Santiago',
          (generated.slot_start + make_interval(mins => p_duration_minutes)) at time zone 'America/Santiago',
          '[)'
        )
    )
  order by generated.slot_start
$$;

alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.barbers enable row level security;
alter table public.schedules enable row level security;
alter table public.barber_shifts enable row level security;
alter table public.appointments enable row level security;
alter table public.reviews enable row level security;
alter table public.barber_posts enable row level security;

drop policy if exists "Profiles visible to account and manager" on public.profiles;
create policy "Profiles visible to account and manager" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_owner()));
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.is_owner()))
  with check (id = (select auth.uid()) or (select public.is_owner()));

drop policy if exists "Services are public" on public.services;
create policy "Services are public" on public.services
  for select to anon, authenticated using (active or (select public.is_owner()));
drop policy if exists "Owner manages services" on public.services;
create policy "Owner manages services" on public.services
  for all to authenticated
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

drop policy if exists "Active barber profiles are public" on public.barbers;
create policy "Active barber profiles are public" on public.barbers
  for select to anon, authenticated
  using (active or user_id = (select auth.uid()) or (select public.is_owner()));
drop policy if exists "Owner manages barber profiles" on public.barbers;
create policy "Owner manages barber profiles" on public.barbers
  for all to authenticated
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

drop policy if exists "Schedules are public" on public.schedules;
create policy "Schedules are public" on public.schedules
  for select to anon, authenticated using (true);
drop policy if exists "Barber or owner updates schedule" on public.schedules;
create policy "Barber or owner updates schedule" on public.schedules
  for update to authenticated
  using ((select public.is_owner()) or (select public.is_barber_of(barber_id)))
  with check ((select public.is_owner()) or (select public.is_barber_of(barber_id)));

create or replace function public.guard_schedule_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1 from public.appointments a
    where a.barber_id = new.barber_id
      and a.status in ('pending', 'confirmed')
      and a.starts_at >= now()
      and (
        (a.starts_at at time zone 'America/Santiago')::time < new.opens_at
        or (a.starts_at at time zone 'America/Santiago')::time
          + make_interval(mins => a.duration_minutes) > new.closes_at
      )
  ) then
    raise exception 'Ajusta o cancela las reservas activas antes de cambiar el horario.';
  end if;
  return new;
end;
$$;

drop trigger if exists schedule_guard_update on public.schedules;
create trigger schedule_guard_update
  before update on public.schedules
  for each row execute procedure public.guard_schedule_update();

drop policy if exists "Shifts are public" on public.barber_shifts;
create policy "Shifts are public" on public.barber_shifts
  for select to anon, authenticated using (true);
drop policy if exists "Barber or owner closes shifts" on public.barber_shifts;
create policy "Barber or owner closes shifts" on public.barber_shifts
  for insert to authenticated
  with check ((select public.is_owner()) or (select public.is_barber_of(barber_id)));
drop policy if exists "Barber or owner updates shifts" on public.barber_shifts;
create policy "Barber or owner updates shifts" on public.barber_shifts
  for update to authenticated
  using ((select public.is_owner()) or (select public.is_barber_of(barber_id)))
  with check ((select public.is_owner()) or (select public.is_barber_of(barber_id)));

create or replace function public.guard_shift_close()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_owner()
    and not (select public.is_barber_of(new.barber_id)) then
    raise exception 'No tienes permiso para cerrar esta jornada.';
  end if;
  if new.status <> 'closed' then
    raise exception 'Una jornada cerrada no se puede volver a abrir.';
  end if;
  new.closed_at := coalesce(new.closed_at, now());
  return new;
end;
$$;

drop trigger if exists shift_close_guard on public.barber_shifts;
create trigger shift_close_guard
  before insert or update on public.barber_shifts
  for each row execute procedure public.guard_shift_close();

drop policy if exists "Appointment participants can read" on public.appointments;
create policy "Appointment participants can read" on public.appointments
  for select to authenticated
  using (client_id = (select auth.uid()) or (select public.is_barber_of(barber_id)) or (select public.is_owner()));
drop policy if exists "Clients create own bookings" on public.appointments;
create policy "Clients create own bookings" on public.appointments
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and status = 'pending'
    and (select public.current_profile_role()) = 'client'
  );
drop policy if exists "Participants update appointments" on public.appointments;
create policy "Participants update appointments" on public.appointments
  for update to authenticated
  using (client_id = (select auth.uid()) or (select public.is_barber_of(barber_id)) or (select public.is_owner()))
  with check (client_id = (select auth.uid()) or (select public.is_barber_of(barber_id)) or (select public.is_owner()));

drop policy if exists "Reviews are public" on public.reviews;
create policy "Reviews are public" on public.reviews
  for select to anon, authenticated using (true);
drop policy if exists "Clients publish own reviews" on public.reviews;
create policy "Clients publish own reviews" on public.reviews
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.current_profile_role()) = 'client');

drop policy if exists "Published work is public" on public.barber_posts;
create policy "Published work is public" on public.barber_posts
  for select to anon, authenticated
  using (
    (select public.is_owner())
    or exists (select 1 from public.barbers b where b.id = barber_id and b.active)
  );
drop policy if exists "Barbers publish own work" on public.barber_posts;
create policy "Barbers publish own work" on public.barber_posts
  for insert to authenticated
  with check ((select public.is_barber_of(barber_id)));
drop policy if exists "Barbers or owner remove posts" on public.barber_posts;
create policy "Barbers or owner remove posts" on public.barber_posts
  for delete to authenticated
  using ((select public.is_owner()) or (select public.is_barber_of(barber_id)));

grant usage on schema public to anon, authenticated;
grant select on public.services, public.barbers, public.schedules, public.barber_shifts, public.reviews, public.barber_posts to anon, authenticated;
grant update on public.barbers to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.appointments to authenticated;
grant insert, delete on public.barber_posts to authenticated;
grant insert on public.reviews to authenticated;
grant insert, update on public.barber_shifts to authenticated;
grant update on public.schedules to authenticated;
grant execute on function public.get_available_slots(text, date, integer) to anon, authenticated;
revoke all on function public.assign_barber(uuid, text, text) from public, anon;
revoke all on function public.create_barber_profile(text, text) from public, anon;
revoke all on function public.remove_barber(text) from public, anon;
revoke all on function public.delete_inactive_barber(text) from public, anon;
revoke all on function public.update_barber_social_links(text, text, text, text) from public, anon;
grant execute on function public.assign_barber(uuid, text, text) to authenticated;
grant execute on function public.create_barber_profile(text, text) to authenticated;
grant execute on function public.remove_barber(text) to authenticated;
grant execute on function public.delete_inactive_barber(text) to authenticated;
grant execute on function public.update_barber_social_links(text, text, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'barber-media',
  'barber-media',
  true,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view barber media" on storage.objects;
create policy "Public can view barber media" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'barber-media');
drop policy if exists "Users upload own profile photos and reviews" on storage.objects;
create policy "Users upload own profile photos and reviews" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'barber-media'
    and (
      name like 'profiles/' || (select auth.uid()::text) || '/%'
      or (
        name like 'reviews/' || (select auth.uid()::text) || '/%'
        and (select public.current_profile_role()) = 'client'
      )
    )
  );
drop policy if exists "Barbers upload their own work" on storage.objects;
create policy "Barbers upload their own work" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'barber-media'
    and exists (
      select 1 from public.barbers b
      where b.id = split_part(name, '/', 1)
        and b.user_id = (select auth.uid())
        and b.active
    )
  );
drop policy if exists "Users or owner delete media" on storage.objects;
create policy "Users or owner delete media" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'barber-media'
    and (
      name like 'profiles/' || (select auth.uid()::text) || '/%'
      or name like 'reviews/' || (select auth.uid()::text) || '/%'
      or exists (
        select 1 from public.barbers b
        where b.id = split_part(name, '/', 1)
          and b.user_id = (select auth.uid())
      )
      or (select public.is_owner())
    )
  );
