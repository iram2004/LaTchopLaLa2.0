/** @type {import('tailwindcss').Config} */
// Tokens de design LaTchopLaLa : les valeurs vivent dans src/shared/styles/tokens.css
// (variables CSS) ; Tailwind les expose en classes (bg-brand-orange, shadow-card, animate-lt-fade-up...).
const channel = (name) => `rgb(var(${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          orange: channel('--lt-orange'),
          'orange-hover': channel('--lt-orange-hover'),
          'orange-ink': channel('--lt-orange-ink'),
          'orange-soft': channel('--lt-orange-soft'),
          green: channel('--lt-green'),
          'green-dark': channel('--lt-green-dark'),
          'green-soft': channel('--lt-green-soft'),
          danger: channel('--lt-danger'),
          'danger-soft': channel('--lt-danger-soft'),
          page: channel('--lt-page'),
          surface: channel('--lt-surface'),
          ink: channel('--lt-ink'),
          muted: channel('--lt-muted'),
          line: channel('--lt-line'),
        },
      },
      boxShadow: {
        card: 'var(--lt-shadow-card)',
        'card-hover': 'var(--lt-shadow-card-hover)',
        modal: 'var(--lt-shadow-modal)',
      },
      borderRadius: {
        card: 'var(--lt-radius-card)',
        panel: 'var(--lt-radius-panel)',
      },
      transitionDuration: {
        fast: 'var(--lt-duration-fast)',
        base: 'var(--lt-duration-base)',
        slow: 'var(--lt-duration-slow)',
      },
      transitionTimingFunction: {
        out: 'var(--lt-ease-out)',
      },
      keyframes: {
        'lt-fade-up': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'lt-fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'lt-pop': {
          '0%': { opacity: '0', transform: 'scale(0.6)' },
          '70%': { opacity: '1', transform: 'scale(1.12)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'lt-bump': {
          '0%, 100%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.25)' },
        },
      },
      animation: {
        'lt-fade-up': 'lt-fade-up var(--lt-duration-slow) var(--lt-ease-out) both',
        'lt-fade-in': 'lt-fade-in var(--lt-duration-base) var(--lt-ease-out) both',
        'lt-pop': 'lt-pop var(--lt-duration-slow) var(--lt-ease-out) both',
        'lt-bump': 'lt-bump var(--lt-duration-slow) var(--lt-ease-out)',
      },
    },
  },
  plugins: [],
};
