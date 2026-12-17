import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBaseEslintConfig } from './eslint.base.mjs';

export default createBaseEslintConfig({
  tsconfigRootDir: dirname(fileURLToPath(import.meta.url)),
});
