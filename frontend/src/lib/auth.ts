/**
 * auth.ts — Tokens JWT en el cliente.
 *
 * El token se guarda en localStorage: simple y funcional, pero cualquier
 * script de la página puede leerlo (riesgo XSS). Para este sistema de flota
 * interna el trade-off es aceptable; en un contexto bancario usaríamos
 * httpOnly cookies. La validación criptográfica ocurre exclusivamente en
 * el backend — aquí solo decodificamos el payload para leer email y rol.
 */

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface JwtPayload {
  sub: string;        // email del usuario (identificador)
  role: 'admin' | 'user';
  exp: number;        // Unix timestamp
  iat: number;
}

export interface AuthTokens {
  access_token: string;
  token_type: string;
}

export interface AuthUser {
  id: string;
  email: string;
  role: 'admin' | 'user';
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const ACCESS_TOKEN_KEY = 'simon_access_token';

// ─── Decodificación del JWT (solo payload, sin verificación) ─────────────────

/**
 * Decodifica el payload del JWT sin verificar la firma.
 * La validación criptográfica real ocurre en el backend en cada request.
 * Aquí solo necesitamos leer email y rol para la UI.
 */
function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    // El payload es la segunda parte, codificada en base64url
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json) as JwtPayload;
  } catch {
    return null;
  }
}

// ─── Almacenamiento de tokens ─────────────────────────────────────────────────

export function saveTokens(tokens: AuthTokens): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function clearTokens(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
}

// ─── Estado de autenticación ──────────────────────────────────────────────────

/**
 * Verifica que el token exista y no haya expirado (comprobación local de fecha).
 * Margen de 30s para cubrir diferencias de reloj entre cliente y servidor.
 */
export function isAuthenticated(): boolean {
  const token = getAccessToken();
  if (!token) return false;

  const payload = decodeJwtPayload(token);
  if (!payload) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  return payload.exp > nowSeconds + 30;
}

/**
 * Datos del usuario actual a partir del token decodificado.
 * Retorna null si no hay sesión activa o el token expiró.
 */
export function getCurrentUser(): AuthUser | null {
  const token = getAccessToken();
  if (!token) return null;

  const payload = decodeJwtPayload(token);
  if (!payload) return null;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSeconds) return null;

  return {
    id: payload.sub,
    email: payload.sub,   // sub es el email en este sistema
    role: payload.role,
  };
}

/**
 * Header de Authorization listo para incluir en requests al backend.
 */
export function getAuthHeader(): Record<string, string> {
  const token = getAccessToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}
