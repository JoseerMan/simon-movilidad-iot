'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthenticated, getCurrentUser, clearTokens } from '@/lib/auth';
import type { AuthUser } from '@/lib/auth';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

/**
 * Layout protegido del dashboard.
 *
 * Verifica en el cliente que el usuario tenga un token JWT válido.
 * Si no está autenticado, redirige a /login.
 *
 * Nota: la validación criptográfica real ocurre en el backend en cada
 * request de API. Este guard es solo para UX (evitar pantalla en blanco).
 */
export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace('/login');
      return;
    }

    const currentUser = getCurrentUser();
    if (!currentUser) {
      router.replace('/login');
      return;
    }

    setUser(currentUser);
    setIsChecking(false);
  }, [router]);

  const handleLogout = () => {
    clearTokens();
    router.push('/login');
  };

  // Mientras verifica la sesión — pantalla mínima sin flash de contenido
  if (isChecking) {
    return (
      <div style={styles.loadingPage}>
        <div style={styles.loadingDot} />
      </div>
    );
  }

  return (
    <div style={styles.shell}>
      {/* Barra superior */}
      <header style={styles.topbar} className="dash-topbar">
        <div style={styles.topbarBrand}>
          <svg width="20" height="20" viewBox="0 0 40 40" fill="none">
            <path d="M20 2L36.5 11V29L20 38L3.5 29V11L20 2Z" stroke="#6366F1" strokeWidth="1.5" />
            <path
              d="M20 10C16.13 10 13 13.13 13 17C13 22.25 20 30 20 30C20 30 27 22.25 27 17C27 13.13 23.87 10 20 10ZM20 19.5C18.62 19.5 17.5 18.38 17.5 17C17.5 15.62 18.62 14.5 20 14.5C21.38 14.5 22.5 15.62 22.5 17C22.5 18.38 21.38 19.5 20 19.5Z"
              fill="#6366F1"
            />
          </svg>
          <span style={styles.topbarTitle}>Simón Movilidad</span>
        </div>

        <div style={styles.topbarRight}>
          {user && (
            <>
              <span style={{
                ...styles.roleBadge,
                background: user.role === 'admin' ? 'rgba(99,102,241,0.15)' : 'rgba(59,130,246,0.15)',
                color: user.role === 'admin' ? '#6366F1' : '#3B82F6',
                borderColor: user.role === 'admin' ? 'rgba(99,102,241,0.4)' : 'rgba(59,130,246,0.4)',
              }}>
                {user.role === 'admin' ? 'Admin' : 'Operador'}
              </span>
              <span style={styles.userEmail} className="dash-topbar-meta">{user.email}</span>
            </>
          )}
          <button onClick={handleLogout} style={styles.logoutButton} type="button">
            Salir
          </button>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="dash-main">
        {children}
      </main>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  loadingPage: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--bg-primary)',
  },
  loadingDot: {
    width: '8px',
    height: '8px',
    borderRadius: '9999px',
    background: 'var(--accent)',
  },
  shell: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--bg-primary)',
  },
  topbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: '52px',
    background: 'var(--bg-surface)',
    borderBottom: '1px solid var(--border-default)',
    flexShrink: 0,
  },
  topbarBrand: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--sp-3)',
  },
  topbarTitle: {
    fontSize: '14px',
    fontWeight: 500,
    color: 'var(--text-primary)',
    letterSpacing: '0.01em',
  },
  topbarRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--sp-3)',
  },
  roleBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '2px 8px',
    borderRadius: '9999px',
    border: '1px solid',
    fontSize: '12px',
    fontWeight: 500,
  },
  userEmail: {
    fontSize: '12px',
    color: 'var(--text-secondary)',
    fontFamily: 'JetBrains Mono, monospace',
  },
  logoutButton: {
    background: 'none',
    border: '1px solid var(--border-default)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--text-secondary)',
    fontSize: '12px',
    fontWeight: 500,
    padding: '4px 12px',
    cursor: 'pointer',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  main: {
    overflowY: 'auto',
  },
};
