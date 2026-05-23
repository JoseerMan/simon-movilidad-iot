'use client';

import { useEffect } from 'react';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function DashboardError({ error, reset }: ErrorProps) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error('[Dashboard] Error boundary capturó:', error);
    }
  }, [error]);

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.iconRow}>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--status-critical)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span style={styles.title}>Error en el dashboard</span>
        </div>

        <p style={styles.message}>
          {error.message || 'Ocurrió un error inesperado al cargar el dashboard.'}
        </p>

        {error.digest && (
          <p style={styles.digest}>
            Código: <code style={styles.code}>{error.digest}</code>
          </p>
        )}

        <button type="button" onClick={reset} style={styles.button}>
          Reintentar
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
    padding: '24px',
  },
  card: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--status-critical)',
    borderRadius: '8px',
    padding: '28px 32px',
    maxWidth: '480px',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  iconRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  title: {
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--status-critical)',
  },
  message: {
    fontSize: '14px',
    color: 'var(--text-secondary)',
    margin: 0,
    lineHeight: 1.5,
  },
  digest: {
    fontSize: '12px',
    color: 'var(--text-disabled)',
    margin: 0,
  },
  code: {
    fontFamily: 'JetBrains Mono, monospace',
    fontSize: '11px',
  },
  button: {
    alignSelf: 'flex-start',
    background: 'none',
    border: '1px solid var(--status-critical)',
    borderRadius: '6px',
    color: 'var(--status-critical)',
    fontSize: '13px',
    fontWeight: 500,
    padding: '7px 16px',
    cursor: 'pointer',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
};
