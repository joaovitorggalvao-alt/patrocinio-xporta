/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{html,js}"],
  theme: {
    extend: {
      colors: {
        ink: '#10131A', surface: '#1A1F2B', surface2: '#232937',
        line: '#2B3242', lineStrong: '#3A4256', muted: '#8A93A6',
        gold: '#D4A537', green: '#34D399', amber: '#F5A623', slate: '#7C8698', red: '#EF4444',
      },
      fontFamily: {
        display: ['Space Grotesk', 'sans-serif'], body: ['Inter', 'sans-serif'], mono: ['JetBrains Mono', 'monospace'],
      }
    },
  },
  plugins: [],
}