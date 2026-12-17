// Диагностика ESLint склеенного скрипта приложения (этап 1.1, шаг 3; решение 43). Только отчёт, без --fix.
// Запуск: node dev/fmt_check.js <база> --lint [--list] — ESLint 10.17.0 через npx, без package.json.
// Скрипт — обычный браузерный (sourceType: 'script'): все модули в одном блоке { … }, как в docs/index.html.
// Глобальные имена — только встроенные в браузер (пакет globals не подключаем); остальное ловит no-undef.
const BROWSER = [
  'window',
  'document',
  'location',
  'navigator',
  'localStorage',
  'console',
  'crypto',
  'devicePixelRatio',
  'setTimeout',
  'clearTimeout',
  'requestAnimationFrame',
  'matchMedia',
  'getComputedStyle',
  'ResizeObserver',
  'Image',
  'URL',
  'Blob',
  'File',
  'TextEncoder',
  'TextDecoder',
  'atob',
  'btoa',
];

export default [
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: Object.fromEntries(BROWSER.map(n => [n, 'readonly'])),
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'error',
      'no-shadow': 'error',
      'no-dupe-keys': 'error',
      'no-redeclare': 'error',
      'no-unreachable': 'error',
      'no-const-assign': 'error',
      'no-self-assign': 'error',
      'no-dupe-else-if': 'error',
    },
  },
];
