import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import unicorn from 'eslint-plugin-unicorn';
import promise from 'eslint-plugin-promise';
import { FlatCompat } from '@eslint/eslintrc';
import importPlugin from 'eslint-plugin-import';
import stylistic from '@stylistic/eslint-plugin';
import noSecrets from 'eslint-plugin-no-secrets';
import tsParser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import prettierConfig from 'eslint-config-prettier';
import perfectionist from 'eslint-plugin-perfectionist';
import unusedImports from 'eslint-plugin-unused-imports';
import typescriptEslint from '@typescript-eslint/eslint-plugin';
import { fixupConfigRules, fixupPluginRules } from '@eslint/compat';
import preferArrowFunctions from 'eslint-plugin-prefer-arrow-functions';
import noRelativeImportPaths from 'eslint-plugin-no-relative-import-paths';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';

const compat = new FlatCompat({
  allConfig: js.configs.all,
  baseDirectory: import.meta.dirname,
  recommendedConfig: js.configs.recommended,
});

const projectRules = {
  rules: {
    'no-comments': {
      meta: {
        schema: [],
        type: 'suggestion',
        messages: {
          comment: 'Remove the comment and make the names explain the code',
        },
      },

      create: context => ({
        Program: () => {
          context.sourceCode.getAllComments().forEach(comment => {
            if (comment.type !== 'Shebang') {
              context.report({ loc: comment.loc, messageId: 'comment' });
            }
          });
        },
      }),
    },
  },
};

const IMPORT_GROUPS = [
  { groupName: 'lib', elementNamePattern: '^@/lib/*' },
  { groupName: 'hooks', elementNamePattern: '^@/hooks/*' },
  { groupName: 'ui', elementNamePattern: '^@/components/ui/*' },
  { groupName: 'ink', elementNamePattern: ['^ink$', '^ink-*', '^ink/*'] },
  { groupName: 'components', elementNamePattern: '^@/components/(?!ui/)*' },
  {
    groupName: 'react',
    elementNamePattern: ['^react$', '^react-*', '^react/*'],
  },
];

const config = [
  comments.recommended,

  ...fixupConfigRules(compat.extends('airbnb')),

  prettierConfig,

  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'src/components/ui/**',
      'src/hooks/**',
      'src/lib/terminal-*.ts',
      'src/lib/terminal-themes/**',
    ],
  },

  {
    files: ['**/*.{js,mjs,ts,tsx}'],

    settings: {
      'import/core-modules': ['bun:test'],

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
      promise,
      unicorn,
      perfectionist,
      'project': projectRules,
      '@stylistic': stylistic,
      'no-secrets': noSecrets,
      'react-hooks': reactHooks,
      'unused-imports': unusedImports,
      'react': fixupPluginRules(react),
      '@typescript-eslint': typescriptEslint,
      'import': fixupPluginRules(importPlugin),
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
      'consistent-return': 'off',
      'promise/no-native': 'off',
      'promise/avoid-new': 'warn',
      'react/jsx-no-undef': 'off',
      'operator-linebreak': 'off',
      'react/jsx-max-depth': 'off',
      'promise/no-nesting': 'warn',
      'react/jsx-sort-props': 'off',
      'object-curly-newline': 'off',
      'project/no-comments': 'error',
      'promise/valid-params': 'warn',
      'react/jsx-uses-vars': 'error',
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
      'no-empty': ['error', { allowEmptyCatch: true }],
      '@typescript-eslint/no-floating-promises': 'off',
      'react/jsx-no-constructed-context-values': 'off',
      '@typescript-eslint/consistent-indexed-object-style': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@eslint-community/eslint-comments/no-use': ['error', { allow: [] }],

      'import/consistent-type-specifier-style': ['error', 'prefer-inline'],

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

      'id-length': [
        'error',
        {
          min: 2,
          exceptions: ['_'],
          properties: 'never',
          exceptionPatterns: ['^[A-Z]$'],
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
          groups: ['multiline-prop', 'unknown', 'shorthand-prop'],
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

      '@stylistic/lines-between-class-members': [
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

      'perfectionist/sort-objects': [
        'error',
        {
          order: 'asc',
          type: 'line-length',
          groups: ['id', 'unknown'],

          customGroups: [
            {
              groupName: 'id',
              elementNamePattern: '^id$',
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

          customGroups: [
            {
              groupName: 'id',
              elementNamePattern: '^id$',
            },
          ],
        },
      ],

      'unicorn/name-replacements': [
        'error',
        {
          replacements: {
            ref: {
              reference: false,
            },

            args: {
              arguments: false,
            },

            repo: {
              repository: false,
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
          newlinesBetween: 1,

          type: 'line-length',

          customGroups: IMPORT_GROUPS,
          groups: [
            'side-effect',
            'type-import',
            'react',
            'ink',
            ['builtin', 'external'],
            'components',
            'ui',
            'hooks',
            'lib',
            'internal',
            'type-internal',
            ['type-parent', 'type-sibling', 'type-index'],
            ['parent', 'sibling', 'index'],
            'ts-equals-import',
            'unknown',
          ],
        },
      ],

      '@stylistic/padding-line-between-statements': [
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
    files: ['*.config.{ts,mjs}'],

    rules: {
      'import/no-default-export': 'off',
    },
  },

  {
    files: ['release.config.mjs'],

    rules: {
      'no-template-curly-in-string': 'off',
    },
  },

  {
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
