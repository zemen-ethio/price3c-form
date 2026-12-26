/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        base: '#061844',
        glowtop: '#0B2863',
        glowbottom: '#2A4D9B',
        surface: 'rgba(59, 79, 122, 0.40)',
        surfaceBorder: 'rgba(90, 112, 158, 0.30)',
        muted: '#B8C5DB',
      },
      fontFamily: {
        sans: ['var(--font-plus-jakarta)', 'Plus Jakarta Sans', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0, 0, 0, 0.25)',
      },
      borderRadius: {
        card: '16px',
      },
      backdropBlur: {
        glass: '18px',
      },
    },
  },
  plugins: [],
};
