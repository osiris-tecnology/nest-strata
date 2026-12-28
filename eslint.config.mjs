import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import unicorn from 'eslint-plugin-unicorn';
import promise from 'eslint-plugin-promise';
import prettier from 'eslint-plugin-prettier';
import { FlatCompat } from '@eslint/eslintrc';
import importPlugin from 'eslint-plugin-import';
import noSecrets from 'eslint-plugin-no-secrets';
import tsParser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import prettierConfig from 'eslint-config-prettier';
import perfectionist from 'eslint-plugin-perfectionist';
import unusedImports from 'eslint-plugin-unused-imports';
import typescriptEslint from '@typescript-eslint/eslint-plugin';
import preferArrowFunctions from 'eslint-plugin-prefer-arrow-functions';
import noRelativeImportPaths from 'eslint-plugin-no-relative-import-paths';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';

const compat = new FlatCompat({
  allConfig: js.configs.all,
  baseDirectory: import.meta.dirname,
  recommendedConfig: js.configs.recommended,
});

const IMPORT_GROUPS = {
  lib: ['^@/lib/*'],
  hooks: ['^@/hooks/*'],
  ui: ['^@/components/ui/*'],
  ink: ['^ink$', '^ink-*', '^ink/*'],
  components: ['^@/components/(?!ui/)*'],
  react: ['^react$', '^react-*', '^react/*'],
};

const config = [
  comments.recommended,

  ...compat.extends('airbnb'),

  // Turns off airbnb's formatting rules that fight Prettier.
  prettierConfig,

  {
    ignores: [
      'dist/**',
      'node_modules/**',
      // termcn registry code: copied verbatim and refreshed by `shadcn add`.
      'src/components/ui/**',
      'src/hooks/**',
      'src/lib/terminal-*.ts',
      'src/lib/terminal-themes/**',
    ],
  },

  {
    files: ['**/*.{js,mjs,ts,tsx}'],

    settings: {
      'react': {
        version: 'detect',
      },

      'import/resolver': {
        typescript: {
          project: 'tsconfig.json',
        },

        node: {
          extensions: ['.js', '.jsx', '.ts', '.tsx'],
        },
      },
    },

    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2024,
      sourceType: 'module',

      globals: {
        ...globals.node,
        Bun: 'readonly',
        JSX: 'readonly',
        React: 'readonly',
      },

      parserOptions: {
        project: ['tsconfig.eslint.json'],
        ecmaFeatures: {
          jsx: true,
        },
      },
    },

    plugins: {
      react,
      promise,
      unicorn,
      prettier,
      perfectionist,
      'import': importPlugin,
      'no-secrets': noSecrets,
      'react-hooks': reactHooks,
      'unused-imports': unusedImports,
      '@typescript-eslint': typescriptEslint,
      'prefer-arrow-functions': preferArrowFunctions,
      'no-relative-import-paths': noRelativeImportPaths,
    },

    rules: {
      'quotes': 'off',
      'indent': 'off',
      'no-console': 'error',
      'sort-imports': 'off',
      'no-unused-vars': 'off',
      'unicorn/no-null': 'off',
      'no-else-return': 'error',
      'react/jsx-indent': 'off',
      // TypeScript already checks return paths; this one flags every
      // useEffect that only returns a cleanup on some branches.
      'consistent-return': 'off',
      'promise/no-native': 'off',
      'promise/avoid-new': 'warn',
      'react/jsx-no-undef': 'off',
      'operator-linebreak': 'off',
      'prettier/prettier': 'error',
      'react/jsx-max-depth': 'off',
      'promise/no-nesting': 'warn',
      'no-inline-comments': 'error',
      'react/jsx-sort-props': 'off',
      'object-curly-newline': 'off',
      'promise/valid-params': 'warn',
      'react/jsx-uses-vars': 'error',
      'no-warning-comments': 'error',
      'react/jsx-no-literals': 'off',
      'promise/param-names': 'error',
      'function-paren-newline': 'off',
      'react/hook-use-state': 'error',
      'react/jsx-uses-react': 'error',
      'promise/always-return': 'error',
      'react/jsx-curly-newline': 'off',
      'no-secrets/no-secrets': 'error',
      'promise/no-return-wrap': 'error',
      'promise/no-new-statics': 'error',
      'react/no-array-index-key': 'off',
      'implicit-arrow-linebreak': 'off',
      'react/react-in-jsx-scope': 'off',
      'promise/catch-or-return': 'error',
      'unicorn/no-keyword-prefix': 'off',
      'unicorn/no-array-for-each': 'off',
      'unicorn/no-nested-ternary': 'off',
      'import/no-default-export': 'error',
      'react/jsx-no-leaked-render': 'off',
      'react/require-default-props': 'off',
      'react-hooks/exhaustive-deps': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'unicorn/no-static-only-class': 'off',
      'react/jsx-props-no-spreading': 'off',
      'import/prefer-default-export': 'off',
      'react/prefer-read-only-props': 'off',
      'promise/no-return-in-finally': 'warn',
      'arrow-parens': ['error', 'as-needed'],
      'promise/no-multiple-resolved': 'error',
      'react/jsx-curly-brace-presence': 'off',
      'promise/no-promise-in-callback': 'warn',
      'promise/no-callback-in-promise': 'warn',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      'arrow-body-style': ['error', 'as-needed'],
      'react/jsx-one-expression-per-line': 'off',
      'unused-imports/no-unused-imports': 'error',
      '@typescript-eslint/no-misused-promises': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      'react/jsx-no-constructed-context-values': 'off',
      'quote-props': ['error', 'consistent-as-needed'],
      '@typescript-eslint/consistent-indexed-object-style': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@eslint-community/eslint-comments/no-use': ['error', { allow: [] }],

      'import/consistent-type-specifier-style': ['error', 'prefer-inline'],

      // shadcn/termcn convention: kebab-case file names.
      'unicorn/filename-case': [
        'error',
        {
          case: 'kebabCase',
        },
      ],

      'import/no-duplicates': [
        'error',
        {
          'prefer-inline': true,
        },
      ],

      'import/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: true,
        },
      ],

      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
        },
      ],

      'perfectionist/sort-enums': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
        },
      ],

      'perfectionist/sort-exports': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
        },
      ],

      'react/jsx-filename-extension': [
        'error',
        {
          extensions: ['.js', '.ts', '.jsx', '.tsx'],
        },
      ],

      'perfectionist/sort-union-types': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
        },
      ],

      'perfectionist/sort-named-imports': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
        },
      ],

      'perfectionist/sort-named-exports': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
        },
      ],

      'perfectionist/sort-array-includes': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
        },
      ],

      'no-relative-import-paths/no-relative-import-paths': [
        'error',
        { prefix: '@', rootDir: 'src', allowSameFolder: true },
      ],

      'react/function-component-definition': [
        'error',
        {
          namedComponents: 'arrow-function',
          unnamedComponents: 'arrow-function',
        },
      ],

      'import/extensions': [
        'error',
        'ignorePackages',
        {
          js: 'never',
          ts: 'never',
          jsx: 'never',
          tsx: 'never',
        },
      ],

      'perfectionist/sort-jsx-props': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
          groups: ['multiline', 'unknown', 'shorthand'],
        },
      ],

      'unused-imports/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'after-used',
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
        },
      ],

      'perfectionist/sort-objects': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
          groups: ['id', 'unknown'],

          customGroups: {
            id: '^id$',
          },
        },
      ],

      'lines-between-class-members': [
        'error',
        {
          enforce: [
            {
              prev: 'method',
              next: 'method',
              blankLine: 'always',
            },
          ],
        },
      ],

      'perfectionist/sort-object-types': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
          groups: ['id', 'unknown'],

          customGroups: {
            id: '^id$',
          },
        },
      ],

      'prefer-arrow-functions/prefer-arrow-functions': [
        'error',
        {
          singleReturnOnly: false,
          disallowPrototype: false,
          returnStyle: 'unchanged',
          allowNamedFunctions: false,
          classPropertiesAllowed: false,
        },
      ],

      'unicorn/prevent-abbreviations': [
        'error',
        {
          replacements: {
            ref: {
              reference: false,
            },

            args: {
              arguments: false,
            },

            env: {
              environment: false,
            },

            props: {
              properties: false,
            },
          },
        },
      ],

      'perfectionist/sort-classes': [
        'error',
        {
          order: 'asc',
          type: 'line-length',

          groups: [
            'index-signature',
            'static-property',
            'private-property',
            'property',
            'constructor',
            'static-method',
            'private-method',
            ['get-method', 'set-method'],
            'method',
            'unknown',
          ],
        },
      ],

      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'variable',
          format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
        },
        {
          types: ['function'],
          selector: 'variable',
          format: ['PascalCase', 'camelCase'],
        },
        {
          selector: 'typeAlias',
          format: ['PascalCase'],
        },
        {
          types: ['boolean'],
          selector: 'variable',
          format: ['PascalCase'],
          prefix: ['is', 'should', 'has', 'can', 'did', 'will'],
        },
      ],

      'perfectionist/sort-imports': [
        'error',
        {
          order: 'asc',
          type: 'line-length',

          newlinesBetween: 'always',

          customGroups: {
            type: IMPORT_GROUPS,
            value: IMPORT_GROUPS,
          },
          groups: [
            'side-effect',
            'type',
            'react',
            'ink',
            ['builtin', 'external'],
            'components',
            'ui',
            'hooks',
            'lib',
            'internal',
            'internal-type',
            ['parent-type', 'sibling-type', 'index-type'],
            ['parent', 'sibling', 'index'],
            'object',
            'unknown',
          ],
        },
      ],

      'padding-line-between-statements': [
        'error',
        {
          prev: '*',
          next: 'try',
          blankLine: 'always',
        },
        {
          next: '*',
          prev: 'try',
          blankLine: 'always',
        },
        {
          next: '*',
          prev: 'var',
          blankLine: 'always',
        },
        {
          prev: '*',
          next: 'throw',
          blankLine: 'always',
        },
        {
          prev: '*',
          next: 'return',
          blankLine: 'always',
        },
        {
          prev: '*',
          next: 'export',
          blankLine: 'always',
        },
        {
          prev: '*',
          next: 'block-like',
          blankLine: 'always',
        },
        {
          next: '*',
          prev: 'block-like',
          blankLine: 'always',
        },
      ],
    },
  },

  {
    files: ['eslint.config.mjs', 'commitlint.config.ts', 'knip.config.ts'],

    rules: {
      'quote-props': 'off',
      'import/no-default-export': 'off',
    },
  },

  {
    // Key order is display order (help hints, theme list).
    files: ['src/lib/shortcuts.ts', 'src/lib/themes.ts'],

    rules: {
      'perfectionist/sort-objects': 'off',
    },
  },

  {
    files: ['**/**.d.ts'],

    rules: {
      'no-unused-vars': 'off',
      'import/no-default-export': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/naming-convention': 'off',
      '@typescript-eslint/no-empty-interface': 'off',
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
];

export default config;
