/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          50: "#f7f8f9",
          100: "#eef0f2",
          200: "#d9dde3",
          300: "#b8c0cb",
          500: "#6b7585",
          700: "#3a4250",
          800: "#252b36",
          900: "#161a22",
        },
        paper: {
          DEFAULT: "#fbfcfd",
          muted: "#f2f4f6",
        },
        quill: {
          500: "#b42318",
          600: "#912018",
        },
      },
      fontFamily: {
        display: ['"Source Serif 4"', "Georgia", "serif"],
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        prose: ['"Source Serif 4"', "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
