// FILE: apps/panel/tailwind.config.ts
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          base:     '#1a1a1a',
          elevated: '#242424',
          overlay:  '#2e2e2e',
        },
        border: {
          DEFAULT: '#333333',
          subtle:  '#2a2a2a',
        },
        text: {
          primary:   '#ebebeb',
          secondary: '#a0a0a0',
          muted:     '#666666',
        },
        accent: {
          blue:    '#0078d4',
          green:   '#2bc253',
          red:     '#e84040',
          yellow:  '#f5a623',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config
