/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Fondos — DESIGN.md
        'bg-primary': '#0F1117',
        'bg-surface': '#1A1D27',
        'bg-elevated': '#242736',
        'border-default': '#2E3147',

        // Texto
        'text-primary': '#F0F2FF',
        'text-secondary': '#8B90A8',
        'text-disabled': '#4A4F6A',

        // Estados semánticos
        'status-ok': '#22C55E',
        'status-warning': '#F59E0B',
        'status-critical': '#EF4444',
        'status-offline': '#6B7280',
        'status-info': '#3B82F6',

        // Acento
        accent: '#6366F1',
        'accent-hover': '#4F46E5',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      fontSize: {
        'heading-xl': ['24px', { fontWeight: '600' }],
        'heading-lg': ['20px', { fontWeight: '600' }],
        'heading-md': ['16px', { fontWeight: '500' }],
        body: ['14px', { fontWeight: '400' }],
        label: ['12px', { fontWeight: '500' }],
        caption: ['11px', { fontWeight: '400' }],
        mono: ['13px', { fontWeight: '400' }],
      },
      spacing: {
        'sp-1': '4px',
        'sp-2': '8px',
        'sp-3': '12px',
        'sp-4': '16px',
        'sp-6': '24px',
        'sp-8': '32px',
        'sp-12': '48px',
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '12px',
        full: '9999px',
      },
      borderWidth: {
        DEFAULT: '1px',
      },
      boxShadow: {
        // Sin sombras — profundidad por diferencia de bg (DESIGN.md regla 5)
        none: 'none',
      },
    },
  },
  plugins: [],
};
