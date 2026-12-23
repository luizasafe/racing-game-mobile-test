import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const commitId = process.env.GITHUB_SHA || 'local';

export default defineConfig({
  // O nome abaixo corresponde ao repositório de teste combinado.
  // Se o nome do repositório mudar, atualize este caminho também.
  base: process.env.GITHUB_ACTIONS ? '/racing-game-mobile-test/' : '/',
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __COMMIT_ID__: JSON.stringify(commitId),
  },
  plugins: [{
    name: 'emit-build-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: packageJson.version, commitId }),
      });
    },
  }],
});
