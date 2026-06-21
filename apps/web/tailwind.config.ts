import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#0F1F3D',
          2: '#1A2F52',
          3: '#243B65',
          4: '#0A1628',
        },
        orange: {
          DEFAULT: '#E8611A',
          light: '#FF7B35',
          pale: '#FFF0E8',
        },
      },
      fontFamily: {
        display: ['var(--font-georgia)', 'Georgia', 'serif'],
        sans: ['var(--font-dm-sans)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
