'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { authApi, ApiException } from '@/lib/api';
import { saveTokens } from '@/lib/auth';

// ─── Sub-componentes visuales ─────────────────────────────────────────────────

function SimonLogo() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Simón Movilidad"
    >
      <path
        d="M20 2L36.5 11V29L20 38L3.5 29V11L20 2Z"
        stroke="#6366F1"
        strokeWidth="1.5"
        fill="none"
      />
      <path
        d="M20 10C16.13 10 13 13.13 13 17C13 22.25 20 30 20 30C20 30 27 22.25 27 17C27 13.13 23.87 10 20 10ZM20 19.5C18.62 19.5 17.5 18.38 17.5 17C17.5 15.62 18.62 14.5 20 14.5C21.38 14.5 22.5 15.62 22.5 17C22.5 18.38 21.38 19.5 20 19.5Z"
        fill="#6366F1"
      />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function LoadingSpinner() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      className="animate-spin"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

function LockIcon({ size = 11, style }: { size?: number; style?: React.CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
      style={style}
    >
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

const LOCK_OVERLAY_STYLE: React.CSSProperties = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%) rotate(-15deg)',
  zIndex: 1,
};

// ─── Componente principal ─────────────────────────────────────────────────────

export default function LoginPage() {
  const router = useRouter();

  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading,    setIsLoading]    = useState(false);
  const [error,        setError]        = useState<string | null>(null);

  const [imgDesktopLoaded, setImgDesktopLoaded] = useState(false);
  const [imgMobileLoaded,  setImgMobileLoaded]  = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const tokens = await authApi.login({ username: email, password });
      saveTokens(tokens);
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiException) {
        if (err.status === 0) {
          setError('No se pudo conectar con el servidor. Verifica que el backend esté corriendo.');
        } else if (err.status === 401) {
          setError('Email o contraseña incorrectos.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Ocurrió un error inesperado. Intenta de nuevo.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-card-wrapper">
        <div className="login-card">

          {/* ── Panel izquierdo: imagen (solo desktop) ── */}
          <div className="login-image-panel" aria-hidden="true">
            <div className={`image-skeleton${imgDesktopLoaded ? ' loaded' : ''}`} />
            <Image
              src="/img/imagen-card-login.png"
              alt=""
              fill
              priority
              onLoad={() => setImgDesktopLoaded(true)}
              style={{ objectFit: 'cover', objectPosition: 'center' }}
            />
            <div className="image-overlay" />
          </div>

          {/* ── Panel derecho: formulario ── */}
          <div className="login-form-panel">

            {/* Imagen de fondo para móvil */}
            <div className="login-mobile-bg" aria-hidden="true">
              <div className={`image-skeleton${imgMobileLoaded ? ' loaded' : ''}`} />
              <Image
                src="/img/imagen-card-responsive.png"
                alt=""
                fill
                priority
                onLoad={() => setImgMobileLoaded(true)}
                style={{ objectFit: 'cover', objectPosition: 'center top' }}
              />
              <div className="mobile-bg-fade" />
            </div>

            <div className="login-form-content">

              {/* Brand */}
              <div className="login-brand">
                <SimonLogo />
                <div>
                  <h1 className="login-brand-name">Simón Movilidad</h1>
                  <p className="login-brand-sub">Fleet Monitor · IoT Dashboard</p>
                </div>
              </div>

              {/* Encabezado */}
              <div className="login-heading">
                <h2 className="login-title">Bienvenido de nuevo</h2>
                <p className="login-subtitle">
                  Inicia sesión para continuar monitoreando tu flota
                </p>
              </div>

              {/* Formulario */}
              <form onSubmit={handleSubmit} noValidate className="login-form">

                {/* Slot de error — altura fija para que la card no salte */}
                <div className="login-error-slot">
                  {error && (
                    <div className="login-error" role="alert">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" style={{ flexShrink: 0, marginTop: '1px' }}>
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                      <span>{error}</span>
                    </div>
                  )}
                </div>

                {/* Email */}
                <div className="field-group">
                  <label htmlFor="email" className="field-label">
                    Correo electrónico
                  </label>
                  <div className="field-input-wrap">
                    <svg className="field-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <rect x="2" y="4" width="20" height="16" rx="2" />
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                    </svg>
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operador@simon.com"
                      disabled={isLoading}
                      className="field-input"
                    />
                  </div>
                </div>

                {/* Contraseña */}
                <div className="field-group">
                  <label htmlFor="password" className="field-label">
                    Contraseña
                  </label>
                  <div className="field-input-wrap">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      disabled={isLoading}
                      className="field-input field-input--password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="eye-btn"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      tabIndex={-1}
                    >
                      <EyeIcon visible={showPassword} />
                    </button>
                  </div>
                </div>

                {/* Recordarme + ¿Olvidaste? */}
                <div className="login-meta">
                  <label className="remember-label">
                    <input type="checkbox" className="remember-checkbox" />
                    <span>Recordarme</span>
                  </label>
                  <div className="tooltip-wrap">
                    <button type="button" className="forgot-btn forgot-btn-locked" disabled>
                      <LockIcon size={11} style={LOCK_OVERLAY_STYLE} />
                      ¿Olvidaste tu contraseña?
                    </button>
                    <span className="tooltip">Disponible solo si me contratan 😂</span>
                  </div>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={isLoading || !email || !password}
                  className="submit-btn"
                >
                  {isLoading ? (
                    <span className="submit-loading">
                      <LoadingSpinner />
                      Autenticando…
                    </span>
                  ) : (
                    <span className="submit-content">
                      Iniciar sesión
                      <svg className="submit-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                        <path d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                    </span>
                  )}
                </button>

              </form>

              {/* Divisor SSO */}
              <div className="sso-divider">
                <span className="sso-divider-line" />
                <span className="sso-divider-text">o continúa con</span>
                <span className="sso-divider-line" />
              </div>

              {/* Botones SSO */}
              <div className="sso-buttons">
                {([
                  { label: 'Google',    Icon: GoogleIcon },
                  { label: 'Microsoft', Icon: MicrosoftIcon },
                ] as const).map(({ label, Icon }) => (
                  <div className="tooltip-wrap" key={label}>
                    <button className="sso-btn sso-btn-locked" type="button" aria-label={`${label} no disponible`} disabled>
                      <Icon />
                      <LockIcon size={11} style={{ position: 'absolute', top: 6, right: 6, color: '#4b5160' }} />
                    </button>
                    <span className="tooltip">Disponible solo si me contratan 😂</span>
                  </div>
                ))}
              </div>

              {/* Pie */}
              <p className="login-footer-text">
                ¿No tienes una cuenta?{' '}
                <span className="tooltip-wrap" style={{ verticalAlign: 'baseline' }}>
                  <button type="button" className="contact-admin-btn contact-admin-btn-locked" disabled>
                    <LockIcon size={11} style={LOCK_OVERLAY_STYLE} />
                    Contacta al administrador
                  </button>
                  <span className="tooltip">Disponible solo si me contratan 😂</span>
                </span>
              </p>

            </div>
          </div>

        </div>
      </div>
    </main>
  );
}

// ─── Iconos SSO ───────────────────────────────────────────────────────────────

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

function MicrosoftIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M11.4 2H2v9.4h9.4V2z" fill="#F25022" />
      <path d="M22 2h-9.4v9.4H22V2z" fill="#7FBA00" />
      <path d="M11.4 12.6H2V22h9.4v-9.4z" fill="#00A4EF" />
      <path d="M22 12.6h-9.4V22H22v-9.4z" fill="#FFB900" />
    </svg>
  );
}


