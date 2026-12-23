"use client";

import * as React from "react";
import Image from "next/image";
import {
  Activity,
  ShieldAlert,
  Navigation,
  UserCheck,
  Users,
  Truck,
  TrendingUp,
  Plus,
  Search,
  Filter,
  MoreVertical,
  AlertTriangle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Send,
  History,
  Settings,
  Lock,
  Shield,
  Clock,
  Eye,
  EyeOff,
  Trash2,
  FileText,
  MessageSquare,
  Volume2,
  HelpCircle,
  Play,
  Database,
  Upload,
  MapPin,
  Wrench,
  ChevronDown,
  Printer,
  Edit3,
  Edit3 as Edit,
  LogOut,
  LogIn,
  Key,
  UserPlus,
  Calendar,
  FileSpreadsheet
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase, getSupabaseClient, SUPABASE_SQL_DDL } from "@/lib/supabase";


// -----------------------------------------------------------------------------
// PURE UTILITY HELPERS (FOR ESLINT COMPLIANCE)
// -----------------------------------------------------------------------------
function getRandomId(prefix: string, min = 10, max = 99): string {
  return `${prefix}-${Math.floor(min + Math.random() * (max - min + 1))}`;
}

function getRandomIndex(length: number): number {
  if (length <= 0) return 0;
  return Math.floor(Math.random() * length);
}

function getRandomItem<T>(arr: T[]): T {
  const index = getRandomIndex(arr.length);
  return arr[index];
}

// -----------------------------------------------------------------------------
// CHECKPOINT ROUTE GENERATOR
// -----------------------------------------------------------------------------
interface Checkpoint {
  name: string;
  timestamp: string;
  status: "completed" | "current" | "pending";
  description: string;
  km: number;
}

function getRouteCheckpoints(trip: Trip): Checkpoint[] {
  const startKm = trip.initialKm || 120000;
  const origin = trip.originCity || "São Paulo, SP";
  const depTime = trip.departureTime || "08:15";
  
  // 1. Ponto de Partida is the starting point, always completed
  const checkpoints: Checkpoint[] = [
    {
      name: `${origin} (Ponto de Partida)`,
      timestamp: depTime,
      status: "completed",
      description: "Saída autorizada com lacre de segurança e checklist PGR concluído.",
      km: startKm
    }
  ];

  // 2. Get stops for this trip
  const stops = getTripDeliveryStops(trip);
  
  // Find index of first non-completed stop
  let firstPendingIdx = -1;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    const isCompleted = ["ROTA FINALIZADA", "FINALIZADA", "CONCLUIDO"].includes(s.status.toUpperCase());
    if (!isCompleted) {
      firstPendingIdx = i;
      break;
    }
  }

  // Add each stop to the checkpoints list
  stops.forEach((stop, index) => {
    const isCompleted = ["ROTA FINALIZADA", "FINALIZADA", "CONCLUIDO"].includes(stop.status.toUpperCase());
    
    let cpStatus: "completed" | "current" | "pending" = "pending";
    if (isCompleted) {
      cpStatus = "completed";
    } else if (index === firstPendingIdx) {
      cpStatus = "current"; // Highlight the next non-completed/destination in yellow!
    } else {
      cpStatus = "pending";
    }

    // Estimate progress KM
    const estimatedKm = startKm + (index + 1) * 85;

    checkpoints.push({
      name: stop.destino,
      timestamp: stop.chegada && stop.chegada !== "--:--" && stop.chegada !== "PENDENTE" ? stop.chegada : (stop.inicio || "--:--"),
      status: cpStatus,
      description: stop.observacao || (isCompleted ? "Entrega concluída com sucesso." : "Seguindo trajeto para destino."),
      km: estimatedKm
    });
  });

  return checkpoints;
}

interface DeliveryStop {
  destino: string;
  inicio: string;
  chegada: string;
  status: string;
  observacao: string;
}

function getTripDeliveryStops(trip: Trip): DeliveryStop[] {
  if (trip.stops && trip.stops.length > 0) {
    return trip.stops;
  }
  
  const depTime = trip.departureTime || "08:15";
  
  let destName = trip.destinationCity || trip.originCity || "";
  if (!destName && trip.macro) {
    destName = trip.macro.replace(/\(.*?\)/g, "").trim();
  }
  if (!destName) {
    destName = "PONTO DE PARTIDA";
  }

  const isFinalized = trip.status === "Finalizada";
  
  return [
    {
      destino: destName.toUpperCase(),
      inicio: depTime,
      chegada: isFinalized ? depTime : "--:--",
      status: isFinalized ? "ROTA FINALIZADA" : "EM ANDAMENTO",
      observacao: isFinalized ? "Expedição da carga e checklist de saída concluídos com sucesso." : "Seguindo trajeto para entrega.",
    }
  ];
}

function getNextDestination(trip: Trip | undefined): string {
  if (!trip) {
    return "Disponível (Sem viagem)";
  }
  const stops = getTripDeliveryStops(trip);
  // Find first stop that is not completed
  const nextStop = stops.find(s => {
    const st = (s.status || "").toUpperCase();
    return !["ROTA FINALIZADA", "FINALIZADA", "CONCLUIDO"].includes(st);
  });
  if (nextStop) {
    return nextStop.destino.trim() || "(Preencher Destino)";
  }
  if (stops.length > 0) {
    return stops[stops.length - 1].destino.trim();
  }
  return trip.destinationCity || trip.macro || "Sem Destino";
}

function getTripArrivalTime(trip: Trip | undefined): string {
  if (!trip) {
    return "--:--";
  }
  const stops = getTripDeliveryStops(trip);
  if (stops.length > 0) {
    const lastStop = stops[stops.length - 1];
    return lastStop.chegada || "--:--";
  }
  return "--:--";
}

// -----------------------------------------------------------------------------
// TYPES & SCHEMAS
// -----------------------------------------------------------------------------

type TripStatus = "Alerta" | "Em Trânsito" | "Parado" | "Chegada no Cliente" | "CHEGADA NO CLIENTE" | "Finalizada";

interface ManualPosition {
  location: string;
  observedAt: number;
  speed?: number;
  updatedAt?: number;
}

const MANUAL_POSITIONS_KEY = "displan_manual_positions_v1";
const fleetPlate = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, "");

function readManualPositions(): Record<string, ManualPosition> {
  const stored = localStorage.getItem(MANUAL_POSITIONS_KEY);
  return stored ? JSON.parse(stored) : {};
}

interface Trip {
  id: string;
  plate: string;
  driverName: string;
  assistantName?: string;
  status: TripStatus;
  macro: string;
  originCity?: string;
  destinationCity?: string;
  destinationName?: string;
  observations?: string;
  departureTime: string;
  initialKm: number;
  finalKm: number | string;
  efficiency: number; // percentage (0-100)
  signalization: string; // e.g., "Há 2 min", "Sem Sinal"
  stops?: DeliveryStop[];
  date?: string;
  fleetNumber?: string;
}

interface Vehicle {
  plate: string;
  fleetNumber: string;
  model: string;
  status: "EM ROTA" | "DISPONÍVEL" | "MANUTENÇÃO";
  fuelLevel: number;
  inspection: "OK" | "PENDENTE";
}

interface Operator {
  id: string;
  name: string;
  email: string;
  accessLevel: "Admin" | "Operador";
  status: "Ativo" | "Inativo";
  lastAccess: string;
  initials: string;
  password?: string;
}

interface Driver {
  id: string;
  name: string;
  rating?: number;
  type: "FIXO" | "AGREGADO";
  cnh: string;
  phone?: string;
  pgrStatus?: "ATIVO" | "INATIVO" | "PENDENTE";
  vehicleModel: string;
  photo: string;
  status?: string;
}

interface AuditLog {
  id: string;
  type: "success" | "error" | "info";
  message: string;
  timestamp: string;
  metadata: string;
}

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
}

// -----------------------------------------------------------------------------
// DATE CONVERSION HELPER
// -----------------------------------------------------------------------------
function parsePtBrDate(dateStr: string | undefined): Date | null {
  if (!dateStr) return null;
  const parts = dateStr.split("/");
  if (parts.length !== 3) return null;
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1; // 0-indexed
  const year = parseInt(parts[2], 10);
  return new Date(year, month, day);
}

// -----------------------------------------------------------------------------
// INITIAL SEED DATA
// -----------------------------------------------------------------------------

const INITIAL_TRIPS: Trip[] = [
  {
    id: "#487584",
    plate: "XYZ-9876",
    driverName: "Juliana Mendes",
    assistantName: "Julio C.",
    fleetNumber: "142",
    status: "Em Trânsito",
    macro: "Ipatinga CD (CD Central)",
    departureTime: "08:00",
    initialKm: 85200,
    finalKm: 85520,
    efficiency: 95,
    signalization: "Há 1 min",
    date: "17/07/2026",
    stops: [
      {
        destino: "Ipatinga CD",
        inicio: "08:00:00",
        chegada: "11:30:00",
        status: "ROTA FINALIZADA",
        observacao: "Entrega de autopeças.",
      },
      {
        destino: "Posto Manhuaçu",
        inicio: "13:00:00",
        chegada: "11:51:48",
        status: "EM ANDAMENTO",
        observacao: "Aguardando liberação de manifesto.",
      },
      {
        destino: "Vitória Porto",
        inicio: "PENDENTE",
        chegada: "11:51:48",
        status: "PENDENTE",
        observacao: "Previsão de congestionamento.",
      },
    ],
  },
  {
    id: "#V-88291",
    plate: "ABC-1234",
    driverName: "Carlos Alberto Santos",
    status: "Alerta",
    macro: "São Paulo - SP",
    departureTime: "08:15",
    initialKm: 124500,
    finalKm: "--",
    efficiency: 45,
    signalization: "Há 2 min",
  },
  {
    id: "#V-88295",
    plate: "XYZ-9876",
    driverName: "Mariana Lima",
    status: "Em Trânsito",
    macro: "Rio de Janeiro - RJ",
    departureTime: "09:40",
    initialKm: 45220,
    finalKm: "--",
    efficiency: 88,
    signalization: "Há 5 min",
  },
  {
    id: "#V-88302",
    plate: "KJH-4432",
    driverName: "Roberto Firmino",
    status: "Parado",
    macro: "Belo Horizonte - MG",
    departureTime: "06:00",
    initialKm: 89100,
    finalKm: 89450,
    efficiency: 100,
    signalization: "Há 15 min",
  },
  {
    id: "#V-88308",
    plate: "LOP-2022",
    driverName: "Sérgio Ramos",
    status: "Alerta",
    macro: "Curitiba - PR",
    departureTime: "10:20",
    initialKm: 12800,
    finalKm: "--",
    efficiency: 12,
    signalization: "Sem Sinal",
  },
];

const INITIAL_VEHICLES: Vehicle[] = [
  {
    plate: "BRA2E19",
    fleetNumber: "#F-9021",
    model: "Volvo FH 540 6x4",
    status: "EM ROTA",
    fuelLevel: 78,
    inspection: "OK",
  },
  {
    plate: "KRP5A22",
    fleetNumber: "#F-8114",
    model: "Scania R 450",
    status: "DISPONÍVEL",
    fuelLevel: 42,
    inspection: "OK",
  },
  {
    plate: "LMX4X09",
    fleetNumber: "#F-7233",
    model: "Mercedes-Benz Actros",
    status: "MANUTENÇÃO",
    fuelLevel: 12,
    inspection: "PENDENTE",
  },
  {
    plate: "RBT9K11",
    fleetNumber: "#F-4552",
    model: "VW Constellation 24.280",
    status: "EM ROTA",
    fuelLevel: 94,
    inspection: "OK",
  },
  {
    plate: "PQW2M88",
    fleetNumber: "#F-1029",
    model: "Iveco Stralis 600",
    status: "DISPONÍVEL",
    fuelLevel: 65,
    inspection: "OK",
  },
];

const INITIAL_OPERATORS: Operator[] = [
  {
    id: "OP-01",
    name: "Ricardo Carvalho",
    email: "ricardo.c@displan.com",
    accessLevel: "Admin",
    status: "Ativo",
    lastAccess: "24/05/2024 14:22",
    initials: "RC",
    password: "123456"
  },
  {
    id: "OP-02",
    name: "Ana Martins",
    email: "ana.martins@displan.com",
    accessLevel: "Operador",
    status: "Ativo",
    lastAccess: "24/05/2024 13:05",
    initials: "AM",
    password: "123456"
  },
  {
    id: "OP-03",
    name: "Jorge Silva",
    email: "jorge.s@displan.com",
    accessLevel: "Operador",
    status: "Inativo",
    lastAccess: "12/04/2024 09:15",
    initials: "JS",
    password: "123456"
  },
  {
    id: "OP-04",
    name: "Marcos Lima",
    email: "m.lima@displan.com",
    accessLevel: "Operador",
    status: "Ativo",
    lastAccess: "Hoje, 08:30",
    initials: "ML",
    password: "123456"
  },
  {
    id: "OP-05",
    name: "Base Central",
    email: "base@displan.com",
    accessLevel: "Admin",
    status: "Ativo",
    lastAccess: "Hoje, 09:12",
    initials: "BC",
    password: "123456"
  },
];

const INITIAL_DRIVERS: Driver[] = [
  {
    id: "DRV-01",
    name: "Ricardo Oliveira",
    rating: 4.8,
    type: "FIXO",
    cnh: "49201938501",
    phone: "(11) 98877-6655",
    pgrStatus: "ATIVO",
    vehicleModel: "Scania R450",
    photo: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150",
    status: "Em Rota",
  },
  {
    id: "DRV-02",
    name: "Ana Paula Silva",
    rating: 5.0,
    type: "AGREGADO",
    cnh: "88231923055",
    phone: "(21) 97766-5544",
    pgrStatus: "INATIVO",
    vehicleModel: "Volvo FH 540",
    photo: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=150",
    status: "Disponível",
  },
  {
    id: "DRV-03",
    name: "Marcos Souza",
    rating: 4.2,
    type: "FIXO",
    cnh: "10239401928",
    phone: "(31) 96655-4433",
    pgrStatus: "ATIVO",
    vehicleModel: "Mercedes Actros",
    photo: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=150",
    status: "Em Descanso",
  },
  {
    id: "DRV-04",
    name: "Joao Mendes",
    rating: 3.5,
    type: "AGREGADO",
    cnh: "55291038472",
    phone: "(41) 95544-3322",
    pgrStatus: "PENDENTE",
    vehicleModel: "DAF XF",
    photo: "https://api.dicebear.com/7.x/pixel-art/svg?seed=monkey",
    status: "Em Rota",
  },
];

const PRESET_AVATARS = [
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150",
  "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=150",
  "https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&q=80&w=150",
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=150",
  "https://images.unsplash.com/photo-1628157582853-a796fa650a6a?auto=format&fit=crop&q=80&w=150",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=monkey"
];

const INITIAL_AUDIT_LOGS: AuditLog[] = [
  {
    id: "LOG-01",
    type: "success",
    message: "Ricardo Carvalho alterou permissões de Ana Martins",
    timestamp: "24/05/2024 14:30",
    metadata: "IP: 192.168.1.144",
  },
  {
    id: "LOG-02",
    type: "error",
    message: "Sistema bloqueou acesso por múltiplas tentativas: desconhecido@mail.com",
    timestamp: "24/05/2024 11:12",
    metadata: "IP: 45.230.12.5",
  },
  {
    id: "LOG-03",
    type: "info",
    message: "Novo dispositivo cadastrado para Marcos Lima",
    timestamp: "24/05/2024 08:35",
    metadata: "Mobile App iOS",
  },
];

function generateUniqueId(prefix: string): string {
  if (typeof window !== "undefined") {
    const timestamp = Date.now().toString(36);
    const randomSuffix = Math.floor(Math.random() * 100000).toString(36);
    return `${prefix}-${timestamp}-${randomSuffix}`;
  }
  return `${prefix}-${Date.now()}`;
}

export default function Page() {
  const isMobile = useIsMobile();
  const [isMounted, setIsMounted] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"monitoring" | "active_trips" | "fleet" | "users" | "drivers" | "database">("monitoring");
  const [selectedActiveTripId, setSelectedActiveTripId] = React.useState<string | null>(null);
  const [activeTripSearch, setActiveTripSearch] = React.useState("");

  // Toast notifications (declared at the top for hoisting/lexical scope compliance)
  const [toastMessage, setToastMessage] = React.useState("");
  const triggerToast = React.useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage("");
    }, 4500);
  }, []);


  // -----------------------------------------------------------------------------
  // AUTHENTICATION STATES
  // -----------------------------------------------------------------------------
  const [currentUser, setCurrentUser] = React.useState<Operator | null>(null);
  const [isAuthLoading, setIsAuthLoading] = React.useState(false);
  const [authEmail, setAuthEmail] = React.useState("");
  const [authPassword, setAuthPassword] = React.useState("");
  const [authName, setAuthName] = React.useState("");
  const [authMode, setAuthMode] = React.useState<"login" | "register">("login");
  const [authAccessLevel, setAuthAccessLevel] = React.useState<"Admin" | "Operador">("Operador");
  const [authError, setAuthError] = React.useState("");
  const [showAuthPassword, setShowAuthPassword] = React.useState(false);

  // Change Password Modal States
  const [isChangePasswordModalOpen, setIsChangePasswordModalOpen] = React.useState(false);
  const [oldPasswordInput, setOldPasswordInput] = React.useState("");
  const [newPasswordInput, setNewPasswordInput] = React.useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = React.useState("");
  const [changePasswordError, setChangePasswordError] = React.useState("");
  const [showChangePassword, setShowChangePassword] = React.useState(false);

  // -----------------------------------------------------------------------------
  // CORE APP STATES
  // -----------------------------------------------------------------------------
  const [trips, setTrips] = React.useState<Trip[]>([]);
  const [vehicles, setVehicles] = React.useState<Vehicle[]>([]);
  const [operators, setOperators] = React.useState<Operator[]>([]);
  const [drivers, setDrivers] = React.useState<Driver[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLog[]>([]);

  // Search & Filters
  const [searchTerm, setSearchTerm] = React.useState("");
  const [searchInputValue, setSearchInputValue] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ATIVAS");
  const [localPositions, setLocalPositions] = React.useState<Record<string, ManualPosition>>({});
  const [positionTripId, setPositionTripId] = React.useState<string | null>(null);
  const [positionError, setPositionError] = React.useState("");
  const positionDialog = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const load = () => {
      try {
        setLocalPositions(readManualPositions());
      } catch {
        setPositionError("Não foi possível ler as posições salvas neste navegador.");
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === MANUAL_POSITIONS_KEY || event.key === null) load();
    };
    load();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const [simulatedPositions, setSimulatedPositions] = React.useState<Record<string, { location: string; receivedAt: number }>>({});
  const [startDateFilter, setStartDateFilter] = React.useState("");
  const [endDateFilter, setEndDateFilter] = React.useState("");
  const [tripVehicleSearch, setTripVehicleSearch] = React.useState("");
  const [tripDriverSearch, setTripDriverSearch] = React.useState("");
  const [dashboardSearchQuery, setDashboardSearchQuery] = React.useState("");
  const [isFormDriverDropdownOpen, setIsFormDriverDropdownOpen] = React.useState(false);
  const [isFormVehicleDropdownOpen, setIsFormVehicleDropdownOpen] = React.useState(false);

  // -----------------------------------------------------------------------------
  // SUPABASE INTEGRATION STATES
  // -----------------------------------------------------------------------------
  const [supabaseUrlInput, setSupabaseUrlInput] = React.useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("displan_supabase_url");
      if (stored && stored.trim()) return stored;
    }
    return process.env.NEXT_PUBLIC_SUPABASE_URL || "https://kkxchkwphcjgsmledcts.supabase.co";
  });
  const [supabaseKeyInput, setSupabaseKeyInput] = React.useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("displan_supabase_key");
      if (stored && stored.trim()) return stored;
    }
    return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_8QBzY5XUp9ZjBSrHPqlqZw_Cen-a-rq";
  });
  const [supabaseStatus, setSupabaseStatus] = React.useState<"connected" | "disconnected" | "error" | "testing">("disconnected");
  const [isSupabaseSyncing, setIsSupabaseSyncing] = React.useState(false);
  const [supabaseErrorMsg, setSupabaseErrorMsg] = React.useState<string | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = React.useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("displan_supabase_autosync");
      if (stored !== null) return stored === "true";
    }
    return true;
  });

  // Save states helper - persists to localStorage and automatically syncs to Supabase
  const addAuditLog = (type: "success" | "error" | "info", message: string, metadata: string) => {
    const newLog: AuditLog = {
      id: getRandomId("LOG", 1000, 9999),
      type,
      message,
      timestamp: new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      metadata,
    };
    const updated = [newLog, ...auditLogs.slice(0, 8)];
    setAuditLogs(updated);
    saveState("displan_audit_logs", updated);
  };

  const saveState = (key: string, data: any) => {
    localStorage.setItem(key, JSON.stringify(data));
    const client = getActiveClient();
    if (client && autoSyncEnabled) {
      syncSingleTableToSupabase(key, data, true);
    }
  };

  // -----------------------------------------------------------------------------
  // SUPABASE INTEGRATION FUNCTIONS & HELPERS
  // -----------------------------------------------------------------------------
  const activeClient = React.useMemo(
    () => typeof window === "undefined" ? null : getSupabaseClient(supabaseUrlInput, supabaseKeyInput),
    [supabaseUrlInput, supabaseKeyInput]
  );
  const getActiveClient = () => activeClient;
  const [sharedPositions, setSharedPositions] = React.useState<Record<string, ManualPosition>>({});
  const [positionAccess, setPositionAccess] = React.useState(false);
  const [positionSyncError, setPositionSyncError] = React.useState("");
  const [savingPosition, setSavingPosition] = React.useState(false);
  const operatorEmail = currentUser?.email?.trim().toLowerCase();
  const manualPositions = { ...localPositions, ...sharedPositions };

  React.useEffect(() => {
    setSharedPositions({});
    setPositionAccess(false);
    setPositionSyncError("");
    if (!activeClient || !operatorEmail) return;

    let stopped = false;
    let inFlight = false;
    const loadPositions = async () => {
      if (inFlight || stopped) return;
      inFlight = true;
      try {
        const { data: { session }, error: sessionError } = await activeClient.auth.getSession();
        if (sessionError) throw sessionError;
        if (stopped) return;
        const allowed = session?.user.email?.trim().toLowerCase() === operatorEmail &&
          session.user.app_metadata.displan_positions === true;
        setPositionAccess(allowed);
        if (!allowed) {
          setSharedPositions({});
          setPositionSyncError("");
          return;
        }

        const positions: Record<string, ManualPosition> = {};
        const batchSize = 75;
        for (let offset = 0; offset < trips.length; offset += batchSize) {
          const ids = trips.slice(offset, offset + batchSize).map(trip => trip.id);
          const { data, error } = await activeClient.from("dbo_posicoes_manuais")
            .select("trip_id, location, observed_at, speed, updated_at").in("trip_id", ids);
          if (error) throw error;
          if (stopped) return;
          for (const row of data) {
            positions[row.trip_id] = {
              location: row.location,
              observedAt: Date.parse(row.observed_at),
              speed: row.speed ?? undefined,
              updatedAt: Date.parse(row.updated_at)
            };
          }
        }
        if (stopped) return;
        setPositionSyncError("");
        setSharedPositions(previous => {
          for (const trip of trips) {
            const last = previous[trip.id];
            if (last?.updatedAt && last.updatedAt > (positions[trip.id]?.updatedAt ?? 0)) {
              positions[trip.id] = last;
            }
          }
          return positions;
        });
      } catch {
        if (!stopped) setPositionSyncError("Não foi possível consultar as posições no Supabase.");
      } finally {
        inFlight = false;
      }
    };
    void loadPositions();
    const timer = window.setInterval(loadPositions, 15000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [activeClient, operatorEmail, trips]);

  const deleteFromSupabase = async (table: string, idColumn: string, idValue: string) => {
    try {
      const client = getActiveClient();
      if (!client) return;
      const { error } = await client.from(table).delete().eq(idColumn, idValue);
      if (error) {
        console.warn(`Aviso ao excluir do Supabase (${table}):`, error.message);
        setSupabaseErrorMsg(`Erro ao deletar em ${table}: ${error.message}`);
      }
    } catch (e: any) {
      console.warn(`Exceção ao excluir do Supabase (${table}):`, e?.message || e);
    }
  };

  const performSmartUpsert = async (client: any, table: string, camelPayload: any[], lowerPayload?: any[]) => {
    if (!camelPayload || camelPayload.length === 0) return;
    const { error } = await client.from(table).upsert(camelPayload);
    if (error) {
      if (lowerPayload && (
        error.message?.includes("column") ||
        error.message?.includes("does not exist") ||
        error.code === "PGRST204" ||
        error.code === "42703" ||
        error.code === "PGRST108"
      )) {
        const { error: err2 } = await client.from(table).upsert(lowerPayload);
        if (err2) throw err2;
        return;
      }
      throw error;
    }
  };

  const syncSingleTableToSupabase = async (key: string, data: any, silent = false) => {
    try {
      const client = getActiveClient();
      if (!client || !data || !Array.isArray(data) || data.length === 0) return;

      if (key === "displan_drivers") {
        const camelPayload = data.map((d: any) => ({
          id: d.id,
          name: d.name,
          rating: Number(d.rating || 5.0),
          type: d.type || "FIXO",
          cnh: d.cnh || "",
          phone: d.phone || "",
          "pgrStatus": d.pgrStatus || "ATIVO",
          "vehicleModel": d.vehicleModel || d.vehicle_model || "",
          photo: d.photo || "",
          status: d.status || "Disponível"
        }));
        const lowerPayload = data.map((d: any) => ({
          id: d.id,
          name: d.name,
          rating: Number(d.rating || 5.0),
          type: d.type || "FIXO",
          cnh: d.cnh || "",
          phone: d.phone || "",
          pgrstatus: d.pgrStatus || "ATIVO",
          vehiclemodel: d.vehicleModel || d.vehicle_model || "",
          photo: d.photo || "",
          status: d.status || "Disponível"
        }));
        await performSmartUpsert(client, "dbo_motoristas", camelPayload, lowerPayload);
      } else if (key === "displan_vehicles") {
        const camelPayload = data.map((v: any) => ({
          plate: v.plate,
          "fleetNumber": v.fleetNumber || "",
          model: v.model || "",
          status: v.status || "DISPONÍVEL",
          "fuelLevel": Number(v.fuelLevel ?? 100),
          inspection: v.inspection || "OK"
        }));
        const lowerPayload = data.map((v: any) => ({
          plate: v.plate,
          fleetnumber: v.fleetNumber || "",
          model: v.model || "",
          status: v.status || "DISPONÍVEL",
          fuellevel: Number(v.fuelLevel ?? 100),
          inspection: v.inspection || "OK"
        }));
        await performSmartUpsert(client, "dbo_veiculos", camelPayload, lowerPayload);
      } else if (key === "displan_operators") {
        const camelOp = data.map((op: any) => ({
          id: op.id,
          name: op.name,
          email: op.email,
          "accessLevel": op.accessLevel || "Operador",
          status: op.status || "Ativo",
          "lastAccess": op.lastAccess || "Nunca",
          initials: op.initials || "OP",
          password: op.password || "123456"
        }));
        const lowerOp = data.map((op: any) => ({
          id: op.id,
          name: op.name,
          email: op.email,
          accesslevel: op.accessLevel || "Operador",
          status: op.status || "Ativo",
          lastaccess: op.lastAccess || "Nunca",
          initials: op.initials || "OP",
          password: op.password || "123456"
        }));
        await performSmartUpsert(client, "dbo_operadores", camelOp, lowerOp);

        const camelAuth = data.map((op: any) => ({
          id: op.id,
          name: op.name,
          email: op.email,
          password: op.password || "123456",
          "accessLevel": op.accessLevel || "Operador",
          status: op.status || "Ativo",
          "lastLogin": op.lastAccess || "Nunca",
          "createdAt": "2024-01-01"
        }));
        const lowerAuth = data.map((op: any) => ({
          id: op.id,
          name: op.name,
          email: op.email,
          password: op.password || "123456",
          accesslevel: op.accessLevel || "Operador",
          status: op.status || "Ativo",
          lastlogin: op.lastAccess || "Nunca",
          createdat: "2024-01-01"
        }));
        try {
          await performSmartUpsert(client, "dbo_usuarios_autenticacao", camelAuth, lowerAuth);
        } catch (authErr: any) {
          console.warn("Aviso dbo_usuarios_autenticacao:", authErr.message);
        }
      } else if (key === "displan_trips") {
        const camelTrips = data.map((t: any) => ({
          id: t.id,
          plate: t.plate,
          "driverName": t.driverName || "",
          "assistantName": t.assistantName || "",
          status: t.status,
          macro: t.macro || "São Paulo - SP",
          "originCity": t.originCity || "São Paulo, SP",
          "destinationCity": t.destinationCity || "",
          "destinationName": t.destinationName || "",
          observations: t.observations || "",
          "departureTime": t.departureTime || "08:00",
          "initialKm": Number(t.initialKm || 0),
          "finalKm": String(t.finalKm || ""),
          efficiency: Number(t.efficiency || 95),
          signalization: t.signalization || "100% OK",
          stops: Array.isArray(t.stops) ? t.stops : [],
          date: t.date || "",
          "fleetNumber": t.fleetNumber || ""
        }));
        const lowerTrips = data.map((t: any) => ({
          id: t.id,
          plate: t.plate,
          drivername: t.driverName || "",
          assistantname: t.assistantName || "",
          status: t.status,
          macro: t.macro || "São Paulo - SP",
          origincity: t.originCity || "São Paulo, SP",
          destinationcity: t.destinationCity || "",
          destinationname: t.destinationName || "",
          observations: t.observations || "",
          departuretime: t.departureTime || "08:00",
          initialkm: Number(t.initialKm || 0),
          finalkm: String(t.finalKm || ""),
          efficiency: Number(t.efficiency || 95),
          signalization: t.signalization || "100% OK",
          stops: Array.isArray(t.stops) ? t.stops : [],
          date: t.date || "",
          fleetnumber: t.fleetNumber || ""
        }));
        await performSmartUpsert(client, "dbo_viagens", camelTrips, lowerTrips);
      } else if (key === "displan_audit_logs") {
        const payloadLogs = data.map((l: any) => ({
          id: l.id,
          type: l.type,
          message: l.message,
          metadata: l.metadata || "",
          timestamp: l.timestamp || new Date().toISOString()
        }));
        await performSmartUpsert(client, "dbo_logs_auditoria", payloadLogs);
      }

      setSupabaseStatus("connected");
      setSupabaseErrorMsg(null);
    } catch (e: any) {
      const errDetail = e?.message || e?.details || String(e);
      const isFetchError = errDetail.includes("Failed to fetch") || errDetail.includes("TypeError") || errDetail.includes("fetch");
      const friendlyDetail = isFetchError
        ? "Erro de conexão com o Supabase (URL inacessível ou falha de rede)"
        : errDetail;
      console.warn(`Aviso ao sincronizar ${key} com o Supabase:`, friendlyDetail);
      setSupabaseStatus("error");
      setSupabaseErrorMsg(`Erro ao salvar no Supabase (${key}): ${friendlyDetail}`);
      if (!silent) {
        triggerToast(`⚠️ Erro no Supabase (${key}): ${friendlyDetail}`);
      }
    }
  };

  const testSupabaseConnection = async (silent = false) => {
    try {
      setSupabaseStatus("testing");
      setSupabaseErrorMsg(null);
      
      const client = getActiveClient();
      if (!client) {
        setSupabaseStatus("disconnected");
        const msg = "Configuração do Supabase ausente. Preencha URL e Chave nas configurações.";
        setSupabaseErrorMsg(msg);
        if (!silent) {
          triggerToast(msg);
        }
        return { success: false, error: msg };
      }

      const { error } = await client.from("dbo_motoristas").select("id").limit(1);
      
      if (error) {
        if (
          error.code === "42P01" || 
          error.code === "PGRST205" || 
          error.message?.includes("relation") || 
          error.message?.includes("missing") ||
          error.message?.includes("schema cache")
        ) {
          setSupabaseStatus("connected");
          if (!silent) {
            triggerToast("Conectado ao Supabase! Execute o Script SQL para criar as tabelas se necessário.");
          }
          return { success: true, warning: "TABELAS_FALTANDO" };
        }
        throw error;
      }
      
      setSupabaseStatus("connected");
      if (!silent) {
        triggerToast("Conectado ao Supabase com sucesso!");
      }
      return { success: true };
    } catch (e: any) {
      setSupabaseStatus("error");
      const isFetchError = e?.message === "Failed to fetch" || e?.name === "TypeError" || e?.message?.includes("fetch");
      const msg = isFetchError 
        ? "Não foi possível conectar ao servidor Supabase (URL inacessível ou erro de rede)."
        : (e?.message || e?.details || "Erro de conexão ou credenciais inválidas.");
      
      console.warn("Falha no teste de conexão do Supabase:", msg);
      setSupabaseErrorMsg(msg);
      if (!silent) {
        triggerToast(`Erro ao conectar ao Supabase: ${msg}`);
      }
      return { success: false, error: msg };
    }
  };

  const syncAllToSupabase = async () => {
    if (isSupabaseSyncing) return;
    setIsSupabaseSyncing(true);
    setSupabaseErrorMsg(null);
    addAuditLog("info", "Sincronização completa de envio iniciada", "Supabase Sync");
    
    try {
      const client = getActiveClient();
      if (!client) {
        throw new Error("Configuração do Supabase ausente. Preencha a URL e a Chave nas configurações.");
      }

      await syncSingleTableToSupabase("displan_drivers", drivers, true);
      await syncSingleTableToSupabase("displan_vehicles", vehicles, true);
      await syncSingleTableToSupabase("displan_operators", operators, true);
      await syncSingleTableToSupabase("displan_trips", trips, true);
      await syncSingleTableToSupabase("displan_audit_logs", auditLogs, true);
      
      setSupabaseStatus("connected");
      triggerToast("Todos os dados foram enviados ao Supabase com sucesso!");
      addAuditLog("success", "Sincronização de envio ao Supabase concluída", "Supabase Sync");
    } catch (e: any) {
      console.warn("Erro de sincronização:", e?.message || e);
      setSupabaseErrorMsg(e.message);
      triggerToast(`Erro de sincronização: ${e.message}`);
      addAuditLog("error", `Falha na sincronização de envio: ${e.message}`, "Supabase Sync");
    } finally {
      setIsSupabaseSyncing(false);
    }
  };

  const importFromSupabase = async (silent = false) => {
    if (isSupabaseSyncing) return;
    setIsSupabaseSyncing(true);
    setSupabaseErrorMsg(null);
    if (!silent) {
      addAuditLog("info", "Importação de dados do Supabase iniciada", "Supabase Sync");
    }
    
    try {
      const client = getActiveClient();
      if (!client) {
        setSupabaseStatus("disconnected");
        if (!silent) {
          triggerToast("Configuração do Supabase ausente. Preencha a URL e a Chave nas configurações.");
        }
        return;
      }

      const { data: remoteDrivers, error: drvErr } = await client.from("dbo_motoristas").select("*");
      if (drvErr && drvErr.code !== "42P01" && drvErr.code !== "PGRST205") {
        const msg = drvErr.message?.includes("fetch") || drvErr.message?.includes("TypeError")
          ? "Erro de conexão com o servidor Supabase"
          : drvErr.message;
        throw new Error(`Tabela Motoristas: ${msg}`);
      }
      
      const { data: remoteVehicles, error: vehErr } = await client.from("dbo_veiculos").select("*");
      if (vehErr && vehErr.code !== "42P01" && vehErr.code !== "PGRST205") {
        const msg = vehErr.message?.includes("fetch") || vehErr.message?.includes("TypeError")
          ? "Erro de conexão com o servidor Supabase"
          : vehErr.message;
        throw new Error(`Tabela Veículos: ${msg}`);
      }
      
      const { data: remoteOperators, error: opErr } = await client.from("dbo_operadores").select("*");
      if (opErr && opErr.code !== "42P01" && opErr.code !== "PGRST205") {
        const msg = opErr.message?.includes("fetch") || opErr.message?.includes("TypeError")
          ? "Erro de conexão com o servidor Supabase"
          : opErr.message;
        throw new Error(`Tabela Operadores: ${msg}`);
      }
      
      const { data: remoteAuthUsers } = await client.from("dbo_usuarios_autenticacao").select("*");

      const { data: remoteTrips, error: tripErr } = await client.from("dbo_viagens").select("*");
      if (tripErr && tripErr.code !== "42P01" && tripErr.code !== "PGRST205") {
        const msg = tripErr.message?.includes("fetch") || tripErr.message?.includes("TypeError")
          ? "Erro de conexão com o servidor Supabase"
          : tripErr.message;
        throw new Error(`Tabela Viagens: ${msg}`);
      }
      
      const { data: remoteLogs, error: logErr } = await client.from("dbo_logs_auditoria").select("*");
      if (logErr && logErr.code !== "42P01" && logErr.code !== "PGRST205") {
        const msg = logErr.message?.includes("fetch") || logErr.message?.includes("TypeError")
          ? "Erro de conexão com o servidor Supabase"
          : logErr.message;
        throw new Error(`Tabela Auditoria: ${msg}`);
      }
      
      if (remoteDrivers && remoteDrivers.length > 0) {
        const mapped: Driver[] = remoteDrivers.map((d: any) => ({
          id: String(d.id),
          name: String(d.name || ""),
          rating: Number(d.rating ?? 5.0),
          type: (d.type || "FIXO") as "FIXO" | "AGREGADO",
          cnh: String(d.cnh || ""),
          phone: String(d.phone || ""),
          pgrStatus: (d.pgrStatus || d.pgrstatus || "ATIVO") as "ATIVO" | "INATIVO" | "PENDENTE",
          vehicleModel: String(d.vehicleModel || d.vehicle_model || "Scania R450"),
          photo: String(d.photo || "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150"),
          status: String(d.status || "Disponível")
        }));
        setDrivers(mapped);
        localStorage.setItem("displan_drivers", JSON.stringify(mapped));
      }

      if (remoteVehicles && remoteVehicles.length > 0) {
        const mapped = remoteVehicles.map((v: any) => ({
          plate: String(v.plate),
          fleetNumber: String(v.fleetNumber || v.fleetnumber || ""),
          model: String(v.model || ""),
          status: v.status || "DISPONÍVEL",
          fuelLevel: Number(v.fuelLevel ?? v.fuellevel ?? 100),
          inspection: v.inspection || "OK"
        }));
        setVehicles(mapped);
        localStorage.setItem("displan_vehicles", JSON.stringify(mapped));
      }

      const combinedRawOperators = [
        ...(remoteOperators || []),
        ...(remoteAuthUsers || [])
      ];

      if (combinedRawOperators.length > 0) {
        const uniqueMap = new Map<string, Operator>();
        combinedRawOperators.forEach((op: any) => {
          const email = String(op.email || "").toLowerCase().trim();
          if (!email) return;

          const rawStatus = String(op.status || "").trim().toLowerCase();
          const isInactive = rawStatus === "inativo" || rawStatus === "inactive" || rawStatus === "disabled" || rawStatus === "bloqueado";
          const normalizedStatus: "Ativo" | "Inativo" = isInactive ? "Inativo" : "Ativo";

          const existing = uniqueMap.get(email);
          const mappedOp: Operator = {
            id: String(op.id || existing?.id || generateUniqueId("OP")),
            name: String(op.name || existing?.name || email.split("@")[0]),
            email: email,
            accessLevel: (op.accessLevel || op.accesslevel || op.access_level || existing?.accessLevel || "Operador") as any,
            status: normalizedStatus,
            lastAccess: String(op.lastAccess || op.lastaccess || op.lastLogin || op.lastlogin || existing?.lastAccess || "Nunca"),
            initials: String(op.initials || op.name?.substring(0, 2).toUpperCase() || existing?.initials || "OP"),
            password: String(op.password || existing?.password || "123456")
          };

          if (!existing || (mappedOp.password && mappedOp.password !== "123456")) {
            uniqueMap.set(email, mappedOp);
          }
        });

        const mapped = Array.from(uniqueMap.values());
        if (mapped.length > 0) {
          setOperators(mapped);
          localStorage.setItem("displan_operators", JSON.stringify(mapped));
          if (currentUser && currentUser.email) {
            const currentFresh = mapped.find(o => o.email.toLowerCase().trim() === currentUser.email.toLowerCase().trim());
            if (currentFresh) {
              setCurrentUser(currentFresh);
              localStorage.setItem("displan_current_user", JSON.stringify(currentFresh));
            }
          }
        }
      }

      if (remoteTrips && remoteTrips.length > 0) {
        const mapped: Trip[] = remoteTrips.map((t: any) => {
          let stopsArr = [];
          if (Array.isArray(t.stops)) {
            stopsArr = t.stops;
          } else if (typeof t.stops === "string" && t.stops.trim() !== "") {
            try {
              stopsArr = JSON.parse(t.stops);
            } catch (e) {
              stopsArr = [];
            }
          }
          return {
            id: String(t.id),
            plate: String(t.plate || ""),
            driverName: String(t.driverName || t.drivername || ""),
            assistantName: String(t.assistantName || t.assistantname || ""),
            status: t.status || "Aguardando",
            macro: String(t.macro || "São Paulo - SP"),
            originCity: String(t.originCity || t.origincity || "São Paulo, SP"),
            destinationCity: String(t.destinationCity || t.destinationcity || ""),
            destinationName: String(t.destinationName || t.destinationname || ""),
            observations: String(t.observations || ""),
            departureTime: String(t.departureTime || t.departuretime || "08:00"),
            initialKm: Number(t.initialKm ?? t.initialkm ?? 100000),
            finalKm: String(t.finalKm || t.finalkm || "--"),
            efficiency: Number(t.efficiency ?? 95),
            signalization: String(t.signalization || "100% OK"),
            stops: stopsArr,
            date: String(t.date || ""),
            fleetNumber: String(t.fleetNumber || t.fleetnumber || "")
          };
        });
        setTrips(mapped);
        localStorage.setItem("displan_trips", JSON.stringify(mapped));
      }

      if (remoteLogs && remoteLogs.length > 0) {
        const mapped = remoteLogs.map((l: any) => ({
          id: String(l.id),
          type: l.type || "info",
          message: String(l.message || ""),
          metadata: String(l.metadata || ""),
          timestamp: String(l.timestamp || new Date().toISOString())
        }));
        setAuditLogs(mapped);
        localStorage.setItem("displan_audit_logs", JSON.stringify(mapped));
      }
      
      setSupabaseStatus("connected");
      if (!silent) {
        triggerToast("Dados importados do Supabase com sucesso!");
        addAuditLog("success", "Dados importados do Supabase atualizados localmente", "Supabase Sync");
      }
    } catch (e: any) {
      const rawMsg = e?.message || String(e);
      const isFetchError = rawMsg.includes("Failed to fetch") || rawMsg.includes("TypeError") || rawMsg.includes("fetch");
      const friendlyMsg = isFetchError
        ? "Erro de conexão com o Supabase (Servidor inacessível ou falha de rede)."
        : rawMsg;

      console.warn("Aviso ao importar dados do Supabase:", friendlyMsg);
      setSupabaseStatus("error");
      setSupabaseErrorMsg(friendlyMsg);
      if (!silent) {
        triggerToast(`Erro ao importar dados: ${friendlyMsg}`);
        addAuditLog("error", `Falha na importação: ${friendlyMsg}`, "Supabase Sync");
      }
    } finally {
      setIsSupabaseSyncing(false);
    }
  };

  // Auto-connect and sync from Supabase on mount
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const timer = setTimeout(() => {
        const storedTrips = localStorage.getItem("displan_trips");
        const storedVehicles = localStorage.getItem("displan_vehicles");
        const storedOperators = localStorage.getItem("displan_operators");
        const storedDrivers = localStorage.getItem("displan_drivers");
        const storedLogs = localStorage.getItem("displan_audit_logs");
        const storedUser = localStorage.getItem("displan_current_user");

        setTrips(storedTrips ? JSON.parse(storedTrips) : INITIAL_TRIPS);
        setVehicles(storedVehicles ? JSON.parse(storedVehicles) : INITIAL_VEHICLES);
        setOperators(storedOperators ? JSON.parse(storedOperators) : INITIAL_OPERATORS);
        setDrivers(storedDrivers ? JSON.parse(storedDrivers) : INITIAL_DRIVERS);
        setAuditLogs(storedLogs ? JSON.parse(storedLogs) : INITIAL_AUDIT_LOGS);
        if (storedUser) {
          try {
            setCurrentUser(JSON.parse(storedUser));
          } catch (e) {
            console.error("Erro ao carregar usuário logado:", e);
            setCurrentUser(INITIAL_OPERATORS[0]);
          }
        } else {
          setCurrentUser(INITIAL_OPERATORS[0]);
        }
        setIsMounted(true);

        if (supabaseUrlInput && supabaseKeyInput) {
          importFromSupabase(true);
        }
      }, 0);

      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);



  // Auth Handler Functions
  const handleLocalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    
    if (!authEmail || !authPassword) {
      setAuthError("Preencha todos os campos.");
      return;
    }

    const emailClean = authEmail.toLowerCase().trim();
    const storedOps = localStorage.getItem("displan_operators");
    const baseOpsList: Operator[] = storedOps ? JSON.parse(storedOps) : (operators.length > 0 ? operators : INITIAL_OPERATORS);
    let currentOperatorsList: Operator[] = [...baseOpsList];
    
    let matched = currentOperatorsList.find(o => o.email.toLowerCase().trim() === emailClean);

    // Live query Supabase if available
    const client = getActiveClient();
    if (client) {
      try {
        let supabaseAuthSuccess = false;
        try {
          const { data: authData, error: authErr } = await client.auth.signInWithPassword({
            email: emailClean,
            password: authPassword
          });
          if (!authErr && authData?.user) {
            supabaseAuthSuccess = true;
          }
        } catch (aErr) {
          // ignore
        }

        const { data: remoteOps } = await client.from("dbo_operadores").select("*").ilike("email", emailClean);
        const { data: remoteUsers } = await client.from("dbo_usuarios_autenticacao").select("*").ilike("email", emailClean);

        const foundDbUser = (remoteOps && remoteOps[0]) || (remoteUsers && remoteUsers[0]);

        if (foundDbUser || supabaseAuthSuccess) {
          const rawStatus = String(foundDbUser?.status || matched?.status || "").trim().toLowerCase();
          const isInactive = rawStatus === "inativo" || rawStatus === "inactive" || rawStatus === "disabled" || rawStatus === "bloqueado";
          const normalizedStatus: "Ativo" | "Inativo" = isInactive ? "Inativo" : "Ativo";

          const fetchedOp: Operator = {
            id: String(foundDbUser?.id || matched?.id || generateUniqueId("OP")),
            name: String(foundDbUser?.name || matched?.name || emailClean.split("@")[0]),
            email: emailClean,
            accessLevel: (foundDbUser?.accessLevel || foundDbUser?.accesslevel || matched?.accessLevel || "Operador") as any,
            status: normalizedStatus,
            lastAccess: "Hoje, " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
            initials: String(foundDbUser?.initials || matched?.initials || emailClean.substring(0, 2).toUpperCase()),
            password: String(foundDbUser?.password || authPassword || matched?.password || "123456")
          };

          matched = fetchedOp;

          const existingIdx = currentOperatorsList.findIndex(o => o.email.toLowerCase().trim() === emailClean);
          if (existingIdx >= 0) {
            currentOperatorsList[existingIdx] = fetchedOp;
          } else {
            currentOperatorsList = [fetchedOp, ...currentOperatorsList];
          }
          setOperators(currentOperatorsList);
          localStorage.setItem("displan_operators", JSON.stringify(currentOperatorsList));
        }
      } catch (err) {
        console.warn("Aviso ao validar login no Supabase:", err);
      }
    }

    if (!matched) {
      setAuthError("E-mail não cadastrado no sistema. Verifique o e-mail ou crie uma nova conta.");
      return;
    }
    
    const rawStatus = String(matched.status || "").trim().toLowerCase();
    if (rawStatus === "inativo" || rawStatus === "inactive" || rawStatus === "disabled" || rawStatus === "bloqueado") {
      setAuthError("Esta conta de operador está inativa no sistema. Entre em contato com o administrador para ativá-la.");
      return;
    }
    
    // Strict real password validation
    const expectedPassword = matched.password || "123456";
    if (authPassword !== expectedPassword) {
      setAuthError(`Senha incorreta para a conta (${matched.email}). Por favor, digite a senha exata cadastrada.`);
      return;
    }
    
    // Set Logged In
    const loggedUser: Operator = {
      ...matched,
      status: "Ativo",
      lastAccess: "Hoje, " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    };
    setCurrentUser(loggedUser);
    saveState("displan_current_user", loggedUser);
    
    // Update last access in operators list
    const updatedWithAccess = currentOperatorsList.map(o => {
      if (o.id === matched!.id || o.email.toLowerCase().trim() === emailClean) {
        return loggedUser;
      }
      return o;
    });
    setOperators(updatedWithAccess);
    saveState("displan_operators", updatedWithAccess);
    
    // Append audit log
    const storedLogs = localStorage.getItem("displan_audit_logs");
    const currentLogs = storedLogs ? JSON.parse(storedLogs) : [];
    const newLog = {
      id: generateUniqueId("LOG"),
      timestamp: new Date().toLocaleTimeString("pt-BR") + " " + new Date().toLocaleDateString("pt-BR"),
      level: "info" as const,
      message: `Login autenticado com sucesso: Operador ${matched.name} (${matched.email})`,
      category: "Segurança"
    };
    const updatedLogs = [newLog, ...currentLogs];
    setAuditLogs(updatedLogs);
    saveState("displan_audit_logs", updatedLogs);
    
    triggerToast(`Autenticação realizada com sucesso! Bem-vindo(a), ${matched.name}.`);
    // Reset forms
    setAuthEmail("");
    setAuthPassword("");
  };

  const handleLocalRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    
    if (!authName || !authEmail || !authPassword) {
      setAuthError("Preencha todos os campos obrigatórios.");
      return;
    }

    if (authPassword.length < 4) {
      setAuthError("A senha deve conter no mínimo 4 caracteres.");
      return;
    }

    const emailClean = authEmail.toLowerCase().trim();
    const storedOps = localStorage.getItem("displan_operators");
    const currentOperatorsList: Operator[] = storedOps ? JSON.parse(storedOps) : (operators.length > 0 ? operators : INITIAL_OPERATORS);
    
    const exists = currentOperatorsList.some(o => o.email.toLowerCase().trim() === emailClean);
    if (exists) {
      setAuthError(`O e-mail '${emailClean}' já está cadastrado. Faça login utilizando sua senha.`);
      return;
    }
    
    const initials = authName.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase();
    const newOp: Operator = {
      id: generateUniqueId("OP"),
      name: authName.trim(),
      email: emailClean,
      accessLevel: authAccessLevel,
      status: "Ativo",
      lastAccess: "Hoje, " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      initials,
      password: authPassword
    };
    
    const updated = [newOp, ...currentOperatorsList];
    setOperators(updated);
    saveState("displan_operators", updated);
    
    // Log In
    setCurrentUser(newOp);
    saveState("displan_current_user", newOp);
    
    // Append audit log
    const storedLogs = localStorage.getItem("displan_audit_logs");
    const currentLogs = storedLogs ? JSON.parse(storedLogs) : [];
    const newLog = {
      id: generateUniqueId("LOG"),
      timestamp: new Date().toLocaleTimeString("pt-BR") + " " + new Date().toLocaleDateString("pt-BR"),
      level: "info" as const,
      message: `Novo operador ${newOp.name} (${newOp.email}) registrado e autenticado.`,
      category: "Segurança"
    };
    const updatedLogs = [newLog, ...currentLogs];
    setAuditLogs(updatedLogs);
    saveState("displan_audit_logs", updatedLogs);
    
    triggerToast(`Conta criada e autenticada com sucesso! Bem-vindo, ${newOp.name}.`);
    // Reset forms
    setAuthName("");
    setAuthEmail("");
    setAuthPassword("");
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    setChangePasswordError("");

    if (!currentUser) return;

    if (!oldPasswordInput || !newPasswordInput || !confirmPasswordInput) {
      setChangePasswordError("Preencha todos os campos para alterar a senha.");
      return;
    }

    const currentActualPassword = currentUser.password || "123456";
    if (oldPasswordInput !== currentActualPassword) {
      setChangePasswordError("A senha atual informada está incorreta.");
      return;
    }

    if (newPasswordInput.length < 4) {
      setChangePasswordError("A nova senha deve possuir pelo menos 4 caracteres.");
      return;
    }

    if (newPasswordInput !== confirmPasswordInput) {
      setChangePasswordError("A nova senha e a confirmação de senha não coincidem.");
      return;
    }

    // Update currentUser and list
    const updatedUser: Operator = {
      ...currentUser,
      password: newPasswordInput
    };

    const storedOps = localStorage.getItem("displan_operators");
    const currentOperatorsList: Operator[] = storedOps ? JSON.parse(storedOps) : operators;
    
    const updatedList = currentOperatorsList.map(o => o.id === updatedUser.id ? updatedUser : o);
    
    setCurrentUser(updatedUser);
    saveState("displan_current_user", updatedUser);
    setOperators(updatedList);
    saveState("displan_operators", updatedList);

    triggerToast("Sua senha foi alterada com sucesso!");
    setIsChangePasswordModalOpen(false);
    setOldPasswordInput("");
    setNewPasswordInput("");
    setConfirmPasswordInput("");
  };

  const handleLogout = () => {
    void activeClient?.auth.signOut({ scope: "local" });
    setSharedPositions({});
    setPositionAccess(false);
    setCurrentUser(null);
    localStorage.removeItem("displan_current_user");
    triggerToast("Sessão encerrada com sucesso.");
  };

  // -----------------------------------------------------------------------------
  // DIALOG MODAL STATES
  // -----------------------------------------------------------------------------
  const [isTripModalOpen, setIsTripModalOpen] = React.useState(false);
  const [isVehicleModalOpen, setIsVehicleModalOpen] = React.useState(false);
  const [isOperatorModalOpen, setIsOperatorModalOpen] = React.useState(false);
  const [isDriverModalOpen, setIsDriverModalOpen] = React.useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = React.useState(false);

  // Form Fields - Trip
  const [formTripId, setFormTripId] = React.useState("");
  const [formTripPlate, setFormTripPlate] = React.useState("");
  const [formTripDriver, setFormTripDriver] = React.useState("");
  const [formTripAssistant, setFormTripAssistant] = React.useState("");
  const [formTripStatus, setFormTripStatus] = React.useState<TripStatus>("Em Trânsito");
  const [formTripMacro, setFormTripMacro] = React.useState("São Paulo - SP");
  const [formTripOriginCity, setFormTripOriginCity] = React.useState("São Paulo, SP");
  const [formTripDestinationCity, setFormTripDestinationCity] = React.useState("");
  const [formTripDestinationName, setFormTripDestinationName] = React.useState("");
  const [formTripObservations, setFormTripObservations] = React.useState("");
  const [formTripInitialKm, setFormTripInitialKm] = React.useState(100000);
  const [formTripTime, setFormTripTime] = React.useState("");
  const [prevTripFound, setPrevTripFound] = React.useState<Trip | null>(null);

  // Form Fields - Vehicle
  const [formVehPlate, setFormVehPlate] = React.useState("");
  const [formVehNumber, setFormVehNumber] = React.useState("");
  const [formVehModel, setFormVehModel] = React.useState("");
  const [formVehStatus, setFormVehStatus] = React.useState<"EM ROTA" | "DISPONÍVEL" | "MANUTENÇÃO">("DISPONÍVEL");
  const [formVehFuel, setFormVehFuel] = React.useState(100);
  const [formVehInspection, setFormVehInspection] = React.useState<"OK" | "PENDENTE">("OK");

  // Edit Vehicle Modal State
  const [isEditVehicleModalOpen, setIsEditVehicleModalOpen] = React.useState(false);
  const [editingVehiclePlate, setEditingVehiclePlate] = React.useState("");
  const [editVehNumber, setEditVehNumber] = React.useState("");
  const [editVehModel, setEditVehModel] = React.useState("");
  const [editVehStatus, setEditVehStatus] = React.useState<"EM ROTA" | "DISPONÍVEL" | "MANUTENÇÃO">("DISPONÍVEL");
  const [editVehFuel, setEditVehFuel] = React.useState(100);
  const [editVehInspection, setEditVehInspection] = React.useState<"OK" | "PENDENTE">("OK");

  // Form Fields - Operator
  const [formOpName, setFormOpName] = React.useState("");
  const [formOpEmail, setFormOpEmail] = React.useState("");
  const [formOpPassword, setFormOpPassword] = React.useState("123456");
  const [formOpLevel, setFormOpLevel] = React.useState<"Admin" | "Operador">("Operador");
  const [formOpStatus, setFormOpStatus] = React.useState<"Ativo" | "Inativo">("Ativo");

  // Edit Operator Modal State
  const [isEditOperatorModalOpen, setIsEditOperatorModalOpen] = React.useState(false);
  const [editingOperatorId, setEditingOperatorId] = React.useState("");
  const [editOpName, setEditOpName] = React.useState("");
  const [editOpEmail, setEditOpEmail] = React.useState("");
  const [editOpPassword, setEditOpPassword] = React.useState("");
  const [editOpLevel, setEditOpLevel] = React.useState<"Admin" | "Operador">("Operador");
  const [editOpStatus, setEditOpStatus] = React.useState<"Ativo" | "Inativo">("Ativo");

  // Form Fields - Driver
  const [formDrvName, setFormDrvName] = React.useState("");
  const [formDrvRating, setFormDrvRating] = React.useState(5.0);
  const [formDrvType, setFormDrvType] = React.useState<"FIXO" | "AGREGADO">("FIXO");
  const [formDrvCnh, setFormDrvCnh] = React.useState("");
  const [formDrvPgr, setFormDrvPgr] = React.useState<"ATIVO" | "INATIVO" | "PENDENTE">("ATIVO");
  const [formDrvVehicle, setFormDrvVehicle] = React.useState("");
  const [formDrvPhone, setFormDrvPhone] = React.useState("");
  const [formDrvStatus, setFormDrvStatus] = React.useState("Disponível");
  const [formDrvPhoto, setFormDrvPhoto] = React.useState("https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150");
  const [editingDriverId, setEditingDriverId] = React.useState<string | null>(null);
  const [isDriverFormOpen, setIsDriverFormOpen] = React.useState(false);

  // Live Clock effect
  const [liveClock, setLiveClock] = React.useState("08:00:00");
  React.useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setLiveClock(now.toLocaleTimeString("pt-BR"));
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Detailed Driver & Route Modal States
  const [selectedDriverForRoute, setSelectedDriverForRoute] = React.useState<Driver | null>(null);
  const [selectedDriverTrip, setSelectedDriverTrip] = React.useState<Trip | null>(null);

  // Synchronize detailed panel states in real-time when trips or drivers are edited
  React.useEffect(() => {
    if (selectedDriverTrip) {
      const updated = trips.find(t => t.id === selectedDriverTrip.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(selectedDriverTrip)) {
        const timer = setTimeout(() => {
          setSelectedDriverTrip(updated);
        }, 0);
        return () => clearTimeout(timer);
      }
    }
  }, [trips, selectedDriverTrip]);

  React.useEffect(() => {
    if (selectedDriverForRoute) {
      const updated = drivers.find(d => d.id === selectedDriverForRoute.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(selectedDriverForRoute)) {
        const timer = setTimeout(() => {
          setSelectedDriverForRoute(updated);
        }, 0);
        return () => clearTimeout(timer);
      }
    }
  }, [drivers, selectedDriverForRoute]);

  const handleViewDriverRoute = (driver: Driver) => {
    const associatedTrip = trips.find(t => (t.driverName || "").toLowerCase() === (driver?.name || "").toLowerCase());
    setSelectedDriverForRoute(driver);
    setSelectedDriverTrip(associatedTrip || null);
  };

  const handleViewDriverRouteByTrip = (trip: Trip) => {
    let driverObj = drivers.find(d => (d.name || "").toLowerCase() === (trip?.driverName || "").toLowerCase());
    if (!driverObj) {
      driverObj = {
        id: "DRV-TEMP-" + trip.id,
        name: trip.driverName,
        rating: 5.0,
        type: "AGREGADO",
        cnh: "CNH Ativa",
        pgrStatus: "ATIVO",
        vehicleModel: trip.plate,
        photo: "https://lh3.googleusercontent.com/aida-public/AB6AXuAJ7jA8Rh71RWfDz4eHhfXIimJakqNuoWenkwG0K4h7hpFkSs3_x76a4QgMJV3ibGrYpFR6wo6p3_MYClxeh561hISEE6MrSBROAWGq-LJ_aHLWdiuOa5dItUc9Sji7JbxAnlBOpiCMSOFDpY_GihLnNxw2D-mUt9dQ4GkkVcaPSR2jTj5OMj5zgwWGgf-IuszRaMVK8WzxackmLZmcKUdlp164szEKyq9x_Wuyc9ZXuuTE7PRjSAjT",
      };
    }
    setSelectedDriverForRoute(driverObj);
    setSelectedDriverTrip(trip);
  };

  // -----------------------------------------------------------------------------
  // AI ASSISTANT / CHAT STATES
  // -----------------------------------------------------------------------------
  const [isAiPanelOpen, setIsAiPanelOpen] = React.useState(false);
  const [aiInput, setAiInput] = React.useState("");
  const [aiMessages, setAiMessages] = React.useState<ChatMessage[]>([
    {
      id: "ai-initial",
      sender: "ai",
      text: "Olá! Sou o Co-Piloto Inteligente da Displan. Posso gerar briefings de segurança da frota, analisar CNHs e PGRs pendentes, ou criar minutas de mensagens urgentes para os motoristas. Como posso ajudar agora?",
      timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [isAiLoading, setIsAiLoading] = React.useState(false);

  // -----------------------------------------------------------------------------
  // TOAST / SIMULATOR NOTIFICATION (Declared at the top)
  // -----------------------------------------------------------------------------


  const downloadTripPDF = (trip: Trip) => {
    const content = `
DISPLAN - BOLETIM DE VIAGEM ${trip.id}
======================================
Data: ${trip.date || "17/07/2026"}
Motorista: ${trip.driverName}
Ajudante: ${trip.assistantName || "Não informado"}
Placa: ${trip.plate}
Frota: ${trip.fleetNumber || "N/A"}
Status: ${trip.status}
KM Inicial: ${trip.initialKm}
KM Final: ${trip.finalKm}

PARADAS E ENTREGAS:
-------------------
${getTripDeliveryStops(trip).map((s, idx) => `
[Parada ${idx + 1}]
Destino: ${s.destino}
Inicio: ${s.inicio}
Chegada: ${s.chegada}
Status: ${s.status}
Observacao: ${s.observacao || ""}
`).join("\n")}

Gerado via Displan Torre de Controle em ${new Date().toLocaleString("pt-BR")}.
    `;

    const blob = new Blob([content], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `boletim_viagem_${trip.id.replace("#", "")}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerToast(`📄 Boletim de Viagem ${trip.id} exportado para PDF com sucesso!`);
  };

  // -----------------------------------------------------------------------------
  // CRUD ACTIONS
  // -----------------------------------------------------------------------------

  const handleAddTrip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTripPlate || !formTripDriver || !formTripDestinationName) return;

    const finalDestName = formTripDestinationName || "CD Central";
    const macroVal = finalDestName;

    const vehicleObj = vehicles.find(v => v.plate.toUpperCase() === formTripPlate.toUpperCase());
    const fleetNum = vehicleObj ? vehicleObj.fleetNumber.replace("#F-", "") : "135";

    const newTrip: Trip = {
      id: formTripId || getRandomId("#V", 10000, 99999),
      plate: formTripPlate.toUpperCase(),
      driverName: formTripDriver,
      assistantName: formTripAssistant || undefined,
      status: formTripStatus,
      macro: macroVal,
      originCity: "São Paulo, SP",
      destinationCity: finalDestName,
      destinationName: finalDestName,
      observations: formTripObservations || undefined,
      departureTime: formTripTime || liveClock.substring(0, 5),
      initialKm: formTripInitialKm || 100000,
      finalKm: "--",
      efficiency: formTripStatus === "Alerta" ? 35 : formTripStatus === "Finalizada" ? 100 : 85,
      signalization: formTripStatus === "Alerta" ? "Excesso Velocidade" : "Há menos de 1 min",
      date: new Date().toLocaleDateString("pt-BR"),
      fleetNumber: fleetNum,
      stops: [
        {
          destino: finalDestName.toUpperCase(),
          inicio: formTripTime || liveClock.substring(0, 5),
          chegada: "--:--",
          status: "EM ANDAMENTO",
          observacao: formTripObservations || "Início do trajeto.",
        }
      ]
    };

    const updated = [newTrip, ...trips];
    setTrips(updated);
    saveState("displan_trips", updated);

    // Auto-update associated vehicle status to "EM ROTA" if status is route-active
    if (formTripStatus === "Em Trânsito" || formTripStatus === "Alerta") {
      const updatedVehicles = vehicles.map(v => 
        v.plate.toLowerCase() === formTripPlate.toLowerCase() ? { ...v, status: "EM ROTA" as const } : v
      );
      setVehicles(updatedVehicles);
      saveState("displan_vehicles", updatedVehicles);
    }

    // Append Audit Log
    addAuditLog("info", `Viagem ${newTrip.id} criada para veículo ${newTrip.plate}`, `Motorista: ${newTrip.driverName}`);

    setIsTripModalOpen(false);
    triggerToast(`Viagem ${newTrip.id} despachada com sucesso!`);

    // Reset fields
    setFormTripId("");
    setFormTripPlate("");
    setFormTripDriver("");
    setFormTripAssistant("");
    setFormTripStatus("Em Trânsito");
    setFormTripMacro("São Paulo - SP");
    setFormTripOriginCity("São Paulo, SP");
    setFormTripDestinationCity("");
    setFormTripDestinationName("");
    setFormTripObservations("");
    setFormTripInitialKm(100000);
    setFormTripTime("");
    setPrevTripFound(null);
  };

  const handleUpdateTripField = (tripId: string, fieldName: string, value: any) => {
    const updated = trips.map(t => {
      if (t.id === tripId) {
        let updatedTrip = { ...t, [fieldName]: value };

        // If trip status is updated to "Finalizada", automatically finalize all stops
        if (fieldName === "status" && value === "Finalizada") {
          const currentStops = getTripDeliveryStops(t).map(stop => {
            const hasArrival = stop.chegada && stop.chegada !== "--:--" && stop.chegada !== "PENDENTE";
            return {
              ...stop,
              status: "ROTA FINALIZADA",
              chegada: hasArrival ? stop.chegada : liveClock
            };
          });
          updatedTrip.stops = currentStops;
        }
        
        // If trip status is updated to "Em Trânsito", and all stops are finalized, reopen them to EM ANDAMENTO / PENDENTE
        if (fieldName === "status" && value === "Em Trânsito") {
          const currentStops = getTripDeliveryStops(t);
          const allFinalized = currentStops.every(s => s.status === "ROTA FINALIZADA");
          if (allFinalized && currentStops.length > 0) {
            const updatedStops = currentStops.map((stop, sIdx) => ({
              ...stop,
              status: sIdx === 0 ? "EM ANDAMENTO" : "PENDENTE",
              chegada: "--:--"
            }));
            updatedTrip.stops = updatedStops;
          }
        }

        return updatedTrip;
      }
      return t;
    });
    setTrips(updated);
    saveState("displan_trips", updated);
  };

  const handleUpdateTripStop = (tripId: string, stopIndex: number, field: string, value: string) => {
    const updated = trips.map(t => {
      if (t.id === tripId) {
        const currentStops = [...getTripDeliveryStops(t)];
        const targetStop = { ...currentStops[stopIndex] };
        
        if (field === "status") {
          targetStop.status = value;
          if (value === "NO CLIENTE" || value === "CHEGADA NO CLIENTE") {
            targetStop.chegada = liveClock; // automatic arrival time when status changes to "CHEGADA NO CLIENTE"
          } else if (value === "EM ANDAMENTO") {
            targetStop.chegada = "--:--"; // reset arrival time
          } else if (value === "ROTA FINALIZADA") {
            if (targetStop.chegada === "--:--" || !targetStop.chegada || targetStop.chegada === "PENDENTE") {
              targetStop.chegada = liveClock;
            }
          }
        } else {
          targetStop[field as keyof DeliveryStop] = value;
        }

        currentStops[stopIndex] = targetStop;
        
        let updatedTrip = { ...t, stops: currentStops };

        // Perform bidirectional status communication
        if (field === "status") {
          const allFinalized = currentStops.every(stop => 
            stop.status === "ROTA FINALIZADA" || stop.status === "CONCLUIDO" || stop.status === "FINALIZADA"
          );
          
          if (allFinalized) {
            updatedTrip.status = "Finalizada";
          } else {
            // If any stop is "EM ANDAMENTO" or "CHEGADA NO CLIENTE", ensure the trip status is "Em Trânsito" or "Alerta" (but not "Finalizada")
            const anyActive = currentStops.some(stop => 
              stop.status === "EM ANDAMENTO" || stop.status === "CHEGADA NO CLIENTE"
            );
            if (anyActive && updatedTrip.status === "Finalizada") {
              updatedTrip.status = "Em Trânsito";
            }
          }
        }

        return updatedTrip;
      }
      return t;
    });
    setTrips(updated);
    saveState("displan_trips", updated);
  };

  const handleAddTripStop = (tripId: string) => {
    const updated = trips.map(t => {
      if (t.id === tripId) {
        const currentStops = [...getTripDeliveryStops(t)];
        currentStops.push({
          destino: "",
          inicio: liveClock, // automatic start time on add
          chegada: "--:--",
          status: "EM ANDAMENTO", // automatic "EM ANDAMENTO" status on add
          observacao: ""
        });
        return { ...t, stops: currentStops };
      }
      return t;
    });
    setTrips(updated);
    saveState("displan_trips", updated);
    triggerToast("Novo destino em branco adicionado ao boletim de viagem!");
  };

  const handleDeleteTripStop = (tripId: string, stopIndex: number) => {
    const updated = trips.map(t => {
      if (t.id === tripId) {
        const currentStops = [...getTripDeliveryStops(t)];
        currentStops.splice(stopIndex, 1);
        return { ...t, stops: currentStops };
      }
      return t;
    });
    setTrips(updated);
    saveState("displan_trips", updated);
    triggerToast("Destino removido do boletim.");
  };

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formVehPlate || !formVehModel) return;

    const newVeh: Vehicle = {
      plate: formVehPlate.toUpperCase(),
      fleetNumber: formVehNumber || getRandomId("#F", 1000, 9999),
      model: formVehModel,
      status: formVehStatus,
      fuelLevel: Number(formVehFuel),
      inspection: formVehInspection,
    };

    const updated = [newVeh, ...vehicles];
    setVehicles(updated);
    saveState("displan_vehicles", updated);

    addAuditLog("success", `Veículo ${newVeh.plate} cadastrado na frota`, `Frota: ${newVeh.fleetNumber}`);
    setIsVehicleModalOpen(false);
    triggerToast(`Veículo ${newVeh.plate} adicionado à frota!`);

    // Reset
    setFormVehPlate("");
    setFormVehNumber("");
    setFormVehModel("");
    setFormVehStatus("DISPONÍVEL");
    setFormVehFuel(100);
    setFormVehInspection("OK");
  };

  const handleOpenEditVehicle = (v: Vehicle) => {
    setEditingVehiclePlate(v.plate);
    setEditVehNumber(v.fleetNumber);
    setEditVehModel(v.model);
    setEditVehStatus(v.status);
    setEditVehFuel(v.fuelLevel);
    setEditVehInspection(v.inspection);
    setIsEditVehicleModalOpen(true);
  };

  const handleEditVehicleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehiclePlate) return;

    const updated = vehicles.map(v => {
      if (v.plate.toLowerCase() === editingVehiclePlate.toLowerCase()) {
        return {
          ...v,
          fleetNumber: editVehNumber || v.fleetNumber,
          model: editVehModel || v.model,
          status: editVehStatus,
          fuelLevel: Number(editVehFuel),
          inspection: editVehInspection,
        };
      }
      return v;
    });

    setVehicles(updated);
    saveState("displan_vehicles", updated);
    addAuditLog("info", `Veículo ${editingVehiclePlate} atualizado na frota`, `Frota: ${editVehNumber}`);
    setIsEditVehicleModalOpen(false);
    triggerToast(`Veículo ${editingVehiclePlate} atualizado com sucesso!`);
  };

  const handleAddOperator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formOpName || !formOpEmail) return;

    const initials = formOpName.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase();
    const newOp: Operator = {
      id: getRandomId("OP", 10, 99),
      name: formOpName,
      email: formOpEmail.toLowerCase().trim(),
      accessLevel: formOpLevel,
      status: formOpStatus,
      lastAccess: "Hoje, " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      initials,
      password: formOpPassword || "123456"
    };

    const updated = [newOp, ...operators];
    setOperators(updated);
    saveState("displan_operators", updated);

    addAuditLog("info", `Operador ${newOp.name} cadastrado como ${newOp.accessLevel}`, "Segurança");
    setIsOperatorModalOpen(false);
    triggerToast(`Operador ${newOp.name} cadastrado!`);

    setFormOpName("");
    setFormOpEmail("");
    setFormOpPassword("123456");
  };

  const handleOpenEditOperator = (op: Operator) => {
    setEditingOperatorId(op.id);
    setEditOpName(op.name);
    setEditOpEmail(op.email);
    setEditOpPassword(op.password || "");
    setEditOpLevel(op.accessLevel);
    setEditOpStatus(op.status);
    setIsEditOperatorModalOpen(true);
  };

  const handleEditOperatorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOperatorId || !editOpName) return;

    const initials = editOpName.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase();

    const updated = operators.map(op => {
      if (op.id === editingOperatorId) {
        return {
          ...op,
          name: editOpName,
          email: editOpEmail.toLowerCase().trim(),
          accessLevel: editOpLevel,
          status: editOpStatus,
          initials,
          password: editOpPassword || op.password || "123456",
        };
      }
      return op;
    });

    setOperators(updated);
    saveState("displan_operators", updated);

    // If active user edited themselves, update session state
    if (currentUser && currentUser.id === editingOperatorId) {
      const updatedUser = updated.find(o => o.id === editingOperatorId) || null;
      if (updatedUser) {
        setCurrentUser(updatedUser);
        localStorage.setItem("displan_current_user", JSON.stringify(updatedUser));
      }
    }

    addAuditLog("info", `Operador ${editOpName} atualizado (Nível: ${editOpLevel}, Status: ${editOpStatus})`, "Segurança");
    setIsEditOperatorModalOpen(false);
    triggerToast(`Dados do usuário ${editOpName} atualizados!`);
  };

  const handleAddDriver = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDrvName) return;

    if (editingDriverId) {
      // Edit mode
      const updated = drivers.map(d => {
        if (d.id === editingDriverId) {
          return {
            ...d,
            name: formDrvName,
            type: formDrvType,
            cnh: formDrvCnh || "Não Cadastrado",
            phone: formDrvPhone || d.phone || "(11) 99999-9999",
            status: formDrvStatus,
            photo: formDrvPhoto,
            vehicleModel: formDrvVehicle || d.vehicleModel || "Frota Livre",
          };
        }
        return d;
      });
      setDrivers(updated);
      saveState("displan_drivers", updated);
      addAuditLog("success", `Cadastro do motorista ${formDrvName} atualizado`, `ID: ${editingDriverId}`);
      triggerToast(`Motorista ${formDrvName} atualizado com sucesso!`);
    } else {
      // Create mode
      const newDriver: Driver = {
        id: getRandomId("DRV", 10, 99),
        name: formDrvName,
        rating: 5.0,
        type: formDrvType,
        cnh: formDrvCnh || "Não Cadastrado",
        phone: formDrvPhone || "(11) 99999-9999",
        pgrStatus: "ATIVO",
        vehicleModel: formDrvVehicle || "Frota Livre",
        photo: formDrvPhoto || "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150",
        status: formDrvStatus || "Disponível",
      };

      const updated = [newDriver, ...drivers];
      setDrivers(updated);
      saveState("displan_drivers", updated);

      addAuditLog("success", `Motorista ${newDriver.name} adicionado ao sistema`, `Motorista: ${newDriver.name}`);
      triggerToast(`Motorista ${newDriver.name} cadastrado com sucesso!`);
    }

    // Reset
    setFormDrvName("");
    setFormDrvCnh("");
    setFormDrvPhone("");
    setFormDrvVehicle("");
    setFormDrvStatus("Disponível");
    setFormDrvPhoto("https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150");
    setEditingDriverId(null);
    setIsDriverFormOpen(false);
    setIsDriverModalOpen(false);
  };

  const deleteTrip = (id: string) => {
    const updated = trips.filter(t => t.id !== id);
    setTrips(updated);
    saveState("displan_trips", updated);
    deleteFromSupabase("dbo_viagens", "id", id);
    addAuditLog("info", `Viagem ${id} excluída do painel`, "Operação manual");
    triggerToast(`Viagem ${id} removida.`);
  };

  const deleteVehicle = (plate: string) => {
    const updated = vehicles.filter(v => v.plate !== plate);
    setVehicles(updated);
    saveState("displan_vehicles", updated);
    deleteFromSupabase("dbo_veiculos", "plate", plate);
    addAuditLog("info", `Veículo ${plate} removido do sistema`, "Frota");
    triggerToast(`Veículo ${plate} removido da frota.`);
  };

  const deleteDriver = (id: string) => {
    const drv = drivers.find(d => d.id === id);
    const updated = drivers.filter(d => d.id !== id);
    setDrivers(updated);
    saveState("displan_drivers", updated);
    deleteFromSupabase("dbo_motoristas", "id", id);
    addAuditLog("info", `Motorista ${drv?.name || id} removido do sistema`, `ID: ${id}`);
    triggerToast(`Motorista ${drv?.name || id} desvinculado.`);
  };

  const deleteOperator = (id: string) => {
    const op = operators.find(o => o.id === id);
    if (id === "OP-01") {
      triggerToast("O operador principal do sistema não pode ser excluído.");
      return;
    }
    const updated = operators.filter(o => o.id !== id);
    setOperators(updated);
    saveState("displan_operators", updated);
    deleteFromSupabase("dbo_operadores", "id", id);
    deleteFromSupabase("dbo_usuarios_autenticacao", "id", id);
    addAuditLog("info", `Operador ${op?.name || id} removido do sistema`, "Segurança");
    triggerToast(`Operador ${op?.name || id} excluído.`);
  };

  // -----------------------------------------------------------------------------
  // SIMULATOR TRIGGER
  // -----------------------------------------------------------------------------
  const registeredPlates = new Set(vehicles.map(vehicle => fleetPlate(vehicle.plate)));
  const positionTrip = trips.find(trip => trip.id === positionTripId);
  const activePosition = positionTrip ? manualPositions[positionTrip.id] : undefined;

  const openPositionEditor = (trip: Trip) => {
    setPositionError("");
    setPositionTripId(trip.id);
    positionDialog.current?.showModal();
  };

  const saveManualPosition = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingPosition) return;
    if (!activeClient || !positionAccess) {
      setPositionError("Entre com uma conta do Supabase autorizada para registrar posições.");
      return;
    }
    if (!positionTrip || positionTrip.status === "Finalizada" ||
        !registeredPlates.has(fleetPlate(positionTrip.plate))) {
      setPositionError("Selecione uma viagem ativa de um veículo cadastrado na frota.");
      return;
    }

    const fields = new FormData(event.currentTarget);
    const location = String(fields.get("location") ?? "").trim();
    const observationTime = String(fields.get("observedAt") ?? "");
    const observedAt = observationTime ? Date.parse(observationTime + "-03:00") : Date.now();
    const speedInput = String(fields.get("speed") ?? "");
    const speed = speedInput === "" ? undefined : Number(speedInput);
    if (!location || !Number.isFinite(observedAt) || observedAt > Date.now() ||
        (speed !== undefined && (!Number.isInteger(speed) || speed < 0 || speed > 250))) {
      setPositionError("Informe o local e confira a data, o horário e a velocidade.");
      return;
    }

    setSavingPosition(true);
    setPositionError("");
    try {
      const { data, error } = await activeClient.from("dbo_posicoes_manuais").upsert({
        trip_id: positionTrip.id,
        plate: fleetPlate(positionTrip.plate),
        location,
        observed_at: new Date(observedAt).toISOString(),
        speed: speed ?? null
      }, { onConflict: "trip_id" }).select("updated_at").single();
      if (error) {
        setPositionError(error.code === "P0001" ? error.message :
          "O Supabase não confirmou o registro. Confira a conexão e a viagem no banco.");
        return;
      }
      setSharedPositions(positions => ({
        ...positions,
        [positionTrip.id]: { location, observedAt, speed, updatedAt: Date.parse(data.updated_at) }
      }));
      positionDialog.current?.close();
      triggerToast(`Posição de ${positionTrip.plate} salva para a equipe.`);
    } catch {
      setPositionError("O Supabase não confirmou o registro. Confira a última posição antes de tentar novamente.");
    } finally {
      setSavingPosition(false);
    }
  };

  const simulateTelemetryAlert = () => {
    const activeTrips = trips.filter(trip => trip.status !== "Finalizada");
    if (activeTrips.length === 0) {
      triggerToast("Não há viagens ativas para simular.");
      return;
    }

    const trip = getRandomItem(activeTrips);
    const location = getRandomItem(["Salvador/BA", "Porto Alegre/RS", "Recife/PE", "Brasília/DF"]);
    setSimulatedPositions(positions => ({
      ...positions,
      [trip.id]: { location, receivedAt: Date.now() }
    }));
    triggerToast(`Simulação: posição de ${trip.plate} recebida em ${location}.`);
  };

  // -----------------------------------------------------------------------------
  // AI INTEGRATION HANDLERS
  // -----------------------------------------------------------------------------

  const handleAiChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim()) return;

    const userMsg = aiInput.trim();
    setAiInput("");

    // Append User message
    const updatedMessages = [
      ...aiMessages,
      {
        id: `user-${Date.now()}`,
        sender: "user" as const,
        text: userMsg,
        timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      },
    ];
    setAiMessages(updatedMessages);
    setIsAiLoading(true);

    try {
      // Build context of live state
      const databaseContext = {
        trips: trips.map(t => ({ id: t.id, plate: t.plate, driver: t.driverName, status: t.status, macro: t.macro })),
        fleet: vehicles.map(v => ({ plate: v.plate, model: v.model, status: v.status, fuel: v.fuelLevel, inspection: v.inspection })),
        drivers: drivers.map(d => ({ name: d.name, type: d.type, rating: d.rating, pgr: d.pgrStatus, cnh: d.cnh })),
        operators: operators.map(o => ({ name: o.name, email: o.email, level: o.accessLevel, status: o.status })),
        recentLogs: auditLogs.map(l => l.message),
      };

      const systemInstruction = `
        Você é o Co-Piloto Inteligente da Displan, a Torre de Controle de Logística líder em monitoramento de riscos.
        Você tem acesso completo em tempo real ao banco de dados do CRM. Aqui está o estado atual do sistema para responder com precisão:
        ${JSON.stringify(databaseContext, null, 2)}

        Instruções de Resposta:
        - Responda de forma clara, prestativa, concisa e altamente técnica em português.
        - Se o usuário perguntar sobre alertas de viagens, liste os motoristas ou veículos que estão em "Alerta" de acordo com o estado do JSON acima.
        - Se pedirem para redigir uma mensagem de WhatsApp ou rádio de alerta, forneça um texto profissional, direto e amigável pronto para copiar.
        - Não mencione que você recebeu um JSON ou dados brutos, diga apenas que está consultando os dados ativos do Displan em tempo real.
        - Utilize emojis funcionais como 🚨, 🚛, ⚠️, ✅ para destacar informações operacionais urgentes.
      `;

      const response = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userMsg,
          systemInstruction,
        }),
      });

      const data = await response.json();

      if (data.error) {
        const errorMsg = typeof data.error === "object" ? (data.error.message || JSON.stringify(data.error)) : data.error;
        setAiMessages([
          ...updatedMessages,
          {
            id: `ai-err-${Date.now()}`,
            sender: "ai" as const,
            text: `🚨 Desculpe, ocorreu um erro na API do Gemini: ${errorMsg}. Certifique-se de que a chave de API (GEMINI_API_KEY) está configurada corretamente nos Secrets da plataforma.`,
            timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
        setIsAiLoading(false);
        return;
      }

      setAiMessages([
        ...updatedMessages,
        {
          id: `ai-${Date.now()}`,
          sender: "ai" as const,
          text: data.text,
          timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } catch (err: any) {
      console.error(err);
      setAiMessages([
        ...updatedMessages,
        {
          id: `ai-${Date.now()}`,
          sender: "ai" as const,
          text: "🚨 Desculpe, não consegui conectar à API do Gemini no momento. Por favor, verifique se a sua chave de API (GEMINI_API_KEY) está configurada corretamente nos Secrets da plataforma.",
          timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setIsAiLoading(false);
    }
  };

  const generateOperationalBriefing = async () => {
    setIsAiLoading(true);
    setIsAiPanelOpen(true);

    const briefingPrompt = "Por favor, faça um Briefing Operacional Completo da Frota do Displan baseando-se nas métricas e alertas atuais. Identifique os pontos críticos que exigem intervenção urgente.";

    // Append a simulated system request message
    const updatedMessages = [
      ...aiMessages,
      {
        id: `user-briefing-${Date.now()}`,
        sender: "user" as const,
        text: "⚡ Gerar Briefing Operacional Inteligente",
        timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      },
    ];
    setAiMessages(updatedMessages);

    try {
      const databaseContext = {
        trips,
        fleet: vehicles,
        drivers,
        recentLogs: auditLogs,
      };

      const systemInstruction = `
        Você é o Diretor Operacional da Torre de Controle Displan.
        Gere um relatório operacional curto e direto de 3 a 4 parágrafos estruturados sobre os riscos da frota.
        Dados do Sistema:
        ${JSON.stringify(databaseContext, null, 2)}

        Regras de escrita:
        1. Destaque o número de viagens em Alerta e quem são os motoristas críticos (ex: Carlos Alberto Santos com Excesso de Velocidade, Sérgio Ramos sem sinal).
        2. Mencione quais motoristas possuem certificado PGR Inativo ou Pendente (ex: Ana Paula Silva com PGR Inativo, João Mendes com Pendente).
        3. Aponte se há problemas críticos na frota (ex: LMX4X09 com combustível baixo 12% e vistoria pendente).
        4. Recomende 3 diretivas rápidas e acionáveis para o despachante de turno.
        5. Seja objetivo, direto e motivador.
      `;

      const response = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: briefingPrompt,
          systemInstruction,
        }),
      });

      const data = await response.json();

      if (data.error) {
        const errorMsg = typeof data.error === "object" ? (data.error.message || JSON.stringify(data.error)) : data.error;
        setAiMessages([
          ...updatedMessages,
          {
            id: `ai-briefing-err-${Date.now()}`,
            sender: "ai" as const,
            text: `🚨 Erro ao gerar o briefing: ${errorMsg}. Certifique-se de que a chave de API do Gemini foi inserida na seção Secrets do painel de Configurações.`,
            timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
        setIsAiLoading(false);
        return;
      }

      setAiMessages([
        ...updatedMessages,
        {
          id: `ai-briefing-${Date.now()}`,
          sender: "ai" as const,
          text: data.text,
          timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } catch (err: any) {
      console.error(err);
      setAiMessages([
        ...updatedMessages,
        {
          id: `ai-briefing-err-${Date.now()}`,
          sender: "ai" as const,
          text: "🚨 Erro ao gerar o briefing. Certifique-se de que a chave de API do Gemini foi inserida na seção Secrets do painel de Configurações.",
          timestamp: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setIsAiLoading(false);
    }
  };

  // -----------------------------------------------------------------------------
  // CALCULATED METRICS
  // -----------------------------------------------------------------------------
  const stats = {
    totalTrips: trips.length,
    activeTrips: trips.filter(t => t.status === "Em Trânsito" || t.status === "Alerta").length,
    completedTrips: trips.filter(t => t.status === "Finalizada").length,
    alertsCount: trips.filter(t => t.status === "Alerta").length,
    
    totalFleet: vehicles.length,
    availableFleet: vehicles.filter(v => {
      const hasActive = trips.some(t => (t.plate || "").toLowerCase() === (v.plate || "").toLowerCase() && t.status !== "Finalizada");
      return v.status !== "MANUTENÇÃO" && !hasActive;
    }).length,
    onRouteFleet: vehicles.filter(v => {
      const hasActive = trips.some(t => (t.plate || "").toLowerCase() === (v.plate || "").toLowerCase() && t.status !== "Finalizada");
      return hasActive;
    }).length,
    maintenanceFleet: vehicles.filter(v => v.status === "MANUTENÇÃO").length,

    totalOperators: operators.length,
    activeOperators: operators.filter(o => o.status === "Ativo").length,

    inactivePgrDrivers: drivers.filter(d => d.pgrStatus === "INATIVO" || d.pgrStatus === "PENDENTE").length,
  };

  // -----------------------------------------------------------------------------
  // FILTERING LOGIC
  // -----------------------------------------------------------------------------
  const tripSearch = searchTerm.trim().toLocaleLowerCase("pt-BR");
  const filteredTrips = trips.filter(t => {
    const matchesSearch = [
      t.id, t.plate, t.fleetNumber, t.driverName, t.macro, getNextDestination(t),
      ...getTripDeliveryStops(t).map(stop => stop.destino)
    ].some(value => String(value ?? "").toLocaleLowerCase("pt-BR").includes(tripSearch));
    const matchesStatus = statusFilter === "TODOS" || 
                          (statusFilter === "ALERTA" && t.status === "Alerta") ||
                          (statusFilter === "EM_TRANSITO" && t.status === "Em Trânsito") ||
                          (statusFilter === "PARADO" && (t.status === "Parado" || t.status === "Chegada no Cliente" || t.status === "CHEGADA NO CLIENTE")) ||
                          (statusFilter === "FINALIZADA" && t.status === "Finalizada") ||
                          (statusFilter === "ATIVAS" && t.status !== "Finalizada") ||
                          (statusFilter === "MANUTENÇÃO" && false);

    let matchesDate = true;
    if (t.date) {
      const tripDate = parsePtBrDate(t.date);
      if (tripDate) {
        if (startDateFilter) {
          const start = new Date(startDateFilter + "T00:00:00");
          if (tripDate < start) matchesDate = false;
        }
        if (endDateFilter) {
          const end = new Date(endDateFilter + "T23:59:59");
          if (tripDate > end) matchesDate = false;
        }
      }
    } else if (startDateFilter || endDateFilter) {
      matchesDate = false;
    }

    return matchesSearch && matchesStatus && matchesDate;
  });

  const filteredVehicles = vehicles.filter(v => {
    const matchesSearch = (v.plate || "").toLowerCase().includes((searchTerm || "").toLowerCase()) || 
                          (v.model || "").toLowerCase().includes((searchTerm || "").toLowerCase()) ||
                          (v.fleetNumber || "").toLowerCase().includes((searchTerm || "").toLowerCase());

    const activeTrip = trips.find(t => (t.plate || "").toLowerCase() === (v.plate || "").toLowerCase() && t.status !== "Finalizada");

    let matchesStatus = true;
    if (statusFilter === "ATIVAS") {
      matchesStatus = !!activeTrip;
    } else if (statusFilter === "EM_TRANSITO") {
      matchesStatus = !!activeTrip && activeTrip.status === "Em Trânsito";
    } else if (statusFilter === "ALERTA") {
      matchesStatus = !!activeTrip && activeTrip.status === "Alerta";
    } else if (statusFilter === "PARADO") {
      matchesStatus = !!activeTrip && (activeTrip.status === "Parado" || activeTrip.status === "Chegada no Cliente" || activeTrip.status === "CHEGADA NO CLIENTE");
    } else if (statusFilter === "FINALIZADA") {
      matchesStatus = !activeTrip;
    } else if (statusFilter === "MANUTENÇÃO") {
      matchesStatus = v.status === "MANUTENÇÃO";
    }

    return matchesSearch && matchesStatus;
  });

  const filteredOperators = operators.filter(o => {
    const matchesSearch = (o.name || "").toLowerCase().includes((searchTerm || "").toLowerCase()) || 
                          (o.email || "").toLowerCase().includes((searchTerm || "").toLowerCase());
    const matchesLevel = statusFilter === "TODOS" || 
                         (statusFilter === "ADMIN" && o.accessLevel === "Admin") ||
                         (statusFilter === "OPERADOR" && o.accessLevel === "Operador");
    return matchesSearch && matchesLevel;
  });

  const filteredDrivers = drivers.filter(d => {
    return (d.name || "").toLowerCase().includes((searchTerm || "").toLowerCase()) || 
           (d.cnh || "").toLowerCase().includes((searchTerm || "").toLowerCase()) ||
           (d.vehicleModel || "").toLowerCase().includes((searchTerm || "").toLowerCase());
  });

  if (!isMounted || isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4">
          <Activity className="h-10 w-10 text-emerald-400 animate-pulse" />
          <div className="flex flex-col items-center">
            <span className="font-bold text-xl tracking-tight text-white">Displan</span>
            <span className="text-xs uppercase font-bold text-slate-500 tracking-wider mt-1">Carregando Torre de Controle...</span>
          </div>
          <div className="w-16 h-1 bg-slate-800 rounded-full overflow-hidden relative">
            <div className="w-8 h-full bg-emerald-500 rounded-full absolute top-0 left-0 animate-pulse"></div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
        {/* Decorative ambient blobs */}
        <div className="absolute top-0 left-0 w-96 h-96 bg-emerald-500/10 rounded-full filter blur-3xl -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none"></div>
        <div className="absolute bottom-0 right-0 w-96 h-96 bg-blue-500/10 rounded-full filter blur-3xl translate-x-1/2 translate-y-1/2 select-none pointer-events-none"></div>

        <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-2xl shadow-2xl p-8 z-10 relative animate-fade-in">
          
          {/* Logo & Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-slate-950 text-white mb-3 shadow-lg">
              <Activity className="h-6 w-6 text-emerald-400 animate-pulse" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">Boletim Central Displan</h2>
            <p className="text-sm text-slate-500 mt-1">Torre de Controle de Diários de Bordo & PGR</p>
          </div>

          {/* Toggle Tabs */}
          <div className="flex bg-slate-100 p-1 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => { setAuthMode("login"); setAuthError(""); }}
              className={`flex-1 text-center py-2 text-xs font-bold rounded-md transition-all ${
                authMode === "login" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-950"
              }`}
            >
              Acessar Conta
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode("register"); setAuthError(""); }}
              className={`flex-1 text-center py-2 text-xs font-bold rounded-md transition-all ${
                authMode === "register" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-950"
              }`}
            >
              Criar Nova Conta
            </button>
          </div>

          {/* Error Message */}
          {authError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2.5 text-red-800 text-xs">
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={authMode === "login" ? handleLocalLogin : handleLocalRegister} className="space-y-4">
            {authMode === "register" && (
              <>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Nome Completo</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                      <Users className="h-4 w-4" />
                    </span>
                    <input
                      type="text"
                      required
                      placeholder="Ex: João da Silva"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-950 placeholder-slate-400 focus:outline-none focus:border-slate-400 focus:bg-white transition-all font-sans"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Nível de Acesso</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                      <Shield className="h-4 w-4" />
                    </span>
                    <select
                      value={authAccessLevel}
                      onChange={(e) => setAuthAccessLevel(e.target.value as "Admin" | "Operador")}
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-950 focus:outline-none focus:border-slate-400 focus:bg-white transition-all font-sans appearance-none"
                    >
                      <option value="Operador">Operador (Acesso padrão)</option>
                      <option value="Admin">Admin (Privilégios totais)</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Endereço de E-mail</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <UserCheck className="h-4 w-4" />
                </span>
                <input
                  type="email"
                  required
                  placeholder="Ex: ricardo.c@displan.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-950 placeholder-slate-400 focus:outline-none focus:border-slate-400 focus:bg-white transition-all font-sans"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Senha de Acesso</label>
                {authMode === "login" && (
                  <span className="text-[9px] text-slate-400 font-bold uppercase">Validação Real</span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  type={showAuthPassword ? "text" : "password"}
                  required
                  placeholder="••••••••"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-950 placeholder-slate-400 focus:outline-none focus:border-slate-400 focus:bg-white transition-all font-sans"
                />
                <button
                  type="button"
                  onClick={() => setShowAuthPassword(!showAuthPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                  title={showAuthPassword ? "Ocultar Senha" : "Exibir Senha"}
                >
                  {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full bg-slate-950 text-white font-bold text-sm py-2.5 rounded-lg hover:bg-slate-900 active:scale-[0.99] transition-all flex items-center justify-center gap-2 mt-2 shadow-md cursor-pointer"
            >
              {authMode === "login" ? <LogIn className="h-4 w-4 text-emerald-400" /> : <UserPlus className="h-4 w-4 text-emerald-400" />}
              <span>{authMode === "login" ? "Entrar na Plataforma" : "Criar Nova Conta"}</span>
            </button>
          </form>

          {/* Quick Demo Access (Contas de Demonstração) */}
          {authMode === "login" && (
            <div className="mt-8 pt-6 border-t border-slate-100">
              <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3 text-center">
                Acesso Rápido de Demonstração (Clique para preencher)
              </span>
              <div className="grid grid-cols-1 gap-2">
                {[
                  { name: "Ricardo Carvalho", role: "Admin", email: "ricardo.c@displan.com", initials: "RC" },
                  { name: "Ana Martins", role: "Operador", email: "ana.martins@displan.com", initials: "AM" },
                  { name: "Marcos Lima", role: "Operador", email: "m.lima@displan.com", initials: "ML" },
                ].map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    onClick={() => {
                      setAuthEmail(demo.email);
                      setAuthPassword("123456");
                      triggerToast(`Selecionado: ${demo.name}`);
                    }}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-400 hover:bg-slate-100 transition-all text-left text-xs cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-slate-950 text-white flex items-center justify-center font-bold text-[9px]">
                        {demo.initials}
                      </div>
                      <div>
                        <span className="font-bold text-slate-800 block leading-tight">{demo.name}</span>
                        <span className="text-[9px] text-slate-500 leading-none font-mono">{demo.email}</span>
                      </div>
                    </div>
                    <span className="text-[9px] font-bold bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded uppercase">
                      {demo.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Footer Info */}
          <div className="mt-6 text-center select-none">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
              Ambiente Seguro Displan • v4.2.1
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0 md:pl-64">
      
      {/* -----------------------------------------------------------------------
          TOP APP BAR
          ----------------------------------------------------------------------- */}
      <header className="fixed top-0 right-0 left-0 md:left-64 h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 z-30 shadow-sm">
        <div className="flex items-center gap-3">
          <Activity className="text-black h-6 w-6 animate-pulse" />
          <div className="flex flex-col">
            <span className="font-bold text-lg tracking-tight text-black">Displan</span>
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Torre de Controle</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={generateOperationalBriefing}
            className="flex items-center gap-2 bg-black text-white text-xs font-bold py-2 px-3 rounded-md hover:opacity-90 transition-opacity"
            title="Gerar briefing operacional via Inteligência Artificial"
          >
            <Sparkles className="h-4 w-4 text-yellow-300" />
            <span className="hidden sm:inline">IA BRIEFING</span>
          </button>

          <button 
            onClick={simulateTelemetryAlert}
            className="flex items-center gap-1.5 bg-yellow-50 text-yellow-800 text-xs font-bold py-2 px-3 rounded-md border border-yellow-200 hover:bg-yellow-100 transition-colors"
            title="Simular disparo de evento de telemetria / sensor"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span className="hidden sm:inline">SIMULAR EVENTO</span>
          </button>

          <div className="h-8 w-[1px] bg-slate-200"></div>

          {/* User Profile */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center font-bold text-xs shrink-0 select-none">
              {currentUser?.initials || "DP"}
            </div>
            <div className="flex flex-col">
              <span className="hidden lg:inline text-xs font-bold text-slate-800 leading-none">
                {currentUser?.name || "dispatcher.central"}
              </span>
              <span className="hidden lg:inline text-[9px] font-semibold text-slate-400 mt-0.5 leading-none uppercase">
                {currentUser?.accessLevel || "Admin"}
              </span>
            </div>
            <button
              onClick={() => {
                setChangePasswordError("");
                setOldPasswordInput("");
                setNewPasswordInput("");
                setConfirmPasswordInput("");
                setIsChangePasswordModalOpen(true);
              }}
              className="ml-1 text-slate-400 hover:text-emerald-600 p-1.5 rounded-lg hover:bg-emerald-50 transition-colors cursor-pointer"
              title="Alterar Minha Senha"
            >
              <Key className="h-4 w-4" />
            </button>
            <button
              onClick={handleLogout}
              className="ml-0.5 text-slate-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
              title="Sair da conta"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* -----------------------------------------------------------------------
          DESKTOP SIDEBAR
          ----------------------------------------------------------------------- */}
      <aside className="hidden md:flex flex-col w-64 bg-slate-900 text-white fixed top-0 bottom-0 left-0 z-40 border-r border-slate-800">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-slate-800">
          <Activity className="text-white h-6 w-6" />
          <div className="flex flex-col">
            <span className="font-bold text-lg tracking-tight">LOGISTICS OPS</span>
            <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">Controle Operacional</span>
          </div>
        </div>

        {/* Menu Navigation */}
        <nav className="flex-grow p-4 space-y-1">
          <button
            onClick={() => { setActiveTab("monitoring"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("ATIVAS"); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-semibold transition-colors ${
              activeTab === "monitoring" ? "bg-black text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <Activity className="h-5 w-5" />
            <span>Painel</span>
          </button>

          <button
            onClick={() => { setActiveTab("active_trips"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-semibold transition-colors ${
              activeTab === "active_trips" ? "bg-black text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <Navigation className="h-5 w-5" />
            <span>Viagens Ativas</span>
          </button>

          <button
            onClick={() => { setActiveTab("fleet"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-semibold transition-colors ${
              activeTab === "fleet" ? "bg-black text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <Truck className="h-5 w-5" />
            <span>Frota Geral</span>
          </button>

          <button
            onClick={() => { setActiveTab("drivers"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-semibold transition-colors ${
              activeTab === "drivers" ? "bg-black text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <UserCheck className="h-5 w-5" />
            <span>Equipe Motoristas</span>
          </button>

          <button
            onClick={() => { setActiveTab("users"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-semibold transition-colors ${
              activeTab === "users" ? "bg-black text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <Users className="h-5 w-5" />
            <span>Gestão Operadores</span>
          </button>
        </nav>

        {/* Co-Pilot Trigger Block */}
        <div className="p-4 border-t border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="h-4 w-4 text-yellow-400" />
            <span className="font-bold text-xs text-yellow-400 uppercase tracking-wider">AI Co-Pilot</span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
            Assistente inteligente para auditoria de PGR, relatórios e briefing automatizado.
          </p>
          <button 
            onClick={() => setIsAiPanelOpen(!isAiPanelOpen)}
            className="w-full bg-slate-800 text-white hover:bg-slate-700 font-bold text-xs py-2 px-3 rounded flex items-center justify-center gap-1.5 transition-colors"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Abrir Painel IA</span>
          </button>
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Lock className="h-3 w-3" />
            <span>V.4.2.1-PROD</span>
          </span>
          <span className="text-emerald-500 font-semibold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>ONLINE</span>
          </span>
        </div>
      </aside>

      {/* -----------------------------------------------------------------------
          MAIN APP CONTENT CANVAS
          ----------------------------------------------------------------------- */}
      <main className="flex-grow pt-24 pb-12 px-4 md:px-8 max-w-7xl w-full mx-auto">
        
        {/* Dynamic Warning Alert Bar */}
        {activeTab === "drivers" && stats.inactivePgrDrivers > 0 && (
          <div className="mb-6 p-4 bg-red-50 text-red-900 border border-red-200 rounded-lg flex items-start gap-3 shadow-sm animate-fade-in">
            <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">Alerta de Conformidade PGR</p>
              <p className="text-xs text-red-700 mt-0.5 leading-relaxed">
                Existem <strong>{stats.inactivePgrDrivers} motoristas</strong> com status de plano de gerenciamento de risco (PGR) inativo ou pendente. 
                Regularize as certidões PGR imediatamente para evitar interdições de viagem pela seguradora.
              </p>
            </div>
          </div>
        )}

        {/* -----------------------------------------------------------------------
            TAB 1: MONITORING (Viagens Ativas)
            ----------------------------------------------------------------------- */}
        {activeTab === "monitoring" && (
          <div>
            {/* Header Title */}
            <div className="mb-6">
              <h1 className="text-3xl font-bold tracking-tight text-black">Monitoramento de Viagens</h1>
              <p className="text-sm text-slate-500 mt-1">Acompanhe viagens, entregas e alertas operacionais.</p>
            </div>



            {/* Stats row for Monitoring - Updated to match image & added Maintenance */}
            {(() => {
              const activeTripsPercent = Math.round((stats.activeTrips / (stats.totalTrips || 1)) * 100);
              const stoppedAtCustomer = trips.filter(t => t.status === "Parado" || t.status === "Chegada no Cliente" || t.status === "CHEGADA NO CLIENTE").length;
              const completedTripsPercent = Math.round((stats.completedTrips / (stats.totalTrips || 1)) * 100);
              const maintenancePercent = Math.round((stats.maintenanceFleet / (stats.totalFleet || 1)) * 100);

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-6">
                  {/* Card 1: VEÍCULOS EM ROTA */}
                  <div 
                    onClick={() => setStatusFilter("ATIVAS")}
                    className={`p-5 md:p-6 rounded-2xl bg-white border flex flex-col justify-between h-44 shadow-sm cursor-pointer transition-all hover:scale-[1.01] hover:shadow-md active:scale-95 ${
                      statusFilter === "ATIVAS" ? "border-sky-500 ring-1 ring-sky-500 bg-sky-50/5" : "border-slate-100"
                    }`}
                  >
                    <div className="flex justify-between items-start w-full">
                      <span className="text-[11px] font-extrabold text-slate-400 tracking-wider block uppercase">
                        VEÍCULOS EM ROTA
                      </span>
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-blue-50/70 text-slate-600 border border-blue-100/50">
                        <Truck className="h-4 w-4" />
                      </div>
                    </div>
                    
                    <div className="flex items-baseline gap-2.5 mt-auto">
                      <span className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight font-mono leading-none">
                        {stats.activeTrips}
                      </span>
                      <span className="bg-sky-50 text-sky-600 font-extrabold text-[10px] tracking-wider uppercase px-2 py-0.5 rounded border border-sky-100/50 leading-none">
                        Em trânsito
                      </span>
                    </div>

                    <div className="mt-4 w-full">
                      <div className="h-[4px] bg-slate-100 rounded-full w-full"></div>
                      <p className="text-[11px] text-slate-400 mt-2 font-medium tracking-tight">
                        {activeTripsPercent}% de toda a frota em trânsito
                      </p>
                    </div>
                  </div>

                  {/* Card 2: VEÍCULOS NO CLIENTE */}
                  <div 
                    onClick={() => setStatusFilter("PARADO")}
                    className={`p-5 md:p-6 rounded-2xl bg-white border flex flex-col justify-between h-44 shadow-sm cursor-pointer transition-all hover:scale-[1.01] hover:shadow-md active:scale-95 ${
                      statusFilter === "PARADO" ? "border-amber-500 ring-1 ring-amber-500 bg-amber-50/5" : "border-slate-100"
                    }`}
                  >
                    <div className="flex justify-between items-start w-full">
                      <span className="text-[11px] font-extrabold text-slate-400 tracking-wider block uppercase">
                        VEÍCULOS NO CLIENTE
                      </span>
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-amber-50/70 text-amber-600 border border-amber-100/50">
                        <MapPin className="h-4 w-4" />
                      </div>
                    </div>
                    
                    <div className="flex items-baseline gap-2.5 mt-auto">
                      <span className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight font-mono leading-none">
                        {stoppedAtCustomer}
                      </span>
                      <span className="bg-amber-50 text-amber-700 font-extrabold text-[10px] tracking-wider uppercase px-2 py-0.5 rounded border border-amber-100/50 leading-none">
                        No cliente
                      </span>
                    </div>

                    <div className="mt-4 w-full">
                      <div className="h-[4px] bg-slate-100 rounded-full w-full"></div>
                      <p className="text-[11px] text-slate-400 mt-2 font-medium tracking-tight">
                        Aguardando descarga ou finalização da entrega
                      </p>
                    </div>
                  </div>

                  {/* Card 3: ROTAS FINALIZADAS */}
                  <div 
                    onClick={() => setStatusFilter("FINALIZADA")}
                    className={`p-5 md:p-6 rounded-2xl bg-white border flex flex-col justify-between h-44 shadow-sm cursor-pointer transition-all hover:scale-[1.01] hover:shadow-md active:scale-95 ${
                      statusFilter === "FINALIZADA" ? "border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50/5" : "border-slate-100"
                    }`}
                  >
                    <div className="flex justify-between items-start w-full">
                      <span className="text-[11px] font-extrabold text-slate-400 tracking-wider block uppercase">
                        ROTAS FINALIZADAS
                      </span>
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-emerald-50/70 text-emerald-600 border border-emerald-100/50">
                        <CheckCircle className="h-4 w-4" />
                      </div>
                    </div>
                    
                    <div className="flex items-baseline gap-2.5 mt-auto">
                      <span className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight font-mono leading-none">
                        {stats.completedTrips}
                      </span>
                      <span className="bg-emerald-50 text-emerald-700 font-extrabold text-[10px] tracking-wider uppercase px-2 py-0.5 rounded border border-emerald-100/50 leading-none">
                        Finalizadas
                      </span>
                    </div>

                    <div className="mt-4 w-full">
                      <div className="h-[4px] bg-emerald-500 rounded-full w-full"></div>
                      <p className="text-[11px] text-slate-400 mt-2 font-medium tracking-tight">
                        {completedTripsPercent}% de taxa de conclusão
                      </p>
                    </div>
                  </div>

                  {/* Card 4: VEÍCULOS EM MANUTENÇÃO */}
                  <div 
                    onClick={() => { setActiveTab("fleet"); setSearchTerm(""); setSearchInputValue(""); }}
                    className="p-5 md:p-6 rounded-2xl bg-white border border-slate-100 flex flex-col justify-between h-44 shadow-sm cursor-pointer transition-all hover:scale-[1.01] hover:shadow-md active:scale-95 hover:border-red-200"
                  >
                    <div className="flex justify-between items-start w-full">
                      <span className="text-[11px] font-extrabold text-slate-400 tracking-wider block uppercase">
                        VEÍCULOS EM MANUTENÇÃO
                      </span>
                      <div className="w-9 h-9 flex items-center justify-center rounded-xl bg-red-50/70 text-red-600 border border-red-100/50">
                        <Wrench className="h-4 w-4" />
                      </div>
                    </div>
                    
                    <div className="flex items-baseline gap-2.5 mt-auto">
                      <span className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight font-mono leading-none">
                        {stats.maintenanceFleet}
                      </span>
                      <span className="bg-red-50 text-red-700 font-extrabold text-[10px] tracking-wider uppercase px-2 py-0.5 rounded border border-red-100/50 leading-none">
                        Manutenção
                      </span>
                    </div>

                    <div className="mt-4 w-full">
                      <div className={`h-[4px] rounded-full w-full ${stats.maintenanceFleet > 0 ? "bg-red-500" : "bg-slate-100"}`}></div>
                      <p className="text-[11px] text-slate-400 mt-2 font-medium tracking-tight">
                        {maintenancePercent}% de indisponibilidade da frota
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* PAINEL DE PESQUISA POR DATA PARA RELATÓRIOS DE VIAGENS */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 mb-6 shadow-xs">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                    <Calendar className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm">Pesquisa por Data & Relatórios</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Filtre as viagens por período para consultas e relatórios gerenciais.</p>
                  </div>
                </div>
                
                {/* Quick Filters */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => {
                      const today = new Date().toISOString().split("T")[0];
                      setStartDateFilter(today);
                      setEndDateFilter(today);
                      triggerToast("Filtro: Viagens de Hoje");
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-sans transition-colors cursor-pointer"
                  >
                    Hoje
                  </button>
                  <button
                    onClick={() => {
                      const yesterday = new Date();
                      yesterday.setDate(yesterday.getDate() - 1);
                      const yStr = yesterday.toISOString().split("T")[0];
                      setStartDateFilter(yStr);
                      setEndDateFilter(yStr);
                      triggerToast("Filtro: Viagens de Ontem");
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-sans transition-colors cursor-pointer"
                  >
                    Ontem
                  </button>
                  <button
                    onClick={() => {
                      const last7 = new Date();
                      last7.setDate(last7.getDate() - 7);
                      const start = last7.toISOString().split("T")[0];
                      const end = new Date().toISOString().split("T")[0];
                      setStartDateFilter(start);
                      setEndDateFilter(end);
                      triggerToast("Filtro: Últimos 7 dias");
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-sans transition-colors cursor-pointer"
                  >
                    Últimos 7 dias
                  </button>
                  <button
                    onClick={() => {
                      const firstDay = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
                      const start = firstDay.toISOString().split("T")[0];
                      const end = new Date().toISOString().split("T")[0];
                      setStartDateFilter(start);
                      setEndDateFilter(end);
                      triggerToast("Filtro: Este Mês");
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-sans transition-colors cursor-pointer"
                  >
                    Este Mês
                  </button>
                  {(startDateFilter || endDateFilter) && (
                    <button
                      onClick={() => {
                        setStartDateFilter("");
                        setEndDateFilter("");
                        triggerToast("Filtros de data removidos");
                      }}
                      className="px-2.5 py-1 text-[11px] font-extrabold rounded bg-red-50 hover:bg-red-100 text-red-600 font-sans transition-colors cursor-pointer"
                    >
                      Limpar Filtros
                    </button>
                  )}
                </div>
              </div>


            </div>

            {/* Table Header Controls */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-50">
                <h2 className="font-bold text-slate-800 flex items-center gap-2">
                  <Navigation className="h-4 w-4 text-black" />
                  <span>{statusFilter === "ATIVAS" ? "Viagens Ativas" : "Viagens"}</span>
                </h2>

                <div className="flex items-center gap-2">
                  {/* Search with button */}
                  <div className="relative flex items-center gap-1.5">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Placa, motorista ou destino..."
                        value={searchInputValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSearchInputValue(val);
                          setSearchTerm(val); // Instant search on type!
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            setSearchTerm(searchInputValue);
                          }
                        }}
                        className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-black focus:outline-none focus:ring-1 focus:ring-black w-44"
                      />
                    </div>
                    <button
                      onClick={() => setSearchTerm(searchInputValue)}
                      className="bg-slate-800 text-white text-xs font-bold px-2.5 py-1.5 rounded hover:bg-black transition-colors flex items-center gap-1"
                    >
                      <span>PESQUISAR</span>
                    </button>
                  </div>

                  {/* Filter Select */}
                  <div className="relative">
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="border border-slate-300 rounded px-2 py-1.5 text-xs bg-white text-black focus:outline-none focus:ring-1 focus:ring-black cursor-pointer appearance-none pr-6"
                    >
                      <option value="TODOS">TODOS STATUS</option>
                      <option value="ATIVAS">ATIVAS</option>
                      <option value="ALERTA">ALERTAS</option>
                      <option value="EM_TRANSITO">EM TRÂNSITO</option>
                      <option value="PARADO">PARADO</option>
                      <option value="FINALIZADA">FINALIZADAS</option>
                    </select>
                    <Filter className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400 pointer-events-none" />
                  </div>

                  {/* Add Trip Button */}
                  <button
                    onClick={() => setIsTripModalOpen(true)}
                    className="bg-black text-white text-xs font-bold px-3 py-1.5 rounded flex items-center gap-1 hover:opacity-90 transition-opacity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>NOVA VIAGEM</span>
                  </button>
                </div>
              </div>

              {/* Trips Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100/75 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="px-4 py-3">FROTA</th>
                      <th className="px-4 py-3">MOTORISTA</th>
                      <th className="px-4 py-3">DESTINO</th>
                      <th className="px-4 py-3">HORA INICIAL</th>
                      <th className="px-4 py-3">HORA CHEGADA</th>
                      <th className="px-4 py-3">STATUS DA VIAGEM</th>
                      <th className="px-4 py-3">ÚLTIMA POSIÇÃO</th>
                      <th className="px-4 py-3 text-right">TRAJETO</th>
                      <th className="px-4 py-3 text-center">AÇÕES</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredTrips.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400 font-medium">
                          Nenhuma viagem encontrada com os filtros selecionados.
                        </td>
                      </tr>
                    ) : (
                      filteredTrips.map((trip) => (
                        <tr key={trip.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3.5">
                            <span className="font-bold text-black font-mono block text-xs">{trip.plate}</span>
                            {trip.fleetNumber && (
                              <span className="text-[10px] text-slate-500 font-mono block font-semibold">{trip.fleetNumber}</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              onClick={() => {
                                setActiveTripSearch("");
                                setSelectedActiveTripId(trip.id);
                                setActiveTab("active_trips");
                                triggerToast(`Direcionado para Viagens Ativas: editando Boletim ${trip.id}`);
                              }}
                              className="font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer flex items-center gap-1 text-left transition-colors font-sans group"
                              title="Clique para ir direto para a página de Viagens Ativas e editar este boletim"
                            >
                              <span className="font-semibold">{trip.driverName}</span>
                              <Eye className="h-3 w-3 text-slate-400 group-hover:text-blue-600 transition-colors shrink-0" />
                            </button>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="px-2 py-0.5 text-xs font-bold text-amber-800 bg-amber-50 rounded border border-amber-200 inline-block font-sans">
                              {getNextDestination(trip)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600 font-semibold">{trip.departureTime}</td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600 font-semibold">{getTripArrivalTime(trip)}</td>
                          <td className="px-4 py-3.5">
                            <select
                              value={trip.status}
                              onChange={(e) => {
                                const newStatus = e.target.value as TripStatus;
                                handleUpdateTripField(trip.id, "status", newStatus);
                                triggerToast(`Status da viagem ${trip.id} alterado para ${newStatus}`);
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer border focus:outline-none ${
                                trip.status === "Alerta" ? "bg-red-100 text-red-800 border-red-200" :
                                trip.status === "Em Trânsito" ? "bg-emerald-100 text-emerald-800 border-emerald-200" :
                                (trip.status === "Parado" || trip.status === "Chegada no Cliente" || trip.status === "CHEGADA NO CLIENTE") ? "bg-amber-100 text-amber-800 border-amber-200" :
                                trip.status === "Finalizada" ? "bg-blue-100 text-blue-800 border-blue-200" :
                                "bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                            >
                              <option value="Em Trânsito" className="bg-white text-slate-800">Em Trânsito</option>
                              <option value="Alerta" className="bg-white text-red-800">Alerta</option>
                              <option value="Parado" className="bg-white text-amber-800">Parado</option>
                              <option value="Chegada no Cliente" className="bg-white text-amber-800">Chegada no Cliente</option>
                              <option value="CHEGADA NO CLIENTE" className="bg-white text-amber-800">CHEGADA NO CLIENTE</option>
                              <option value="Finalizada" className="bg-white text-blue-800">Finalizada</option>
                            </select>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {manualPositions[trip.id] ? (
                              <>
                                <span className="block font-semibold text-slate-800">{manualPositions[trip.id].location}</span>
                                <span className="block text-slate-500">{sharedPositions[trip.id] ? "Registro manual · compartilhado" : "Registro manual · neste navegador"}</span>
                                <time dateTime={new Date(manualPositions[trip.id].observedAt).toISOString()}>
                                  {new Date(manualPositions[trip.id].observedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                                </time>
                                {manualPositions[trip.id].speed !== undefined && (
                                  <span className="block">{manualPositions[trip.id].speed} km/h</span>
                                )}
                              </>
                            ) : simulatedPositions[trip.id] && trip.status !== "Finalizada" ? (
                              <>
                                <span className="block font-semibold text-amber-800">Simulação · {simulatedPositions[trip.id].location}</span>
                                <time dateTime={new Date(simulatedPositions[trip.id].receivedAt).toISOString()}>
                                  {new Date(simulatedPositions[trip.id].receivedAt).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília)
                                </time>
                              </>
                            ) : "Sem posição registrada"}
                            {trip.status !== "Finalizada" && registeredPlates.has(fleetPlate(trip.plate)) && (
                              <button type="button" onClick={() => openPositionEditor(trip)}
                                className="mt-2 block font-semibold text-blue-700 hover:underline"
                                aria-label={`Atualizar posição de ${trip.plate}`}>
                                Atualizar posição
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => handleViewDriverRouteByTrip(trip)}
                              className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] px-2.5 py-1.5 rounded transition-all cursor-pointer shadow-sm border border-slate-200"
                              title="Visualizar trajeto percorrido até o momento"
                            >
                              <Navigation className="h-3 w-3 text-slate-500" />
                              <span>Trajeto</span>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTripSearch("");
                                setSelectedActiveTripId(trip.id);
                                setActiveTab("active_trips");
                              }}
                              className="mr-2 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:underline"
                            >
                              Editar
                            </button>
                            <button 
                              onClick={() => deleteTrip(trip.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer"
                              title="Deletar viagem"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {positionSyncError && <p role="status" className="px-4 py-2 text-sm text-amber-800">{positionSyncError}</p>}
              <dialog ref={positionDialog} aria-labelledby="manual-position-title"
                className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/50"
                onClose={() => setPositionTripId(null)}>
                {positionTrip && (
                  <form key={positionTrip.id} onSubmit={saveManualPosition} className="space-y-4">
                    <h2 id="manual-position-title" className="text-lg font-bold">Posição de {positionTrip.plate}</h2>
                    <p className="text-sm text-slate-600">A posição é informada manualmente e compartilhada com a equipe pelo Supabase.</p>
                    <label className="block text-sm font-medium">
                      Local da última posição
                      <input name="location" required maxLength={160} defaultValue={activePosition?.location}
                        placeholder="Ex.: Guarulhos/SP, km 210 da Dutra"
                        className="mt-1 block w-full rounded border border-slate-300 p-2" />
                    </label>
                    <label className="block text-sm font-medium">
                      Data e hora da posição (Brasília)
                      <input name="observedAt" type="datetime-local"
                        className="mt-1 block w-full rounded border border-slate-300 p-2" />
                      <span className="text-xs text-slate-600">Em branco, registra a hora do lançamento.</span>
                    </label>
                    <label className="block text-sm font-medium">
                      Velocidade (km/h, opcional)
                      <input name="speed" type="number" min="0" max="250" step="1"
                        className="mt-1 block w-full rounded border border-slate-300 p-2" />
                    </label>
                    {positionError && <p role="alert" className="text-sm text-red-700">{positionError}</p>}
                    <div className="flex justify-end gap-3">
                      <button type="button" onClick={() => positionDialog.current?.close()} className="rounded px-3 py-2 text-sm">Cancelar</button>
                      <button type="submit" disabled={savingPosition} className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingPosition ? "Salvando…" : "Salvar posição"}</button>
                    </div>
                  </form>
                )}
              </dialog>

              {/* Table Footer operator login card context */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col md:flex-row justify-between items-center text-xs text-slate-500 gap-4">
                <div className="flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 text-slate-400" />
                  <span className="italic">
                    Operador Logado: <strong className="underline">dispatcher.central@displan.com.br</strong>
                  </span>
                </div>
                <div className="font-mono text-[10px] text-slate-400 tracking-wider">
                  SESSÃO ATIVA ATÉ 18:45 | V.4.2.1-PROD
                </div>
              </div>
            </div>

            {/* Quick Actions Bento Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
              <div 
                onClick={generateOperationalBriefing}
                className="bg-white p-5 rounded-lg border border-slate-200 hover:border-black hover:shadow-md transition-all cursor-pointer group"
              >
                <Sparkles className="text-black h-8 w-8 mb-3 group-hover:scale-105 transition-transform" />
                <h3 className="font-bold text-sm text-black">Relatório e Briefing IA</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Exportação automatizada de briefing analítico para motoristas via inteligência artificial.
                </p>
              </div>

              <div 
                onClick={() => { setActiveTab("fleet"); }}
                className="bg-white p-5 rounded-lg border border-slate-200 hover:border-black hover:shadow-md transition-all cursor-pointer group"
              >
                <Truck className="text-black h-8 w-8 mb-3 group-hover:scale-105 transition-transform" />
                <h3 className="font-bold text-sm text-black">Integração de Rastreamento</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Gerencie gateways de telemetria de sensores, velocidades médias e combustível da frota.
                </p>
              </div>

              <div 
                onClick={() => setIsAiPanelOpen(true)}
                className="bg-white p-5 rounded-lg border border-slate-200 hover:border-black hover:shadow-md transition-all cursor-pointer group"
              >
                <MessageSquare className="text-black h-8 w-8 mb-3 group-hover:scale-105 transition-transform" />
                <h3 className="font-bold text-sm text-black">Central de Mensagens IA</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Escreva alertas de risco, diretrizes de CNH ou rotas personalizadas no chat de despacho.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* -----------------------------------------------------------------------
            TAB 1.5: ACTIVE TRIPS (Viagens Ativas - Detalhamento de Entregas)
            ----------------------------------------------------------------------- */}
        {activeTab === "active_trips" && (
          <div className="animate-fade-in">
            {trips.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-12 text-center shadow-sm">
                <Navigation className="h-12 w-12 text-slate-300 mx-auto mb-4 animate-bounce" />
                <p className="font-bold text-slate-800 text-lg">Nenhuma Viagem Ativa Encontrada</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  Não há viagens ativas em andamento no momento. Despache uma nova viagem no menu Painel para iniciar o monitoramento.
                </p>
                <button
                  onClick={() => { setActiveTab("monitoring"); }}
                  className="mt-4 bg-black text-white text-xs font-bold px-4 py-2 rounded hover:opacity-90 transition-opacity"
                >
                  IR PARA O PAINEL E DESPACHAR
                </button>
              </div>
            ) : (
              (() => {
                const filteredTrips = trips.filter(t => {
                  const query = (activeTripSearch || "").toLowerCase().trim();
                  if (!query) return true;
                  return (
                    (t.driverName || "").toLowerCase().includes(query) ||
                    (t.plate || "").toLowerCase().includes(query) ||
                    (t.fleetNumber && t.fleetNumber.toLowerCase().includes(query)) ||
                    (t.id || "").toLowerCase().includes(query) ||
                    (t.macro && t.macro.toLowerCase().includes(query)) ||
                    (t.stops && Array.isArray(t.stops) && t.stops.some(s => s && s.destino && s.destino.toLowerCase().includes(query)))
                  );
                });

                if (filteredTrips.length === 0) {
                  return (
                    <div className="space-y-6">
                      {/* Breadcrumbs and Top Header Row */}
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                          <span>Registros da Frota</span>
                          <ChevronRight className="h-3 w-3 text-slate-300" />
                          <span className="text-sky-500">Diários de Bordo</span>
                        </div>
                        
                        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mt-1">
                          <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-2xl font-black text-slate-900 tracking-tight font-sans">
                              Nenhum Boletim Selecionado
                            </h1>
                          </div>
                        </div>
                      </div>

                      {/* Painel de Busca de Viagens por Frota, Placa ou Motorista */}
                      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center gap-4 transition-all">
                        <div className="flex items-center gap-3 w-full md:w-auto flex-grow min-w-0">
                          <div className="p-2.5 bg-slate-50 rounded-xl text-slate-500 border border-slate-100 shrink-0">
                            <Search className="h-5 w-5" />
                          </div>
                          <div className="flex-grow min-w-0">
                            <span className="text-[10px] font-extrabold text-slate-400 tracking-wider uppercase block">Aba de Pesquisa (Frota, Placa ou Motorista)</span>
                            <input
                              type="text"
                              placeholder="Pesquise por motorista, placa ou número da frota..."
                              value={activeTripSearch}
                              onChange={(e) => {
                                const val = e.target.value;
                                setActiveTripSearch(val);
                                // Auto-select first matching trip
                                const matches = trips.filter(t => {
                                  const q = (val || "").toLowerCase().trim();
                                  if (!q) return true;
                                  return (
                                    (t.driverName || "").toLowerCase().includes(q) ||
                                    (t.plate || "").toLowerCase().includes(q) ||
                                    (t.fleetNumber && t.fleetNumber.toLowerCase().includes(q)) ||
                                    (t.id || "").toLowerCase().includes(q) ||
                                    (t.macro && t.macro.toLowerCase().includes(q)) ||
                                    (t.stops && Array.isArray(t.stops) && t.stops.some(s => s && s.destino && s.destino.toLowerCase().includes(q)))
                                  );
                                });
                                if (matches.length > 0) {
                                  setSelectedActiveTripId(matches[0].id);
                                }
                              }}
                              className="text-sm font-bold text-slate-800 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none w-full placeholder-slate-400 mt-0.5"
                            />
                          </div>
                          {activeTripSearch && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTripSearch("");
                              }}
                              className="text-xs text-slate-400 hover:text-slate-600 font-bold px-2 py-1 hover:bg-slate-50 rounded shrink-0"
                            >
                              Limpar
                            </button>
                          )}
                        </div>

                        {/* Dropdown with filtered results to select from */}
                        <div className="flex items-center gap-3 w-full md:w-auto shrink-0 justify-end border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                          <div className="flex flex-col items-end shrink-0 hidden sm:flex">
                            <span className="text-[9px] font-extrabold text-slate-400 tracking-wider uppercase">BOLETINS ENCONTRADOS</span>
                            <span className="text-xs font-black text-sky-600">
                              0 de {trips.length}
                            </span>
                          </div>
                          
                          <div className="relative w-full md:w-80">
                            <select
                              value=""
                              onChange={() => {}}
                              className="w-full appearance-none bg-[#0f172a] text-white border border-slate-800 rounded-xl pl-4 pr-10 py-2.5 text-xs font-extrabold focus:outline-none focus:ring-1 focus:ring-slate-700 cursor-pointer shadow-md uppercase tracking-wide"
                            >
                              <option value="" className="bg-[#0f172a] text-white font-bold">NENHUM BOLETIM ENCONTRADO</option>
                            </select>
                            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                              <ChevronDown className="h-4 w-4" />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Empty State Body */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-sm">
                        <Search className="h-12 w-12 text-slate-300 mx-auto mb-4 animate-pulse" />
                        <p className="font-bold text-slate-800 text-lg">Nenhum Boletim Encontrado</p>
                        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                          Não encontramos diários de bordo que correspondam a &quot;{activeTripSearch}&quot;. Tente outro termo de pesquisa ou limpe a busca para visualizar os registros.
                        </p>
                        <button
                          onClick={() => { setActiveTripSearch(""); }}
                          className="mt-4 bg-slate-950 text-white text-xs font-bold px-4 py-2 rounded-lg hover:bg-slate-900 transition-all shadow-md cursor-pointer"
                        >
                          Limpar Busca
                        </button>
                      </div>
                    </div>
                  );
                }

                const currentTrip = trips.find(t => t.id === selectedActiveTripId) && filteredTrips.some(t => t.id === selectedActiveTripId)
                  ? trips.find(t => t.id === selectedActiveTripId)!
                  : filteredTrips[0];
                const stops = getTripDeliveryStops(currentTrip);
                
                return (
                  <div className="space-y-6">
                    {/* Breadcrumbs and Top Header Row */}
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                        <span>Registros da Frota</span>
                        <ChevronRight className="h-3 w-3 text-slate-300" />
                        <span className="text-sky-500">Diários de Bordo</span>
                      </div>
                      
                      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mt-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h1 className="text-2xl font-black text-slate-900 tracking-tight font-sans">
                            Boletim de Viagem {currentTrip.id}
                          </h1>
                        </div>

                        {/* Top-Right Control Buttons */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => triggerToast("Boletim já está no modo de edição direta! Altere qualquer campo no formulário abaixo e as informações serão salvas automaticamente.")}
                            className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-all shadow-xs"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-slate-500" />
                            <span>Editar Registro</span>
                          </button>
                          
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Tem certeza de que deseja excluir o manifesto ${currentTrip.id}?`)) {
                                deleteTrip(currentTrip.id);
                                const remaining = trips.filter(t => t.id !== currentTrip.id);
                                if (remaining.length > 0) {
                                  setSelectedActiveTripId(remaining[0].id);
                                }
                              }
                            }}
                            className="bg-white border border-red-200 hover:bg-red-50 text-red-600 font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-all shadow-xs"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            <span>Excluir Manifesto</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => downloadTripPDF(currentTrip)}
                            className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-all shadow-xs"
                          >
                            <FileText className="h-3.5 w-3.5 text-slate-500" />
                            <span>Exportar PDF</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              try {
                                window.print();
                              } catch (e) {
                                console.error(e);
                              }
                            }}
                            className="bg-[#0f172a] hover:bg-slate-800 text-white font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-all shadow-md"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Imprimir Boletim</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Painel de Busca de Viagens por Frota, Placa ou Motorista */}
                    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center gap-4 transition-all">
                      <div className="flex items-center gap-3 w-full md:w-auto flex-grow min-w-0">
                        <div className="p-2.5 bg-slate-50 rounded-xl text-slate-500 border border-slate-100 shrink-0">
                          <Search className="h-5 w-5" />
                        </div>
                        <div className="flex-grow min-w-0">
                          <span className="text-[10px] font-extrabold text-slate-400 tracking-wider uppercase block">Aba de Pesquisa (Frota, Placa ou Motorista)</span>
                          <input
                            type="text"
                            placeholder="Pesquise por motorista, placa ou número da frota..."
                            value={activeTripSearch}
                            onChange={(e) => {
                              const val = e.target.value;
                              setActiveTripSearch(val);
                              // Auto-select first matching trip
                              const matches = trips.filter(t => {
                                const q = (val || "").toLowerCase().trim();
                                if (!q) return true;
                                return (
                                  (t.driverName || "").toLowerCase().includes(q) ||
                                  (t.plate || "").toLowerCase().includes(q) ||
                                  (t.fleetNumber && t.fleetNumber.toLowerCase().includes(q)) ||
                                  (t.id || "").toLowerCase().includes(q) ||
                                  (t.macro && t.macro.toLowerCase().includes(q)) ||
                                  (t.stops && Array.isArray(t.stops) && t.stops.some(s => s && s.destino && s.destino.toLowerCase().includes(q)))
                                );
                              });
                              if (matches.length > 0) {
                                setSelectedActiveTripId(matches[0].id);
                              }
                            }}
                            className="text-sm font-bold text-slate-800 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none w-full placeholder-slate-400 mt-0.5"
                          />
                        </div>
                        {activeTripSearch && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTripSearch("");
                            }}
                            className="text-xs text-slate-400 hover:text-slate-600 font-bold px-2 py-1 hover:bg-slate-50 rounded shrink-0"
                          >
                            Limpar
                          </button>
                        )}
                      </div>

                      {/* Dropdown with filtered results to select from */}
                      <div className="flex items-center gap-3 w-full md:w-auto shrink-0 justify-end border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                        <div className="flex flex-col items-end shrink-0 hidden sm:flex">
                          <span className="text-[9px] font-extrabold text-slate-400 tracking-wider uppercase">BOLETINS ENCONTRADOS</span>
                          <span className="text-xs font-black text-sky-600">
                            {filteredTrips.length} de {trips.length}
                          </span>
                        </div>
                        
                        <div className="relative w-full md:w-80">
                          <select
                            value={currentTrip.id}
                            onChange={(e) => setSelectedActiveTripId(e.target.value)}
                            className="w-full appearance-none bg-[#0f172a] text-white border border-slate-800 rounded-xl pl-4 pr-10 py-2.5 text-xs font-extrabold focus:outline-none focus:ring-1 focus:ring-slate-700 cursor-pointer shadow-md uppercase tracking-wide"
                          >
                            {filteredTrips.map(t => (
                              <option key={t.id} value={t.id} className="bg-[#0f172a] text-white font-bold">
                                {t.id} - {t.driverName} ({t.plate}) {t.fleetNumber ? `[FROTA: ${t.fleetNumber}]` : ""}
                              </option>
                            ))}
                            {filteredTrips.length === 0 && (
                              <option value="" className="bg-[#0f172a] text-white font-bold">NENHUM BOLETIM ENCONTRADO</option>
                            )}
                          </select>
                          <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                            <ChevronDown className="h-4 w-4" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-6">
                        
                        {/* Summary Block + KM Control Block Row */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                          
                          {/* Metadata Grid (Motorista, Ajudante, Frota, Placa, KM Inicial, KM Final, KM Rodado) */}
                          <div className="lg:col-span-12 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-4 items-center min-h-[104px]">
                            {/* Column 1: Motorista */}
                            <div className="flex flex-col">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">MOTORISTA</span>
                              <input
                                type="text"
                                className="text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none uppercase mt-1 leading-none py-0.5"
                                value={currentTrip.driverName}
                                onChange={(e) => handleUpdateTripField(currentTrip.id, "driverName", e.target.value)}
                              />
                              <span className="text-[10px] text-slate-400 font-medium mt-1">REG 0981-A</span>
                            </div>

                            {/* Column 2: Ajudante */}
                            <div className="flex flex-col border-l border-slate-100 pl-4">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">AJUDANTE</span>
                              <input
                                type="text"
                                className="text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none uppercase mt-1 leading-none py-0.5"
                                value={currentTrip.assistantName || ""}
                                placeholder="Julio C."
                                onChange={(e) => handleUpdateTripField(currentTrip.id, "assistantName", e.target.value)}
                              />
                              <span className="text-[10px] text-sky-500 font-extrabold mt-1 tracking-wider uppercase">AUXILIAR DE CARGA</span>
                            </div>

                            {/* Column 3: Frota */}
                            <div className="flex flex-col border-l border-slate-100 pl-4">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">FROTA</span>
                              <input
                                type="text"
                                className="text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none uppercase mt-1 leading-none py-0.5 font-mono"
                                value={currentTrip.fleetNumber || ""}
                                placeholder="142"
                                onChange={(e) => handleUpdateTripField(currentTrip.id, "fleetNumber", e.target.value)}
                              />
                              <span className="text-[10px] text-emerald-600 font-extrabold mt-1 tracking-wider uppercase">DISPLAN LOG</span>
                            </div>

                            {/* Column 4: Placa */}
                            <div className="flex flex-col border-l border-slate-100 pl-4">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">PLACA</span>
                              <input
                                type="text"
                                className="text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none uppercase mt-1 leading-none py-0.5 font-mono"
                                value={currentTrip.plate}
                                onChange={(e) => handleUpdateTripField(currentTrip.id, "plate", e.target.value)}
                              />
                              <span className="text-[10px] text-slate-400 font-medium mt-1">Mercosul Brasil</span>
                            </div>

                            {/* Column 5: KM Inicial */}
                            <div className="flex flex-col border-l border-slate-100 pl-4">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">KM INICIAL</span>
                              <input
                                type="number"
                                className="text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none mt-1 leading-none py-0.5 font-mono"
                                value={currentTrip.initialKm}
                                onChange={(e) => handleUpdateTripField(currentTrip.id, "initialKm", Number(e.target.value))}
                              />
                              <span className="text-[10px] text-slate-400 font-medium mt-1">Odômetro Início</span>
                            </div>

                            {/* Column 6: KM Final */}
                            <div className="flex flex-col border-l border-slate-100 pl-4">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">KM FINAL</span>
                              <input
                                type="text"
                                className="text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none mt-1 leading-none py-0.5 font-mono"
                                value={currentTrip.finalKm === "--" ? "" : currentTrip.finalKm}
                                placeholder="Pendente"
                                onChange={(e) => handleUpdateTripField(currentTrip.id, "finalKm", e.target.value || "--")}
                              />
                              <span className="text-[10px] text-indigo-500 font-extrabold mt-1 tracking-wider uppercase">FIM DA ROTA</span>
                            </div>

                            {/* Column 7: KM Rodado */}
                            <div className="flex flex-col border-l border-slate-100 pl-4 text-right">
                              <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase block">KM RODADO</span>
                              <div className="text-base font-extrabold text-[#10b981] mt-1 leading-none py-0.5 font-mono flex items-baseline justify-end gap-0.5">
                                <span>
                                  {(() => {
                                    const initKm = Number(currentTrip.initialKm);
                                    const finKm = Number(currentTrip.finalKm);
                                    if (!isNaN(initKm) && !isNaN(finKm) && finKm >= initKm) {
                                      return (finKm - initKm).toLocaleString("pt-BR");
                                    }
                                    return "0";
                                  })()}
                                </span>
                                <span className="text-[9px] text-slate-400 font-bold lowercase">km</span>
                              </div>
                              <span className="text-[10px] text-slate-400 font-medium mt-1">Total Calculado</span>
                            </div>
                          </div>

                        </div>

                        {/* Percurso Detalhado Header Segment */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-100">
                          <div className="flex items-center gap-2">
                            <div className="p-2 bg-slate-50 rounded-xl text-slate-700">
                              <MapPin className="h-5 w-5" />
                            </div>
                            <h2 className="text-base font-black text-slate-900 tracking-tight font-sans">
                              Percurso Detalhado
                            </h2>
                          </div>

                          {/* Legend indicators + Adicionar Destino Button */}
                          <div className="flex flex-wrap items-center gap-4">
                            <div className="flex items-center gap-3 text-xs text-slate-500 font-bold">
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-2 rounded-full bg-[#10b981] inline-block animate-pulse"></span>
                                <span className="text-[11px]">Rota Finalizada</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-2 rounded-full bg-amber-500 inline-block"></span>
                                <span className="text-[11px]">Em Andamento</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-2 rounded-full bg-slate-300 inline-block"></span>
                                <span className="text-[11px]">Pendente</span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                handleAddTripStop(currentTrip.id);
                              }}
                              className="bg-[#0f172a] hover:opacity-90 text-white font-extrabold text-[11px] px-3.5 py-2 rounded-lg flex items-center gap-1 transition-all shadow-sm"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Adicionar Destino</span>
                            </button>
                          </div>
                        </div>

                        {/* High Fidelity Table View for Route Points */}
                        <div className="bg-white border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[800px] border-collapse text-left">
                              <thead>
                                <tr className="border-b border-slate-100 bg-slate-50/50 text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">
                                  <th className="py-3 px-5">Destino</th>
                                  <th className="py-3 px-5 text-center w-36">Início</th>
                                  <th className="py-3 px-5 text-center w-40">Chegada</th>
                                  <th className="py-3 px-5 text-center w-44">Status</th>
                                  <th className="py-3 px-5">Paradas / Observação</th>
                                  <th className="py-3 px-5 text-center w-12"></th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                {stops.map((stop, sIdx) => {
                                  const isFinalized = stop.status === "ROTA FINALIZADA" || stop.status === "CONCLUIDO" || stop.status === "FINALIZADA";
                                  const isInProgress = stop.status === "EM ANDAMENTO" || stop.status === "EM_TRÂNSITO";
                                  const isChegadaNoCliente = stop.status === "CHEGADA NO CLIENTE" || stop.status === "NO CLIENTE";
                                  const isPending = stop.status === "PENDENTE";

                                  return (
                                    <tr key={sIdx} className="hover:bg-slate-50/30 transition-colors group">
                                      {/* Destino column with colored circular map pin */}
                                      <td className="py-4 px-5">
                                        <div className="flex items-center gap-3.5">
                                          <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border transition-transform group-hover:scale-105 ${
                                            isFinalized ? "bg-[#f1f5f9] text-[#64748b] border-[#cbd5e1]" :
                                            isInProgress ? "bg-[#fff3e0] text-[#ef6c00] border-[#ffe0b2]" :
                                            isChegadaNoCliente ? "bg-[#f0fdf4] text-[#16a34a] border-[#bbf7d0]" :
                                            "bg-slate-50 text-slate-400 border-slate-100"
                                          }`}>
                                            <MapPin className="h-4.5 w-4.5" />
                                          </div>
                                          
                                          <div className="flex-grow min-w-0">
                                            <input
                                              type="text"
                                              className="w-full font-black text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none uppercase text-sm py-0.5 font-sans"
                                              value={stop.destino}
                                              onChange={(e) => handleUpdateTripStop(currentTrip.id, sIdx, "destino", e.target.value)}
                                              placeholder="DIGITAR DESTINO..."
                                            />
                                          </div>
                                        </div>
                                      </td>

                                      {/* Início column */}
                                      <td className="py-4 px-5 text-center">
                                        <div className="flex items-center justify-center gap-1.5">
                                          <input
                                            type="text"
                                            className={`font-mono text-center font-bold bg-transparent focus:outline-none text-xs w-20 py-0.5 ${
                                              stop.inicio === "PENDENTE" ? "text-slate-400 font-sans" : "text-slate-800"
                                            }`}
                                            value={stop.inicio}
                                            onChange={(e) => handleUpdateTripStop(currentTrip.id, sIdx, "inicio", e.target.value)}
                                          />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const nowStr = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                                              handleUpdateTripStop(currentTrip.id, sIdx, "inicio", nowStr);
                                              if (isPending) {
                                                handleUpdateTripStop(currentTrip.id, sIdx, "status", "EM ANDAMENTO");
                                              }
                                              addAuditLog("info", `Partida registrada às ${nowStr} na parada ${stop.destino}`, `Manifesto: ${currentTrip.id}`);
                                              triggerToast(`Partida registrada às ${nowStr}`);
                                            }}
                                            className="opacity-0 group-hover:opacity-100 bg-sky-500 hover:bg-sky-600 text-white font-extrabold text-[9px] px-1.5 py-0.5 rounded uppercase transition-all"
                                            title="Registrar relógio atual"
                                          >
                                            Sai
                                          </button>
                                        </div>
                                      </td>

                                      {/* Chegada column with custom green dot inline */}
                                      <td className="py-4 px-5 text-center">
                                        <div className="flex items-center justify-center gap-1.5">
                                          <div className="flex items-center justify-center gap-1 w-24">
                                            <span className="h-1.5 w-1.5 rounded-full bg-[#10b981] shrink-0 inline-block animate-pulse"></span>
                                            <input
                                              type="text"
                                              className={`font-mono font-bold bg-transparent focus:outline-none text-xs w-20 py-0.5 ${
                                                stop.chegada === "PENDENTE" ? "text-slate-400 font-sans text-center" : "text-slate-800"
                                              }`}
                                              value={stop.chegada}
                                              onChange={(e) => handleUpdateTripStop(currentTrip.id, sIdx, "chegada", e.target.value)}
                                            />
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const nowStr = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                                              handleUpdateTripStop(currentTrip.id, sIdx, "chegada", nowStr);
                                              addAuditLog("success", `Chegada registrada às ${nowStr} na parada ${stop.destino}`, `Manifesto: ${currentTrip.id}`);
                                              triggerToast(`Chegada registrada às ${nowStr}`);
                                            }}
                                            className="opacity-0 group-hover:opacity-100 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-[9px] px-1.5 py-0.5 rounded uppercase transition-all"
                                            title="Registrar relógio atual"
                                          >
                                            Chega
                                          </button>
                                        </div>
                                      </td>

                                      {/* Status column with matching badges */}
                                      <td className="py-4 px-5 text-center">
                                        <div className="inline-block relative">
                                          <select
                                            value={stop.status}
                                            onChange={(e) => {
                                              handleUpdateTripStop(currentTrip.id, sIdx, "status", e.target.value);
                                              addAuditLog("info", `Status atualizado para ${e.target.value} na parada ${stop.destino}`, `Manifesto: ${currentTrip.id}`);
                                              triggerToast(`Status alterado para ${e.target.value}`);
                                            }}
                                            className={`appearance-none cursor-pointer rounded-full px-4 py-1.5 font-extrabold text-[10px] uppercase tracking-wider border text-center outline-none focus:ring-1 focus:ring-slate-400 w-44 ${
                                              isFinalized ? "bg-slate-100 text-slate-700 border-slate-300" :
                                              isInProgress ? "bg-[#fff3e0] text-[#ef6c00] border-[#ffe0b2]" :
                                              isChegadaNoCliente ? "bg-sky-50 text-sky-700 border-sky-200" :
                                              "bg-[#f8fafc] text-[#64748b] border-[#e2e8f0]"
                                            }`}
                                          >
                                            <option value="ROTA FINALIZADA" className="bg-white text-slate-800 font-bold">ROTA FINALIZADA</option>
                                            <option value="CHEGADA NO CLIENTE" className="bg-white text-slate-800 font-bold">CHEGADA NO CLIENTE</option>
                                            <option value="EM ANDAMENTO" className="bg-white text-slate-800 font-bold">EM ANDAMENTO</option>
                                            <option value="PENDENTE" className="bg-white text-slate-800 font-bold">PENDENTE</option>
                                          </select>
                                          <div className={`absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                                            isFinalized ? "text-slate-700" :
                                            isInProgress ? "text-[#ef6c00]" :
                                            isChegadaNoCliente ? "text-sky-700" :
                                            "text-slate-400"
                                          }`}>
                                            <ChevronDown className="h-3 w-3" />
                                          </div>
                                        </div>
                                      </td>

                                      {/* Paradas / Observações column (Italicized text field) */}
                                      <td className="py-4 px-5">
                                        <input
                                          type="text"
                                          placeholder="Parada, refeição, pedágio, descarga..."
                                          className="w-full text-slate-500 bg-transparent border-b border-transparent focus:border-slate-200 focus:outline-none italic font-medium text-xs py-0.5"
                                          value={stop.observacao || ""}
                                          onChange={(e) => handleUpdateTripStop(currentTrip.id, sIdx, "observacao", e.target.value)}
                                        />
                                      </td>

                                      {/* Actions column */}
                                      <td className="py-4 px-5 text-center">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteTripStop(currentTrip.id, sIdx)}
                                          disabled={stops.length <= 1}
                                          className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-all disabled:opacity-20 disabled:hover:bg-transparent"
                                          title="Remover parada"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Footer Integration Note */}
                        <div className="flex items-center justify-between text-[10px] text-slate-400 italic">
                          <span>Sincronizado eletronicamente com os gateways de rastreamento Displan.</span>
                          <span>BOLETIM CENTRAL V.4.2</span>
                        </div>

                      </div>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* -----------------------------------------------------------------------
            TAB 2: FLEET (Gerenciamento de Frota)
            ----------------------------------------------------------------------- */}
        {activeTab === "fleet" && (
          <div>
            {/* Header Title */}
            <div className="mb-6">
              <h1 className="text-3xl font-bold tracking-tight text-black">Gerenciamento de Frota</h1>
              <p className="text-sm text-slate-500 mt-1">Status operacional de ativos da frota, inspeção de laudos e telemetria de combustível.</p>
            </div>

            {/* Stats row for Fleet */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-white border border-slate-200 p-4 rounded-lg flex flex-col justify-between shadow-sm border-l-4 border-l-black">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">TOTAL FROTA</p>
                  <p className="text-3xl font-bold text-black mt-1 font-mono">{stats.totalFleet}</p>
                </div>
                <div className="mt-3 flex items-center gap-1 text-[11px] font-medium text-slate-500 font-sans">
                  <TrendingUp className="h-3 w-3 text-emerald-500" />
                  <span>+2 novos este mês</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-lg flex flex-col justify-between shadow-sm border-l-4 border-l-emerald-500">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">DISPONÍVEIS</p>
                  <p className="text-3xl font-bold text-emerald-700 mt-1 font-mono">{stats.availableFleet}</p>
                </div>
                <span className="text-[11px] text-slate-500">Prontos para despacho</span>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-lg flex flex-col justify-between shadow-sm border-l-4 border-l-blue-500">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">EM ROTA</p>
                  <p className="text-3xl font-bold text-blue-700 mt-1 font-mono">{stats.onRouteFleet}</p>
                </div>
                <span className="text-[11px] text-slate-500">Cargas em trânsito ativo</span>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-lg flex flex-col justify-between shadow-sm border-l-4 border-l-amber-500">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">MANUTENÇÃO</p>
                  <p className="text-3xl font-bold text-amber-700 mt-1 font-mono">{stats.maintenanceFleet}</p>
                </div>
                <span className="text-[11px] text-slate-500">Indisponível temporariamente</span>
              </div>
            </div>

            {/* Fleet Content Card */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-50">
                <div>
                  <h2 className="font-bold text-slate-800">Status Operacional dos Veículos</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Visão global de combustíveis, vistorias e status de tráfego.</p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Placa ou modelo..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-black focus:outline-none"
                    />
                  </div>

                  <button
                    onClick={() => setIsVehicleModalOpen(true)}
                    className="bg-black text-white text-xs font-bold px-3 py-1.5 rounded flex items-center gap-1 hover:opacity-90 transition-opacity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>NOVO VEÍCULO</span>
                  </button>
                </div>
              </div>

              {/* Table wrapper */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100/75 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="px-4 py-3">PLACA_VEICULO</th>
                      <th className="px-4 py-3">NUMERO_FROTA</th>
                      <th className="px-4 py-3">MODELO</th>
                      <th className="px-4 py-3">STATUS_DISPONIBILIDADE</th>
                      <th className="px-4 py-3 text-amber-600">PRÓXIMO DESTINO</th>
                      <th className="px-4 py-3">NIVEL_COMBUSTIVEL</th>
                      <th className="px-4 py-3">LAUDO_VISTORIA</th>
                      <th className="px-4 py-3 text-right">AÇÕES</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredVehicles.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">
                          Nenhum veículo encontrado com os filtros inseridos.
                        </td>
                      </tr>
                    ) : (
                      filteredVehicles.map((v) => {
                        const activeTrip = trips.find(t => (t.plate || "").toLowerCase() === (v.plate || "").toLowerCase() && t.status !== "Finalizada");
                        const displayStatus = v.status === "MANUTENÇÃO" ? "MANUTENÇÃO" : (activeTrip ? "EM ROTA" : "DISPONÍVEL");
                        return (
                          <tr key={v.plate} className="hover:bg-slate-50/70 transition-colors">
                            <td className="px-4 py-3.5 font-bold font-mono text-black">{v.plate}</td>
                            <td className="px-4 py-3.5 font-semibold text-slate-500 font-mono text-xs">{v.fleetNumber}</td>
                            <td className="px-4 py-3.5 font-medium text-slate-900">{v.model}</td>
                            <td className="px-4 py-3.5 font-sans">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                displayStatus === "EM ROTA" ? "bg-blue-100 text-blue-800" :
                                displayStatus === "DISPONÍVEL" ? "bg-emerald-100 text-emerald-800" :
                                "bg-amber-100 text-amber-800"
                              }`}>
                                {displayStatus}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              {activeTrip ? (
                                <span className="px-2 py-1 text-xs font-bold text-amber-800 bg-amber-50 rounded border border-amber-200 block w-fit font-sans">
                                  {getNextDestination(activeTrip)}
                                </span>
                              ) : (
                                <span className="text-slate-400 italic text-xs">--</span>
                              )}
                            </td>
                          <td className="px-4 py-3.5 w-44">
                            <div className="flex items-center gap-2">
                              <div className="flex-grow bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full ${v.fuelLevel < 20 ? "bg-red-500" : v.fuelLevel < 50 ? "bg-yellow-500" : "bg-emerald-500"}`}
                                  style={{ width: `${v.fuelLevel}%` }}
                                ></div>
                              </div>
                              <span className="font-mono text-xs font-semibold text-slate-600">{v.fuelLevel}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1 font-bold text-xs">
                              {v.inspection === "OK" ? (
                                <span className="text-emerald-700 flex items-center gap-1">
                                  <CheckCircle className="h-3.5 w-3.5" />
                                  <span>VISTORIA OK</span>
                                </span>
                              ) : (
                                <span className="text-red-600 flex items-center gap-1 animate-pulse">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  <span>LAUDO EXPIROU</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleOpenEditVehicle(v)}
                                className="p-1 text-slate-400 hover:text-emerald-600 rounded hover:bg-emerald-50 transition-colors cursor-pointer"
                                title="Editar veículo"
                              >
                                <Edit className="h-4 w-4" />
                              </button>
                              <button 
                                onClick={() => deleteVehicle(v.plate)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer"
                                title="Remover veículo"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    }))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* -----------------------------------------------------------------------
            TAB 3: DRIVERS (Gestão de Motoristas)
            ----------------------------------------------------------------------- */}
        {activeTab === "drivers" && (
          <div>
            {/* Header Title */}
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-black">Gestão de Motoristas</h1>
                <p className="text-sm text-slate-500 mt-1">Gerenciamento de contatos, status operacional e atribuição de frota ativa.</p>
              </div>

              <div className="flex gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Nome ou CNH..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-black focus:outline-none"
                  />
                </div>

                <button
                  onClick={() => {
                    if (isDriverFormOpen && !editingDriverId) {
                      setIsDriverFormOpen(false);
                    } else {
                      setFormDrvName("");
                      setFormDrvCnh("");
                      setFormDrvPhone("");
                      setFormDrvType("FIXO");
                      setFormDrvStatus("Disponível");
                      setFormDrvPhoto("https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150");
                      setFormDrvVehicle("");
                      setEditingDriverId(null);
                      setIsDriverFormOpen(true);
                    }
                  }}
                  className="bg-black text-white text-xs font-bold px-3 py-1.5 rounded flex items-center gap-1 hover:opacity-90 transition-opacity"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isDriverFormOpen && !editingDriverId ? "FECHAR FORMULÁRIO" : "CONTRATAR MOTORISTA"}</span>
                </button>
              </div>
            </div>

            {/* Inline Driver Form Card */}
            {isDriverFormOpen && (
              <div className="mb-8 bg-slate-50 border border-slate-200 rounded-lg p-5 shadow-sm max-w-xl animate-in fade-in duration-200">
                <h2 className="font-bold text-slate-800 text-sm mb-4 flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-black" />
                  <span>{editingDriverId ? "Editar Cadastro de Motorista" : "Cadastrar Novo Motorista"}</span>
                </h2>
                <form onSubmit={handleAddDriver} className="space-y-4 text-xs text-slate-700">
                  
                  {/* Photo Picker */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-2">
                      ESCOLHA UM AVATAR OPERACIONAL OU FAÇA UPLOAD DE UMA IMAGEM
                    </label>
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                      {PRESET_AVATARS.map((url, index) => (
                        <button
                          type="button"
                          key={index}
                          onClick={() => setFormDrvPhoto(url)}
                          className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition-all relative ${
                            formDrvPhoto === url ? "border-black scale-105 shadow-md" : "border-slate-200 opacity-70 hover:opacity-100"
                          }`}
                        >
                          <Image 
                            src={url} 
                            alt={`Avatar ${index + 1}`} 
                            fill
                            className="object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                      ))}
                      
                      {/* Upload Button */}
                      <label className="w-12 h-12 rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:border-black hover:bg-slate-50 transition-colors relative" title="Fazer upload de imagem">
                        <Upload className="h-4 w-4 text-slate-500" />
                        <span className="text-[7px] text-slate-500 font-bold uppercase mt-0.5">Upload</span>
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="hidden" 
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => {
                                if (typeof reader.result === "string") {
                                  setFormDrvPhoto(reader.result);
                                }
                              };
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div className="mt-2">
                      <input 
                        type="text"
                        placeholder="Ou insira a URL personalizada da imagem do motorista..."
                        value={formDrvPhoto}
                        onChange={(e) => setFormDrvPhoto(e.target.value)}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-[11px] text-black bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Name field */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">NOME COMPLETO *</label>
                    <input 
                      type="text" 
                      placeholder="Ex: Carlos Alberto" 
                      required
                      value={formDrvName}
                      onChange={(e) => setFormDrvName(e.target.value)}
                      className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                    />
                  </div>

                  {/* Phone & Aggregate status */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">CONTATO / WHATSAPP *</label>
                      <input 
                        type="text" 
                        placeholder="Ex: (11) 98877-6655" 
                        required
                        value={formDrvPhone}
                        onChange={(e) => setFormDrvPhone(e.target.value)}
                        className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">VÍNCULO DO PROFISSIONAL</label>
                      <select 
                        value={formDrvType}
                        onChange={(e) => setFormDrvType(e.target.value as any)}
                        className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white cursor-pointer"
                      >
                        <option value="FIXO">FIXO</option>
                        <option value="AGREGADO">AGREGADO</option>
                      </select>
                    </div>
                  </div>

                  {/* Status operational */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">STATUS OPERACIONAL</label>
                    <select 
                      value={formDrvStatus}
                      onChange={(e) => setFormDrvStatus(e.target.value)}
                      className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white cursor-pointer"
                    >
                      <option value="Disponível">Disponível</option>
                      <option value="Em Rota">Em Rota</option>
                      <option value="Em Descanso">Em Descanso</option>
                    </select>
                  </div>

                  {/* Footer actions inside inline form */}
                  <div className="pt-2 flex justify-end gap-2">
                    <button 
                      type="button" 
                      onClick={() => {
                        setIsDriverFormOpen(false);
                        setEditingDriverId(null);
                      }}
                      className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-4 py-2 rounded transition-all"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit" 
                      className="bg-black hover:opacity-90 text-white font-bold px-4 py-2 rounded transition-all"
                    >
                      {editingDriverId ? "Salvar Alterações" : "Efetivar Contratação"}
                    </button>
                  </div>

                </form>
              </div>
            )}

            {/* Drivers Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {filteredDrivers.length === 0 ? (
                <div className="col-span-4 text-center py-10 text-slate-400 text-sm">
                  Nenhum motorista contratado com os termos de busca informados.
                </div>
              ) : (
                filteredDrivers.map((driver) => (
                  <div key={driver.id} className="bg-white border border-slate-200 p-5 rounded-lg flex flex-col justify-between shadow-sm hover:border-black transition-all">
                    <div>
                      {/* Driver photo & Name row */}
                      <div className="flex items-center gap-3.5 mb-4">
                        <div className="w-14 h-14 rounded overflow-hidden relative border border-slate-200 bg-slate-100 flex-shrink-0">
                          <Image
                            src={driver.photo}
                            alt={driver.name}
                            fill
                            className="object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div className="overflow-hidden">
                          <h3 className="font-bold text-sm text-black truncate" title={driver.name}>{driver.name}</h3>
                          
                          {/* Contact information directly displayed */}
                          <p className="text-[11px] text-slate-500 font-medium mt-1 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>{driver.phone || "(11) 99999-9999"}</span>
                          </p>
                        </div>
                      </div>

                      {/* Pill Badge contract regime */}
                      <div className="flex gap-1.5 mb-4">
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded ${
                          driver.type === "FIXO" ? "bg-black text-white" : "bg-slate-100 text-slate-700 border border-slate-200"
                        }`}>
                          {driver.type}
                        </span>
                        
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded flex items-center gap-1 ${
                          driver.status === "Em Rota" ? "bg-blue-50 text-blue-700 border border-blue-200" :
                          driver.status === "Disponível" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                          "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}>
                          <span className={`w-1 h-1 rounded-full ${
                            driver.status === "Em Rota" ? "bg-blue-600" :
                            driver.status === "Disponível" ? "bg-emerald-600" :
                            "bg-amber-500"
                          }`}></span>
                          <span>{driver.status || "Disponível"}</span>
                        </span>
                      </div>


                    </div>

                    {/* Footer Vehicle designation */}
                    <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                      
                      <button
                        onClick={() => {
                          setFormDrvName(driver.name);
                          setFormDrvCnh(driver.cnh);
                          setFormDrvPhone(driver.phone || "");
                          setFormDrvType(driver.type);
                          setFormDrvStatus(driver.status || "Disponível");
                          setFormDrvPhoto(driver.photo || "");
                          setFormDrvVehicle(driver.vehicleModel || "");
                          setEditingDriverId(driver.id);
                          setIsDriverFormOpen(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="text-xs text-slate-600 font-bold hover:underline hover:text-black transition-all flex items-center gap-0.5"
                        title="Editar dados cadastrais"
                      >
                        <span>EDITAR</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleViewDriverRoute(driver)}
                          className="text-xs text-blue-600 font-bold hover:underline hover:text-blue-800 transition-all flex items-center gap-1"
                          title="Visualizar detalhes e trajeto percorrido"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>TRAJETO</span>
                        </button>

                        <button 
                          onClick={() => deleteDriver(driver.id)}
                          className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                          title="Demitir / Remover"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* -----------------------------------------------------------------------
            TAB 4: USERS (Controle de Usuários / Operadores)
            ----------------------------------------------------------------------- */}
        {activeTab === "users" && (
          <div>
            {/* Header Title */}
            <div className="mb-6">
              <h1 className="text-3xl font-bold tracking-tight text-black">Controle de Usuários</h1>
              <p className="text-sm text-slate-500 mt-1">Gerenciamento centralizado de acessos, privilégios de despacho e auditoria interna.</p>
            </div>

            {/* Stats row for Users */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">TOTAL USUÁRIOS</span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-3xl font-bold text-black font-mono">{stats.totalOperators}</span>
                  <span className="text-xs text-emerald-600 font-bold font-mono">+1 este mês</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">SESSÕES ATIVAS</span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-3xl font-bold text-black font-mono">{stats.activeOperators}</span>
                  <span className="text-xs text-slate-400 font-mono">Em tempo real</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">ALERTAS SEGURANÇA</span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-3xl font-bold text-slate-700 font-mono">0</span>
                  <span className="text-xs text-slate-400 font-mono">Últimas 24 horas</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">NÍVEL OPERADOR</span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-3xl font-bold text-black font-mono">82</span>
                  <span className="text-xs text-slate-400 font-mono">Acessos limitados</span>
                </div>
              </div>
            </div>

            {/* Users Content Card Table */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm mb-8">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-50">
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Filtrar operador ou e-mail..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-black w-full focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setIsOperatorModalOpen(true)}
                    className="bg-black text-white text-xs font-bold px-3 py-1.5 rounded flex items-center gap-1 hover:opacity-90 transition-opacity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>NOVO OPERADOR</span>
                  </button>
                </div>
              </div>

              {/* Users Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100/75 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="px-4 py-3">OPERADOR</th>
                      <th className="px-4 py-3">EMAIL_OPERADOR</th>
                      <th className="px-4 py-3">NÍVEL_ACESSO</th>
                      <th className="px-4 py-3">STATUS</th>
                      <th className="px-4 py-3">ÚLTIMO ACESSO</th>
                      <th className="px-4 py-3 text-right">AÇÕES</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredOperators.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                          Nenhum operador encontrado com os termos especificados.
                        </td>
                      </tr>
                    ) : (
                      filteredOperators.map((op) => (
                        <tr key={op.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
                                {op.initials}
                              </div>
                              <span className="font-bold text-slate-950">{op.name}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600">{op.email}</td>
                          <td className="px-4 py-3.5">
                            <span className="bg-slate-100 text-slate-700 text-[10px] font-bold px-2 py-0.5 rounded border border-slate-200 uppercase tracking-wider">
                              {op.accessLevel}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              op.status === "Ativo" ? "text-emerald-700" : "text-slate-500"
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${op.status === "Ativo" ? "bg-emerald-600" : "bg-slate-400"}`}></span>
                              <span>{op.status}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600">{op.lastAccess}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleOpenEditOperator(op)}
                                className="p-1 text-slate-400 hover:text-emerald-600 rounded hover:bg-emerald-50 transition-colors cursor-pointer"
                                title="Editar Usuário / Senha"
                              >
                                <Edit className="h-4 w-4" />
                              </button>
                              {op.id !== "OP-01" && (
                                <button 
                                  onClick={() => deleteOperator(op.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer"
                                  title="Deletar Operador"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Audit Logs Teaser & Contextual Info */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
              
              {/* Audit Log column */}
              <div className="lg:col-span-2 bg-white border border-slate-200 p-6 rounded-lg shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-sm text-black flex items-center gap-2">
                    <History className="h-4 w-4 text-black" />
                    <span>Atividade Recente (Audit)</span>
                  </h3>
                  <button 
                    onClick={() => {
                      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(auditLogs, null, 2));
                      const downloadAnchor = document.createElement('a');
                      downloadAnchor.setAttribute("href", dataStr);
                      downloadAnchor.setAttribute("download", "displan_audit_log.json");
                      document.body.appendChild(downloadAnchor);
                      downloadAnchor.click();
                      downloadAnchor.remove();
                      triggerToast("Relatório de Auditoria baixado com sucesso!");
                    }}
                    className="text-[10px] font-bold text-red-600 uppercase tracking-widest hover:underline"
                  >
                    BAIXAR LOG COMPLETO
                  </button>
                </div>

                <div className="space-y-4">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-3 pb-3 border-b border-slate-100 last:border-none">
                      <div className={`p-1 rounded mt-0.5 ${
                        log.type === "success" ? "bg-emerald-50 text-emerald-700" :
                        log.type === "error" ? "bg-red-50 text-red-600" :
                        "bg-blue-50 text-blue-600"
                      }`}>
                        {log.type === "success" ? <CheckCircle className="h-3.5 w-3.5" /> : 
                         log.type === "error" ? <AlertTriangle className="h-3.5 w-3.5" /> : 
                         <Shield className="h-3.5 w-3.5" />}
                      </div>
                      <div className="flex-grow">
                        <p className="text-xs text-slate-800 font-medium leading-normal">{log.message}</p>
                        <p className="text-[10px] text-slate-400 font-mono mt-1">
                          {log.timestamp} • {log.metadata}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Contextual Security card */}
              <div className="bg-[#131b2e] text-white p-6 rounded-lg flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Shield className="h-5 w-5 text-emerald-400" />
                    <h3 className="font-bold text-sm tracking-tight text-white">Contexto de Segurança</h3>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed opacity-90">
                    Você está visualizando este painel sob o privilégio <strong>Admin</strong>. 
                    Operadores inativos foram omitidos dos relatórios de produtividade, mas permanecem disponíveis para auditoria histórica.
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-slate-800 rounded-lg text-emerald-400">
                      <CheckCircle className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">STATUS CONEXÃO</p>
                      <p className="font-bold text-xs text-white mt-1">Encriptada (AES-256)</p>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* -----------------------------------------------------------------------
            TAB 5: DATABASE (Visualizador de Banco de Dados Relacional)
            ----------------------------------------------------------------------- */}
        {activeTab === "database" && (
          <div className="space-y-6">
            {/* Header Title */}
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-black flex items-center gap-2">
                <Database className="h-8 w-8 text-slate-800" />
                <span>Modelagem e Visualização do Banco de Dados</span>
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Abaixo estão as tabelas relacionais emuladas em tempo real sob o esquema SQL Server/Postgres do sistema <strong>Displan</strong>.
              </p>
            </div>

            {/* SUPABASE PRODUCTION DATABASE CONSOLE */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-xl shadow-lg border border-slate-800 overflow-hidden">
              <div className="p-6 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-950/40 rounded-xl border border-emerald-500/20 text-emerald-400 font-bold">
                    <Database className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
                      Integração Homologada com Banco de Dados Supabase
                      <span className="text-[10px] uppercase font-mono font-bold bg-slate-800 px-2 py-0.5 rounded text-slate-400">Produção</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5 font-sans">
                      Sincronize as tabelas locais com o banco relacional PostgreSQL hospedado na nuvem do Supabase.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 self-start md:self-auto">
                  <span className="text-xs font-medium text-slate-400 font-mono">Status:</span>
                  {supabaseStatus === "testing" && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-950/60 text-amber-300 border border-amber-500/20 font-mono">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                      Testando...
                    </span>
                  )}
                  {supabaseStatus === "connected" && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-500/20 font-mono">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      Conectado
                    </span>
                  )}
                  {supabaseStatus === "error" && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-950/60 text-rose-300 border border-rose-500/20 font-mono">
                      <span className="w-2 h-2 rounded-full bg-rose-400"></span>
                      Falha de Conexão
                    </span>
                  )}
                  {supabaseStatus === "disconnected" && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                      <span className="w-2 h-2 rounded-full bg-slate-500"></span>
                      Não Inicializado
                    </span>
                  )}
                </div>
              </div>

              <div className="p-6 space-y-6">
                {/* Credentials Inputs row */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-end">
                  <div className="xl:col-span-5 space-y-2">
                    <label className="text-[10px] font-bold text-slate-300 uppercase tracking-wider block font-mono">SUPABASE_URL</label>
                    <input
                      type="text"
                      value={supabaseUrlInput}
                      onChange={(e) => {
                        setSupabaseUrlInput(e.target.value);
                        localStorage.setItem("displan_supabase_url", e.target.value);
                      }}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3.5 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500 transition-colors"
                      placeholder="https://sua-url.supabase.co"
                    />
                  </div>
                  <div className="xl:col-span-5 space-y-2">
                    <label className="text-[10px] font-bold text-slate-300 uppercase tracking-wider block font-mono">SUPABASE_ANON_KEY</label>
                    <input
                      type="password"
                      value={supabaseKeyInput}
                      onChange={(e) => {
                        setSupabaseKeyInput(e.target.value);
                        localStorage.setItem("displan_supabase_key", e.target.value);
                      }}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3.5 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500 transition-colors"
                      placeholder="sb_publishable_..."
                    />
                  </div>
                  <div className="xl:col-span-2">
                    <button
                      onClick={() => testSupabaseConnection(false)}
                      disabled={supabaseStatus === "testing"}
                      className="w-full bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs py-2.5 px-4 rounded-lg transition-colors border border-slate-700 cursor-pointer font-sans"
                    >
                      Testar & Salvar
                    </button>
                  </div>
                </div>

                {supabaseErrorMsg && (
                  <div className="p-4 bg-rose-950/30 border border-rose-500/20 rounded-lg flex items-start gap-3 text-xs text-rose-300 font-mono">
                    <span className="text-rose-400 font-bold">⚠️ ERRO:</span>
                    <p className="leading-relaxed">{supabaseErrorMsg}</p>
                  </div>
                )}

                {/* Operations & Real-time Sync Controls */}
                <div className="bg-slate-905 p-5 rounded-xl border border-slate-800/80 grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-white">Sincronização Ativa</h4>
                    <p className="text-xs text-slate-400 font-sans">Controles de leitura e escrita manual ou automatizada.</p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      onClick={syncAllToSupabase}
                      disabled={isSupabaseSyncing || supabaseStatus !== "connected"}
                      className="flex-grow inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs py-2.5 px-4 rounded-lg transition-all cursor-pointer shadow-md font-sans"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Exportar p/ Nuvem</span>
                    </button>

                    <button
                      onClick={() => importFromSupabase(false)}
                      disabled={isSupabaseSyncing || supabaseStatus !== "connected"}
                      className="flex-grow inline-flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-bold text-xs py-2.5 px-4 rounded-lg transition-all cursor-pointer border border-slate-700 font-sans"
                    >
                      <Database className="h-4 w-4" />
                      <span>Importar da Nuvem</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 border-t md:border-t-0 border-slate-800 pt-4 md:pt-0 font-sans">
                    <div className="text-right">
                      <span className="text-xs font-bold text-white block">Auto-Sync</span>
                      <span className="text-[10px] text-slate-400 block mt-0.5">Sincroniza alterações em tempo real</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoSyncEnabled}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setAutoSyncEnabled(val);
                          localStorage.setItem("displan_supabase_autosync", String(val));
                          triggerToast(val ? "Auto-Sync com Supabase habilitado!" : "Auto-Sync desabilitado.");
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>
                </div>

                {/* SQL SETUP ACCORDION */}
                <details className="group border border-slate-800 rounded-lg bg-slate-900/30 overflow-hidden">
                  <summary className="flex items-center justify-between p-4 font-semibold text-xs text-slate-300 uppercase tracking-wider cursor-pointer hover:bg-slate-900/50 transition-colors select-none">
                    <span className="flex items-center gap-2 font-sans font-bold">
                      <FileText className="h-4 w-4 text-emerald-400" />
                      Guia de Instalação e Script SQL DDL
                    </span>
                    <ChevronDown className="h-4 w-4 text-slate-400 group-open:rotate-180 transition-transform" />
                  </summary>
                  <div className="p-5 border-t border-slate-800 space-y-4 text-xs text-slate-300 bg-slate-950/40 font-sans">
                    <div className="space-y-1.5">
                      <p className="font-bold text-white">Instruções para ativar as tabelas no Supabase:</p>
                      <ol className="list-decimal list-inside space-y-1 text-slate-400">
                        <li>Acesse o dashboard do seu projeto no Supabase (<a href="https://supabase.com" target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline">supabase.com</a>).</li>
                        <li>Clique em <strong>SQL Editor</strong> no menu lateral esquerdo.</li>
                        <li>Selecione <strong>New query</strong>.</li>
                        <li>Clique no botão abaixo para copiar o script, cole-o no editor e clique em <strong>Run</strong> no painel do Supabase.</li>
                      </ol>
                    </div>

                    <div className="flex justify-between items-center bg-slate-900 px-4 py-2 rounded-lg border border-slate-800">
                      <span className="text-[10px] font-mono text-slate-400 uppercase">Script SQL de Modelagem</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(SUPABASE_SQL_DDL);
                          triggerToast("Script SQL copiado com sucesso!");
                        }}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] uppercase py-1 px-3 rounded-md transition-colors cursor-pointer"
                      >
                        Copiar Script SQL
                      </button>
                    </div>

                    <pre className="p-4 bg-slate-950 text-slate-300 font-mono text-[10px] rounded-lg border border-slate-900 overflow-x-auto max-h-60 leading-normal">
                      {SUPABASE_SQL_DDL}
                    </pre>
                  </div>
                </details>

              </div>
            </div>


            {/* Schemas Metadata Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* Table dbo.motoristas */}
              <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-slate-400" />
                    <span className="font-mono text-xs font-bold text-slate-200">Table: dbo.motoristas</span>
                  </div>
                  <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono font-bold">
                    {drivers.length} rows
                  </span>
                </div>
                <div className="p-4 bg-slate-50 border-b border-slate-100 font-mono text-[10px] text-slate-600">
                  <p className="font-bold text-slate-700 uppercase mb-2">Dicionário de Dados (DDL):</p>
                  <ul className="space-y-1">
                    <li><span className="text-blue-600 font-bold">id</span> VARCHAR(30) <span className="text-red-500 font-bold">PRIMARY KEY</span></li>
                    <li><span className="text-blue-600">name</span> VARCHAR(100) NOT NULL</li>
                    <li><span className="text-blue-600">type</span> ENUM(&apos;FIXO&apos;, &apos;AGREGADO&apos;)</li>
                    <li><span className="text-blue-600">cnh</span> VARCHAR(20) NOT NULL UNIQUE</li>
                    <li><span className="text-blue-600">phone</span> VARCHAR(25) NOT NULL <span className="text-slate-400">-- Contact info</span></li>
                    <li><span className="text-blue-600">vehicle_model</span> VARCHAR(50) NULL</li>
                    <li><span className="text-blue-600">photo</span> TEXT NULL <span className="text-slate-400">-- Driver Photo URL</span></li>
                    <li><span className="text-blue-600">status</span> VARCHAR(20) DEFAULT &apos;Disponível&apos;</li>
                  </ul>
                </div>
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-500 font-bold text-[10px] font-mono">
                        <th className="px-3 py-2">ID</th>
                        <th className="px-3 py-2">NOME</th>
                        <th className="px-3 py-2">CONTATO</th>
                        <th className="px-3 py-2">CNH</th>
                        <th className="px-3 py-2">STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-700">
                      {drivers.map(drv => (
                        <tr key={drv.id} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 font-bold text-slate-900">{drv.id}</td>
                          <td className="px-3 py-2 truncate max-w-[120px]">{drv.name}</td>
                          <td className="px-3 py-2 text-slate-500">{drv.phone || "--"}</td>
                          <td className="px-3 py-2">{drv.cnh}</td>
                          <td className="px-3 py-2">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              drv.status === "Disponível" ? "bg-emerald-100 text-emerald-800" :
                              drv.status === "Em Rota" ? "bg-blue-100 text-blue-800" :
                              "bg-amber-100 text-amber-800"
                            }`}>{drv.status || "Disponível"}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Table dbo.veiculos */}
              <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-slate-400" />
                    <span className="font-mono text-xs font-bold text-slate-200">Table: dbo.veiculos</span>
                  </div>
                  <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono font-bold">
                    {vehicles.length} rows
                  </span>
                </div>
                <div className="p-4 bg-slate-50 border-b border-slate-100 font-mono text-[10px] text-slate-600">
                  <p className="font-bold text-slate-700 uppercase mb-2">Dicionário de Dados (DDL):</p>
                  <ul className="space-y-1">
                    <li><span className="text-blue-600 font-bold">plate</span> VARCHAR(10) <span className="text-red-500 font-bold">PRIMARY KEY</span></li>
                    <li><span className="text-blue-600">fleet_number</span> VARCHAR(20) NOT NULL UNIQUE</li>
                    <li><span className="text-blue-600">model</span> VARCHAR(100) NOT NULL</li>
                    <li><span className="text-blue-600">status</span> ENUM(&apos;EM ROTA&apos;, &apos;DISPONÍVEL&apos;, &apos;MANUTENÇÃO&apos;)</li>
                    <li><span className="text-blue-600">fuel_level</span> INT CHECK(fuel_level BETWEEN 0 AND 100)</li>
                    <li><span className="text-blue-600">inspection</span> ENUM(&apos;OK&apos;, &apos;PENDENTE&apos;) DEFAULT &apos;OK&apos;</li>
                  </ul>
                </div>
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-500 font-bold text-[10px] font-mono">
                        <th className="px-3 py-2">PLACA (PK)</th>
                        <th className="px-3 py-2">FROTA</th>
                        <th className="px-3 py-2">MODELO</th>
                        <th className="px-3 py-2">COMB. (%)</th>
                        <th className="px-3 py-2">STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-700">
                      {vehicles.map(v => (
                        <tr key={v.plate} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 font-bold text-slate-900">{v.plate}</td>
                          <td className="px-3 py-2">{v.fleetNumber}</td>
                          <td className="px-3 py-2 truncate max-w-[120px]">{v.model}</td>
                          <td className="px-3 py-2">{v.fuelLevel}%</td>
                          <td className="px-3 py-2">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              v.status === "DISPONÍVEL" ? "bg-emerald-100 text-emerald-800" :
                              v.status === "EM ROTA" ? "bg-blue-100 text-blue-800" :
                              "bg-red-100 text-red-800"
                            }`}>{v.status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Table dbo.usuarios_autenticacao */}
              <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="h-4 w-4 text-emerald-400" />
                    <span className="font-mono text-xs font-bold text-slate-200">Table: dbo.usuarios_autenticacao</span>
                  </div>
                  <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono font-bold">
                    {operators.length} rows
                  </span>
                </div>
                <div className="p-4 bg-slate-50 border-b border-slate-100 font-mono text-[10px] text-slate-600">
                  <p className="font-bold text-slate-700 uppercase mb-2">Dicionário de Dados (DDL Autenticação):</p>
                  <ul className="space-y-1">
                    <li><span className="text-blue-600 font-bold">id</span> VARCHAR(30) <span className="text-red-500 font-bold">PRIMARY KEY</span></li>
                    <li><span className="text-blue-600">name</span> VARCHAR(100) NOT NULL</li>
                    <li><span className="text-blue-600">email</span> VARCHAR(100) NOT NULL UNIQUE</li>
                    <li><span className="text-blue-600">password</span> VARCHAR(255) NOT NULL <span className="text-slate-400">-- Hashed/Encrypted Password</span></li>
                    <li><span className="text-blue-600">access_level</span> ENUM(&apos;Admin&apos;, &apos;Operador&apos;)</li>
                    <li><span className="text-blue-600">status</span> ENUM(&apos;Ativo&apos;, &apos;Inativo&apos;) DEFAULT &apos;Ativo&apos;</li>
                  </ul>
                </div>
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-500 font-bold text-[10px] font-mono">
                        <th className="px-3 py-2">ID</th>
                        <th className="px-3 py-2">NOME</th>
                        <th className="px-3 py-2">EMAIL (LOGIN)</th>
                        <th className="px-3 py-2">SENHA</th>
                        <th className="px-3 py-2">NÍVEL</th>
                        <th className="px-3 py-2 text-right">AÇÕES</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-700">
                      {operators.map(op => (
                        <tr key={op.id} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 font-bold text-slate-900">{op.id}</td>
                          <td className="px-3 py-2 truncate max-w-[120px]">{op.name}</td>
                          <td className="px-3 py-2 text-slate-600">{op.email}</td>
                          <td className="px-3 py-2 text-emerald-600 font-bold">••••••••</td>
                          <td className="px-3 py-2">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-800">
                              {op.accessLevel}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              onClick={() => handleOpenEditOperator(op)}
                              className="text-[10px] text-emerald-600 hover:underline font-bold"
                            >
                              Editar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Table dbo.viagens */}
              <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-slate-400" />
                    <span className="font-mono text-xs font-bold text-slate-200">Table: dbo.viagens</span>
                  </div>
                  <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono font-bold">
                    {trips.length} rows
                  </span>
                </div>
                <div className="p-4 bg-slate-50 border-b border-slate-100 font-mono text-[10px] text-slate-600">
                  <p className="font-bold text-slate-700 uppercase mb-2">Dicionário de Dados (DDL):</p>
                  <ul className="space-y-1">
                    <li><span className="text-blue-600 font-bold">id</span> VARCHAR(30) <span className="text-red-500 font-bold">PRIMARY KEY</span></li>
                    <li><span className="text-blue-600">plate</span> VARCHAR(10) <span className="text-amber-500">FK -&gt; dbo.veiculos</span></li>
                    <li><span className="text-blue-600">driver_name</span> VARCHAR(100) NOT NULL</li>
                    <li><span className="text-blue-600">status</span> ENUM(&apos;Aguardando&apos;, &apos;Em Trânsito&apos;, &apos;Finalizada&apos;)</li>
                    <li><span className="text-blue-600">destination_city</span> VARCHAR(100) NOT NULL</li>
                  </ul>
                </div>
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-500 font-bold text-[10px] font-mono">
                        <th className="px-3 py-2">ID</th>
                        <th className="px-3 py-2">PLACA</th>
                        <th className="px-3 py-2">MOTORISTA</th>
                        <th className="px-3 py-2">DESTINO</th>
                        <th className="px-3 py-2">STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-700">
                      {trips.map(t => (
                        <tr key={t.id} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 font-bold text-slate-900">{t.id}</td>
                          <td className="px-3 py-2 font-bold text-slate-700">{t.plate}</td>
                          <td className="px-3 py-2 truncate max-w-[120px]">{t.driverName}</td>
                          <td className="px-3 py-2 text-slate-600">{t.destinationCity}</td>
                          <td className="px-3 py-2">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800">
                              {t.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            {/* DB Query Console simulator */}
            <div className="bg-slate-950 text-slate-200 border border-slate-800 p-5 rounded-lg shadow-lg font-mono text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                <span className="text-yellow-400 font-bold flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  CONSOLE SQL ATIVO • MSSQL/POSTGRES CORE ENGINE
                </span>
                <span className="text-[10px] text-slate-400">Database: displan_local_db</span>
              </div>
              <div className="space-y-2">
                <p className="text-slate-500">-- Consulta de relacionamento padrão executada por Torre de Controle:</p>
                <p className="text-emerald-400">
                  <span className="text-blue-400 font-bold">SELECT</span> m.id, m.name, m.phone, v.plate, v.model, m.status
                </p>
                <p className="text-emerald-400">
                  <span className="text-blue-400 font-bold">FROM</span> dbo.motoristas m
                </p>
                <p className="text-emerald-400">
                  <span className="text-blue-400 font-bold">LEFT JOIN</span> dbo.veiculos v <span className="text-blue-400 font-bold">ON</span> v.model = m.vehicle_model;
                </p>
                
                <p className="text-slate-400 mt-4 border-t border-slate-900 pt-3 text-[10px]">
                  &gt;&gt; Database tables synced automatically with the state managers. Clear browser cache to restart initial schemas.
                </p>
              </div>
            </div>

          </div>
        )}

      </main>

      {/* -----------------------------------------------------------------------
          AI CO-PILOT OVERLAY DRAWER PANEL
          ----------------------------------------------------------------------- */}
      {isAiPanelOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex justify-end animate-fade-in">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between animate-slide-in">
            
            {/* AI Panel Header */}
            <div className="p-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-5 w-5 text-yellow-300" />
                <div>
                  <h3 className="font-bold text-sm">Displan Co-Piloto IA</h3>
                  <p className="text-[10px] text-slate-300 mt-0.5">Gemini 3.5 Flash • Logs Ativos</p>
                </div>
              </div>
              <button 
                onClick={() => setIsAiPanelOpen(false)}
                className="text-slate-400 hover:text-white font-bold text-xs"
              >
                ✕ Fechar
              </button>
            </div>

            {/* AI Messages Body */}
            <div className="flex-grow p-4 overflow-y-auto space-y-4 bg-slate-50/50">
              {aiMessages.map((msg) => (
                <div 
                  key={msg.id} 
                  className={`flex flex-col max-w-[85%] ${
                    msg.sender === "user" ? "ml-auto items-end" : "mr-auto items-start"
                  }`}
                >
                  <div className={`p-3.5 rounded-lg text-xs leading-relaxed shadow-sm ${
                    msg.sender === "user" 
                      ? "bg-black text-white rounded-br-none" 
                      : "bg-white text-slate-800 border border-slate-200 rounded-bl-none"
                  }`}>
                    {/* Preserve line breaks for formatted AI response */}
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>
                  <span className="text-[9px] text-slate-400 mt-1 font-mono">{msg.timestamp}</span>
                </div>
              ))}

              {/* Loader indicator */}
              {isAiLoading && (
                <div className="flex items-center gap-2 text-slate-500 text-xs py-2">
                  <span className="animate-bounce">●</span>
                  <span className="animate-bounce [animation-delay:0.2s]">●</span>
                  <span className="animate-bounce [animation-delay:0.4s]">●</span>
                  <span className="italic">Processando dados com IA...</span>
                </div>
              )}
            </div>

            {/* Quick Prompts Container */}
            <div className="p-2 bg-slate-100 border-t border-slate-200 flex gap-1 overflow-x-auto">
              <button 
                onClick={generateOperationalBriefing}
                className="shrink-0 bg-white hover:bg-slate-50 text-[10px] font-bold text-slate-700 py-1 px-2.5 rounded border border-slate-300"
              >
                📋 Gerar Briefing Completo
              </button>
              <button 
                onClick={() => {
                  setAiInput("Quais motoristas estão com alertas ativos?");
                }}
                className="shrink-0 bg-white hover:bg-slate-50 text-[10px] font-bold text-slate-700 py-1 px-2.5 rounded border border-slate-300"
              >
                🚨 Motoristas com Alerta
              </button>
              <button 
                onClick={() => {
                  setAiInput("Quem tem PGR irregular?");
                }}
                className="shrink-0 bg-white hover:bg-slate-50 text-[10px] font-bold text-slate-700 py-1 px-2.5 rounded border border-slate-300"
              >
                ⚠️ PGR Irregular
              </button>
            </div>

            {/* AI Panel Form input */}
            <form onSubmit={handleAiChatSubmit} className="p-3 border-t border-slate-200 bg-white flex gap-2">
              <input
                type="text"
                placeholder="Pergunte sobre motoristas, veículos ou PGR..."
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                className="flex-grow border border-slate-300 rounded px-3 py-2 text-xs text-black focus:outline-none focus:ring-1 focus:ring-black"
                disabled={isAiLoading}
              />
              <button 
                type="submit" 
                className="bg-black text-white hover:opacity-95 p-2 rounded transition-colors shrink-0 disabled:opacity-50"
                disabled={isAiLoading}
              >
                <Send className="h-4 w-4" />
              </button>
            </form>

          </div>
        </div>
      )}

      {/* -----------------------------------------------------------------------
          MOBILE BOTTOM NAVIGATION BAR
          ----------------------------------------------------------------------- */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 h-16 flex justify-around items-center z-40 shadow-lg">
        <button
          onClick={() => { setActiveTab("monitoring"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("ATIVAS"); }}
          className={`flex flex-col items-center justify-center text-xs font-semibold ${
            activeTab === "monitoring" ? "text-black" : "text-slate-400"
          }`}
        >
          <Activity className="h-5 w-5" />
          <span className="text-[10px] mt-1 font-sans font-bold">Painel</span>
        </button>

        <button
          onClick={() => { setActiveTab("active_trips"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
          className={`flex flex-col items-center justify-center text-xs font-semibold ${
            activeTab === "active_trips" ? "text-black" : "text-slate-400"
          }`}
        >
          <Navigation className="h-5 w-5" />
          <span className="text-[10px] mt-1 font-sans font-bold">Viagens</span>
        </button>

        <button
          onClick={() => { setActiveTab("fleet"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
          className={`flex flex-col items-center justify-center text-xs font-semibold ${
            activeTab === "fleet" ? "text-black" : "text-slate-400"
          }`}
        >
          <Truck className="h-5 w-5" />
          <span className="text-[10px] mt-1 font-sans font-bold">Frota</span>
        </button>

        <button
          onClick={() => { setActiveTab("drivers"); setSearchTerm(""); setSearchInputValue(""); setStatusFilter("TODOS"); }}
          className={`flex flex-col items-center justify-center text-xs font-semibold ${
            activeTab === "drivers" ? "text-black" : "text-slate-400"
          }`}
        >
          <UserCheck className="h-5 w-5" />
          <span className="text-[10px] mt-1 font-sans font-bold">Equipe</span>
        </button>
      </nav>

      {/* -----------------------------------------------------------------------
          CRUD MODALS / OVERLAYS
          ----------------------------------------------------------------------- */}

      {/* -----------------------------------------------------------------------
          CRUD MODALS / OVERLAYS
          ----------------------------------------------------------------------- */}

      {/* MODAL: Relatório de Viagens por Período */}
      {isReportModalOpen && (() => {
        const totalKmRodado = filteredTrips.reduce((acc, t) => {
          const init = Number(t.initialKm) || 0;
          const fin = Number(t.finalKm) || 0;
          if (fin > init) {
            return acc + (fin - init);
          }
          return acc;
        }, 0);

        const activeCount = filteredTrips.filter(t => t.status === "Em Trânsito" || t.status === "Alerta").length;
        const finalizedCount = filteredTrips.filter(t => t.status === "Finalizada").length;
        const stoppedCount = filteredTrips.filter(t => t.status === "Parado" || t.status === "Chegada no Cliente" || t.status === "CHEGADA NO CLIENTE").length;

        return (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden my-8 animate-scale-up border border-slate-200">
              
              {/* Header */}
              <div className="bg-slate-950 text-white px-6 py-5 flex items-center justify-between font-bold border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
                  <div>
                    <span className="text-sm tracking-wide uppercase block">Relatório Consolidado de Viagens</span>
                    <span className="text-[10px] text-slate-400 font-medium font-sans block mt-0.5">
                      {startDateFilter ? `De ${startDateFilter.split("-").reverse().join("/")}` : "Início"} até {endDateFilter ? `${endDateFilter.split("-").reverse().join("/")}` : "Hoje"}
                    </span>
                  </div>
                </div>
                <button 
                  onClick={() => setIsReportModalOpen(false)} 
                  className="text-slate-400 hover:text-white text-lg transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
                
                {/* Print layout brand info */}
                <div className="flex justify-between items-start border-b border-slate-100 pb-5">
                  <div>
                    <h1 className="text-xl font-black text-slate-900 tracking-tight font-sans">Boletim Central Displan</h1>
                    <p className="text-xs text-slate-500 font-sans mt-0.5">Torre de Controle de Diários de Bordo & PGR</p>
                    <p className="text-[10px] text-slate-400 font-mono mt-1 font-semibold">EMISSÃO: {new Date().toLocaleDateString("pt-BR")} às {liveClock}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-slate-800 block uppercase bg-slate-100 px-3 py-1 rounded-md">Relatório Gerencial</span>
                    <span className="text-[10px] text-slate-500 font-mono block mt-1">Registros Filtrados: {filteredTrips.length}</span>
                  </div>
                </div>

                {/* Metrics Summary Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/60">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total de Viagens</p>
                    <p className="text-2xl font-black text-slate-900 font-mono mt-1">{filteredTrips.length}</p>
                  </div>
                  <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                    <p className="text-[10px] font-bold text-blue-500 uppercase tracking-wider">Em Trânsito / Alerta</p>
                    <p className="text-2xl font-black text-blue-900 font-mono mt-1">{activeCount}</p>
                  </div>
                  <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-100">
                    <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">Parado no Cliente</p>
                    <p className="text-2xl font-black text-amber-900 font-mono mt-1">{stoppedCount}</p>
                  </div>
                  <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-100">
                    <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Total KM Rodado</p>
                    <p className="text-2xl font-black text-emerald-900 font-mono mt-1">{totalKmRodado.toLocaleString("pt-BR")} km</p>
                  </div>
                </div>

                {/* Table list */}
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200 font-mono">
                        <th className="px-4 py-3">Manifesto</th>
                        <th className="px-4 py-3">Data</th>
                        <th className="px-4 py-3">Frota / Placa</th>
                        <th className="px-4 py-3">Motorista</th>
                        <th className="px-4 py-3 text-center">KM Inicial</th>
                        <th className="px-4 py-3 text-center">KM Final</th>
                        <th className="px-4 py-3 text-center">Km Rodado</th>
                        <th className="px-4 py-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredTrips.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-slate-400 font-sans italic">
                            Nenhuma viagem localizada para o período selecionado.
                          </td>
                        </tr>
                      ) : (
                        filteredTrips.map((t) => {
                          const kmDiff = Number(t.finalKm) > Number(t.initialKm) ? Number(t.finalKm) - Number(t.initialKm) : 0;
                          return (
                            <tr key={t.id} className="hover:bg-slate-50/50 transition-colors">
                              <td className="px-4 py-3 font-bold text-slate-900 font-mono">{t.id}</td>
                              <td className="px-4 py-3 font-medium text-slate-600 font-mono">{t.date || "--"}</td>
                              <td className="px-4 py-3">
                                <span className="font-bold text-slate-800 font-mono block">{t.plate}</span>
                                {t.fleetNumber && (
                                  <span className="text-[10px] text-slate-400 font-mono block">Frota {t.fleetNumber}</span>
                                )}
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-700">{t.driverName}</td>
                              <td className="px-4 py-3 text-center font-mono font-medium text-slate-600">{t.initialKm.toLocaleString("pt-BR")}</td>
                              <td className="px-4 py-3 text-center font-mono font-medium text-slate-600">
                                {Number(t.finalKm) > 0 ? Number(t.finalKm).toLocaleString("pt-BR") : "--"}
                              </td>
                              <td className="px-4 py-3 text-center font-mono font-bold text-emerald-700 bg-emerald-50/30">
                                {kmDiff > 0 ? `${kmDiff.toLocaleString("pt-BR")} km` : "--"}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider ${
                                  t.status === "Finalizada" ? "bg-blue-100 text-blue-800" :
                                  t.status === "Em Trânsito" ? "bg-emerald-100 text-emerald-800" :
                                  (t.status === "Parado" || t.status === "Chegada no Cliente" || t.status === "CHEGADA NO CLIENTE") ? "bg-amber-100 text-amber-800" :
                                  "bg-red-100 text-red-800"
                                }`}>
                                  {t.status}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Audit and sign-offs for official corporate print */}
                <div className="grid grid-cols-2 gap-8 pt-8 border-t border-slate-100 text-[10px] text-slate-400 font-sans">
                  <div className="text-center border-t border-dashed border-slate-200 pt-3">
                    <p className="font-bold text-slate-600 uppercase">Assinatura do Operador de PGR / Logística</p>
                    <p className="mt-1">Boletim Central Displan</p>
                  </div>
                  <div className="text-center border-t border-dashed border-slate-200 pt-3">
                    <p className="font-bold text-slate-600 uppercase">Visto da Supervisão de Transportes</p>
                    <p className="mt-1">Torre de Controle PGR</p>
                  </div>
                </div>

              </div>

              {/* Footer Actions */}
              <div className="bg-slate-50 px-6 py-4 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(false)}
                  className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs px-4 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  Fechar Painel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.print();
                    triggerToast("Enviado para a fila de impressão do sistema...");
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-4 py-2 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir Relatório</span>
                </button>
              </div>

            </div>
          </div>
        );
      })()}

      {/* MODAL: Nova Viagem */}
      {isTripModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white w-full max-w-lg rounded-xl shadow-2xl overflow-hidden animate-scale-up">
            
            {/* Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between font-bold">
              <span className="text-sm tracking-wide uppercase">Programar Novo Manifesto de Viagem</span>
              <button 
                onClick={() => {
                  setIsTripModalOpen(false);
                  setPrevTripFound(null);
                }} 
                className="text-slate-400 hover:text-white text-lg transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddTrip} className="p-5 space-y-4 text-xs text-slate-700">
              
              {/* Autocomplete Suggestion Banner */}
              {prevTripFound && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between gap-3 animate-in slide-in-from-top duration-200">
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="h-5 w-5 text-emerald-600 animate-pulse flex-shrink-0" />
                    <div>
                      <h4 className="font-bold text-emerald-900 text-[11px] uppercase tracking-wide">
                        Viagem Anterior Encontrada (Banco de Dados)
                      </h4>
                      <p className="text-[10px] text-emerald-700 mt-0.5">
                        De: {prevTripFound.originCity || "São Paulo, SP"} ➔ Para: {prevTripFound.destinationCity} ({prevTripFound.plate})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormTripPlate(prevTripFound.plate);
                      setFormTripOriginCity(prevTripFound.destinationCity || "");
                      setFormTripDestinationCity(prevTripFound.destinationCity || "");
                      setFormTripDestinationName(prevTripFound.destinationName || "");
                      setFormTripAssistant(prevTripFound.assistantName || "Valdeci");
                      if (typeof prevTripFound.finalKm === "number") {
                        setFormTripInitialKm(prevTripFound.finalKm);
                      }
                      triggerToast("Dados da viagem anterior preenchidos automaticamente!");
                      setPrevTripFound(null); // Hide banner once used
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] px-3 py-1.5 rounded transition-all flex-shrink-0 shadow-xs"
                  >
                    Autopreencher dados
                  </button>
                </div>
              )}

              {/* Row 1: Motorista Titular & Auxiliar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="relative">
                  <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                    MOTORISTA TITULAR *
                  </label>
                  <div className="relative">
                    <input 
                      type="text"
                      placeholder="🔍 Digite para buscar motorista..."
                      required
                      value={formTripDriver}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormTripDriver(val);
                        setIsFormDriverDropdownOpen(true);
                        
                        const past = trips.find(t => (t.driverName || "").toLowerCase() === (val || "").toLowerCase());
                        if (past) {
                          setPrevTripFound(past);
                        } else {
                          setPrevTripFound(null);
                        }
                      }}
                      onFocus={() => setIsFormDriverDropdownOpen(true)}
                      className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white focus:border-black focus:outline-none placeholder-slate-400 font-sans"
                    />
                    <button
                      type="button"
                      onClick={() => setIsFormDriverDropdownOpen(!isFormDriverDropdownOpen)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold"
                    >
                      {isFormDriverDropdownOpen ? "▲" : "▼"}
                    </button>
                    
                    {/* Floating Dropdown overlay */}
                    {isFormDriverDropdownOpen && (
                      <>
                        <div 
                          className="fixed inset-0 z-40" 
                          onClick={() => setIsFormDriverDropdownOpen(false)}
                        />
                        <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl z-50 py-1 font-sans text-xs">
                          {(() => {
                            const term = (formTripDriver || "").toLowerCase().trim();
                            const filtered = drivers.filter(d => 
                              !term || (d.name || "").toLowerCase().includes(term)
                            );
                            if (filtered.length === 0) {
                              return <div className="px-3 py-2 text-slate-400 italic">Nenhum motorista encontrado</div>;
                            }
                            return filtered.map(drv => (
                              <button
                                key={drv.id}
                                type="button"
                                onClick={() => {
                                  setFormTripDriver(drv.name);
                                  setIsFormDriverDropdownOpen(false);
                                  const past = trips.find(t => (t.driverName || "").toLowerCase() === (drv.name || "").toLowerCase());
                                  if (past) {
                                    setPrevTripFound(past);
                                  } else {
                                    setPrevTripFound(null);
                                  }
                                }}
                                className="w-full text-left px-3 py-2.5 hover:bg-slate-50 border-b border-slate-50 last:border-0 flex items-center justify-between gap-2"
                              >
                                <span className="font-bold text-slate-900">{drv.name}</span>
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  drv.status === "Disponível" ? "bg-emerald-50 text-emerald-700" :
                                  drv.status === "Em Rota" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"
                                }`}>
                                  {drv.status || "Disponível"}
                                </span>
                              </button>
                            ));
                          })()}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                    AUXILIAR / AJUDANTE
                  </label>
                  <input 
                    type="text" 
                    placeholder="EX: Valdeci" 
                    value={formTripAssistant}
                    onChange={(e) => setFormTripAssistant(e.target.value)}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              {/* Row 2: Veículo Escala & Odômetro */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="relative">
                  <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                    CAMINHÃO ESCALA *
                  </label>
                  <div className="relative">
                    <input 
                      type="text"
                      placeholder="🔍 Placa, frota ou modelo..."
                      required
                      value={formTripPlate}
                      onChange={(e) => {
                        setFormTripPlate(e.target.value);
                        setIsFormVehicleDropdownOpen(true);
                      }}
                      onFocus={() => setIsFormVehicleDropdownOpen(true)}
                      className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white focus:border-black focus:outline-none placeholder-slate-400 font-sans"
                    />
                    <button
                      type="button"
                      onClick={() => setIsFormVehicleDropdownOpen(!isFormVehicleDropdownOpen)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold"
                    >
                      {isFormVehicleDropdownOpen ? "▲" : "▼"}
                    </button>
                    
                    {/* Floating Dropdown overlay */}
                    {isFormVehicleDropdownOpen && (
                      <>
                        <div 
                          className="fixed inset-0 z-40" 
                          onClick={() => setIsFormVehicleDropdownOpen(false)}
                        />
                        <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl z-50 py-1 font-sans text-xs">
                          {(() => {
                            const term = (formTripPlate || "").toLowerCase().trim();
                            const filtered = vehicles.filter(v => 
                              !term || 
                              (v.plate || "").toLowerCase().includes(term) ||
                              (v.fleetNumber && v.fleetNumber.toLowerCase().includes(term)) ||
                              (v.model || "").toLowerCase().includes(term)
                            );
                            if (filtered.length === 0) {
                              return <div className="px-3 py-2 text-slate-400 italic">Nenhum veículo encontrado</div>;
                            }
                            return filtered.map(v => (
                              <button
                                key={v.plate}
                                type="button"
                                onClick={() => {
                                  setFormTripPlate(v.plate);
                                  setIsFormVehicleDropdownOpen(false);
                                  // Auto-fill initial KM if available
                                  const lastTrip = trips.find(t => (t.plate || "").toLowerCase() === (v.plate || "").toLowerCase());
                                  if (lastTrip && typeof lastTrip.finalKm === "number") {
                                    setFormTripInitialKm(lastTrip.finalKm);
                                  } else {
                                    setFormTripInitialKm(115000); // generic default
                                  }
                                }}
                                className="w-full text-left px-3 py-2.5 hover:bg-slate-50 border-b border-slate-50 last:border-0 flex items-center justify-between gap-2"
                              >
                                <div>
                                  <span className="font-bold text-slate-900">{v.plate}</span>
                                  {v.fleetNumber && (
                                    <span className="ml-1.5 text-[9px] uppercase font-mono font-bold bg-slate-100 px-1 py-0.5 rounded text-slate-500">
                                      Frota {v.fleetNumber}
                                    </span>
                                  )}
                                  <p className="text-[10px] text-slate-400 font-normal mt-0.5">{v.model}</p>
                                </div>
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  v.status === "DISPONÍVEL" ? "bg-emerald-50 text-emerald-700" :
                                  v.status === "EM ROTA" ? "bg-blue-50 text-blue-700 animate-pulse" : "bg-red-50 text-red-700"
                                }`}>
                                  {v.status || "DISPONÍVEL"}
                                </span>
                              </button>
                            ));
                          })()}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                    ODÔMETRO INICIAL (KM)
                  </label>
                  <input 
                    type="number" 
                    placeholder="Ex: 100000" 
                    required
                    value={formTripInitialKm || ""}
                    onChange={(e) => setFormTripInitialKm(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded px-3 py-2 font-mono text-black bg-white focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              {/* Row 4: Destino Nome & Horário Atual */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                    DESTINO *
                  </label>
                  <input 
                    type="text" 
                    placeholder="EX: CD Displan Galpão B" 
                    required
                    value={formTripDestinationName}
                    onChange={(e) => setFormTripDestinationName(e.target.value)}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white focus:border-black focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                    HORÁRIO ATUAL (AUTOMÁTICO)
                  </label>
                  <div className="relative">
                    <input 
                      type="text" 
                      readOnly
                      disabled
                      value={formTripTime || liveClock}
                      className="w-full border border-slate-200 rounded px-3 py-2 font-mono text-slate-500 bg-slate-50 cursor-not-allowed focus:outline-none"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 5: Observações */}
              <div>
                <label className="block font-bold text-slate-700 mb-1 uppercase tracking-wider">
                  OBSERVAÇÕES GERAIS DA VIAGEM
                </label>
                <textarea 
                  rows={2}
                  placeholder="Instruções de entrega, observações sobre a carga, número de lacres, etc." 
                  value={formTripObservations}
                  onChange={(e) => setFormTripObservations(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white focus:border-black focus:outline-none resize-none"
                />
              </div>

              {/* Footer buttons */}
              <div className="pt-2 flex justify-end gap-2.5">
                <button 
                  type="button" 
                  onClick={() => {
                    setIsTripModalOpen(false);
                    setPrevTripFound(null);
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-2 rounded-lg transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-black hover:opacity-95 text-white font-bold px-4 py-2 rounded-lg transition-all shadow-md"
                >
                  Iniciar Viagem
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL: Novo Veículo */}
      {isVehicleModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-lg shadow-xl overflow-hidden">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between font-bold">
              <span>Cadastrar Novo Veículo</span>
              <button onClick={() => setIsVehicleModalOpen(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleAddVehicle} className="p-5 space-y-4 text-xs">
              
              <div>
                <label className="block font-bold text-slate-700 mb-1">Placa *</label>
                <input 
                  type="text" 
                  placeholder="Ex: BRA2E19" 
                  required
                  value={formVehPlate}
                  onChange={(e) => setFormVehPlate(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black uppercase bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Número da Frota (Opcional)</label>
                <input 
                  type="text" 
                  placeholder="Ex: #F-9021" 
                  value={formVehNumber}
                  onChange={(e) => setFormVehNumber(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Modelo do Veículo *</label>
                <input 
                  type="text" 
                  placeholder="Ex: Volvo FH 540 6x4" 
                  required
                  value={formVehModel}
                  onChange={(e) => setFormVehModel(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Disponibilidade</label>
                  <select 
                    value={formVehStatus}
                    onChange={(e) => setFormVehStatus(e.target.value as any)}
                    className="w-full border border-slate-300 rounded px-2 py-2 text-black bg-white cursor-pointer"
                  >
                    <option value="DISPONÍVEL">DISPONÍVEL</option>
                    <option value="EM ROTA">EM ROTA</option>
                    <option value="MANUTENÇÃO">MANUTENÇÃO</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nível de Combustível (%)</label>
                  <input 
                    type="number" 
                    max="100" 
                    min="0"
                    placeholder="Ex: 85" 
                    value={formVehFuel}
                    onChange={(e) => setFormVehFuel(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Laudo de Vistoria</label>
                <select 
                  value={formVehInspection}
                  onChange={(e) => setFormVehInspection(e.target.value as any)}
                  className="w-full border border-slate-300 rounded px-2 py-2 text-black bg-white cursor-pointer"
                >
                  <option value="OK">OK / REGULAR</option>
                  <option value="PENDENTE">VENCIDO / PENDENTE</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button 
                  type="button" 
                  onClick={() => setIsVehicleModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-2 rounded"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-black hover:opacity-90 text-white font-bold px-4 py-2 rounded"
                >
                  Cadastrar
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL: Novo Operador */}
      {isOperatorModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-lg shadow-xl overflow-hidden">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between font-bold">
              <span>Cadastrar Novo Operador</span>
              <button onClick={() => setIsOperatorModalOpen(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleAddOperator} className="p-5 space-y-4 text-xs">
              
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                <input 
                  type="text" 
                  placeholder="Ex: Ricardo Carvalho" 
                  required
                  value={formOpName}
                  onChange={(e) => setFormOpName(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">E-mail Operador *</label>
                <input 
                  type="email" 
                  placeholder="Ex: ricardo.c@displan.com" 
                  required
                  value={formOpEmail}
                  onChange={(e) => setFormOpEmail(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Senha Inicial de Acesso *</label>
                <input 
                  type="text" 
                  placeholder="Ex: 123456 ou MinhaSenha123" 
                  required
                  value={formOpPassword}
                  onChange={(e) => setFormOpPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white font-mono"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Esta senha será exigida no momento do login.</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nível de Acesso</label>
                  <select 
                    value={formOpLevel}
                    onChange={(e) => setFormOpLevel(e.target.value as any)}
                    className="w-full border border-slate-300 rounded px-2 py-2 text-black bg-white cursor-pointer"
                  >
                    <option value="Operador">Operador (Acesso Limitado)</option>
                    <option value="Admin">Admin (Acesso Total)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status de Login</label>
                  <select 
                    value={formOpStatus}
                    onChange={(e) => setFormOpStatus(e.target.value as any)}
                    className="w-full border border-slate-300 rounded px-2 py-2 text-black bg-white cursor-pointer"
                  >
                    <option value="Ativo">Ativo</option>
                    <option value="Inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button 
                  type="button" 
                  onClick={() => setIsOperatorModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-2 rounded"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-black hover:opacity-90 text-white font-bold px-4 py-2 rounded"
                >
                  Cadastrar
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL: Adicionar Motorista */}
      {isDriverModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-lg shadow-xl overflow-hidden">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between font-bold">
              <span>Cadastrar Novo Motorista</span>
              <button onClick={() => setIsDriverModalOpen(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleAddDriver} className="p-5 space-y-4 text-xs">
              
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                <input 
                  type="text" 
                  placeholder="Ex: Ricardo Oliveira" 
                  required
                  value={formDrvName}
                  onChange={(e) => setFormDrvName(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vínculo de Trabalho</label>
                  <select 
                    value={formDrvType}
                    onChange={(e) => setFormDrvType(e.target.value as any)}
                    className="w-full border border-slate-300 rounded px-2 py-2 text-black bg-white cursor-pointer"
                  >
                    <option value="FIXO">FIXO (CST)</option>
                    <option value="AGREGADO">AGREGADO</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Avaliação Inicial (★)</label>
                  <input 
                    type="number" 
                    step="0.1" 
                    max="5.0" 
                    min="1.0"
                    placeholder="Ex: 5.0" 
                    value={formDrvRating}
                    onChange={(e) => setFormDrvRating(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Número CNH *</label>
                  <input 
                    type="text" 
                    placeholder="Ex: 49201938501" 
                    required
                    value={formDrvCnh}
                    onChange={(e) => setFormDrvCnh(e.target.value)}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Laudo de PGR</label>
                  <select 
                    value={formDrvPgr}
                    onChange={(e) => setFormDrvPgr(e.target.value as any)}
                    className="w-full border border-slate-300 rounded px-2 py-2 text-black bg-white cursor-pointer"
                  >
                    <option value="ATIVO">ATIVO</option>
                    <option value="INATIVO">INATIVO</option>
                    <option value="PENDENTE">PENDENTE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Veículo Atribuído (Modelo)</label>
                <input 
                  type="text" 
                  placeholder="Ex: Scania R450 ou Volvo FH 540" 
                  value={formDrvVehicle}
                  onChange={(e) => setFormDrvVehicle(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button 
                  type="button" 
                  onClick={() => setIsDriverModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-2 rounded"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-black hover:opacity-90 text-white font-bold px-4 py-2 rounded"
                >
                  Cadastrar
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL: Detalhes do Motorista e Trajeto Percorrido */}
      {selectedDriverForRoute && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl overflow-hidden flex flex-col md:flex-row max-h-[90vh] border border-slate-200">
            
            {/* Left Column: Driver Information Profile */}
            <div className="w-full md:w-80 bg-slate-900 text-white p-6 flex flex-col justify-between shrink-0 border-r border-slate-800">
              <div>
                {/* Header Profile Title */}
                <div className="flex items-center justify-between mb-6">
                  <span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">Perfil do Motorista</span>
                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded ${
                    selectedDriverForRoute.type === "FIXO" ? "bg-white text-black" : "bg-slate-800 text-slate-300"
                  }`}>
                    {selectedDriverForRoute.type}
                  </span>
                </div>

                {/* Driver Photo & Name */}
                <div className="flex flex-col items-center text-center mb-6">
                  <div className="w-20 h-20 rounded-full overflow-hidden relative border-2 border-white mb-3 shadow-md bg-slate-800">
                    <Image
                      src={selectedDriverForRoute.photo}
                      alt={selectedDriverForRoute.name}
                      fill
                      className="object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <h3 className="font-bold text-lg leading-tight">{selectedDriverForRoute.name}</h3>
                  <div className="flex items-center justify-center gap-1 mt-1 text-yellow-400 text-xs">
                    {"★".repeat(Math.floor(selectedDriverForRoute.rating ?? 5.0))}
                    {(selectedDriverForRoute.rating ?? 5.0) % 1 !== 0 && "½"}
                    <span className="text-white font-semibold font-mono ml-1">({(selectedDriverForRoute.rating ?? 5.0).toFixed(1)})</span>
                  </div>
                </div>

                {/* Info Fields */}
                <div className="space-y-4 text-xs border-t border-slate-800 pt-4">
                  <div>
                    <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">CNH Registro</span>
                    <span className="font-mono text-slate-200 font-bold">{selectedDriverForRoute.cnh}</span>
                  </div>

                  <div>
                    <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Certificação PGR</span>
                    <span className={`inline-flex items-center gap-1 font-bold text-[10px] mt-0.5 ${
                      selectedDriverForRoute.pgrStatus === "ATIVO" ? "text-emerald-400" :
                      selectedDriverForRoute.pgrStatus === "INATIVO" ? "text-red-400" :
                      "text-amber-400"
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        selectedDriverForRoute.pgrStatus === "ATIVO" ? "bg-emerald-400" :
                        selectedDriverForRoute.pgrStatus === "INATIVO" ? "bg-red-400" :
                        "bg-amber-400"
                      }`}></span>
                      {selectedDriverForRoute.pgrStatus}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Caminhão Atribuído</span>
                    <div className="flex items-center gap-1 text-slate-200 mt-0.5 font-semibold">
                      <Truck className="h-3.5 w-3.5 shrink-0" />
                      <span>{selectedDriverForRoute.vehicleModel}</span>
                    </div>
                  </div>

                  <div className="border-t border-slate-800 pt-4">
                    <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1.5">Viagem Associada</span>
                    {selectedDriverTrip ? (
                      <div className="bg-slate-800/60 p-3 rounded-lg border border-slate-800 space-y-2">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-slate-400">ID_VIAGEM:</span>
                          <span className="font-bold text-white">{selectedDriverTrip.id}</span>
                        </div>
                        <div className="flex justify-between text-[10px]">
                          <span className="text-slate-400">PLACA:</span>
                          <span className="font-bold text-white font-mono">{selectedDriverTrip.plate}</span>
                        </div>
                        <div className="flex justify-between items-center text-[10px] bg-amber-950/40 p-1.5 rounded border border-amber-900/30">
                          <span className="text-amber-400 font-extrabold uppercase">PRÓXIMO DESTINO:</span>
                          <span className="font-extrabold text-amber-300 font-sans">{getNextDestination(selectedDriverTrip)}</span>
                        </div>
                        <div className="flex justify-between text-[10px]">
                          <span className="text-slate-400">STATUS:</span>
                          <span className={`font-bold px-1.5 py-0.5 rounded text-[9px] uppercase ${
                            selectedDriverTrip.status === "Alerta" ? "bg-red-900/50 text-red-300" :
                            selectedDriverTrip.status === "Em Trânsito" ? "bg-emerald-900/50 text-emerald-300" :
                            "bg-amber-900/50 text-amber-300"
                          }`}>{selectedDriverTrip.status}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500 italic text-[11px] leading-relaxed">Nenhuma viagem ativa despachada para este motorista no momento.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Support footer */}
              <div className="text-[10px] text-slate-500 border-t border-slate-800 pt-4 mt-6">
                Central de Rastreamento Displan: <br/>
                <span className="underline font-mono">0800 555 9011</span>
              </div>
            </div>

            {/* Right Column: Route Details and Dynamic Map Rendering */}
            <div className="flex-grow p-6 flex flex-col justify-between overflow-y-auto">
              <div>
                
                {/* Modal Title Header */}
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-5">
                  <div>
                    <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                      <Navigation className="h-5 w-5 text-black" />
                      <span>Trajeto Percorrido até o Momento</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {selectedDriverTrip 
                        ? "Monitoramento em tempo real do trajeto ativo e das etapas programadas"
                        : "Histórico do último trajeto concluído com sucesso por este motorista"
                      }
                    </p>
                  </div>
                  <button 
                    onClick={() => {
                      setSelectedDriverForRoute(null);
                      setSelectedDriverTrip(null);
                    }} 
                    className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-800 text-sm font-bold transition-colors"
                  >
                    ✕
                  </button>
                </div>

                {/* 1. VECTOR TRACK MAP */}
                {(() => {
                  const fallbackTrip: Trip = {
                    id: "#V-PREV",
                    plate: selectedDriverForRoute.vehicleModel || "CST-0000",
                    driverName: selectedDriverForRoute.name,
                    status: "Finalizada",
                    macro: "Curitiba - PR",
                    departureTime: "06:00",
                    initialKm: 124500,
                    finalKm: 124900,
                    efficiency: 100,
                    signalization: "Completo",
                  };
                  const activeTrip = selectedDriverTrip || fallbackTrip;
                  const cps = getRouteCheckpoints(activeTrip);
                  const n = cps.length;

                  const getX = (idx: number) => {
                    if (n <= 1) return 250;
                    return 30 + (idx / (n - 1)) * 440;
                  };

                  let lastCompletedIdx = 0;
                  cps.forEach((cp, idx) => {
                    if (cp.status === "completed") {
                      lastCompletedIdx = idx;
                    }
                  });
                  const highlightedEndX = getX(lastCompletedIdx);

                  return (
                    <>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6 relative overflow-hidden shadow-inner">
                        <div className="absolute top-2 left-2 bg-slate-900/80 text-white font-bold text-[9px] px-2 py-0.5 rounded tracking-widest uppercase flex items-center gap-1 shadow z-10">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                          <span>SINAL TELEMETRIA: OK</span>
                        </div>

                        {/* Route Visual Drawing with SVG */}
                        <div className="w-full h-24 flex items-center justify-center relative mt-2">
                          <svg className="w-full h-12" viewBox="0 0 500 100" preserveAspectRatio="none">
                            {/* Base route line */}
                            <line x1="30" y1="50" x2="470" y2="50" stroke="#e2e8f0" strokeWidth="8" strokeLinecap="round" />
                            {/* Completed/In-route route line */}
                            <line x1="30" y1="50" x2={highlightedEndX} y2="50" stroke="#22c55e" strokeWidth="8" strokeLinecap="round" />
                            
                            {/* Checkpoint Dots */}
                            {cps.map((cp, idx) => {
                              const x = getX(idx);
                              const isCurrent = cp.status === "current";
                              const isCompleted = cp.status === "completed";
                              return (
                                <circle 
                                  key={idx}
                                  cx={x} 
                                  cy="50" 
                                  r={isCurrent ? 8 : 6} 
                                  fill={isCompleted ? "#22c55e" : isCurrent ? "#eab308" : "#94a3b8"} 
                                  stroke="#ffffff" 
                                  strokeWidth="2"
                                  className={isCurrent ? "animate-pulse" : ""}
                                />
                              );
                            })}
                          </svg>

                          {/* Checkpoint Labels floating overlay */}
                          <div className="absolute inset-0 pointer-events-none">
                            {cps.map((cp, idx) => {
                              const x = getX(idx);
                              const pct = (x / 500) * 100;
                              const isEven = idx % 2 === 0;
                              // Clean display name - grab first 2 words if long
                              const words = cp.name.split(" ");
                              const displayName = words.length > 2 ? `${words[0]} ${words[1]}` : cp.name;
                              
                              return (
                                <div 
                                  key={idx}
                                  className="absolute flex flex-col items-center text-center"
                                  style={{ 
                                    left: `${pct}%`, 
                                    transform: "translateX(-50%)",
                                    top: isEven ? "64px" : "2px"
                                  }}
                                >
                                  <span className={`font-extrabold text-[8px] whitespace-nowrap leading-none ${
                                    cp.status === "completed" ? "text-slate-800" :
                                    cp.status === "current" ? "text-amber-600 animate-pulse font-black" : "text-slate-400"
                                  }`}>
                                    {displayName}
                                  </span>
                                  <span className="font-mono text-[7px] text-slate-400 mt-0.5 leading-none">
                                    {cp.status === "completed" ? "OK" : cp.status === "current" ? "Atual" : "Pendente"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {/* Small Moving Truck Vector on Route */}
                          <div 
                            className="absolute top-1/2 -translate-y-1/2 flex flex-col items-center justify-center text-emerald-600 transition-all duration-1000 ease-in-out"
                            style={{ 
                              left: `${(highlightedEndX / 500) * 100}%`,
                              transform: "translate(-50%, -50%)"
                            }}
                          >
                            <div className="bg-slate-900 border border-emerald-400 p-1 rounded-full shadow-lg relative -top-3.5">
                              <Truck className="h-3.5 w-3.5 text-emerald-400 animate-bounce" />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 2. CHRONOLOGICAL CHECKPOINTS LIST */}
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Linha do Tempo / Checkpoints da Rota</h4>
                      <div className="relative border-l-2 border-slate-200 ml-3.5 pl-6 space-y-5 py-1">
                        {cps.map((checkpoint, index) => (
                          <div key={index} className="relative group">
                            
                            {/* Bullets icons representation */}
                            <span className={`absolute -left-[32px] top-0.5 w-4 h-4 rounded-full border-2 bg-white flex items-center justify-center transition-all ${
                              checkpoint.status === "completed" ? "border-emerald-500 text-emerald-500" :
                              checkpoint.status === "current" ? "border-amber-500 text-amber-500 ring-4 ring-amber-100 scale-110" :
                              "border-slate-300 text-slate-300"
                            }`}>
                              {checkpoint.status === "completed" && <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                              {checkpoint.status === "current" && (
                                <div className="relative flex items-center justify-center w-2 h-2">
                                  <div className="absolute w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                                  <div className="relative w-2 h-2 rounded-full bg-amber-500" />
                                </div>
                              )}
                              {checkpoint.status === "pending" && <div className="w-1.5 h-1.5 rounded-full bg-slate-300" />}
                            </span>

                            {/* Content details */}
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1">
                              <div>
                                <p className={`text-xs font-bold leading-tight ${
                                  checkpoint.status === "completed" ? "text-slate-800" :
                                  checkpoint.status === "current" ? "text-amber-800 font-extrabold" :
                                  "text-slate-400"
                                }`}>
                                  {checkpoint.name}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{checkpoint.description}</p>
                              </div>
                              <div className="text-right shrink-0 mt-0.5">
                                <span className="font-mono text-xs font-bold text-slate-700 flex items-center justify-end gap-1">
                                  <Clock className="h-3 w-3 text-slate-400" />
                                  {checkpoint.timestamp}
                                </span>
                                <span className="font-mono text-[9px] text-slate-400 block mt-0.5">KM {checkpoint.km.toLocaleString("pt-BR")}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}

                {/* 3. DELIVERY STOPS (Paradas do Manifesto) */}
                {selectedDriverTrip && (
                  <div className="mt-8 border-t border-slate-100 pt-6">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Paradas de Entrega do Manifesto</h4>
                    <div className="space-y-3">
                      {getTripDeliveryStops(selectedDriverTrip).map((stop, sIdx) => {
                        const hasArrival = stop.chegada && stop.chegada !== "--:--" && stop.chegada !== "PENDENTE";
                        const isFinalized = stop.status === "ROTA FINALIZADA" || stop.status === "CONCLUIDO" || stop.status === "FINALIZADA";

                        return (
                          <div key={sIdx} className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-sm text-slate-800">{stop.destino}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                  isFinalized ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                                }`}>
                                  {isFinalized ? "Finalizada" : stop.status}
                                </span>
                              </div>
                              <div className="flex items-center gap-4 text-xs text-slate-500 mt-1.5 font-semibold">
                                <span>Início: <strong className="font-mono text-slate-700">{stop.inicio}</strong></span>
                                <span>Chegada: <strong className="font-mono text-slate-700">{stop.chegada}</strong></span>
                              </div>
                              {stop.observacao && (
                                <p className="text-[11px] text-slate-400 mt-1 italic">Obs: {stop.observacao}</p>
                              )}
                            </div>

                            <div className="shrink-0 flex items-center gap-2">
                              {/* If start time is PENDENTE, show "Iniciar Trajeto" */}
                              {(!stop.inicio || stop.inicio === "PENDENTE") && !isFinalized && (
                                <button
                                  onClick={() => {
                                    const nowStr = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                                    handleUpdateTripStop(selectedDriverTrip.id, sIdx, "inicio", nowStr);
                                    handleUpdateTripStop(selectedDriverTrip.id, sIdx, "status", "EM ANDAMENTO");
                                    addAuditLog("info", `Partida registrada às ${nowStr} na parada ${stop.destino}`, `Manifesto: ${selectedDriverTrip.id}`);
                                    triggerToast(`▶️ Partida registrada às ${nowStr}`);
                                  }}
                                  className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs px-3 py-1.5 rounded-lg transition-all shadow-md cursor-pointer flex items-center gap-1"
                                >
                                  <Play className="h-3 w-3" />
                                  <span>Iniciar Trajeto</span>
                                </button>
                              )}

                              {/* If start time is set but arrival is not, show "Registrar Chegada" */}
                              {stop.inicio && stop.inicio !== "PENDENTE" && !hasArrival && !isFinalized && (
                                <button
                                  onClick={() => {
                                    const nowStr = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                                    handleUpdateTripStop(selectedDriverTrip.id, sIdx, "chegada", nowStr);
                                    handleUpdateTripStop(selectedDriverTrip.id, sIdx, "status", "CHEGADA NO CLIENTE");
                                    addAuditLog("success", `Chegada registrada às ${nowStr} na parada ${stop.destino}`, `Manifesto: ${selectedDriverTrip.id}`);
                                    triggerToast(`📍 Chegada registrada às ${nowStr}`);
                                  }}
                                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-3 py-1.5 rounded-lg transition-all shadow-md cursor-pointer flex items-center gap-1"
                                >
                                  <MapPin className="h-3 w-3" />
                                  <span>Registrar Chegada</span>
                                </button>
                              )}

                              {/* If arrival time is present and stop is not finalized, show "Finalizar" control */}
                              {hasArrival && !isFinalized && (
                                <button
                                  onClick={() => {
                                    handleUpdateTripStop(selectedDriverTrip.id, sIdx, "status", "ROTA FINALIZADA");
                                    addAuditLog("success", `Entrega finalizada na parada ${stop.destino}`, `Manifesto: ${selectedDriverTrip.id}`);
                                    triggerToast(`✅ Parada em ${stop.destino} finalizada com sucesso!`);
                                  }}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-1.5 rounded-lg transition-all shadow-md cursor-pointer flex items-center gap-1"
                                >
                                  <CheckCircle className="h-3 w-3" />
                                  <span>Finalizar Parada</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              </div>

              {/* Action buttons footer inside the details panel */}
              <div className="pt-6 border-t border-slate-100 flex flex-col xl:flex-row justify-between items-center gap-3 bg-slate-50 -mx-6 -mb-6 p-6 mt-8">
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <Activity className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />
                  <span>Sincronizado automaticamente com telemetria via satélite</span>
                </div>

                <div className="flex flex-wrap gap-2 w-full xl:w-auto justify-end">
                  {selectedDriverTrip && (
                    <>
                      <button
                        onClick={() => downloadTripPDF(selectedDriverTrip)}
                        className="flex-grow sm:flex-grow-0 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs px-3 py-2 rounded flex items-center justify-center gap-1.5 transition-all shadow-xs"
                      >
                        <FileText className="h-3.5 w-3.5 text-slate-500" />
                        <span>Exportar PDF</span>
                      </button>
                      <button
                        onClick={() => {
                          try {
                            window.print();
                          } catch (e) {
                            console.error(e);
                          }
                        }}
                        className="flex-grow sm:flex-grow-0 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs px-3 py-2 rounded flex items-center justify-center gap-1.5 transition-all shadow-xs"
                      >
                        <Printer className="h-3.5 w-3.5 text-slate-500" />
                        <span>Imprimir</span>
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => {
                      triggerToast(`Sinal de satélite atualizado! Trajeto para ${selectedDriverForRoute.name} está regular.`);
                      if (selectedDriverTrip) {
                        const updatedTrips = trips.map(t => {
                          if (t.id === selectedDriverTrip.id) {
                            const stopsList = getTripDeliveryStops(t);
                            const updatedStops = stopsList.map(stop => {
                              if (stop.chegada === "--:--" || stop.chegada === "PENDENTE" || !stop.chegada) {
                                return {
                                  ...stop,
                                  chegada: liveClock || new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
                                };
                              }
                              return stop;
                            });
                            const updatedTripObj = { ...t, stops: updatedStops };
                            setSelectedDriverTrip(updatedTripObj);
                            return updatedTripObj;
                          }
                          return t;
                        });
                        setTrips(updatedTrips);
                        saveState("displan_trips", updatedTrips);
                      }
                    }}
                    className="flex-grow sm:flex-grow-0 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold px-3.5 py-2 rounded transition-colors"
                  >
                    ATUALIZAR SINAL
                  </button>
                  <button
                    onClick={() => {
                      setSelectedDriverForRoute(null);
                      setSelectedDriverTrip(null);
                    }}
                    className="flex-grow sm:flex-grow-0 bg-black hover:opacity-90 text-white text-xs font-bold px-4 py-2 rounded transition-opacity"
                  >
                    FECHAR DETALHES
                  </button>
                </div>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* MODAL: Alterar Minha Senha */}
      {isChangePasswordModalOpen && currentUser && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl overflow-hidden animate-fade-in border border-slate-200">
            <div className="bg-slate-950 text-white p-4 flex items-center justify-between font-bold">
              <div className="flex items-center gap-2">
                <Key className="h-4 w-4 text-emerald-400" />
                <span className="text-sm">Alterar Minha Senha de Acesso</span>
              </div>
              <button 
                onClick={() => setIsChangePasswordModalOpen(false)} 
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
                <span className="font-bold text-slate-800 block mb-0.5">Usuário Ativo: {currentUser.name}</span>
                <span className="font-mono text-slate-500">{currentUser.email}</span>
              </div>

              {changePasswordError && (
                <div className="p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2 text-red-800 text-xs">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{changePasswordError}</span>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Senha Atual *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                    <Lock className="h-4 w-4" />
                  </span>
                  <input 
                    type={showChangePassword ? "text" : "password"}
                    required
                    placeholder="Sua senha atual"
                    value={oldPasswordInput}
                    onChange={(e) => setOldPasswordInput(e.target.value)}
                    className="w-full pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg text-black focus:outline-none focus:border-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowChangePassword(!showChangePassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showChangePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Nova Senha *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                    <Lock className="h-4 w-4 text-emerald-600" />
                  </span>
                  <input 
                    type={showChangePassword ? "text" : "password"}
                    required
                    placeholder="Mínimo 4 caracteres"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    className="w-full pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg text-black focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Confirmar Nova Senha *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                    <Lock className="h-4 w-4 text-emerald-600" />
                  </span>
                  <input 
                    type={showChangePassword ? "text" : "password"}
                    required
                    placeholder="Repita a nova senha"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="w-full pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg text-black focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button 
                  type="button" 
                  onClick={() => setIsChangePasswordModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-slate-950 hover:bg-slate-900 text-white font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition-colors shadow-md"
                >
                  Salvar Nova Senha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Editar Veículo */}
      {isEditVehicleModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl overflow-hidden animate-fade-in border border-slate-200">
            <div className="bg-slate-950 text-white p-4 flex items-center justify-between font-bold">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-emerald-400" />
                <span className="text-sm">Editar Veículo — {editingVehiclePlate}</span>
              </div>
              <button 
                onClick={() => setIsEditVehicleModalOpen(false)} 
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditVehicleSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Placa (Identificador Único)</label>
                <input 
                  type="text" 
                  disabled
                  value={editingVehiclePlate}
                  className="w-full border border-slate-200 rounded px-3 py-2 bg-slate-100 font-mono font-bold text-slate-600 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Número da Frota *</label>
                <input 
                  type="text" 
                  required
                  value={editVehNumber}
                  onChange={(e) => setEditVehNumber(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Modelo do Veículo *</label>
                <input 
                  type="text" 
                  required
                  value={editVehModel}
                  onChange={(e) => setEditVehModel(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status Operacional</label>
                  <select 
                    value={editVehStatus}
                    onChange={(e: any) => setEditVehStatus(e.target.value)}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                  >
                    <option value="DISPONÍVEL">DISPONÍVEL</option>
                    <option value="EM ROTA">EM ROTA</option>
                    <option value="MANUTENÇÃO">MANUTENÇÃO</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Combustível (%)</label>
                  <input 
                    type="number" 
                    min="0" 
                    max="100"
                    value={editVehFuel}
                    onChange={(e) => setEditVehFuel(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Laudo de Vistoria</label>
                <select 
                  value={editVehInspection}
                  onChange={(e: any) => setEditVehInspection(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                >
                  <option value="OK">VISTORIA OK</option>
                  <option value="PENDENTE">LAUDO EXPIRED / PENDENTE</option>
                </select>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button 
                  type="button" 
                  onClick={() => setIsEditVehicleModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-slate-950 hover:bg-slate-900 text-white font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition-colors shadow-md"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Editar Operador / Usuário */}
      {isEditOperatorModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl overflow-hidden animate-fade-in border border-slate-200">
            <div className="bg-slate-950 text-white p-4 flex items-center justify-between font-bold">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-400" />
                <span className="text-sm">Editar Usuário & Acesso — {editOpName}</span>
              </div>
              <button 
                onClick={() => setIsEditOperatorModalOpen(false)} 
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditOperatorSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                <input 
                  type="text" 
                  required
                  value={editOpName}
                  onChange={(e) => setEditOpName(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">E-mail de Login *</label>
                <input 
                  type="email" 
                  required
                  value={editOpEmail}
                  onChange={(e) => setEditOpEmail(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Redefinir Senha de Acesso *</label>
                <input 
                  type="text" 
                  required
                  value={editOpPassword}
                  onChange={(e) => setEditOpPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white font-mono"
                  placeholder="Defina uma nova senha..."
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Esta é a senha usada para autenticação no sistema.</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nível de Acesso</label>
                  <select 
                    value={editOpLevel}
                    onChange={(e: any) => setEditOpLevel(e.target.value)}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                  >
                    <option value="Operador">Operador</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status da Conta</label>
                  <select 
                    value={editOpStatus}
                    onChange={(e: any) => setEditOpStatus(e.target.value)}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-black bg-white"
                  >
                    <option value="Ativo">Ativo</option>
                    <option value="Inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button 
                  type="button" 
                  onClick={() => setIsEditOperatorModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="bg-slate-950 hover:bg-slate-900 text-white font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition-colors shadow-md"
                >
                  Atualizar Usuário
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* -----------------------------------------------------------------------
          PERSISTENT ALERTA / TOAST COMPONENT
          ----------------------------------------------------------------------- */}
      {toastMessage && (
        <div className="fixed bottom-24 md:bottom-6 right-6 bg-[#131b2e] text-white border border-slate-700 px-5 py-4 rounded-lg shadow-2xl z-50 flex items-start gap-3.5 max-w-sm animate-slide-in">
          <AlertTriangle className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5 animate-bounce" />
          <div>
            <p className="font-bold text-xs text-slate-300 uppercase tracking-widest leading-none">Notificação Operacional</p>
            <p className="text-xs text-white mt-1.5 leading-relaxed font-semibold">{toastMessage}</p>
          </div>
          <button onClick={() => setToastMessage("")} className="text-slate-400 hover:text-white font-bold text-xs ml-auto">✕</button>
        </div>
      )}

    </div>
  );
}
