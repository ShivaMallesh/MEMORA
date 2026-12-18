import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#060A14",
          900: "#0A101F",
          850: "#0E1629",
          800: "#121C33",
          700: "#1B2947",
        },
        brand: {
          purple: "#8B5CF6",
          violet: "#7C3AED",
          blue: "#3B82F6",
          sky: "#60A5FA",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      boxShadow: {
        glass: "0 8px 32px rgba(2, 6, 23, 0.45), inset 0 1px 0 0 rgba(255, 255, 255, 0.05)",
        glow: "0 0 24px -4px rgba(139, 92, 246, 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
