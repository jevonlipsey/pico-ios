/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // phones held sideways, and what is wide enough for more on them
      screens: {
        low: { raw: "(max-height: 500px) and (min-width: 560px)" },
        "low-wide": { raw: "(max-height: 500px) and (min-width: 780px)" },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"San Francisco"',
          '"Helvetica Neue"',
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
      // see .font-pico in style.css
      fontSize: {
        "pico-sm": ["12px", "16px"],
        pico: ["18px", "24px"],
        "pico-lg": ["24px", "32px"],
        "pico-xl": ["36px", "48px"],
      },
    },
  },
  plugins: [],
};
