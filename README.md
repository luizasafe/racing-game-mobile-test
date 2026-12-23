# 🏁 Racing Lab

**Um projeto experimental de corrida 3D para iPhone.**

O Racing Lab está sendo desenvolvido com foco em uma experiência de condução 3D no iPhone, usando tecnologias web e uma arquitetura que poderá evoluir junto com o jogo.

> A versão atual e o histórico estão no [CHANGELOG.md](./CHANGELOG.md).

[**Abrir o Racing Lab**](https://luizasafe.github.io/racing-game-mobile-test/)

---

## Sobre o projeto

O jogo roda no Safari do iPhone, na horizontal. Já tem física de veículo, direção por toque ou inclinação, voltas cronometradas e a pista de Interlagos com traçado real, ainda sem relevo.

## Tecnologias

- **TypeScript** — lógica e estrutura do projeto.
- **Three.js** — renderização 3D com WebGL.
- **Vite** — desenvolvimento e build.
- **HTML e CSS** — interface e adaptação para telas móveis.
- **GitHub Actions** — build e publicação automatizados.
- **GitHub Pages** — hospedagem da versão de demonstração.

## Executar localmente

Requisitos: Node.js e npm.

```bash
npm install
npm run dev
```

Para gerar a versão de produção:

```bash
npm run build
npm run preview
```

## Publicação

A versão de demonstração é publicada pelo GitHub Pages. Commits enviados à branch `main` acionam o workflow em `.github/workflows/deploy.yml`, que executa o build e publica o conteúdo gerado em `dist/`.

**Demonstração:** https://luizasafe.github.io/racing-game-mobile-test/

## Histórico de versões

As entregas e mudanças relevantes estão documentadas no [CHANGELOG.md](./CHANGELOG.md).

## Créditos

- Traçado de Interlagos derivado de [TUMFTM/racetrack-database](https://github.com/TUMFTM/racetrack-database), sob [LGPL-3.0](./licenses/LGPL-3.0.txt), com dados © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Os dados foram reamostrados e suavizados.

---

*Racing Lab — projeto em desenvolvimento.*
