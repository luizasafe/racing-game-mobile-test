# Histórico de versões — Racing Lab

## [0.1.0] — 2026-12-23
**Status: concluída — primeira versão técnica**

- Fundação do projeto com Vite, TypeScript e Three.js.
- Primeira cena 3D renderizada no iPhone via Safari.
- Layout responsivo para orientação horizontal.
- Tela de orientação para solicitar rotação quando o iPhone está na vertical.
- Diagnóstico de desempenho com FPS, tempo médio de quadro, resolução, pixel ratio, chamadas e triângulos.
- Preparação para instalação como PWA pela Tela de Início do iOS.

### Validação
- Renderização WebGL 2 confirmada no iPhone.
- Teste reportado pelo usuário: 60 FPS na cena inicial simplificada.
- Layout landscape e aviso portrait confirmados visualmente pelo usuário.

### Próximos passos
- Construir pista 3D.
- Implementar câmera de perseguição.
- Criar modelo de veículo mais detalhado.
- Desenvolver controles touch e física de condução.

---

## Convenção de versionamento
- **MAJOR**: grande marco ou versão completa com mudanças incompatíveis.
- **MINOR**: nova funcionalidade ou etapa relevante concluída.
- **PATCH**: correções e ajustes sem nova funcionalidade principal.

A versão só deve avançar quando uma entrega estiver concluída e validada. Commits intermediários não alteram automaticamente a versão.
