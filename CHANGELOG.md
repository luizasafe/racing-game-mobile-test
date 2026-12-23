# Histórico de versões — Racing Lab

## [0.3.0] — 2026-12-23
**Status: publicada — validação funcional e de desempenho pendente no iPhone**

- Integração inicial do Rapier 3D.
- Veículo com chassi rígido e quatro suspensões/rodas simuladas por raycasts.
- Física em passo fixo de 60 Hz, com acumulador e estado interpolado para renderização.
- Controles touch simultâneos: esquerda, direita, acelerador e freio.
- Botão de reinício, indicador de velocidade e câmera de perseguição.
- Barreiras físicas nas bordas interna e externa da pista.
- Bloqueio de zoom, seleção e rolagem durante a pilotagem.

### Validação
- Build TypeScript/Vite: aguardando execução do GitHub Actions após a publicação.
- Deploy GitHub Pages: aguardando execução do workflow.
- Teste no iPhone: pendente.
- Completar uma volta sem atravessar barreiras: pendente.
- Meta de aproximadamente 60 FPS durante a pilotagem: pendente de medição no iPhone.

## [0.2.0] — 2026-12-23
**Status: publicada e validada visualmente pelo usuário**

- Circuito oval 3D procedural com asfalto, zebras, marcações, barreiras, gramado e árvores.
- Carro de demonstração aprimorado.
- Câmera de perseguição suavizada.

### Validação
- GitHub Actions: build e deploy concluídos com sucesso (run #16).
- Usuário confirmou visualmente a pista, o carro e a câmera no iPhone.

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

---

## Convenção de versionamento
- **MAJOR**: grande marco ou versão completa com mudanças incompatíveis.
- **MINOR**: nova funcionalidade ou etapa relevante concluída.
- **PATCH**: correções e ajustes sem nova funcionalidade principal.

A versão é atualizada na publicação de cada etapa para facilitar a conferência do deploy. O changelog distingue publicação de validação funcional e de desempenho.
