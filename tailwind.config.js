/**
 * HNI Brand Guidelines v2.0 (January 2025) — colours and type.
 * Only official palette values are used. "tint" colours are the official colour mixed with white
 * (used for quiet backgrounds); they never carry body text in a hot colour.
 *
 * Approved text/background pairs (guide p.17): white on Magenta Purple, Emerald Green, Violet Blue;
 * Magenta Purple on white; black on white. Never text on Summit Gold, and never dark text on green
 * or blue (guide p.18).
 */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./client/index.html', './client/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        magenta: { DEFAULT: '#91195A', tint: '#F4E8EF' }, // Magenta Purple — primary, dominates
        emerald: { DEFAULT: '#0C6E3A', apple: '#28A456' }, // Emerald Green, Dusty Apple Green
        violet: { DEFAULT: '#3A37C4', majorelle: '#5B58E0' }, // Violet Blue, Majorelle Blue
        gold: '#F1BD19', // Summit Gold — accents only (circles, medals), never behind text
        ink: { DEFAULT: '#231F20', soft: '#393C3C', faint: '#999999' }, // Rich Black, Dark Grey, Midway Grey
        paper: '#FFFFFF', // Flat White
        mist: '#F2F3F1', // Midway Grey tint — page background
      },
      fontFamily: {
        // Myriad Pro (titles + body) is loaded from Adobe Fonts when VITE_ADOBE_FONTS_ID is set.
        // Century Gothic is the guide's other body face; installed on most Windows/Office machines.
        display: ['myriad-pro', '"Myriad Pro"', '"Century Gothic"', 'CenturyGothic', '"Segoe UI"', 'system-ui', 'sans-serif'],
        body: ['myriad-pro', '"Myriad Pro"', '"Century Gothic"', 'CenturyGothic', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(35,31,32,.06), 0 8px 24px rgba(35,31,32,.08)',
        lift: '0 2px 4px rgba(35,31,32,.08), 0 16px 40px rgba(35,31,32,.14)',
      },
    },
  },
  plugins: [],
};
