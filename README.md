# 🏁 Racing Lab

**Um projeto experimental de corrida 3D para iPhone.**

O Racing Lab está sendo desenvolvido com foco em uma experiência de condução 3D no iPhone, usando tecnologias web e uma arquitetura que poderá evoluir junto com o jogo.

> A versão atual e o histórico estão no [CHANGELOG.md](./CHANGELOG.md).

[**Abrir o Racing Lab**](https://luizasafe.github.io/racing-game-mobile-test/)

---

## Sobre o projeto

O jogo roda no Safari do iPhone, na horizontal. Já tem física de veículo, direção por toque ou inclinação, voltas cronometradas e as pistas de Interlagos, Monza, Nürburgring (circuito de GP) e Spa-Francorchamps, com relevo real.

## Tecnologias

- **TypeScript** — lógica e estrutura do projeto.
- **Three.js** — renderização 3D com WebGL.
- **Vite** — desenvolvimento e build.
- **PeerJS** — liga dois jogadores pela internet, sem servidor próprio.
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

Os colaboradores aparecem no jogo, no fim das Configurações.

- Traçados de Interlagos, Monza, Nürburgring e Spa derivados de [TUMFTM/racetrack-database](https://github.com/TUMFTM/racetrack-database), sob [LGPL-3.0](./licenses/LGPL-3.0.txt), com dados © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Os dados foram reamostrados e suavizados.
- Centro e larguras de Interlagos medidos em imagens CBERS-4A/WPM do [INPE](http://www.obt.inpe.br/OBT/assuntos/catalogo-cbers-amz-1), sob [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- Altitudes do terreno derivadas do Copernicus DEM GLO-30, © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido no âmbito do COPERNICUS pela União Europeia e ESA; todos os direitos reservados. Suavizadas e reamostradas.
- Altura e inclinação lateral do asfalto de Interlagos derivadas do levantamento a laser de 2017 da [Prefeitura de São Paulo (GeoSampa)](https://registry.opendata.aws/pmsp-lidar/), sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (o registro da AWS indica GPL-3.0), recortadas e suavizadas. Os números derivados, em `src/tracks/interlagosData.ts`, seguem a mesma licença.
- Altitudes do asfalto de Monza derivadas da telemetria do GP da Itália de 2025, por [FastF1](https://github.com/theOehrly/Fast-F1) e [TracingInsights](https://github.com/TracingInsights-Archive/2025) (Apache-2.0). As de Spa, do GP da Bélgica de 2025. As de Nürburgring, do GP de Eifel de [2020](https://github.com/TracingInsights-Archive/2020). Posição das arquibancadas: Overture Maps.
- Prédios, bosques e lago derivados de [Overture Maps](https://overturemaps.org/), que inclui dados © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Simplificados. Os arquivos `src/tracks/interlagosData.ts`, `src/tracks/nurburgringData.ts` e `src/tracks/spaData.ts` ficam sob ODbL na parte derivada desses dados.

---

*Racing Lab — projeto em desenvolvimento.*
