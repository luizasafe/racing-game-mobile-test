# Racing Game — Mobile Workflow Test 01

Este repositório é somente uma prova técnica do fluxo de desenvolvimento pelo iPhone.

## O que valida

- GitHub como repositório central.
- Build de TypeScript + Vite na nuvem via GitHub Actions.
- Renderização 3D com Three.js no Safari do iPhone.
- Publicação automática no GitHub Pages.

## Publicação

O workflow `.github/workflows/deploy.yml` constrói o projeto e publica a pasta `dist` sempre que houver push na branch `main`.

No GitHub, abra **Settings → Pages** e selecione **GitHub Actions** como Source.

O repositório de teste deve se chamar `racing-game-mobile-test`, pois esse nome está configurado em `vite.config.ts`.

Este teste não contém a física nem os sistemas do jogo final.
