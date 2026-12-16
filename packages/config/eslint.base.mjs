import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/**
 * Shared ESLint 9 flat configuration for TypeScript workspace packages.
 * @param {{ tsconfigRootDir?: string }} [options]
 * @returns {import("eslint").Linter.Config[]}
 */
export function createBaseEslintConfig(options = {}) {
  const { tsconfigRootDir } = options;

  return tseslint.config(
    {
      ignores: ['dist/**', '.next/**', 'out/**', 'coverage/**', 'node_modules/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    ...(tsconfigRootDir
      ? [
          {
            languageOptions: {
              parserOptions: {
                tsconfigRootDir,
              },
            },
          },
        ]
      : []),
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
