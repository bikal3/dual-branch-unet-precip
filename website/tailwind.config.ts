import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./pages/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#eef3f3', // sheet
        sea: '#d3e2e6',   // water tint
        ink: '#12303f',
        muted: '#48626e',
        rule: '#bccfd4',
        rain: '#1f6f9c',  // the model
        rust: '#b8552b',  // the ground truth: contours and gauges
      },
      fontFamily: {
        serif: ['var(--font-serif)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'Verdana', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
export default config;
