/** @type {import('tailwindcss').Config} */
export default {
  content: ['./client/index.html', './client/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        grape: { DEFAULT: '#7357FF', dark: '#5B3FEA', light: '#EDE9FF' },
        bubble: { DEFAULT: '#FF5FA2', light: '#FFE3EF' },
        sun: { DEFAULT: '#FFD166', light: '#FFF4D6' },
        mint: { DEFAULT: '#42D6A4', dark: '#1F9E74', light: '#DDF8EE' },
        ink: { DEFAULT: '#17213A', soft: '#4A5573', faint: '#8E97AE' },
        paper: '#FFFFFF',
        mist: '#F3F2FA',
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', 'system-ui', 'sans-serif'],
        body: ['"Figtree Variable"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        sticker: '6px 6px 0 0 #17213A',
        'sticker-sm': '3px 3px 0 0 #17213A',
        'sticker-lg': '10px 10px 0 0 #17213A',
      },
    },
  },
  plugins: [],
};
