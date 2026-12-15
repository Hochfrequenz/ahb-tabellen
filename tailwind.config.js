/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      screens: {
        // from this width the header has room for the word `MCP` beside the icon (measured)
        mcpword: '87.5rem',
      },
      colors: {
        primary: '#EBBEC1',
        secondary: '#CCA9AB',
        tint: '#F6ECED',
        offwhite: '#E7E6E5',
        ebd_primary: '#8ba2d7',
        dark: '#cf939a',
        white: '#ffffff',
        // the hf colors are defined in hochfrequenz.css
        // see: https://github.com/Hochfrequenz/companystylesheet/blob/933394932c5c97328a891c2bd3e72dbb6cecd357/css/hochfrequenz.css
        // SOURCE OF TRUTH: src/assets/companystylesheet/css/hochfrequenz.css (git submodule).
        // These hexes are a hand-maintained mirror of it, and so is the :root block in
        // src/styles.scss - the two mirrors have already drifted (e.g. dunkel-mint exists
        // here but not there). When adding a colour, update the submodule pin first, then
        // both mirrors.
        hf: {
          'text-color': '#40313E',
          // Greens
          'pastell-gruen': '#d5f4b9',
          'grell-gruen': '#8de040',
          'dunkel-gruen': '#4fbd57',
          // Blues
          'pastell-blau': '#c2cee9',
          'grell-blau': '#8ba2d7',
          'dunkel-blau': '#537096',
          // Reds
          'pastell-rot': '#f4e0e1',
          'grell-rot': '#ff569c',
          'dunkel-rot': '#d13166',
          // Yellows
          'pastell-gelb': '#f4e2b9',
          'grell-gelb': '#e5bd5c',
          'dunkel-gelb': '#ae8a1d',
          // Roses
          'weiss-rose': '#fbf2f1',
          'pastell-rose': '#f4e0e1',
          'grell-rose': '#ebbec1',
          'dunkel-rose': '#cf939a',
          // Turquoise
          'pastell-tuerkis': '#d4ede8',
          'grell-tuerkis': '#abdcd3',
          'dunkel-tuerkis': '#73b2a5',
          // Mint
          'pastell-mint': '#c6e7d2',
          'grell-mint': '#85cb9c',
          'dunkel-mint': '#549976',
          // Lila/Violett (MaKo-Prozesse)
          'pastell-lila': '#d5d1f0',
          'grell-lila': '#aca3e1',
          'dunkel-lila': '#8f84d7',
          // Neutral
          'neutral-grau': '#e7e6e5',
          'off-white': '#e7e6e5',
          'neutral-grau-2': '#eaece9',
          'grell-grau': '#c4cac1',
          'weiches-schwarz': '#25141d',
          // Semantic Colors
          positive: '#679c1d',
          'positive-light': '#b9cf85',
          'positive-dark': '#44541f',
          negative: '#ff7779',
          'negative-light': '#ffaaac',
          'negative-dark': '#6d292b',
          neutral: '#eeb663',
          'neutral-light': '#ffd495',
          'neutral-semidark': '#e59e32',
          'neutral-dark': '#68491a',
          'sub-header-background-color': '#faeeee',
        },
      },
      fontFamily: {
        sans: ['Roboto', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['Roboto Mono', 'monospace'],
      },
      fontWeight: {
        normal: 400,
        medium: 500,
        bold: 700,
      },
    },
  },
  plugins: [],
};
