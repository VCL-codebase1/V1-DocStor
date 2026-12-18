import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBaseEslintConfig } from '@v1-docstor/config/eslint/base';

export default createBaseEslintConfig({
  tsconfigRootDir: dirname(fileURLToPath(import.meta.url)),
});
