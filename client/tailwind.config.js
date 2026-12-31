/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'Segoe UI',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'Cascadia Code',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Consolas',
          'monospace',
        ],
      },
      colors: {
        brand: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          500: '#2563EB',
          600: '#1D4ED8',
          700: '#1E40AF',
          800: '#1E3A8A',
          900: '#172554',
        },
        surface: {
          canvas: '#F6F7F9',
          panel: '#FFFFFF',
          subtle: '#F1F5F9',
          border: '#E2E8F0',
          borderStrong: '#CBD5E1',
        },
        ink: {
          primary: '#0F172A',
          secondary: '#334155',
          muted: '#64748B',
          subtle: '#94A3B8',
        },
      },
      boxShadow: {
        panel: '0 1px 2px 0 rgba(15, 23, 42, 0.04)',
        popover: '0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 4px 10px -6px rgba(15, 23, 42, 0.05)',
        modal: '0 20px 40px -12px rgba(15, 23, 42, 0.18)',
      },
      borderRadius: {
        control: '6px',
        panel: '8px',
      },
    },
  },
  plugins: [],
};
