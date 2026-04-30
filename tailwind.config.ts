import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        concrete: {
          50: "#f7f7f5",
          100: "#e8e7e1",
          500: "#77746a",
          900: "#2b2b27",
        },
        durata: {
          green: "#254c3a",
          gold: "#c49a45",
          steel: "#45515a",
        },
      },
    },
  },
  plugins: [],
};

export default config;
