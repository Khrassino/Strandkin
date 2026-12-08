# Strandkin — Arquitetura do Projeto

Documento técnico vivo da arquitetura atual e da extensão de criação completa de sobrevivente, persistência e zona de testes em **Phaser 4 + TypeScript + Vite**.

---

## 1. Princípios Arquiteturais

1. **Separação estrita entre lógica pura e renderização**
   - A camada `src/game/` contém **zero dependências de Phaser ou DOM** (exceto acesso opcional via interface `Storage` injetável para testes em `node:test`).
   - A renderização 2D compartilhada (`src/game/characterRenderer.ts`) opera exclusivamente sobre `CanvasRenderingContext2D`, garantindo que preview do menu e sprite do jogador no Phaser 4 compartilhem exatamente a mesma geometria corporal e escala de tom de pele (cabelos e pelos faciais ainda não são renderizados esteticamente sobre a cabeça).
   - A cena Phaser 4 (`src/world/`) apenas lê snapshots de estado e publica eventos de entrada/ciclo.

2. **Comunicação orientada a eventos (`EventBus`)**
   - Os sistemas não chamam uns aos outros diretamente.
   - Um barramento tipado (`src/game/events.ts`) conecta:
     - Carregamento e validação de conteúdo (`/data/*.json`)
     - Criação e atualização de perfil do personagem
     - Simulação da zona de testes (movimento WASD, colisão e mira por mouse)
     - Sistema de salvamento/carregamento em slots (`localStorage`)
     - Cena Phaser 4 e HUD minimalista em React

3. **Conteúdo 100% em JSON validado na inicialização**
   - Nenhum dado de conteúdo (cabelos, tons de pele, pelos faciais, slots de acessórios, categorias de roupa, predisposições/traços, presets de identidade, flags, histórias ou parâmetros da zona de testes) é fixado no código TypeScript.
   - Na inicialização, os arquivos em `/data/*.json` são carregados e validados campo a campo. Qualquer erro de sintaxe ou esquema produz um erro estruturado contendo obrigatoriamente **arquivo (`file`)** e **campo (`field`)**, exibido em tela dedicada.

4. **Preservação do Menu Existente**
   - Fluxo existente de menu principal (`MainMenuSidebar`), escolha de dificuldade (`DifficultyPanel` + ícones de olho em losango) e regras adicionais (`AdditionalRulesPanel` + `IrreversibleConfirmCard`) permanece intacto em estética e comportamento.

---

## 2. Mapa de Módulos

### 2.1 Camada de Conteúdo e Dados (`/data` e `src/data`)
- `data/appearance.json`
  - Escala contínua de tom de pele (`skinTone`), 4 bases de cabelo (`none`, `straight`, `coily`, `wavy`) com 8 tipos cada, estágios previstos de crescimento (`growthStages`) e 6 cores (`hair`), 6 estilos de pelos faciais disponíveis para ambos os biotipos (`facialHair`), 4 slots de acessórios (`glasses`, `hat`, `scarf`, `gloves`) com 8 variações cada e lista ativa vazia por padrão, além de 4 categorias de vestimenta inicial (`casual`, `formal`, `warm_coat`, `none`) com 8 variações e `pointCost` (`0`, `-1`, `-2`) + 8 cores, mantendo `clothingSlot` vazio (`null`) por enquanto.
- `data/traits.json`
  - Sistema de balanço de pontos (`initialPoints: 0`) com 6 predisposições positivas (custo em pontos negativos: `resistente`, `calmo`, `observador`, `prudente`, `sono_pesado`, `austero`) e 6 negativas (bônus em pontos positivos: `fragil`, `impulsivo`, `distraido`, `ansioso`, `sono_leve`, `exigente`), bloqueio simétrico de opostos (`opposites[]`) e mapa dinâmico de `flags` por traço.
- `data/presets.json`
  - Os 6 presets de identidade (`entusiasta`, `jornalista`, `militar`, `engenheiro`, `pesquisador`, `cacador`), cada um com história detalhada (`story`), objetivo inicial (`objective`), `flags` base e `extraConfig` (configurações extras específicas de cada identidade com `originLabel`, `summary` e `options[]` com flags próprias).
- `data/zones.json`
  - Definição das zonas jogáveis: `zona1` (mapa fixo autoral de 1760 × 1440 m = 70400 × 57600 px, padrão de novo jogo) e `test_zone` procedural (12288 × 12288 px, preservada como opção). Cada zona guarda dimensões, `spawn`, paleta, obstáculos/marcos de colisão, árvores autorais (`trees[]` com `trunkRadius`, `canopyRadius`, `seed` e `rotation`) e props (`props[]`). O bloco opcional `generator` define seed determinística, chunk/tile, clareira, densidades e paletas sazonais; `mapId` liga a zona a um mapa fixo em `data/maps/<id>/`. A velocidade do jogador vem de `movement.json`.
- `data/terrain_map.json`
  - Catálogo dos 12 terrenos do mapa fixo (`0` mar, `1` águas rasas, `2` praia, `3` rio/riacho, `4` lago, `5` turfeira, `6` campo/clareira, `7` floresta mista, `8` taiga fechada, `9` encosta, `10` cume, `11` área queimada). Cada entrada define nome localizado, material visual (`base`, `moss`, `soil`, `litter`), bloqueio, cor/força de tinta e, opcionalmente, `speedMultiplier`. Também guarda `blockSizeM` e as regras de troncos caídos, pontes, spawn e parede de densidade.
- `data/maps/zona1/`
  - Mapa fixo autoral: `terreno.raw`, `altura.raw`, `zona.raw` e `densidade.raw` (uint8, 440 × 360, linha a linha, 1 byte por bloco de 4 m = 160 px, 158.400 bytes cada), `zona1.json` (ravinas, partes da aeronave, bagagem e acampamento) e `objects.json` (apenas `troncos_caidos`). Árvores do `objects.json` legado são ignoradas.
- `data/movement.json`
  - Fonte única dos modos de deslocamento e vigor: escala (`pixelsPerMeter`), vigor máximo, limiar de esgotamento, regeneração parado/andando, velocidades em km/h e custo por segundo de cada modo, além dos parâmetros de carga (`minSpeedMultiplier`, `fullLoadSpeedPenalty`).
- `data/terrain_speed.json`
  - Multiplicadores de velocidade por material de solo (`base`, `moss`, `soil`, `litter`), multiplicador de neve e limiar de cobertura (`snowCoverThreshold`).
- `data/interactions.json`
  - Catálogo de objetos interativos, itens (com `searchRevealSec` e `maxStack` opcional), tabelas de saque determinísticas (`bagagem_aviao`, `destrocos_fuselagem`, `destrocos_asa`, `acampamento_pobre`, `test_crate`, `vazio`), templates por tipo (`pickup`, `container` com `searchProfile` configurável para malas/mochilas/caixotes/destroços da aeronave e `examinable`), parâmetros padrão de busca (`defaults.search`), raios de alcance e objetos extras por zona (`zona1`, `test_zone`).
- `data/inventory.json`
  - Fonte única dos limites do inventário base do personagem: `maxSlots`, `maxWeightKg` e `defaultStackLimit` (usado quando o item não define `maxStack` próprio).
- `src/data/difficulties.ts` & `src/data/rules.ts`
  - Definições existentes de presets de dificuldade (`normal`, `punitivo`, `severo`) e regras adicionais (`Morte`, `Itens ao morrer`, `Salvamento`).

### 2.2 Camada de Lógica Pura (`src/game/`) — Sem Phaser
- `src/game/events.ts`
  - `GameEventBus` tipado (`on`, `off`, `emit`, `clear`) e instância compartilhada `gameEventBus` com catálogo completo de eventos da aplicação.
- `src/game/dataValidator.ts`
  - Parser e validador de esquema puro para `data/appearance.json`, `data/traits.json`, `data/presets.json`, `data/zones.json`, `data/vegetation.json`, `data/collision.json`, `data/terrain_density.json`, `data/movement.json`, `data/terrain_speed.json`, `data/interactions.json` e `data/inventory.json`. Emite/lança `ContentValidationError` (`{ file, field, message }`).
- `src/game/mapValidator.ts`
  - Valida `data/terrain_map.json` e o payload de mapa fixo (dimensões, ids, cores, regras, grades uint8 e campos de `zona1.json`/`objects.json`). Cada falha inclui o arquivo e o campo exatos.
- `src/game/mapLoader.ts`
  - Carrega as quatro grades `.raw` via `ArrayBuffer` e os JSONs do mapa, deriva spawn livre a ~5 m da fuselagem, troncos caídos, partes da aeronave, bagagem e acampamento, e resolve ravinas com pontes determinísticas de 2 m a cada ~60 m. Expõe consultas de caminhabilidade, terreno, densidade, zona, ravina e ponte.
- `src/game/contentLoader.ts`
  - Busca `/data/*.json` (e os binários do mapa fixo, quando há fetcher binário) na inicialização (`loadAndValidateContent` e `bootstrapContentWithEvents`), executa validação e publica `content:loaded` ou `content:error`.
- `src/game/characterBody.ts`
  - Modelo anatômico e cálculo geométrico (`computeBodyDimensions`) para biotipos `male` e `female` e seus 6 sliders de proporção.
- `src/game/characterProfile.ts`
  - Estado completo do personagem (`CharacterProfile`), interpolação contínua de tom de pele (`interpolateSkinTonePalette`), cálculo de custo de vestimenta inicial (`getClothingPointCost`) + balanço total (`computeTotalPointBalance`) e bloqueio por opostos simétricos (`getConflictingSelectedTraits`, `toggleTraitSelection`, `toggleProfileTraitWithFlags`), composição dinâmica de flags (`buildCharacterFlags`) e troca segura de preset (`switchCharacterPresetFlagsOnly`).
- `src/game/characterRenderer.ts`
  - Renderizador Canvas 2D top-down compartilhado (`renderTopDownBody`, `renderTorsoAndHandsLayer`, `renderHeadLayer`) desenhando exclusivamente a anatomia limpa + tom de pele e rotação independente da cabeça (sem desenhar cabelos, pelos faciais, roupas ou acessórios esteticamente por enquanto).
- `src/game/treeRenderer.ts`
  - Renderizador Canvas 2D procedural exclusivamente por código (sem sprites/imagens) para coníferas e arbustos top-down (`renderTreeGroundShadow`, `renderWoodTrunk`, `renderPineCanopy`, `renderBareBranchCrown`, `renderBushGroundShadow`, `renderBushCanopy`) com 5 variações sazonais (`spring` com pontas claras, `summer`, `autumn`, `winter` e `winter_snow` com neve sobre copas e galhos sem folhas) em 5 paletas/texturas, galhos secos expostos no outono/inverno, copas sem folhas para `winterBare` e troncos redondos de madeira proporcionais (`0,2 m` = `8 px` de raio na geração procedural).
- `src/game/propSprites.ts`
  - Catálogo de recortes verificados de `/assets/aistudio/Sprites_cef24b53.png` (troncos caídos, tocos, pedras com musgo, cogumelos, samambaias, tufos de grama e folhas), remoção pura de fundo branco por flood-fill a partir das bordas (`stripWhiteBackgroundFromRgba`) e resolução sazonal (`resolveSeasonalPropSpriteId`). Arbustos procedurais são gerados por código via `vegetationGenerator`.
- `src/game/worldClock.ts`
  - Relógio central de simulação (`WorldClock`) livre de Phaser/DOM, dirigido por `dt` (limitado por passo), escalável (`timeScale`) e congelado por `world:pauseChanged` para servir busca de recipientes e futuras mecânicas temporizadas.
- `src/game/worldSim.ts`
  - Simulação pura da zona de testes (`WorldSimulation` + ponte de eventos `createWorldSystemsBridge`): movimento WASD independente de framerate (`dt` limitado), colisão circular contra limites da zona, obstáculos, props bloqueantes (`data/collision.json`), corpos d'água e exclusivamente o `trunkRadius` das árvores (permitindo andar sob copas largas e através de arbustos), passagem com redução de `0,5×` e estado `squeezing` ("andar de lado") entre `0,6 m` e `0,9 m`, cálculo do ângulo da cabeça em direção ao cursor e avanço do `WorldClock` + `InteractionSystem.tickSearch` enquanto despausado. Consultas de colisão passam pelo broadphase espacial de `TerrainWorld`. Também aplica modos de marcha e vigor vindos de `movement.json`, multiplicadores de terreno, carga e o traço `odds_stamina_drain`.
- `src/game/movement.ts`
  - Lógica pura de deslocamento: conversão km/h → px/s, seleção de marcha (`idle`, `walk`, `lightRun`, `intenseRun`), dreno/regeneração de vigor, esgotamento, multiplicadores de carga, terreno e passagem. Nenhum número de balanceamento é fixado aqui.
- `src/game/terrain/` & `src/game/vegetation/` — geração procedural pura (sem Phaser)
  - `rng.ts`: hash determinístico (`hash32`) e `mulberry32`, sem estado global.
  - `noise.ts`: value noise 2D e FBM com interpolação smoothstep.
  - `chunkGenerator.ts`: gera materiais de solo (base, musgo, terra, folhiço), máscara de neve e scatter determinístico de props por chunk evitando corpos d'água. O layout não depende da estação.
  - `terrainWorld.ts`: cache de chunks, bucketização do conteúdo autoral por chunk, broadphase espacial, consulta de passagem estreita (`getVegetationPassageState`) e perfis de paleta por estação. É a única fonte de verdade usada por renderização e colisão; em mapas fixos também indexa troncos/pontes/partes e responde caminhabilidade, velocidade e densidade autorais.
  - `fixedMapChunkGenerator.ts`: amostra os blocos de 4 m com domain warp de ~1,2 m, mistura bordas em ~2 m, usa `altura.raw` só como sombreamento suave e aplica a densidade local à vegetação; densidade ≥ 200 gera a parede fechada de 0,8 m sem vãos.
  - `spatialHash.ts`: grade uniforme usada para limitar consultas de colisão.
  - `scatterPresets.ts`: tabela de pesos/escala/variantes sazonais dos props gerados (sem sprites de arbusto).
  - `vegetation/vegetationGenerator.ts`, `hexLattice.ts`, `pathMap.ts`, `scale.ts`: geração determinística por grade hexagonal respeitando densidade em `treesPerHectare` (`data/terrain_density.json`), espaçamento mínimo (`>= 0,6 m`) entre troncos gerados/autorais, exclusão em corpos d'água e flood-fill de alcançabilidade em grade de `0,1 m`.
- `src/game/saves.ts`
  - Persistência em 3 slots no `localStorage` (`strandkin_saves_v1`), armazenando metadados do slot + `GameRunSave` (`version: 2`, personagem completo, aparência, traços, antecedente/flags, objetivo, dificuldade, regras, zona, posição/ângulo e estados opcionais `interactions` e `inventory`), com sanitização de saves antigos e `switchSavePresetFlagsOnly`.
- `src/game/interaction.ts`
  - Sistema puro de interação com objetos do mundo (`InteractionSystem`, `populateInteractionSystemFromWorld`, `rollDeterministicLoot`): cadastro e remoção por `id` único (incluindo partes da aeronave `map_vehicle`), detecção por distância (`interactionRangePx`), resolução determinística do alvo prioritário (distância + alinhamento de `facingAngle` dentro de `facingTiebreakEpsilonPx`), ações contextuais (`examine`, `open`, `close`, `search`, `pause_search`, `collect`), busca temporizada progressiva (`tickSearch`) com revelação gradual por item, interrupção/retomada sem re-rolagem (`pauseActiveSearches`, saída do alcance, fechamento e pausa do jogo), travamento estrito contra coleta de itens ainda não descobertos (`item_undiscovered`), ganchos `SearchModifierContext` / `discoveryConditionTag`, remoção lógica completa de itens soltos (`pickup`), fila tipada `InventoryTransferPayload` (com `instanceId` estável) e gancho `resolveTransferAcceptance` que consulta a capacidade antes de remover o item da origem, permitindo recusa ou transferência parcial sem perder/duplicar itens; serialização completa de progresso de busca e flags `discovered` em `WorldInteractionSaveState`.
- `src/game/inventory.ts`
  - Modelo puro do inventário do personagem (`CharacterInventory`, sem Phaser/React/EventBus): capacidade híbrida por espaços e peso, pilhas com limite (`maxStack` por item ou `defaultStackLimit`), itens não empilháveis em espaços individuais, aceitação/recusa/transferência parcial determinística, remoção, `snapshot` para HUD, estado de save (`items`, `instanceId`, `quantity` e limites usados) e validação na carga. A API é preparada para futuras mochilas, bolsos e estoques compartilhados.
- `src/game/settings.ts` & `src/game/audio.ts`
  - Preferências locais (`pt-BR`/`en`, volumes, grão, partículas, movimento reduzido, sensibilidade) e síntese sonora discreta do menu.

### 2.3 Camada de Mundo Phaser 4 (`src/world/`)
- `src/world/TestZoneScene.ts`
  - Cena `Phaser.Scene` que monta o jogador, a câmera com follow suave, rotaciona o torso de lado durante `squeezing` em passagens de `0,6–0,9 m`, lê WASD + Shift/Espaço + ponteiro, publica `world:input` (com `run`/`intense`) e aplica `world:stateUpdated`/`world:seasonChangeRequested`/`world:densityChangeRequested`/`world:pathMapToggleRequested`/`world:debugVisibilityChangeRequested`. O terreno e a vegetação são delegados ao `TerrainChunkRenderer`; a cena também publica `world:statsUpdated` a cada 500 ms para o painel `F3`.
- `src/world/TerrainChunkRenderer.ts`
  - Streaming de chunks ao redor da câmera com frustum culling por objeto/chunk, grade métrica de `4 m` (`160 px`), renderização de corpos d'água (`water.bodies`), arbustos sem sprite de tronco (em profundidade baixa) e copas/troncos/sombras detalhados em todas as distâncias (sem substituição por círculos LOD verdes), além de filtragem de visibilidade por camada (`trees`, `bushes`, `rocks`, `grass`, `logs`) tanto para sprites de meia altura quanto para decalques assados no solo. Cada chunk assa solo, grade, água, obstáculos, borda e decalques em uma única textura por estação.
- `src/world/TreeTextureFactory.ts`
  - Cache compartilhado de copas, arbustos, LOD plano, sombras e troncos por variante + faixa de tamanho + estação; texturas de estações inativas são descartadas ao trocar de estação.
- `src/world/PropTextureFactory.ts`
  - Recorte e limpeza de fundo dos props uma única vez por `spriteId`, compartilhado por todas as instâncias.
- `src/world/InteractiveObjectRenderer.ts`
  - Renderizador Phaser para objetos interativos no mundo: desenha malas/mochilas, caixotes (`caixotes`), itens soltos (`pickup`), tampa aberta em `supply_crate`, retícula discreta ao redor do alvo selecionado (incluindo destroços da aeronave) e indicador sutil de progresso quando em busca/pausado.
- `src/world/PhaserWorldController.ts`
  - `mountPhaserWorld`: instancia `Phaser.Game` (`Phaser.AUTO` com fallback Canvas), conecta `createWorldSystemsBridge` ao `GameEventBus` e realiza limpeza ao sair do mundo.

### 2.4 Camada de UI e Shell (`src/components/` e `src/App.tsx`)
- Menu preservado: `MainMenuSidebar`, `DifficultyPanel`, `DifficultyIcon`, `AdditionalRulesPanel`, `IrreversibleConfirmCard`, `SettingsPanel`, `ExitPanel`, `AtmosphereCanvas`.
- `CharacterCreatorPanel.tsx` & `CharacterPreviewCanvas.tsx`:
  - Etapa 1 da criação (**Base corporal**): mantém exclusivamente as abas *Corpo* (sliders com rótulo unificado `"Tamanho do busto"`) e *Aparência* (tom de pele, base/tipo/cor de cabelo, pelos faciais, vestimenta inicial com variações/cores e 4 slots de acessórios com 8 variações) ao lado do preview top-down com zoom em `0.8×`, `1.0×` e `1.2×`.
- `IdentityPanel.tsx`:
  - Etapa 2 da criação (**Identidade**): exibe à esquerda uma moldura de arte conceitual ainda vazia (sem boneco) + configurações extras da identidade (`extraConfig`) e, à direita, os 6 presets com história concisa (3 linhas), objetivo inicial e flags sugeridas.
- `TraitsPanel.tsx`:
  - Etapa 3 da criação (**Predisposições**): exibe o saldo de pontos em tempo real (iniciando em `0` e deduzindo eventual custo da vestimenta inicial selecionada), duas colunas (*Positivas* com custo negativo e *Negativas* com bônus positivo), bloqueio automático de opostos incompatíveis, preview dinâmico das flags geradas e trava impedindo avançar à Zona de Testes enquanto o saldo total estiver negativo (`balance < 0`).
- `LoadGamePanel.tsx`:
  - Lista os 3 slots e inicia a jornada salva diretamente no mundo Phaser na zona e posição gravadas.
- `WorldViewport.tsx`, `WorldHud.tsx`, `InteractionPanel.tsx` & `InventoryPanel.tsx`:
  - Hospeda o canvas Phaser 4 e exibe HUD minimalista (nome/antecedente, objetivo, zona, coordenadas, painel contextual discreto de interação de objetos, painel separado do inventário do personagem com espaços/peso/itens, barra minimalista de vigor, botão rápido de salvar, painel `F3` em abas e diálogo `Esc` com salvamento em slots, troca de antecedente alterando apenas flags e retorno ao menu).
- `DataErrorScreen.tsx`:
  - Tela de erro exibida quando qualquer JSON em `/data/` falha na validação de sintaxe ou esquema, mostrando arquivo e campo exatos.

---

## 3. Catálogo de Eventos (`GameEventBus`)

| Evento | Origem | Consumidores | Payload |
| --- | --- | --- | --- |
| `content:loaded` | `contentLoader` | `App` | `{ registry: ContentRegistry }` |
| `content:error` | `contentLoader` | `App` | `{ file: string; field: string; message: string }` |
| `character:updated` | `App` | Ouvintes futuros | `{ profile: CharacterProfile }` |
| `world:enterRequested` | `App` | Ouvintes futuros | `{ runSave: GameRunSave; activeSlotIndex: number \| null }` |
| `world:input` | `TestZoneScene` | `createWorldSystemsBridge` | `{ moveX: number; moveY: number; aimWorldX: number; aimWorldY: number; dt: number; run?: boolean; intense?: boolean }` |
| `world:stateUpdated` | `createWorldSystemsBridge` | `TestZoneScene`, `WorldViewport` | `{ zoneId: string; x: number; y: number; facingAngle: number; moving: boolean; squeezing: boolean; speedMultiplier: number; sidewaysAngle: number \| null; stamina: number; movementMode: 'idle' \| 'walk' \| 'lightRun' \| 'intenseRun'; exhausted: boolean; carryLoadRatio: number }` |
| `world:statsUpdated` | `TestZoneScene` | `WorldViewport` | `{ zoneId, fps, frameMs, drawCalls, chunksLoaded, totalChunks, groundTextures, treeSprites, propSprites, visibleTrees, visibleBushes, visibleProps, visibleObjects, lodTrees, bakeQueue, lastBakeMs, generatedChunks, season, densityMultiplier, maxDensityMultiplier, pathMapVisible, reachablePercent, debugVisibility }` |
| `world:seasonChangeRequested` | `WorldHud` | `TestZoneScene` | `{ season: 'spring' \| 'summer' \| 'autumn' \| 'winter' \| 'winter_snow' }` |
| `world:seasonChanged` | `TestZoneScene` | `WorldViewport` | `{ season: 'spring' \| 'summer' \| 'autumn' \| 'winter' \| 'winter_snow' }` |
| `world:densityChangeRequested` | `WorldHud` | `TestZoneScene` | `{ multiplier: number }` |
| `world:pathMapToggleRequested` | `WorldHud` | `TestZoneScene` | `{ visible: boolean }` |
| `world:debugVisibilityChangeRequested` | `WorldHud` | `TestZoneScene` | `{ visibility: Partial<DebugLayerVisibility> }` |
| `world:carryLoadChangeRequested` | `WorldHud` | `createWorldSystemsBridge` | `{ ratio: number }` |
| `world:pauseChanged` | `WorldViewport` (`Esc`) | `createWorldSystemsBridge` (`WorldClock`) | `{ paused: boolean }` |
| `save:requested` | `WorldHud` | `createWorldSystemsBridge` | `{ slotIndex: number }` |
| `save:completed` | `createWorldSystemsBridge` | `WorldViewport`, `App` | `{ slotIndex: number; slots: SaveSlotRecord[]; updatedAtIso: string; runSave: GameRunSave }` |
| `preset:switchRequested` | `WorldHud` | `createWorldSystemsBridge` | `{ presetId: string }` |
| `preset:switched` | `createWorldSystemsBridge` | `WorldViewport` | `{ presetId: string; flags: Record<string, PresetFlagValue>; runSave: GameRunSave }` |
| `interaction:stateUpdated` | `createWorldSystemsBridge` | `WorldViewport`, `TestZoneScene` | `InteractionHudSnapshot` (`{ target, nearbyCount, nearbyIds, pendingTransferCount }`) |
| `interaction:actionRequested` | `InteractionPanel` | `createWorldSystemsBridge` | `{ objectId: string; action: 'examine' \| 'open' \| 'close' \| 'search' \| 'pause_search' \| 'collect'; itemInstanceId?: string }` |
| `interaction:primaryRequested` | `TestZoneScene` (`E`) | `createWorldSystemsBridge` | `{}` |
| `interaction:actionExecuted` | `createWorldSystemsBridge` | Ouvintes futuros | `InteractionOutcome` |
| `interaction:itemTransferred` | `createWorldSystemsBridge` | `WorldViewport`, futuro inventário | `InventoryTransferPayload` |
| `interaction:worldObjectsChanged` | `createWorldSystemsBridge` | `TestZoneScene` | `{ objects: InteractiveWorldVisualEntry[] }` |
| `world:exitToMenu` | `WorldHud` | `App` | `{}` |

---

## 4. Formatos de Dados

### 4.1 `/data/appearance.json`
```json
{
  "skinTone": {
    "min": 0,
    "max": 100,
    "default": 45,
    "stops": [
      { "position": 0, "base": "#E4C5AE", "light": "#F1D8C5", "midShadow": "#CFA88D", "deepShadow": "#B1866A" }
    ]
  },
  "hair": {
    "defaultCategoryId": "straight",
    "defaultTypeNumber": 1,
    "defaultColorId": "dark_brown",
    "growthStages": [
      { "id": "shaved", "label": { "pt-BR": "Raspado", "en": "Shaved" } },
      { "id": "short", "label": { "pt-BR": "Curto", "en": "Short" } },
      { "id": "medium", "label": { "pt-BR": "Médio", "en": "Medium" } },
      { "id": "long", "label": { "pt-BR": "Longo", "en": "Long" } }
    ],
    "categories": [
      {
        "id": "none|straight|coily|wavy",
        "label": { "pt-BR": "...", "en": "..." },
        "types": [{ "id": "...", "number": 1, "label": { "pt-BR": "Tipo 1", "en": "Type 1" } }]
      }
    ],
    "colors": [{ "id": "...", "label": { "pt-BR": "...", "en": "..." }, "hex": "#...", "shadowHex": "#...", "highlightHex": "#..." }]
  },
  "facialHair": {
    "availableForBodyTypes": ["male", "female"],
    "defaultStyleId": "none",
    "styles": [{ "id": "...", "label": { "pt-BR": "...", "en": "..." }, "renderKind": "none|stubble|mustache|goatee|short_beard|full_beard" }]
  },
  "accessories": {
    "defaultEquipped": [],
    "slots": [
      { "id": "glasses|hat|scarf|gloves", "label": { "pt-BR": "...", "en": "..." }, "variations": [{ "id": "...", "number": 1, "label": { "pt-BR": "...", "en": "..." } }] }
    ]
  },
  "clothingTypes": {
    "defaultCategoryId": "casual",
    "defaultVariationId": "casual_1",
    "defaultColorId": "charcoal",
    "clothingSlotEmptyByDefault": true,
    "colors": [{ "id": "...", "hex": "#...", "label": { "pt-BR": "...", "en": "..." } }],
    "categories": [
      {
        "id": "casual|formal|warm_coat|none",
        "label": { "pt-BR": "...", "en": "..." },
        "variations": [{ "id": "...", "number": 1, "pointCost": 0, "label": { "pt-BR": "...", "en": "..." } }]
      }
    ]
  }
}
```

### 4.2 `/data/traits.json`
```json
{
  "initialPoints": 0,
  "traits": [
    {
      "id": "resistente",
      "category": "positive",
      "points": -4,
      "opposites": ["fragil"],
      "label": { "pt-BR": "Resistente", "en": "Resilient" },
      "description": { "pt-BR": "...", "en": "..." },
      "flags": { "trait_resistente": true, "odds_stamina_drain": 0.85 }
    }
  ]
}
```

### 4.3 `/data/presets.json`
```json
{
  "defaultPresetId": "entusiasta",
  "presets": [
    {
      "id": "entusiasta",
      "label": { "pt-BR": "Entusiasta", "en": "Enthusiast" },
      "story": { "pt-BR": "...", "en": "..." },
      "objective": { "pt-BR": "...", "en": "..." },
      "flags": {
        "archetype_entusiasta": true,
        "affinity_scavenge": 2,
        "affinity_military": 0,
        "story_branch_outsider": true,
        "potential_field_improvisation": 2,
        "odds_hazard_awareness": 1.15
      },
      "extraConfig": {
        "originLabel": { "pt-BR": "Rota de chegada", "en": "Arrival route" },
        "summary": { "pt-BR": "...", "en": "..." },
        "options": [
          { "id": "coastal_trail", "label": { "pt-BR": "...", "en": "..." }, "flags": { "origin_route": "coastal_trail" } }
        ]
      }
    }
  ]
}
```

### 4.4 `/data/zones.json`
```json
{
  "defaultZoneId": "zona1",
  "zones": [
    {
      "id": "zona1",
      "name": { "pt-BR": "Zona 1 — Floresta da Queda", "en": "Zone 1 — Fall Forest" },
      "mapId": "zona1",
      "width": 70400,
      "height": 57600,
      "spawn": { "x": 36792.8, "y": 26887.3, "facingAngle": 0.55 },
      "generator": { "seed": 20261205, "chunkSize": 512, "tileSize": 16, "clearingRadius": 480, "authoredRadius": 1200 }
    },
    {
      "id": "test_zone",
      "name": { "pt-BR": "Zona de Testes · Fronteira Expandida", "en": "Test Zone · Expanded Frontier" },
      "width": 12288,
      "height": 12288,
      "defaultSeason": "summer",
      "spawn": { "x": 6144, "y": 6144, "facingAngle": 1.57079632679 },
      "playerCollisionRadius": 22,
      "palette": { "ground": "#151719", "groundAccent": "#1C2022", "grid": "#202427", "border": "#3A3F45" },
      "obstacles": [
        { "id": "crate_01", "kind": "rect", "x": 5964, "y": 6004, "width": 72, "height": 54, "color": "#26282B", "stroke": "#101113" }
      ],
      "trees": [
        { "id": "pine_east_large", "variant": "forest_pine", "x": 6309, "y": 6194, "trunkRadius": 27, "canopyRadius": 94, "seed": 1041, "rotation": 0.25, "winterBare": false }
      ],
      "props": [],
      "generator": {
        "seed": 20261203,
        "chunkSize": 512,
        "tileSize": 16,
        "clearingRadius": 620,
        "authoredRadius": 900,
        "treesPerChunk": 14,
        "propsPerChunk": 30,
        "seasonPalettes": {
          "spring": { "base": "#1A2118", "accent": "#222B1D", "moss": "#314425", "soil": "#1D1A14", "litter": "#3A2E1E", "snow": "#E7EEF3" },
          "summer": { "base": "#141A14", "accent": "#1B241A", "moss": "#25381F", "soil": "#191712", "litter": "#2E2418", "snow": "#E7EEF3" },
          "autumn": { "base": "#1F1A13", "accent": "#2A2217", "moss": "#3B2B17", "soil": "#211A12", "litter": "#4A331B", "snow": "#E7EEF3" },
          "winter": { "base": "#1B2124", "accent": "#232C30", "moss": "#2A3438", "soil": "#1B1D1E", "litter": "#2C2A26", "snow": "#DCE7ED" },
          "winter_snow": { "base": "#252E33", "accent": "#303A40", "moss": "#39464C", "soil": "#2A3034", "litter": "#3A3D3E", "snow": "#EDF4F8" }
        },
        "snowCover": { "winter": 0.55, "winter_snow": 0.95 }
      }
    }
  ]
}
```

### 4.5 `/data/movement.json`
```json
{
  "scale": { "pixelsPerMeter": 40 },
  "stamina": {
    "max": 100,
    "exhaustedUntil": 25,
    "idleRegenPerSecond": 5,
    "walkRegenPerSecond": 2.5
  },
  "modes": {
    "walk": { "speedKmh": 4, "staminaCostPerSecond": 0 },
    "lightRun": { "speedKmh": 6.5, "staminaCostPerSecond": 0.8 },
    "intenseRun": { "speedKmh": 10, "staminaCostPerSecond": 3.5 }
  },
  "carryLoad": { "minSpeedMultiplier": 0.6, "fullLoadSpeedPenalty": 0.4 }
}
```
A velocidade em px/s é `(speedKmh / 3.6) × pixelsPerMeter` (1 km/h = 11,11 px/s). O traço `odds_stamina_drain` multiplica apenas `staminaCostPerSecond`.

### 4.6 `/data/terrain_speed.json`
```json
{
  "base": 1.0,
  "moss": 0.95,
  "soil": 0.9,
  "litter": 0.9,
  "snow": 0.75,
  "snowCoverThreshold": 0.5
}
```
A neve substitui o multiplicador do material quando `máscara de neve × cobertura da estação >= snowCoverThreshold`.

### 4.7 Formato do Save (`GameRunSave` dentro de `SaveSlotRecord`)
Cada slot em `strandkin_saves_v1` mantém compatibilidade retroativa no cabeçalho (`slotIndex`, `occupied`, `survivorName`, `difficulty`, `daysSurvived`, `updatedAtIso`) e inclui `runData: GameRunSave | null`:
- `version`: `2`
- `difficulty`: `'normal' | 'punitivo' | 'severo'`
- `rules`: `AdditionalRulesState`
- `character`: `{ survivorName, body, appearance, traits, presetId, presetExtraOptionId, flags, objective }`
- `world`: `{ zoneId, x, y, facingAngle, mapId?, season? }` (`mapId` é `'zona1' | 'testes'`; ausente ou desconhecido em saves antigos cai em `'testes'`; a estação é opcional e cai no `defaultSeason` da zona)
- `daysSurvived`: `number`
- `interactions?`: `WorldInteractionSaveState` (`{ removedObjectIds, objects }`, opcional para compatibilidade com saves anteriores; guarda objetos recolhidos e estado `open`/`examined`/`searchStatus`/`searchProgressSec`/`searchTotalSec`/`contents` com flags `discovered` e `revealTimeSec` de cada interativo)

O vigor não faz parte do save: ao carregar, o personagem volta ao máximo definido em `movement.json`.

### 4.8 Orçamento de Performance da Zona Expandida
- 12288 × 12288 px = 576 chunks de 512 px. A geração completa leva ~480 ms em Node (≈0,8 ms/chunk); chunks são gerados sob demanda e memorizados.
- Apenas chunks visíveis (câmera + 1 chunk de margem) mantêm sprites vivos; sair do alcance destrói o chunk e sua textura de solo.
- Solo, grade, obstáculos, borda e decalques: **1 textura por chunk por estação**. O mapa de materiais é assado a 1 pixel/tile e ampliado com bilinear (com 1 tile de margem dos vizinhos, evitando costura entre chunks); detalhes de material e grão são desenhados por cima. Troca de estação: retexturização imediata de árvores/props + rebake do solo em fila de 1 chunk/frame (~6–10 ms por chunk).
- O carregamento inicial (câmera + margem) assa ~20 chunks de forma síncrona; em Chromium isso aparece como uma tarefa longa de ~0,4 s, aceitável para a zona de estresse, mas ainda é o maior engasgo de inicialização.
- Copas/sombras/troncos usam protótipos por variante + faixa de raio, assados na resolução de exibição (sem supersampling, já que a câmera não tem zoom); texturas de estações inativas são liberadas. Props recortados uma única vez.
- Colisão usa `SpatialHash` + chunks vizinhos, então o custo por passo não cresce com o mundo inteiro.
- HUD React é atualizado a 10 Hz para posição e 2 Hz para estatísticas; a cena continua recebendo estado a 60 Hz.
- O painel `perf` no canto inferior direito mostra FPS, chunks, texturas, sprites visíveis, fila de bake e tempo do último bake. No mapa fixo o F3 também mostra `mapId`, coordenadas em blocos e metros, terreno, densidade e se o ponto está dentro da zona.
- O mapa fixo (1760 × 1440 m, blocos de 4 m) não gera textura de mundo inteiro: o mesmo streaming de chunks mantém apenas ~1,5 tela ao redor da câmera, descarrega o resto e assa solo, tinta e decoração em uma textura por chunk. A grade de 4 m é omitida nesse modo.

### 4.9 `/data/terrain_map.json`
```json
{
  "blockSizeM": 4,
  "rules": {
    "logRadiusM": 0.25,
    "bridgeWidthM": 2,
    "bridgeEveryM": 60,
    "bridgeFirstOffsetM": 30,
    "spawnDistanceM": 5,
    "wallDensityThreshold": 200,
    "wallSpacingM": 0.8,
    "wallJitterM": 0.05
  },
  "entries": [
    { "id": 3, "name": { "pt-BR": "Rio/riacho", "en": "River/stream" }, "material": "soil", "blocks": false, "speedMultiplier": 0.6, "color": "#20424C", "colorStrength": 0.7 }
  ]
}
```
Cada `id` mapeia para um dos quatro visuais existentes (`base`, `moss`, `soil`, `litter`) e aplica cor/força de tinta por cima. Se um `material` ou `id` não existir, o mapa cai no visual mais próximo disponível (`base`), sem quebrar o carregamento. `blocks: true` torna o bloco intransponível; `speedMultiplier` só é necessário quando o material base não representa a velocidade desejada (caso do rio a `0,6×`).
