/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
      colors: {
        brand: { 50: '#eef4ff', 100: '#dae6ff', 200: '#bdd3ff', 300: '#90b6ff', 400: '#5c8dfc', 500: '#3866f5', 600: '#2149ea', 700: '#1a37c9', 800: '#1c31a3', 900: '#1c2f81', 950: '#151e4e' },
      },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)' },
    },
  },
  plugins: [],
};
