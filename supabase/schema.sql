-- ============================================================
-- Esquema do Banco de Dados - Gestão de Indicadores
-- Cole este script no SQL Editor do Supabase e clique em RUN
-- ============================================================

-- Extensão para tokens aleatórios dos links individuais
create extension if not exists pgcrypto;

-- 1. Cidades e proximidade em relação ao local da assembleia
create table if not exists cities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  proximity text not null default 'media' check (proximity in ('local', 'media', 'distante')),
  created_at timestamptz not null default now()
);

-- 2. Assembleias (cada evento tem sua data, estrutura e escala)
create table if not exists assemblies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date not null,
  location text default 'Toledo',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Mesa dos Indicadores (1 Responsável + 3 Ajudantes por assembleia)
create table if not exists mesa_members (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  role text not null check (role in ('responsavel', 'ajudante')),
  name text not null,
  phone text not null default '',
  has_whatsapp boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 4. Turnos da assembleia (ex: Matutino, Almoço, Vespertino)
create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  name text not null,
  start_time text not null,
  end_time text not null,
  is_early_morning boolean not null default false,
  sort_order int not null default 0
);

-- 5. Grupos (ex: Grupo 1 - Palco + blocos A a D)
create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  name text not null,
  description text not null default '',
  sort_order int not null default 0
);

-- 6. Postos / Blocos dentro de cada grupo (ex: Capitão, Palco, Bloco A, Porta 1)
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  is_captain boolean not null default false,
  sort_order int not null default 0
);

-- 7. Voluntários cadastrados para a assembleia
create table if not exists volunteers (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  name text not null,
  qualification text not null default 'PE' check (qualification in ('A', 'SM', 'PE')),
  can_be_captain boolean not null default false,
  phone text not null default '',
  has_whatsapp boolean not null default true,
  congregation text not null default '',
  city_id uuid references cities(id) on delete set null,
  city_name text not null default '',
  availability text not null default 'todos' check (availability in ('todos', 'manha', 'almoco_tarde', 'tarde')),
  notes text not null default '',
  access_token text not null unique default encode(gen_random_bytes(8), 'hex'),
  created_at timestamptz not null default now()
);

-- 8. Designações (quem está em qual posto de qual turno)
create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  shift_id uuid not null references shifts(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  volunteer_id uuid references volunteers(id) on delete set null,
  is_locked boolean not null default false,
  changed_since_publish boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (shift_id, post_id)
);

-- 9. Histórico de trocas para rastreabilidade
create table if not exists swap_logs (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  description text not null,
  affected_volunteer_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

-- 10. Contagem de assistência por turno (manhã/tarde) e grupo
create table if not exists attendance_counts (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references assemblies(id) on delete cascade,
  shift_id uuid not null references shifts(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  count int not null default 0 check (count >= 0),
  reported_by_volunteer_id uuid references volunteers(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (shift_id, group_id)
);

-- Índices para performance
create index if not exists idx_volunteers_assembly on volunteers(assembly_id);
create index if not exists idx_volunteers_token on volunteers(access_token);
create index if not exists idx_assignments_assembly on assignments(assembly_id);
create index if not exists idx_assignments_volunteer on assignments(volunteer_id);
create index if not exists idx_attendance_assembly on attendance_counts(assembly_id);

-- RLS (Row Level Security) - habilitado com políticas permissivas para o MVP
-- (em produção você pode restringir escrita apenas a usuários autenticados)
alter table cities enable row level security;
alter table assemblies enable row level security;
alter table mesa_members enable row level security;
alter table shifts enable row level security;
alter table groups enable row level security;
alter table posts enable row level security;
alter table volunteers enable row level security;
alter table assignments enable row level security;
alter table swap_logs enable row level security;
alter table attendance_counts enable row level security;

create policy "allow_all_cities" on cities for all using (true) with check (true);
create policy "allow_all_assemblies" on assemblies for all using (true) with check (true);
create policy "allow_all_mesa" on mesa_members for all using (true) with check (true);
create policy "allow_all_shifts" on shifts for all using (true) with check (true);
create policy "allow_all_groups" on groups for all using (true) with check (true);
create policy "allow_all_posts" on posts for all using (true) with check (true);
create policy "allow_all_volunteers" on volunteers for all using (true) with check (true);
create policy "allow_all_assignments" on assignments for all using (true) with check (true);
create policy "allow_all_swap_logs" on swap_logs for all using (true) with check (true);
create policy "allow_all_attendance" on attendance_counts for all using (true) with check (true);

-- Permissões de acesso para a API do Supabase (roles anon e authenticated)
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;

