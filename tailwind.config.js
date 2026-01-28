/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // New futuristic HUD palette
        'primary': '#A855F7',
        'background-dark': '#050505',
        'matte-charcoal': '#0F0F12',
        'accent-cyan': '#22D3EE',

        // Legacy colors kept for compatibility
        'viewer-bg': '#050505',
        'viewer-surface': '#0F0F12',
        'viewer-surface-hover': '#1a1a22',
        'viewer-border': '#ffffff0d',
        'viewer-text': '#cbd5e1',
        'viewer-text-muted': '#64748b',
        'viewer-accent': '#A855F7',
        'viewer-accent-hover': '#c084fc',
        'viewer-success': '#22c55e',
        'viewer-warning': '#eab308',
        'viewer-error': '#ef4444',

        // Measurement tool colors
        'measure-length': '#22c55e',
        'measure-area': '#3b82f6',
        'measure-angle': '#eab308',
        'annotation': '#f97316',
      },

      fontFamily: {
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },

      fontSize: {
        'viewport-overlay': ['11px', { lineHeight: '1.2' }],
        'viewport-label': ['10px', { lineHeight: '1' }],
      },

      spacing: {
        'toolbar': '48px',
        'sidebar': '288px',
        'panel': '320px',
      },

      boxShadow: {
        'neon-purple': '0 0 20px rgba(168, 85, 247, 0.3)',
        'neon-cyan': '0 0 20px rgba(34, 211, 238, 0.3)',
      },

      animation: {
        'spin-slow': 'spin 2s linear infinite',
        'pulse-soft': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'pulse-glow': 'pulse-glow 3s ease-in-out infinite',
        'streak': 'streak 4s infinite',
      },

      keyframes: {
        'pulse-glow': {
          '0%, 100%': {
            boxShadow: '0 0 20px rgba(168, 85, 247, 0.1)',
            borderColor: 'rgba(168, 85, 247, 0.2)',
          },
          '50%': {
            boxShadow: '0 0 40px rgba(168, 85, 247, 0.3)',
            borderColor: 'rgba(168, 85, 247, 0.5)',
          },
        },
        'streak': {
          '0%': { left: '-100%' },
          '20%': { left: '150%' },
          '100%': { left: '150%' },
        },
      },

      zIndex: {
        'viewport-overlay': '10',
        'toolbar': '20',
        'sidebar': '30',
        'modal': '40',
        'tooltip': '50',
        'notification': '60',
      },
    },
  },
  plugins: [],
};
