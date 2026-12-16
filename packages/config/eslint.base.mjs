import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/**
 * Shared ESLint 9 flat configuration for TypeScript workspace packages.
 * @returns {import("eslint").Linter.Config[]}
 */
export function createBaseEslintConfig() {
  return tseslint.config(
    {
      ignores: ['dist/**', '.next/**', 'out/**', 'coverage/**', 'node_modules/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': [
          'warn',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
        ],
      },
    },
    eslintConfigPrettier,
  );
}

export default createBaseEslintConfig;
