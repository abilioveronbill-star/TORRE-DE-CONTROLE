import { createClient } from "@supabase/supabase-js";

const DEFAULT_SUPABASE_URL = "https://kkxchkwphcjgsmledcts.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_8QBzY5XUp9ZjBSrHPqlqZw_Cen-a-rq";

// Sanitize and extract base Supabase URL if provided
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL;
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "").trim();
const supabaseKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY).trim();

export const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;

export function getSupabaseClient(url?: string, key?: string) {
  const inputUrl = (
    url ||
    (typeof window !== "undefined" ? localStorage.getItem("displan_supabase_url") : null) ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL
  ).trim();
  const finalUrl = inputUrl.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "").trim();

  const finalKey = (
    key ||
    (typeof window !== "undefined" ? localStorage.getItem("displan_supabase_key") : null) ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_KEY
  ).trim();

  if (!finalUrl || !finalKey || !finalUrl.startsWith("http")) {
    return null;
  }

  return createClient(finalUrl, finalKey);
}

// Custom SQL schema commands to help the user setup their tables in the Supabase SQL editor
export const SUPABASE_SQL_DDL = `-- DDL e Migrations para criação das tabelas no Supabase (Displan)
-- Cole e execute no 'SQL Editor' do Supabase Dashboard.

-- 1. Tabela de Motoristas (dbo_motoristas)
CREATE TABLE IF NOT EXISTS public.dbo_motoristas (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rating NUMERIC DEFAULT 5.0,
  type TEXT NOT NULL DEFAULT 'FIXO',
  cnh TEXT NOT NULL,
  phone TEXT,
  "pgrStatus" TEXT DEFAULT 'ATIVO',
  "vehicleModel" TEXT,
  photo TEXT,
  status TEXT DEFAULT 'Disponível'
);
ALTER TABLE public.dbo_motoristas ADD COLUMN IF NOT EXISTS pgrstatus TEXT DEFAULT 'ATIVO';
ALTER TABLE public.dbo_motoristas ADD COLUMN IF NOT EXISTS vehiclemodel TEXT;

-- 2. Tabela de Veículos (dbo_veiculos)
CREATE TABLE IF NOT EXISTS public.dbo_veiculos (
  plate TEXT PRIMARY KEY,
  "fleetNumber" TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DISPONÍVEL',
  "fuelLevel" INT DEFAULT 100,
  inspection TEXT DEFAULT 'OK'
);
ALTER TABLE public.dbo_veiculos ADD COLUMN IF NOT EXISTS fleetnumber TEXT;
ALTER TABLE public.dbo_veiculos ADD COLUMN IF NOT EXISTS fuellevel INT DEFAULT 100;

-- 3. Tabela de Operadores (dbo_operadores)
CREATE TABLE IF NOT EXISTS public.dbo_operadores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  "accessLevel" TEXT NOT NULL DEFAULT 'Operador',
  status TEXT NOT NULL DEFAULT 'Ativo',
  "lastAccess" TEXT,
  initials TEXT,
  password TEXT
);
ALTER TABLE public.dbo_operadores ADD COLUMN IF NOT EXISTS accesslevel TEXT DEFAULT 'Operador';
ALTER TABLE public.dbo_operadores ADD COLUMN IF NOT EXISTS lastaccess TEXT;

-- 4. Tabela de Autenticação de Usuários (dbo_usuarios_autenticacao)
CREATE TABLE IF NOT EXISTS public.dbo_usuarios_autenticacao (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  password TEXT NOT NULL,
  "accessLevel" TEXT NOT NULL DEFAULT 'Operador',
  status TEXT NOT NULL DEFAULT 'Ativo',
  "lastLogin" TEXT,
  "createdAt" TEXT NOT NULL DEFAULT '2024-01-01'
);
ALTER TABLE public.dbo_usuarios_autenticacao ADD COLUMN IF NOT EXISTS accesslevel TEXT DEFAULT 'Operador';
ALTER TABLE public.dbo_usuarios_autenticacao ADD COLUMN IF NOT EXISTS lastlogin TEXT;
ALTER TABLE public.dbo_usuarios_autenticacao ADD COLUMN IF NOT EXISTS createdat TEXT DEFAULT '2024-01-01';

-- 5. Tabela de Viagens (dbo_viagens)
CREATE TABLE IF NOT EXISTS public.dbo_viagens (
  id TEXT PRIMARY KEY,
  plate TEXT NOT NULL,
  "driverName" TEXT NOT NULL,
  "assistantName" TEXT,
  status TEXT NOT NULL DEFAULT 'Em Trânsito',
  macro TEXT,
  "originCity" TEXT,
  "destinationCity" TEXT,
  "destinationName" TEXT,
  observations TEXT,
  "departureTime" TEXT,
  "initialKm" INT DEFAULT 0,
  "finalKm" TEXT DEFAULT 'PENDENTE',
  efficiency NUMERIC DEFAULT 0,
  signalization TEXT,
  stops JSONB,
  date TEXT,
  "fleetNumber" TEXT
);
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS drivername TEXT;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS assistantname TEXT;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS origincity TEXT;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS destinationcity TEXT;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS destinationname TEXT;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS departuretime TEXT;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS initialkm INT DEFAULT 0;
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS finalkm TEXT DEFAULT 'PENDENTE';
ALTER TABLE public.dbo_viagens ADD COLUMN IF NOT EXISTS fleetnumber TEXT;

-- 6. Tabela de Logs de Auditoria (dbo_logs_auditoria)
CREATE TABLE IF NOT EXISTS public.dbo_logs_auditoria (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  metadata TEXT
);

-- Habilitar Row Level Security (RLS)
ALTER TABLE public.dbo_motoristas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dbo_veiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dbo_operadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dbo_usuarios_autenticacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dbo_viagens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dbo_logs_auditoria ENABLE ROW LEVEL SECURITY;

-- Conceder permissões para roles do Supabase (anon, authenticated, service_role)
GRANT ALL ON TABLE public.dbo_motoristas TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.dbo_veiculos TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.dbo_operadores TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.dbo_usuarios_autenticacao TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.dbo_viagens TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.dbo_logs_auditoria TO anon, authenticated, service_role;

-- Criar Políticas de RLS Permissivas (Acesso total para leitura/escrita com anon key)
DROP POLICY IF EXISTS "Acesso total aos motoristas" ON public.dbo_motoristas;
CREATE POLICY "Acesso total aos motoristas" ON public.dbo_motoristas FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos veiculos" ON public.dbo_veiculos;
CREATE POLICY "Acesso total aos veiculos" ON public.dbo_veiculos FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos operadores" ON public.dbo_operadores;
CREATE POLICY "Acesso total aos operadores" ON public.dbo_operadores FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos usuarios_autenticacao" ON public.dbo_usuarios_autenticacao;
CREATE POLICY "Acesso total aos usuarios_autenticacao" ON public.dbo_usuarios_autenticacao FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total as viagens" ON public.dbo_viagens;
CREATE POLICY "Acesso total as viagens" ON public.dbo_viagens FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos logs" ON public.dbo_logs_auditoria;
CREATE POLICY "Acesso total aos logs" ON public.dbo_logs_auditoria FOR ALL USING (true) WITH CHECK (true);
`;
