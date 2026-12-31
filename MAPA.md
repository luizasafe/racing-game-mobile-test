# Mapa do código — Racing Lab

Onde fica cada coisa do jogo (versão 0.125.0). Confira aqui antes de mexer em algo grande.
Os caminhos são de `src/`. O arquivo de entrada é `src/main.ts`, que liga tudo.

## Menus e telas
- Visual do jogo (cores, fonte, luz e margens do recorte do iPhone: `--side-left` e `--side-right`; o laranja cheio do botão principal do lobby e do campeonato: `--go-fill` e `--go-edge`): `src/ui/theme.css`. Botões de texto e o traço de luz de todas as telas: `src/ui/light.css` (feedback de scale + brilho ao tocar, focar ou selecionar com controle; no fim: com controle ou teclado o traço acompanha o botão marcado; botão principal novo entra nessa regra). Chave de duas palavras: `src/ui/switchWords.ts`. Ícones: `src/ui/icons.ts`. Tela nova usa as variáveis de `theme.css`.
- Menu inicial: `src/ui/RaceStart.ts` e `.css`; a fila de modos (arrasto, toque, setas) é `src/ui/ModeRow.ts`. Modo novo entra na lista `modes` de `RaceStart.ts`. Quadro da corrida na pausa: `menu.summary` em `main.ts`.
- Lobby, o fundo dos menus: `src/lobby/Lobby.ts` (cena, câmera, carros, giro por modo em `POSE`, reflexo, qualidade) e `showroom.ts` (a imagem da garagem, o recorte dela na tela e a cor do céu de cada modo, na ordem dos modos do menu). O que ele mostra em cada tela: `lobbyView` em `main.ts`. No menu inicial, traçado, próximo evento, melhor volta e ficha do carro: `showroomHud.ts` e `showroom.css`. Imagens em `src/lobby/assets` (`showroom.webp` e a máscara do céu, `showroom-sky.webp`). A sala antiga (`room.ts`, `trackLight.ts`, `moods.ts`, `light-*.webp`) só é montada para o carro a refletir.
- Transição de tela inteira: `src/ui/ScreenTransition.ts` e `.css`; para usar em uma tela nova, chame `travel` em `main.ts`.
- Tela de carregamento: `#boot` em `index.html` (estilo junto, aparece antes do jogo); quem a apaga é `finishBoot` em `main.ts`.
- Cartão de pista do lobby (sorteio e desenhos; pista nova entra em `OUTLINES`): `src/lobby/trackOutlines.ts`; desenho e animação em `showroomHud.ts`.
- Escolha do carro da corrida rápida: `src/lobby/GarageScreen.ts` e `.css`.
- `garageView` (`src/career/garageCamera.ts`) só aparece se o lobby não carregar e no Editar layout.
- Abertura, troca de carro e tela inicial: `src/main.ts` (lê `?carro=antigo` para o carro clássico).
- Configuração da corrida (pista, voltas, adversários, dificuldade, classificação, posição de largada, clima, horário): as linhas são montadas em `main.ts` (`raceSetup.addChoice`/`addStepper`; `syncSetup` esconde o que não vale), na tela `src/ui/RaceSetup.ts` e `RaceSetup.css`. O que cada escolha faz na largada está em `lineUp` (`main.ts`).
- Menu de pausa (engrenagem ou Start): `src/ui/SettingsMenu.ts`. Primeira tela: retomar, configurações, amigos e voltar ao menu. As categorias das configurações estão em `CATEGORIES`; o que entra em cada uma é montado em `src/main.ts` (`menu.add` e `menu.addAction`). Controles é dividida por aparelho (controle, mouse, teclado, celular) em `src/ui/ControlSettings.ts`.
- Créditos (colaboradores, dados, música e fonte): `src/ui/Credits.ts` e `.css`, página `credits` do `SettingsMenu`, pelo link discreto no fim das Configurações. Colaborador novo entra em `PEOPLE`.
- Pergunta "Tem certeza?" antes de reiniciar: `src/ui/RestartConfirm.ts` e `.css`. Abre por `askRestart` em `main.ts`, usado por REINICIAR (menu de pausa) e pelo Select do controle; NÃO vem marcado.
- Editar layout (arrastar e redimensionar o que está na tela): `src/ui/LayoutEditor.ts` e `.css`, aberto em Configurações > Tela e câmera. Um botão ou painel novo na pista entra em `PIECES` para poder ser movido.
- Opções de gráficos e do lobby: `src/ui/GraphicsOptions.ts`. Cor e número do carro: `src/ui/CarColour.ts` (carro com cor própria entra em `SIGNATURE`); a equipe com o número escolhido sai de `teamFor` (`vehicles/carColours.ts`). O número só é pintado nos GT3.
- Dificuldade: `src/racing/Difficulty.ts` (`DifficultyPicker`).
- Tela de instalação (no celular): `src/ui/InstallGate.ts`.
- Modo tomada de tempo, painel: `src/ui/TimeTrialPanel.ts`. Classificação, painel: `src/ui/QualifyingPanel.ts`.
- Sala online, código e lista de jogadores: `src/online/OnlinePanel.ts`.

## Fluxo da corrida
- Escolha no `RaceSetup` → classificação opcional (`src/racing/Qualifying.ts`) → luzes de largada (`src/ui/RaceStart.ts`).
- Corrida com voltas e posições: `src/racing/RaceSession.ts` (lugar do grid em `startPosition`, lido no primeiro quadro andando). Resultado, com a linha "Posições" (some quando a largada é lado a lado): `src/ui/RaceResultPanel.ts`. Quando o jogador vence, confete CSS leve cai por ~4 s e some sozinho (sem canvas ou Three.js).
- Cronômetro de voltas e setores: `src/racing/LapTimer.ts` (também os tempos, as cores e os recordes de setor mostrados na tela), `SectorClock.ts`, `SectorProfile.ts` (setores do adversário adaptativo).
- Radar de velocidade no fim da reta principal: passagem e recorde em `src/racing/speedTrap.ts` (distância em `speedTrap`, de `trackConfigs.ts`), aviso em `src/ui/SpeedTrapPanel.ts`, placa na pista em `src/tracks/TrackScene.ts`.
- Posição na pista (metros desde a linha): `src/racing/trackPosition.ts`.
- Tomada de tempo sozinho ou com um amigo como fantasma: `src/racing/TimeTrial.ts`, `trialHistory.ts`.
- Flashback (voltar até 10 s, 3 usos): `src/racing/Flashback.ts` (pontos guardados e fases) e `src/ui/FlashbackPanel.ts` (botão, barra e contagem). O que volta é juntado em `takeMoment` (`main.ts`): cada parte com estado de corrida tem um `remember()`. Campo novo que muda durante a corrida precisa entrar no `remember()` da classe dele. Onde vale: `flashbackAllowed` (`main.ts`).

## Carreira
- Categorias, carros e provas (dados): `src/career/careerData.ts`. Para um carro ou uma prova nova, comece aqui.
- Telas (categorias, provas, garagem, melhorias): `src/career/CareerPanel.ts` e `CareerPanel.css`. A Carreira abre no campeonato (`open` e `firstTab`); VOLTAR leva às categorias. L1/R1 trocam de aba: `tab` nas ações do controle (`main.ts`) e `stepTab` no painel. A tabela do campeonato é montada em `seasonScreen`. Toda tela tem um botão principal (`.setup-go`): LARGAR, ou CONTINUAR (`continueButton`) onde não se larga.
- Acerto do carro no Campeonato GT3 (asa, freio, marchas, suspensão e pressão dos pneus): níveis, textos e números em `SETUP` (`src/physics/carSetup.ts`); o nível do meio não muda nada, e `tunedCar` devolve o próprio carro de `CARS`. Tela em `src/career/SetupScreen.ts` e `.css`, usada na aba Acerto (`CareerPanel.ts`) e na janela do box (`SetupWindow`). Guardado por pista em `setups` (`CareerProgress.ts`) e posto no carro em `lineUp` (`main.ts`), só no campeonato. Os rivais usam sempre o carro padrão, sem acerto: o modelo da equipe no campeonato, cada modelo com a sua linha ideal (`useCar` e `lineFor`, em `RivalPack.ts`); por isso há duas linhas ideais em `BrakingGuide.ts`: `line`, dos rivais, e `playerLine`, do jogador (guia, ajudas e volta lançada). Volta com acerto não ensina o rival que aprende (`watch`, em `Rival.ts`). Mexeu nos números: medir com um `RivalDriver` sozinho, com a linha do carro acertado, nas quatro pistas.
- Classificação do campeonato (Q1, Q2 e Q3): regras, relógio, saídas e tempos em `src/racing/KnockoutQualifying.ts` (com o jogador no box os rivais andam só na conta, por `lapPace`; com ele na pista, valem os carros de verdade: `openSession`, `send` e `recall` em `RivalPack.ts`); box e faixa da pista em `src/ui/KnockoutPanel.ts`; ligação em `main.ts` (`startKnockout`, `leaveBox`, `backToBox`, `knockoutGo`). A volta lançada usa um segundo `TimeTrial` (`flyingStart`). Duração, corte e quantos na pista: constantes no alto de `KnockoutQualifying.ts`.
- Campeonato GT3: pistas em `CHAMPIONSHIP_TRACKS`, duas corridas em cada (a 1ª com classificação, a 2ª larga na chegada da 1ª: `startCareerRace` em `main.ts`); equipes, pinturas, patrocinadores, carro fixo e força de cada uma (`power`, posta no carro por `teamCar` e no ritmo do rival por `PACE_EDGE`) em `src/racing/teams.ts`; a equipe do jogador e as vagas dos pilotos de cada temporada ficam em `CareerProgress.ts` (`chooseTeam`, `newSeason`) e montam `TEAMS` por `joinTeam`; a escolha e a revelação do carro são `teamPicker` e `reveal` (`CareerPanel.ts`); chuva e horário sorteados e ajustes em `CareerProgress.ts` (`skyOf`); corridas em `championship` (`careerData.ts`), pontos (tabela da 1ª e da 2ª corrida) e desempate em `src/career/championship.ts`, ordens de chegada e troféus em `CareerProgress.ts` (`seasons`), tela em `seasonScreen` (`CareerPanel.ts`: cartões em `raceCard`, linha da temporada em `timeline`, resumo em `situation`; o traçado do cartão vem de `outline`, ligado em `main.ts`), chegada em `seasonResult` (`main.ts`). Quanto os rivais melhoram em cada prova, das três provas de GT3 à Decisão: `FIELD_STEPS` em `src/racing/RivalPack.ts`.
- Progresso salvo: `src/career/CareerProgress.ts`. Câmera da garagem: `garageCamera.ts`.
- Ligação com a corrida e troca de carro: `src/main.ts` (`useCar`, `openCareer`, `careerResult`).

## Física e carro
- Ficha de cada carro (peso, motor, marchas, freio motor, pneus): `src/physics/carSpecs.ts`. É o que se mexe para mudar ou criar um carro.
- Física de todos os carros, GT3 e Novatos: `src/physics/Gt3Vehicle.ts`. Base comum: `src/physics/VehicleBody.ts`. Motor, marchas e freio motor: `updateDrivetrain`; perda de força na marcha longa demais, só no manual: `LUGGING`.
- Carro clássico (só com `?carro=antigo`): `src/physics/ClassicVehicle.ts`.
- Vácuo atrás de outro carro (força, alcance e largura): `src/physics/slipstream.ts`. Quem junta os carros é `shareAir`, em `VehicleBody.ts`; fantasma fica de fora.
- Carro do amigo na corrida online: `src/physics/FriendVehicle.ts`.
- Diferenças entre os cinco GT3: `GT3_TRAITS` (`carSpecs.ts`), em relação ao primeiro (que não muda). Mexeu: medir com um `RivalDriver` sozinho nas quatro pistas, no difícil e no muito difícil; ele tem de ficar na pista (dar mais aderência só atrás o fez sair). O ponto forte de cada um está em `style` (`careerData.ts`), mostrado na garagem e na carreira.
- Limites usados pela linha ideal e pela ajuda de freio: `src/racing/carLimits.ts`, `racingLine.ts`.
- Ajudas de freio e direção: `src/racing/DrivingAssists.ts`. Linha de frenagem na pista: `src/racing/BrakingGuide.ts`.
- Aderência, seco ou molhado: `src/racing/roadGrip.ts`.
- Pneus e freios do Campeonato GT3 (temperatura, vida, perda de freio, sujeira fora do traçado): `src/racing/TyreSystem.ts`. A física mede o trabalho de cada roda em `strain` e obedece a `condition` (`Gt3Vehicle.ts`); nos outros modos `condition` fica em 1. A 2ª corrida de cada pista larga com os pneus da 1ª: `keepTyres` e `usedTyres` (`CareerProgress.ts`), postos no carro em `lineUp` (`main.ts`). Os rivais têm um `TyreSystem` cada um (`wear` em `RivalPack.ts`) e o piloto alivia conforme `tyreGrip` (`RivalDriver.ts`). Os avisos do engenheiro ficam em `TYRE_CALLS` (`RaceEngineer.ts`). A transferência de peso já sai da suspensão: não somar outra em `load`. Painel: `src/ui/TyrePanel.ts` e `.css`.

## Modelo do carro
- O que todo modelo oferece ao jogo: `src/vehicles/CarVisual.ts`.
- Hatches de Novatos: `src/vehicles/HatchCar.ts` (materiais, rodas, interior) e `hatchShape.ts` (medidas, estilo e peças; cada carro é uma entrada de `HATCHES`).
- GT3, forma e partes: `src/vehicles/Gt3Car.ts`, `carShape.ts`, `carParts.ts`, `carWheels.ts`, `bodyLoft.ts`.
- GT3 com carroceria em arquivo (Velkaro, Lacerta, Carmim e Vespera): é o mesmo `Gt3Car.ts` com `model`, e usa o interior do primeiro. Formas em `src/vehicles/assets/*.bin`, lidas por `bodyFile.ts` (carro novo entra em `FILES`); pintura em `velkaroLivery.ts`, `lacertaLivery.ts`, `carmimLivery.ts` e `vesperaLivery.ts`. Os arquivos são gerados fora do jogo pelos scripts `carro/velkaro/build.py`, `carro/lacerta/build.py`, `carro/carmim/build.py` e `carro/vespera/build.py` (estes dois partem de modelos do Tripo), na pasta do projeto. O Lacerta tem roda própria (`rim`) . Os de teto mais baixo que o interior (`LOW_ROOF`) mostram, por dentro, a lataria do primeiro GT3 (`inner`). Teste se um carro é GT3 com `isGt3` (`carSpecs.ts`). O código de cada modelo na corrida online é `BRAKE_CODE` (`FriendCar.ts`).
- Pintura e cores: `src/vehicles/gt3Livery.ts`, `carColours.ts`.
- Interior e painel: `src/vehicles/Gt3Cockpit.ts`, `cockpitDisplay.ts`, `cockpitTextures.ts`, `facePanel.ts`.
- Espelhos: `src/vehicles/CockpitMirrors.ts`.

## Adversário
- Carro e piloto do adversário: `src/racing/Rival.ts` e `RivalDriver.ts`.
- Grid com vários carros, da carreira GT3 e da corrida rápida com 2 a 9 adversários (`level` e `count`); um adversário só é o `Rival.ts`. Grid de dez carros da carreira GT3 (nomes, cores, números, níveis, vagas): `src/racing/RivalPack.ts`. Velocidade de quem anda fora do traçado: `laneSpeeds.ts`. Ajustes do piloto no pelotão: `PACK` em `RivalDriver.ts`; ultrapassagem, defesa, pressão e distância atrás de outro carro: `DUEL`, no mesmo arquivo, conforme o `craft` (0 a 1) do piloto. O quanto o grid evolui em cada prova (ritmo e `craft`): `FIELD_STEPS` em `RivalPack.ts`; cada prova aponta a etapa em `step` (`careerData.ts`).
- Os rivais decidem perto de 60 vezes por segundo mesmo com poucos quadros: `RIVAL_RATE`, em `main.ts`.
- Ritmo de especialista (referência de velocidade): `src/racing/expertPace.ts`.
- Níveis de dificuldade e adaptativo: `src/racing/SectorProfile.ts` e `Difficulty.ts`.

## Som
- Ligação ao jogo: `src/audio/EngineAudio.ts` (lê o estado do carro, não muda a física).
- Motor e síntese: `src/audio/engineSynth.ts`, `Gt3Sound.ts`. Marchas: `src/audio/gearbox.ts`.
- Motores dos Novatos: `engineFor` e `NOVICE_ENGINES` em `engineSynth.ts` (perfil por carro: cilindros, escapamento, ruído, turbo). Motores dos GT3: `GT3_ENGINES` no mesmo arquivo (`gt3` = V8 de virabrequim cruzado, `velkaro` = V8 de plano reto, `lacerta` = seis cilindros opostos); o id do perfil também é a chave do cache de laços. Troca ao escolher o carro: `EngineAudio.setCarEngine`, chamado em `useCar` (`main.ts`).
- Engenheiro de rádio (o que fala, quando e onde pode começar: `radioZones`, de `trackConfigs.ts`; volume, limitador e fala de amostra também): `src/audio/RaceEngineer.ts`; alimentado em `main.ts` (`engineAudio.engineer.update`). Falas em `src/audio/engineer/voice.bin` (um MP3 atrás do outro) com o índice `voice.json`, gerados fora do jogo pelo `pack.py` em `audio/engenheiro/fonte`, na pasta do projeto.
- Chuva: `src/audio/RainSound.ts`.
- Restaurar som padrão (botão em Configurações > Som, ligado em `main.ts`): cada parte tem `restoreDefault()` (ou `restoreDefaultVolume()` em `EngineAudio.ts`).
- Sons dos menus (passar, trocar de aba, confirmar; sintetizados, sem arquivo): `src/audio/MenuSounds.ts`. Ligados em `main.ts` (`menuSounds.listen`, com a tela aberta); o controle chama `move` e `tab` em `navigate` e `tab`; o volume tem linha em Configurações > Som. Só tocam dentro das telas dos menus e, no iPhone, só no toque (o passar é do mouse).
- Música dos menus (loop, some ao largar): `src/audio/LobbyMusic.ts`; arquivo `public/audio/lobby-carefree-vibes.mp3`; ligada em `EngineAudio.music`, controlada em `main.ts` (`engineAudio.setMenu`). Nos menus, o motor e a chuva passam pelo `driveBus` calado (`EngineAudio.ts`). Crédito e licença: `licenses/MUSIC.txt`.

## Gráficos
- Nível de gráficos e detecção de celular/computador: `src/graphics/quality.ts`.
- Resolução adaptativa (FPS): `src/graphics/AdaptiveResolution.ts`.
- Céu, luz e sombra, por clima e horário (`SKIES`): `src/graphics/Atmosphere.ts`; faróis à noite: `src/effects/Headlights.ts`. Texturas do chão: `groundTextures.ts`, `groundMaterials.ts`.
- Camadas de espelho e câmera: `src/graphics/layers.ts`.
- Efeitos: chuva `src/effects/Rain.ts`; marcas de pneu `TyreMarks.ts`; fumaça `TyreSmoke.ts`.

## HUD
- Velocidade, giro, marcha e mapa: `src/ui/DriveHud.ts` e `DriveHud.css`. Posição, volta, setores S1/S2/S3 e última e melhor volta: `src/ui/LapPanel.ts` e `.css`. Botões do alto à direita: `src/style.css`.
- Aviso "Última volta" no meio da tela, ao entrar na última volta: `src/ui/FinalLapNotice.ts` e `.css`; ligado em `main.ts` (`finalLap`).
- Radar de carros próximos (barrinhas vistas de cima, como no Automobilista 2): alcance e cores em `src/racing/proximity.ts`, desenho em `src/ui/ProximityRadar.ts` e `.css`; ligado em `main.ts` (`proximity`). Liga e desliga em Configurações > Tela e câmera. A voz ("carro à esquerda/direita") é o `spot` de `RaceEngineer.ts`, ligada em Configurações > Som.
- Aviso roxo de volta mais rápida: a conta (jogador pelo cronômetro, os outros pelos metros) em `src/racing/FastestLap.ts`, a faixa em `src/ui/FastestLapNotice.ts` e `.css`; ligados em `main.ts` (`fastestLap`).
- Tabela de tempos ao vivo (quem está à frente e atrás), dentro do painel de voltas: `src/ui/TimingTower.ts` e `TimingTower.css`; a conta dos segundos é `src/racing/gapClock.ts`. Os carros são juntados em `towerCars` (`main.ts`).
- FPS e quadro: `src/diagnostics/FpsDisplay.ts`, `FrameBudget.ts`.
- Gravação de telemetria: `src/diagnostics/TelemetryRecorder.ts`.

## Câmeras
- Troca de câmera: `src/camera/CameraSwitch.ts`. Perseguição: `ChaseCamera.ts`. Cockpit: `CockpitCamera.ts`.
- Movimento de aceleração e frenagem: `src/camera/cameraMotion.ts`.

## Controles
- Toque (botões e volante na tela): `src/input/TouchControls.ts`, `SteeringWheel.ts`.
- Freio que vira ré com o carro parado, para todos os controles: `src/input/BrakeReverse.ts`.
- Inclinação do celular: `src/input/TiltSteering.ts`.
- Controle de videogame: `src/input/GamepadControls.ts`. Com mais de um conectado, `pickPad` escolhe o último mexido; é o único lugar que lê os controles. Pausa entre marchas, para botão que falha, guardada por modelo de controle: `src/input/ShiftPause.ts`.
- Vibração do controle (derrapagem, zebra, terra e batida, cada uma do lado em que acontece): `src/input/Rumble.ts` decide quando e quão forte; quem manda para o controle é `rumble` em `GamepadControls.ts`. A batida e o lado dela vêm de `takeImpact` (`VehicleBody.ts`); a derrapagem é o `slide` de cada roda, o mesmo da fumaça. Liga e desliga em Configurações > Controles > Controle.
- Que tecla e botão fazem cada ação (padrão e escolha do jogador): `src/input/bindings.ts`. Uma ação nova entra em `KEY_ACTIONS` e nos padrões; a tela para trocar é `src/ui/BindingsPanel.ts` (página `bindings` do `SettingsMenu`).
- Teclado e mouse no computador (teclas, direção pelo mouse, olhar em volta): `src/input/KeyboardMouseControls.ts` e `.css`; o que cada tecla faz no jogo é ligado em `main.ts` (`keyboard`).
- Controle nos menus (marca, direções, A e B): `src/input/MenuNavigator.ts` e `.css`. Qual tela está por cima e o que o B faz em cada uma: `menuScreen` em `main.ts`. Tela nova entra lá.
- Arrastar na parte de cima para olhar em volta e botão de retrovisor no celular: `TouchControls.ts` (`look-zone`, `mirror-button`).

## Online
- Sala e conexão entre aparelhos: `src/online/Room.ts` (até 4 jogadores, código de 6 letras).
- Corrida online e largada comum: `src/online/OnlineRace.ts`. Carro do amigo: `FriendCar.ts`.

## Pista
- O que muda de uma pista para outra (setores, radar, trechos do engenheiro, ritmo medido dos adversários, boxes, passarelas, áreas de escape, arquibancadas, trechos sem árvores): `src/tracks/trackConfigs.ts`. A pista carregada é `TRACK`. Pista nova: um arquivo de traçado, uma entrada em `TRACK_CONFIGS` e uma linha em `CENTERLINES` (`Track.ts`); depois, medir o ritmo em simulação. A volta rápida começa `runUp` metros antes da linha, que têm de ser reta. `wideCorners` liga, em `racingLine.ts`, o traçado ideal para curva fechada e larga; em Interlagos e Monza fica desligado, porque mudaria o ritmo já medido. Só em Spa: `relief` (a velocidade ideal conta compressões e cristas), `runoffs` (áreas de escape medidas, com asfalto que segura quase como a pista, `RUNOFF_GRIP` em `Gt3Vehicle.ts`; desenho em `addEscapes`, `TrackScene.ts`), `kerbs` (cores das zebras), `conifers` (abetos em `Trees.ts` e `Forest.ts`) e `oldPits` (segundo prédio de boxes).
- Traçados (dados): `interlagosData.ts`, `monzaData.ts`, `nurburgringData.ts` e `spaData.ts` (todas menos Monza têm o relevo em volta e os prédios; Nürburgring e Spa, os bosques, lidos por `woods.ts`). Montagem: `Track.ts` (`createTrack`).
- Inclinação lateral do asfalto: 6ª coluna do traçado, em % (positiva com a esquerda mais alta); sem ela, a pista é plana de lado. Só Interlagos tem. Vira `bank` em cada nó. Para pôr algo no chão, use `groundY(node, lateral)` e não `node.y`; para pôr um carro, `spotOn`. Do asfalto ao muro o chão é plano. As velocidades ideais contam a ajuda dela em `bankHelp` (`racingLine.ts`).
- Escolha da pista: linha "Pista" do `RaceSetup` (`main.ts`) e `src/tracks/trackChoice.ts`. Trocar recarrega o jogo e volta à mesma tela (`switchTrack`). Carreira e corrida com amigos são só em Interlagos: abrir uma delas em outra pista troca sozinho.
- Chave salva que não leva o nome da pista passa por `trackKey`; em Interlagos a chave não muda. O nome usado é `recordId`: se o traçado mudar, troque-o para os recordes recomeçarem. Se só as divisas dos setores mudarem, troque `sectorsId`, que recomeça só os melhores setores.
- Cena da pista: `src/tracks/TrackScene.ts`, `ribbon.ts`, `mirrorTrack.ts`.
- Arredores, árvores, arquibancadas, box: `Surroundings.ts`, `Trees.ts`, mata no horizonte `Forest.ts`, viaduto do oval de Monza (`addOvalBridge`, em `Surroundings.ts`), `Grandstands.ts`, `Trackside.ts`.
- Ferramentas de cena: `sceneTools.ts`.
- Setores: `src/racing/SectorClock.ts` (inícios em `sectorStarts`, de `trackConfigs.ts`).

## Dados salvos no aparelho (localStorage)
- Volume: `racing-lab-volume` (`EngineAudio.ts`). Volume dos menus: `racing-lab-menu-sound-volume` (`MenuSounds.ts`).
- Gráficos: `racing-lab-graphics-level` (`GraphicsOptions.ts`).
- Resolução escolhida: `racing-lab-resolution` (`GraphicsOptions.ts`).
- Lobby (desempenho ou qualidade): `racing-lab-lobby` (`GraphicsOptions.ts`). Carro da corrida rápida: `racing-lab-race-car` (`GarageScreen.ts`).
- Cor do carro: `racing-lab-car-colour` (`CarColour.ts`); as do Lacerta, do Carmim e do Vespera têm `-lacerta`, `-carmim` e `-vespera` no fim.
- Número do carro: `racing-lab-car-number` (`CarColour.ts`).
- Câmera: `racing-lab-camera` (`CameraSwitch.ts`).
- FPS: `racing-lab-fps-mode` (`FpsDisplay.ts`).
- Linha de frenagem: `racing-lab-braking-line` (`BrakingGuide.ts`).
- Dificuldade: `racing-lab-difficulty` (`Difficulty.ts`).
- Recorde do radar: `racing-lab-speed-trap-<pista>` (mais o carro fora dos GT3 e `-chuva`), montado em `main.ts` (`trapKey`).
- Melhor volta: `LapTimer.ts` (chave própria, definida no construtor). Recorde de cada setor: a mesma chave com `-sectors` no fim, mais `sectorsId` da pista.
- Pista escolhida: `racing-lab-race-track` (`trackChoice.ts`).
- Setores e adversário: `racing-lab-sectors-v1`, mais `sectorsId` (`SectorProfile.ts`).
- Carreira: `racing-lab-career-v1` (`CareerProgress.ts`).
- Tomada de tempo: `racing-lab-time-trial-v1` (`trialHistory.ts`); fora de Interlagos, com `-<pista>` no fim, como a dos setores.
- Voz de carro ao lado ligada ou não: `racing-lab-spotter`.
- Radar de carros próximos ligado ou não: `racing-lab-proximity`.
- Engenheiro de rádio ligado ou não: `racing-lab-engineer`; volume da voz: `racing-lab-engineer-level`.
- Controle de videogame: `racing-lab-gamepad` (`GamepadControls.ts`); vibração: `racing-lab-rumble`; pausa entre marchas: `racing-lab-shift-pause` (`ShiftPause.ts`).
- Teclas e botões trocados: `racing-lab-bindings-v1` (`bindings.ts`).
- Direção pelo mouse: `racing-lab-mouse-steering` (`KeyboardMouseControls.ts`).
- Marcha automática ou manual e volante ou toque na tela: `TouchControls.ts` (chaves `MODE_KEY` e `STEERING_KEY`).
- Tela cheia: `fullscreen.ts`.
- Layout da tela: `racing-lab-layout-v1-phone` / `-computer` (`LayoutEditor.ts`).

## Atualização do app
- Service worker: `public/sw.js`, registrado em `src/main.ts`.
- Versão publicada: `dist/version.json`, criado no build. O app compara sem cache (`src/main.ts`).

## A fazer
- Carreira: etapas 1 a 3 prontas (Novatos com som próprio desde a v0.43.0) e provas de GT3 com dez carros (v0.44.0). Campeonato GT3 com pontos (v0.67.0). Acerto do carro no campeonato (v0.125.0). Depois: melhorias dos Novatos, ABS e controle de tração.
