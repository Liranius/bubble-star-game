import parser from '@babel/eslint-parser'
import playwright from 'eslint-plugin-playwright'
import { reactRefresh } from 'eslint-plugin-react-refresh'

// Oxlint owns type-aware and Hooks rules. Parse TS syntax here without loading a second tsc.
// TODO: Revisit the Babel parser when typescript-eslint accepts the project's TypeScript 7.
const languageOptions = {
  parser,
  parserOptions: {
    requireConfigFile: false,
    babelOptions: {
      babelrc: false,
      configFile: false,
      parserOpts: { plugins: ['typescript', 'jsx'] },
    },
  },
}

export default [
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  { ...reactRefresh.configs.vite(), files: ['src/**/*.tsx'], languageOptions },
  { ...playwright.configs['flat/recommended'], files: ['e2e/**/*.ts'], languageOptions },
]
