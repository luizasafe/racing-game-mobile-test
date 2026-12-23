# 🏁 Racing Lab

**Um projeto experimental de corrida 3D para iPhone.**

O Racing Lab está sendo desenvolvido com foco em uma experiência de condução 3D no iPhone, usando tecnologias web e uma arquitetura que poderá evoluir junto com o jogo.

> **Versão atual: v0.1.0** · Primeira versão técnica

[**Abrir o Racing Lab**](https://luizasafe.github.io/racing-game-mobile-test/)

---

## Sobre o projeto

Este repositório começou como uma prova técnica do fluxo de desenvolvimento e publicação pelo iPhone. Ele já conta com uma cena 3D executada no Safari, layout adaptado para a orientação horizontal e uma preparação inicial para instalação como PWA.

O protótipo ainda está no começo: **não possui pista jogável, física veicular ou sistema de corrida implementados**.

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

- **v0.1.0** — fundação técnica, primeira cena 3D, layout mobile, diagnóstico de desempenho e preparação PWA.

## Próximas etapas

- Criar uma pista 3D.
- Implementar uma câmera de perseguição.
- Desenvolver um veículo mais detalhado.
- Adicionar controles por toque.
- Iniciar a física e a pilotagem.

O roadmap completo e as decisões de arquitetura são mantidos na documentação do projeto.

---

*Racing Lab — projeto em desenvolvimento.*
