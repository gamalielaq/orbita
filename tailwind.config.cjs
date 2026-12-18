const plugin = require('tailwindcss/plugin');
const tokens = require('./src/renderer/styles/design-system/tokens.json');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{html,ts}'],
  darkMode: 'class',
  // xterm and the spatial engine retain their own reset and geometry.
  corePlugins: { preflight: false },
  theme: { extend: { ...tokens, colors: { ...tokens.colors,
    accent: 'rgb(var(--orbita-accent-rgb) / <alpha-value>)',
    'on-accent': 'rgb(var(--orbita-on-accent-rgb) / <alpha-value>)',
    'dark-on-surface-variant': 'rgb(var(--orbita-dark-muted-rgb) / <alpha-value>)',
  } } },
  plugins: [plugin(({ addBase }) => {
    const variables = Object.fromEntries([
      ...Object.entries(tokens.colors).map(([key, value]) => [`--orbita-${key}`, value]),
      ...Object.entries(tokens.spacing).map(([key, value]) => [`--orbita-space-${key}`, value]),
      ...Object.entries(tokens.borderRadius).map(([key, value]) => [`--orbita-radius-${key}`, value]),
    ]);
    const channels = value => value.slice(1).match(/.{2}/g).map(part => parseInt(part, 16)).join(' ');
    const theme = polarity => ({ ...Object.fromEntries(Object.keys(tokens.colors)
      .filter(key => key.startsWith(`${polarity}-`))
      .map(key => [`--orbita-${key.slice(polarity.length + 1)}`, `var(--orbita-${key})`])),
      '--orbita-accent-rgb': channels(tokens.colors[`${polarity}-accent`]),
      '--orbita-on-accent-rgb': channels(tokens.colors[`${polarity}-on-accent`]),
    });
    addBase({ ':root': { ...variables, ...theme('light'), '--orbita-dark-muted-rgb': channels(tokens.colors['dark-on-surface-variant']), colorScheme: 'light' }, ':root.dark': { ...theme('dark'), colorScheme: 'dark' },
      '@media (prefers-contrast: more)': { ':root.dark': { '--orbita-on-surface-variant': 'var(--orbita-dark-on-surface-variant-high-contrast)', '--orbita-dark-muted-rgb': channels(tokens.colors['dark-on-surface-variant-high-contrast']) } },
    });
  })],
};
