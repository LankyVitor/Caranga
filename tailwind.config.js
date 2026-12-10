/** @type {import('tailwindcss').Config} */
// Identidade visual do Caranguejo do Messias: cores centralizadas aqui.
module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: "#17213D",
          "navy-light": "#243056",
          orange: "#F0781E",
          "orange-dark": "#D8650F",
          "orange-text": "#B8500A", // laranja escuro para texto sobre fundo branco (contraste AA)
          dark: "#292929",
          light: "#F2F2F2",
        },
      },
    },
  },
  plugins: [],
};
