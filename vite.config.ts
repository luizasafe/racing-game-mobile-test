import { defineConfig } from 'vite';

export default defineConfig({
  // O nome abaixo corresponde ao repositório de teste combinado.
  // Se o nome do repositório mudar, atualize este caminho também.
  base: process.env.GITHUB_ACTIONS ? '/racing-game-mobile-test/' : '/',
});
