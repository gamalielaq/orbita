const plugin = require('tailwindcss/plugin');
const tokens = require('./src/renderer/styles/design-system/tokens.json');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{html,ts}'],
  darkMode: 'class',
  // xterm and the spatial engine retain their own reset and geometry.
  corePlugins: { preflight: false },
  theme: { extend: tokens },
  plugins: [plugin(({ addBase }) => {
    const variables = Object.fromEntries([
      ...Object.entries(tokens.colors).map(([key, value]) => [`--orbita-${key}`, value]),
      ...Object.entries(tokens.spacing).map(([key, value]) => [`--orbita-space-${key}`, value]),
      ...Object.entries(tokens.borderRadius).map(([key, value]) => [`--orbita-radius-${key}`, value]),
    ]);
    const theme = polarity => Object.fromEntries(Object.keys(tokens.colors)
      .filter(key => key.startsWith(`${polarity}-`))
      .map(key => [`--orbita-${key.slice(polarity.length + 1)}`, `var(--orbita-${key})`]));
    addBase({ ':root': { ...variables, ...theme('light'), colorScheme: 'light' }, ':root.dark': { ...theme('dark'), colorScheme: 'dark' } });
  })],
};
