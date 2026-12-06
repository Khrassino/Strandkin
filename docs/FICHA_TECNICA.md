# Strandkin — Ficha Técnica

Documento de referência para escala, vocabulário, enquadramento, movimento e decisões de design já fechadas. Qualquer número de balanceamento citado aqui deve existir em `data/*.json`; a lógica em `src/game/` não guarda constantes de balanceamento.

---

## 1. Escala do mundo

| Grandeza | Valor | Observação |
| --- | --- | --- |
| Escala base | **1 m = 40 px** | `data/vegetation.json` e `data/movement.json` |
| Tile de terreno | **16 px = 0,4 m** | `zones[].generator.tileSize` |
| Chunk procedural | **512 px = 12,8 m** | `zones[].generator.chunkSize` |
| Tile de mundo (referência) | **32 m = 1.280 px** | `data/terrain_density.json` / `worldTileSizeM` |
| Zona 1 (mapa fixo) | **70.400 × 57.600 px = 1.760 × 1.440 m** | `data/zones.json` / `data/maps/zona1/` |
| Bloco do mapa fixo | **4 m = 160 px** | grades `.raw` de 440 × 360 |
| Zona de testes | **12.288 × 12.288 px = 307,2 × 307,2 m** | `data/zones.json` |
| Raio do corpo | **0,55 m = 22 px** | `data/collision.json` |
| Raio de passagem | **0,30 m = 12 px** | `data/collision.json` |

> A escala de 1 m = 40 px é compartilhada por vegetação, colisão, movimento e terreno. Alterar apenas um dos arquivos quebra a coerência; altere os dois juntos.

## 2. Enquadramento de referência (1280×720)

A câmera do mundo usa **zoom 1×** e não aplica escala dinâmica. Em uma janela de referência **1280×720**:

- largura visível: `1280 / 40 = **32 m**`
- altura visível: `720 / 40 = **18 m**`
- a área visível equivale a **1 tile de mundo de 32 m** de largura
- o centro da câmera segue o personagem com interpolação suave; o cursor mira a cabeça

O preview de personagem no criador usa zoom de **0,8× / 1,0× / 1,2×** apenas para inspeção estética. Esses zooms não alteram a escala do mundo.

## 3. Glossário

| Termo | Significado |
| --- | --- |
| **Chunk** | Bloco de terreno de 512 px (12,8 m) gerado e memorizado sob demanda. |
| **Tile** | Célula de material do terreno, 16 px (0,4 m). |
| **Bloco fixo** | Célula autoral de 4 m (160 px) do mapa da Zona 1, lida de `.raw`. |
| **Ravina** | Faixa intransponível ao longo de uma linha; atravessada só por troncos-pontes. |
| **Tronco-ponte** | Ponte determinística de 2 m de largura sobre uma ravina, a cada ~60 m. |
| **Tronco** | Círculo de colisão da árvore; apenas ele bloqueia. |
| **Copa** | Parte visual da árvore; nunca bloqueia. |
| **Passagem** | Espaço livre entre dois troncos. |
| **Squeeze** | Passagem estreita (0,6–0,9 m) que reduz a velocidade e força o corpo de lado. |
| **Marcha (gait)** | `idle`, `walk`, `lightRun` (e `intenseRun`, atualmente desativada via `"enabled": false`). |
| **Vigor (stamina)** | Recurso 0–100 que limita corridas. |
| **Esgotado** | Estado em que o vigor chegou a 0; impede correr até o vigor voltar a 25. |
| **Carga** | Razão 0–1 de peso carregado; ainda sem inventário, controlada no F3. |
| **LOD** | Nível de detalhe visual por distância. |

## 4. Modos de movimento

Todos os valores vêm de `data/movement.json`. A conversão é `px/s = (km/h ÷ 3,6) × 40`, ou seja, **1 km/h = 11,11 px/s**.

Os valores ativos abaixo são **valores de teste de jogabilidade**. A coluna **Referência realista** preserva as velocidades realistas de consulta (`4 / 6,5 / 10 km/h`). Enquanto `intenseRun` estiver com `"enabled": false`, `Shift + Espaço` não tem efeito extra e nem o HUD nem o painel F3 exibem esse modo.

| Modo | Tecla | Valores de teste de jogabilidade | px/s | 100 m | Custo de vigor | Duração com vigor cheio | Referência realista |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Parado (`idle`) | — | 0 | 0 | — | 0 | — | 0 km/h |
| Caminhada (`walk`) | WASD | 8,5 km/h | 94,4 | ≈42,4 s | 0 | — | 4 km/h |
| Corrida leve (`lightRun`) | Shift | 14 km/h | 155,6 | ≈25,7 s | 2,5/s *(Nível 3 · Normal)* | 40 s | 6,5 km/h |
| Corrida intensa (`intenseRun`) | Shift + Espaço *(desativada)* | Desativada (`"enabled": false`) | — | — | 3,5/s *(inativo)* | — | 10 km/h |

Regras:

- Andar **não gasta** vigor e regenera **1,0/s** (base).
- Parado regenera **2,0/s** (base — sempre mais rápido do que caminhando).
- Ambas as taxas de recuperação são multiplicadas pelo **condicionamento** e pelo **peso corporal**.
- Correr não regenera.
- Ao chegar a **0**, o personagem fica **esgotado** e é forçado a andar.
- O esgotamento termina quando o vigor volta a **25** (≈12,5 s parado ou ≈25 s andando na taxa base).
- Fadiga baixa aciona pós-processamento procedural sutil independente da câmera (vinheta periférica orgânica, dessaturação progressiva e oscilação lenta de luminosidade, moduladas suavemente pelo vigor e consumo).
- Passagens estreitas (**squeeze**) forçam caminhada e multiplicam a velocidade por **0,5**.
- O vigor não é salvo: ao carregar um save ele volta a **100**.

## 5. Multiplicadores de velocidade e vigor

A velocidade final é:

```text
v = v_modo × multiplicador_terreno × multiplicador_carga × multiplicador_passagem
```

### 5.1 Terreno (`data/terrain_speed.json`)

| Material | Multiplicador |
| --- | --- |
| Base | 1,00 |
| Musgo | 0,95 |
| Terra | 0,90 |
| Folhiço | 0,90 |
| Neve | 0,75 |

A neve é aplicada quando a cobertura efetiva (máscara do tile × cobertura da estação) atinge `snowCoverThreshold` (0,5). Fora disso, vale o material do tile. No mapa fixo, o rio/riacho sobrescreve o material com **0,6×** via `terrain_map.json`; os demais terrenos reutilizam os quatro multiplicadores acima.

### 5.2 Carga (`data/movement.json`)

```text
multiplicador_velocidade_carga = max(0,6; 1 − 0,4 × carga)
multiplicador_vigor_carga      = 1 + 0,5 × carga
```

`carga` é normalizada em 0–1 (`carryLoadRatio`). Conforme o peso se aproxima do máximo suportado (`1,0`), a velocidade cai até `0,6×` e o custo de vigor sobe linearmente até `1,5×`. O controle existe no painel **F3** para testes.

### 5.3 Condicionamento físico (`data/movement.json`)

Base estrutural para o futuro sistema de capacidades/habilidades, ajustável no **F3** (aba *Físico*):

| Nível | Nome | Custo de corrida leve | Vel. corrida | Recup. vigor | Duração (100 de vigor, Eutrófico, carga 0%) |
| --- | --- | --- | --- | --- | --- |
| 1 | Sedentário | 5,0/s | 0,8× | 0,60× | 20 s |
| 2 | Fora de forma | 3,5/s | 0,9× | 0,80× | ≈28,6 s |
| 3 | Normal *(padrão)* | 2,5/s | 1,0× | 1,00× | 40 s |
| 4 | Ativo | 1,5/s | 1,1× | 1,20× | ≈66,7 s |
| 5 | Atlético | 1,0/s | 1,2× | 1,40× | 100 s |

### 5.4 Peso corporal (`data/movement.json`)

Define a velocidade base da corrida leve (km/h) e os multiplicadores de consumo e recuperação de vigor, também ajustável na aba *Físico* do **F3**:

| Nível | Nome | Base corrida | Multiplicador de vigor | Recup. vigor |
| --- | --- | --- | --- | --- |
| 1 | Esquelético | 15,0 km/h | 0,80× | 1,20× |
| 2 | Magro | 14,5 km/h | 0,90× | 1,10× |
| 3 | Eutrófico *(padrão)* | 14,0 km/h | 1,00× | 1,00× |
| 4 | Sobrepeso | 13,5 km/h | 1,20× | 0,90× |
| 5 | Obeso | 13,0 km/h | 1,40× | 0,80× |

### 5.5 Traços

O traço com flag **`odds_stamina_drain`** multiplica o **custo** de vigor junto com condicionamento, peso e carga:

| Traço | Flag |
| --- | --- |
| Resistente | 0,85 |
| Frágil | 1,20 |

Sem a flag, o multiplicador é 1.

## 6. Decisões de design fechadas

1. **Escala fixa em 1 m = 40 px.** Não há zoom de câmera no mundo.
2. **Apenas troncos colidem.** Copas e arbustos são atravessáveis.
3. **Passagens de 0,6–0,9 m** permitem squeeze a 0,5× e nunca permitem correr.
4. **Passagens abaixo de 0,6 m** são bloqueadas por cápsula; a geração nunca cria vãos entre 0 e 0,6 m.
5. **Andar é livre de custo.** O vigor só limita corridas.
6. **Corrida leve e intensa usam Shift e Shift+Espaço**, respectivamente.
7. **Esgotamento em 0** só termina em 25; não há histerese adicional.
8. **O vigor não é persistido.** Saves antigos continuam válidos e carregam com vigor cheio.
9. **Nenhum número de balanceamento no código.** Alterar `movement.json` ou `terrain_speed.json` muda o comportamento sem recompilar lógica.
10. **Conteúdo autoral e props de teste são preservados** ao editar JSON; novos arquivos seguem o padrão `file` + `field` nos erros de validação.
11. **Novo jogo começa na Zona 1 — Floresta da Queda**, mapa fixo autoral; a Zona de testes continua selecionável em Configurações e saves antigos sem `mapId` carregam nela.
12. **Fora de `zona.raw = 1` é intransponível.** Ravinas bloqueiam, exceto pelos troncos-pontes; mar, águas rasas e lago também bloqueiam.
13. **Blocos de 4 m não podem aparecer como quadrados.** A amostragem usa ruído de baixa frequência (~1,2 m) e as bordas são suavizadas em ~2 m; `altura.raw` só sombreia.

## 7. Como alterar o balanceamento

1. Edite `data/movement.json` (modos, vigor, carga) ou `data/terrain_speed.json` (materiais e neve).
2. Rode `npm run lint && npm test`.
3. Abra o jogo e confirme no F3: modo atual, vigor, carga e velocidade.
4. Se o JSON ficar inválido, a tela de erro mostra o arquivo e o campo exatos.

## 8. Arquivos relacionados

- `data/movement.json`
- `data/terrain_speed.json`
- `data/terrain_map.json`
- `data/maps/zona1/`
- `src/game/movement.ts`
- `src/game/mapLoader.ts`
- `src/game/mapValidator.ts`
- `src/game/worldSim.ts`
- `src/game/terrain/terrainWorld.ts`
- `src/world/TestZoneScene.ts`
- `src/components/WorldHud.tsx`
- `src/game/movement.test.ts`
- `src/game/fixedMap.test.ts`
