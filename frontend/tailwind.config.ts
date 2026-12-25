import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        noc: {
          bg: 'var(--noc-bg)',
          surface: 'var(--noc-surface)',
          surfaceHover: 'var(--noc-surface-hover)',
          border: 'var(--noc-border)',
          text: 'var(--noc-text)',
          muted: 'var(--noc-muted)',
          accent: 'var(--noc-accent)',
          accentHover: 'var(--noc-accent-hover)',
        },
      },
      padding: {
        safe: 'env(safe-area-inset-bottom)',
      },
    },
  },
  plugins: [],
};

export default config;
