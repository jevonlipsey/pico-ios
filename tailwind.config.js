/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
  theme: {
    extend: {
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
