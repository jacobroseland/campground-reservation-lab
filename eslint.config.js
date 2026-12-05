import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import eslintConfigPrettier from 'eslint-config-prettier'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default defineConfig([
  // Generated or build output: ESLint should never look at these.
  globalIgnores([
    'src/routeTree.gen.ts',
    'dist/',
    '.output/',
    'infra/cdk.out/',
    '.tanstack/',
  ]),

  // Core JavaScript rules for every file.
  js.configs.recommended,

  // TypeScript rules, limited to TS files. This is the non-type-checked set:
  // fast, and `npm run typecheck` already covers type errors. It also turns off
  // core rules that TypeScript itself handles better (such as no-undef).
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended],
  },

  // React rules, limited to files that contain JSX or hooks.
  {
    files: ['**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },

  // Accessibility rules, limited to JSX files.
  {
    files: ['**/*.tsx'],
    extends: [jsxA11y.flatConfigs.recommended],
  },

  // Browser-reachable code must not use Node-only globals or modules. The
  // shared tsconfig has to include Node types (scripts and src/server need
  // them), and TypeScript can't keep them out of other files in the same
  // project, so this rule enforces it. Server-only code lives in src/server/.
  {
    files: [
      'src/components/**',
      'src/routes/**',
      'src/lib/**',
      'src/styles/**',
    ],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'process',
          message: 'Node-only. Read configuration in src/server/.',
        },
        { name: 'Buffer', message: 'Node-only. Use it in src/server/.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'Node-only module.' },
            {
              group: ['pg'],
              message: 'Database access belongs in src/server/.',
            },
          ],
        },
      ],
    },
  },

  // Must stay last: turns off ESLint formatting rules that would fight with
  // Prettier, which owns formatting.
  eslintConfigPrettier,
])
