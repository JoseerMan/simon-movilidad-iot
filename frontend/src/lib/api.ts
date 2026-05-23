/**
 * api.ts — Cliente HTTP centralizado para comunicarse con el backend FastAPI.
 *
 * Responsabilidades:
 * - Construir URLs relativas a NEXT_PUBLIC_API_URL
 * - Inyectar el header Authorization en cada request autenticado
 * - Normalizar errores de red y de la API
 * - Exportar funciones tipadas por dominio (auth, vehicles, sensors)
 */

import { getAccessToken, clearTokens } from './auth';

// ─── Tipos de error ───────────────────────────────────────────────────────────

export interface ApiError {
  status: number;
  message: string;
  detail?: unknown;
}

export class ApiException extends Error {
  public readonly status: number;
  public readonly detail?: unknown;

  constructor(error: ApiError) {
    super(error.message);
    this.name = 'ApiException';
    this.status = error.status;
    this.detail = error.detail;
  }
}

// ─── Configuración base ───────────────────────────────────────────────────────

const BASE_URL =
  typeof window === 'undefined'
    ? process.env.NEXT_PUBLIC_API_URL ?? 'http://backend:8000'
    : process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000';

// ─── Función base de fetch ────────────────────────────────────────────────────

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  authenticated?: boolean;
  headers?: Record<string, string>;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, authenticated = true, headers: extraHeaders = {} } = options;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  if (authenticated) {
    const token = getAccessToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const url = `${BASE_URL}${path}`;

  let response: Response;

  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (networkError) {
    throw new ApiException({
      status: 0,
      message: 'Error de red: no se pudo conectar con el servidor.',
      detail: networkError,
    });
  }

  // Manejar 401 — token expirado o inválido
  if (response.status === 401) {
    clearTokens();
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
    throw new ApiException({
      status: 401,
      message: 'Sesión expirada. Por favor inicia sesión nuevamente.',
    });
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const errorDetail = data as { detail?: string } | null;
    throw new ApiException({
      status: response.status,
      message: errorDetail?.detail ?? `Error ${response.status}`,
      detail: data,
    });
  }

  return data as T;
}

// ─── Tipos de dominio ─────────────────────────────────────────────────────────

export interface LoginRequest {
  username: string;   // FastAPI OAuth2PasswordRequestForm usa 'username'
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}

// ─── API de autenticación ─────────────────────────────────────────────────────

export const authApi = {
  /**
   * POST /auth/login — Autentica al usuario y retorna el access token.
   * Usa form-urlencoded porque FastAPI OAuth2PasswordRequestForm lo requiere.
   */
  login: async (credentials: LoginRequest): Promise<LoginResponse> => {
    // El backend espera JSON con {email, password} — schema LoginRequest de FastAPI
    return request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email: credentials.username, password: credentials.password },
      authenticated: false,
    });
  },
};

// ─── API de vehículos ─────────────────────────────────────────────────────────

export interface ApiVehicle {
  id: string;
  device_id: string;
  plate: string;
  name: string;
  fuel_capacity_liters: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export const vehiclesApi = {
  list: () => request<ApiVehicle[]>('/vehicles'),
  get: (id: string) => request<ApiVehicle>(`/vehicles/${id}`),
};

// ─── API de sensores ──────────────────────────────────────────────────────────

export interface ApiSensorLatest {
  vehicle_id: string;
  latitude: number;
  longitude: number;
  speed_kmh: number;
  fuel_level_liters: number;
  temperature_celsius: number;
  recorded_at: string;
}

export const sensorsApi = {
  getLatestAll: () => request<ApiSensorLatest[]>('/sensors/latest'),
};
