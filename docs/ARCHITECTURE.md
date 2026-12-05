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
  - Definição das zonas jogáveis (iniciando com `test_zone`, 12288 × 12288): dimensões do mundo, ponto de nascimento (`spawn`), paleta visual de terreno, obstáculos/marcos de colisão, árvores autorais (`trees[]` com variante de conífera, `trunkRadius`, `canopyRadius`, `seed` e `rotation`) e objetos decorativos de solo (`props[]` extraídos da folha de sprites em `/assets/aistudio/Sprites_cef24b53.png`). O bloco opcional `generator` define seed determinística, tamanho de chunk/tile, raio de clareira, densidade de árvores/props por chunk e paletas de solo por estação — todo o conteúdo procedural nasce fora de `authoredRadius`, preservando a clareira inicial autoral. A velocidade do jogador não mora mais aqui: vem de `movement.json`.
- `data/movement.json`
  - Fonte única dos modos de deslocamento e vigor: escala (`pixelsPerMeter`), vigor máximo, limiar de esgotamento, regeneração parado/andando, velocidades em km/h e custo por segundo de cada modo, além dos parâmetros de carga (`minSpeedMultiplier`, `fullLoadSpeedPenalty`).
- `data/terrain_speed.json`
  - Multiplicadores de velocidade por material de solo (`base`, `moss`, `soil`, `litter`), multiplicador de neve e limiar de cobertura (`snowCoverThreshold`).
- `src/data/difficulties.ts` & `src/data/rules.ts`
  - Definições existentes de presets de dificuldade (`normal`, `punitivo`, `severo`) e regras adicionais (`Morte`, `Itens ao morrer`, `Salvamento`).

### 2.2 Camada de Lógica Pura (`src/game/`) — Sem Phaser
- `src/game/events.ts`
  - `GameEventBus` tipado (`on`, `off`, `emit`, `clear`) e instância compartilhada `gameEventBus` com catálogo completo de eventos da aplicação.
- `src/game/dataValidator.ts`
  - Parser e validador de esquema puro para `data/appearance.json`, `data/traits.json`, `data/presets.json`, `data/zones.json`, `data/vegetation.json`, `data/collision.json`, `data/terrain_density.json`, `data/movement.json` e `data/terrain_speed.json`. Emite/lança `ContentValidationError` (`{ file, field, message }`).
- `src/game/contentLoader.ts`
  - Busca `/data/*.json` na inicialização (`loadAndValidateContent` e `bootstrapContentWithEvents`), executa validação e publica `content:loaded` ou `content:error`.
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
- `src/game/worldSim.ts`
  - Simulação pura da zona de testes (`WorldSimulation` + ponte de eventos `createWorldSystemsBridge`): movimento WASD independente de framerate (`dt` limitado), colisão circular contra limites da zona, obstáculos, props bloqueantes (`data/collision.json`), corpos d'água e exclusivamente o `trunkRadius` das árvores (permitindo andar sob copas largas e através de arbustos), passagem com redução de `0,5×` e estado `squeezing` ("andar de lado") entre `0,6 m` e `0,9 m`, e cálculo do ângulo da cabeça em direção ao cursor. Consultas de colisão passam pelo broadphase espacial de `TerrainWorld`. Também aplica modos de marcha e vigor vindos de `movement.json`, multiplicadores de terreno, carga e o traço `odds_stamina_drain`.
- `src/game/movement.ts`
  - Lógica pura de deslocamento: conversão km/h → px/s, seleção de marcha (`idle`, `walk`, `lightRun`, `intenseRun`), dreno/regeneração de vigor, esgotamento, multiplicadores de carga, terreno e passagem. Nenhum número de balanceamento é fixado aqui.
- `src/game/terrain/` & `src/game/vegetation/` — geração procedural pura (sem Phaser)
  - `rng.ts`: hash determinístico (`hash32`) e `mulberry32`, sem estado global.
  - `noise.ts`: value noise 2D e FBM com interpolação smoothstep.
  - `chunkGenerator.ts`: gera materiais de solo (base, musgo, terra, folhiço), máscara de neve e scatter determinístico de props por chunk evitando corpos d'água. O layout não depende da estação.
  - `terrainWorld.ts`: cache de chunks, bucketização do conteúdo autoral por chunk, broadphase espacial, consulta de passagem estreita (`getVegetationPassageState`) e perfis de paleta por estação. É a única fonte de verdade usada por renderização e colisão.
  - `spatialHash.ts`: grade uniforme usada para limitar consultas de colisão.
  - `scatterPresets.ts`: tabela de pesos/escala/variantes sazonais dos props gerados (sem sprites de arbusto).
  - `vegetation/vegetationGenerator.ts`, `hexLattice.ts`, `pathMap.ts`, `scale.ts`: geração determinística por grade hexagonal respeitando densidade em `treesPerHectare` (`data/terrain_density.json`), espaçamento mínimo (`>= 0,6 m`) entre troncos gerados/autorais, exclusão em corpos d'água e flood-fill de alcançabilidade em grade de `0,1 m`.
- `src/game/saves.ts`
  - Persistência em 3 slots no `localStorage` (`strandkin_saves_v1`), armazenando metadados do slot + `GameRunSave` (`version: 2`, personagem completo, aparência, traços, antecedente/flags, objetivo, dificuldade, regras, zona e posição/ângulo), além de `switchSavePresetFlagsOnly`.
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
- `src/world/PhaserWorldController.ts`
  - `mountPhaserWorld`: instancia `Phaser.Game` (`Phaser.CANVAS`), conecta `createWorldSystemsBridge` ao `GameEventBus` e realiza limpeza ao sair do mundo.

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
- `WorldViewport.tsx` & `WorldHud.tsx`:
  - Hospeda o canvas Phaser 4 e exibe HUD minimalista (nome/antecedente, objetivo, zona, coordenadas, botão rápido de salvar e diálogo `Esc` com salvamento em slots, troca de antecedente alterando apenas flags e retorno ao menu).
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
| `save:requested` | `WorldHud` | `createWorldSystemsBridge` | `{ slotIndex: number }` |
| `save:completed` | `createWorldSystemsBridge` | `WorldViewport`, `App` | `{ slotIndex: number; slots: SaveSlotRecord[]; updatedAtIso: string; runSave: GameRunSave }` |
| `preset:switchRequested` | `WorldHud` | `createWorldSystemsBridge` | `{ presetId: string }` |
| `preset:switched` | `createWorldSystemsBridge` | `WorldViewport` | `{ presetId: string; flags: Record<string, PresetFlagValue>; runSave: GameRunSave }` |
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
  "defaultZoneId": "test_zone",
  "zones": [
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
- `world`: `{ zoneId, x, y, facingAngle, season? }` (a estação é opcional; saves antigos caem no `defaultSeason` da zona)
- `daysSurvived`: `number`

O vigor não faz parte do save: ao carregar, o personagem volta ao máximo definido em `movement.json`.

### 4.8 Orçamento de Performance da Zona Expandida
- 12288 × 12288 px = 576 chunks de 512 px. A geração completa leva ~480 ms em Node (≈0,8 ms/chunk); chunks são gerados sob demanda e memorizados.
- Apenas chunks visíveis (câmera + 1 chunk de margem) mantêm sprites vivos; sair do alcance destrói o chunk e sua textura de solo.
- Solo, grade, obstáculos, borda e decalques: **1 textura por chunk por estação**. O mapa de materiais é assado a 1 pixel/tile e ampliado com bilinear (com 1 tile de margem dos vizinhos, evitando costura entre chunks); detalhes de material e grão são desenhados por cima. Troca de estação: retexturização imediata de árvores/props + rebake do solo em fila de 1 chunk/frame (~6–10 ms por chunk).
- O carregamento inicial (câmera + margem) assa ~20 chunks de forma síncrona; em Chromium isso aparece como uma tarefa longa de ~0,4 s, aceitável para a zona de estresse, mas ainda é o maior engasgo de inicialização.
- Copas/sombras/troncos usam protótipos por variante + faixa de raio, assados na resolução de exibição (sem supersampling, já que a câmera não tem zoom); texturas de estações inativas são liberadas. Props recortados uma única vez.
- Colisão usa `SpatialHash` + chunks vizinhos, então o custo por passo não cresce com o mundo inteiro.
- HUD React é atualizado a 10 Hz para posição e 2 Hz para estatísticas; a cena continua recebendo estado a 60 Hz.
- O painel `perf` no canto inferior direito mostra FPS, chunks, texturas, sprites visíveis, fila de bake e tempo do último bake.
