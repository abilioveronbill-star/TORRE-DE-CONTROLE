import { createClient } from "@supabase/supabase-js";

// Sanitize and extract base Supabase URL in case the user provided the REST API endpoint
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://kkxchkwphcjgsmledcts.supabase.co/rest/v1/";
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, "").trim();
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_8QBzY5XUp9ZjBSrHPqlqZw_Cen-a-rq";

export const supabase = createClient(supabaseUrl, supabaseKey);

export function getSupabaseClient(url?: string, key?: string) {
  const inputUrl = url || (typeof window !== "undefined" ? localStorage.getItem("displan_supabase_url") : null) || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://kkxchkwphcjgsmledcts.supabase.co/rest/v1/";
  const finalUrl = inputUrl.replace(/\/rest\/v1\/?$/, "").trim();
  
  const finalKey = (key || (typeof window !== "undefined" ? localStorage.getItem("displan_supabase_key") : null) || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_8QBzY5XUp9ZjBSrHPqlqZw_Cen-a-rq").trim();
  
  return createClient(finalUrl, finalKey);
}

// Custom SQL schema commands to help the user setup their tables in the Supabase SQL editor
export const SUPABASE_SQL_DDL = `-- DDL para criação das tabelas no Supabase (Cole no editor SQL do Supabase)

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

-- 2. Tabela de Veículos (dbo_veiculos)
CREATE TABLE IF NOT EXISTS public.dbo_veiculos (
  plate TEXT PRIMARY KEY,
  "fleetNumber" TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DISPONÍVEL',
  "fuelLevel" INT DEFAULT 100,
  inspection TEXT DEFAULT 'OK'
);

-- 3. Tabela de Operadores (dbo_operadores)
CREATE TABLE IF NOT EXISTS public.dbo_operadores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  "accessLevel" TEXT NOT NULL DEFAULT 'Operador',
  status TEXT NOT NULL DEFAULT 'Ativo',
  "lastAccess" TEXT,
  initials TEXT,
  password TEXT
);

-- 4. Tabela de Viagens (dbo_viagens)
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

-- 5. Tabela de Logs de Auditoria (dbo_logs_auditoria)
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
ALTER TABLE public.dbo_viagens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dbo_logs_auditoria ENABLE ROW LEVEL SECURITY;

-- Criar políticas de acesso público (para teste e uso simplificado com anon key)
DROP POLICY IF EXISTS "Acesso total aos motoristas" ON public.dbo_motoristas;
CREATE POLICY "Acesso total aos motoristas" ON public.dbo_motoristas FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos veiculos" ON public.dbo_veiculos;
CREATE POLICY "Acesso total aos veiculos" ON public.dbo_veiculos FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos operadores" ON public.dbo_operadores;
CREATE POLICY "Acesso total aos operadores" ON public.dbo_operadores FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total as viagens" ON public.dbo_viagens;
CREATE POLICY "Acesso total as viagens" ON public.dbo_viagens FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total aos logs" ON public.dbo_logs_auditoria;
CREATE POLICY "Acesso total aos logs" ON public.dbo_logs_auditoria FOR ALL USING (true) WITH CHECK (true);
`;
