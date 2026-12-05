# Strandkin

Jogo de sobrevivência hardcore realista em visão top-down, construído com **Phaser 4 + React + TypeScript + Vite**. Todo o conteúdo (aparência, traços, identidade, zonas, vegetação, colisão, movimento) é carregado de arquivos JSON em `data/` e validado campo a campo na inicialização.

## Requisitos

- **Node.js 22+** (o CI usa Node 22; o projeto também roda em Node 20+)
- **npm 10+**

## Instalação

```bash
npm ci
```

`npm ci` instala exatamente o `package-lock.json`, sem dependências de peer conflitantes. Para desenvolvimento, `npm install` também funciona.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento em `http://localhost:3000` |
| `npm run build` | Build de produção em `dist/` (copia `data/` e `src/assets/` para o bundle) |
| `npm run preview` | Serve o build de produção |
| `npm run lint` | Verificação de tipos com `tsc --noEmit` |
| `npm test` | Testes de lógica pura com `node:test` + `tsx` |
| `npm run clean` | Remove `dist/` e `server.js` |

## Como jogar

- **WASD** — mover
- **Shift** — corrida leve
- **Shift + Espaço** — corrida intensa *(desativada no momento via `"enabled": false` em `data/movement.json`; sem efeito no jogo, HUD ou F3)*
- **Mouse** — mirar a cabeça
- **F3** — painel de depuração (densidade, mapa de caminhos, camadas, carga, movimento)
- **Esc** — menu, salvamento em slots e troca de antecedente

O vigor (stamina) só aparece no HUD quando está abaixo do máximo ou enquanto o personagem corre. Ao chegar a zero, o personagem fica **esgotado**: continua andando, mas só volta a correr quando o vigor chega a 25.

### Velocidades de movimento (`data/movement.json`)

| Modo | Valores de teste de jogabilidade | px/s | Custo de vigor | Referência realista |
| --- | --- | --- | --- | --- |
| Caminhada (`walk`) | 6,5 km/h | 72,2 | 0 | 4 km/h |
| Corrida leve (`lightRun`) | 10 km/h | 111,1 | 1,0/s (100 s) | 6,5 km/h |
| Corrida intensa (`intenseRun`) | Desativada (`"enabled": false`) | — | 3,5/s *(inativo)* | 10 km/h |

## Estrutura de pastas

```
data/                 Conteúdo validado em runtime (fonte de verdade de balanceamento)
docs/                 Arquitetura e ficha técnica
public/               Arquivos estáticos servidos pelo Vite
src/
  components/         UI React (menu, criação, HUD, painéis)
  data/               Dados estáticos de dificuldade e regras
  game/               Lógica pura, sem Phaser/DOM
    terrain/          Geração de chunks, materiais, colisão e consultas espaciais
    vegetation/       Grade hexagonal, geração e mapa de caminhos
    movement.ts       Modos de deslocamento, vigor e multiplicadores
  i18n/               Textos pt-BR/en
  world/              Cena Phaser 4, renderização de chunks e texturas
  App.tsx             Fluxo de telas e integração por eventos
.github/workflows/    Integração contínua
```

## Conteúdo orientado a JSON

Os arquivos em `data/` são carregados por `src/game/contentLoader.ts` e validados por `src/game/dataValidator.ts`. Um erro de sintaxe ou de esquema mostra o **arquivo** e o **campo** exatos (por exemplo `data/movement.json` / `modes.walk.speedKmh`).

Arquivos atuais:

| Arquivo | Conteúdo |
| --- | --- |
| `appearance.json` | Tons de pele, cabelos, pelos faciais, acessórios e vestimentas |
| `traits.json` | Predisposições, custos e flags (inclui `odds_stamina_drain`) |
| `presets.json` | Antecedentes/identidades, histórias e objetivos |
| `zones.json` | Zonas, spawn, obstáculos, árvores autorais, props e gerador |
| `vegetation.json` | Escala, tamanho de tronco/copa, grade e LOD |
| `collision.json` | Corpo, passagens estreitas, props bloqueantes e água |
| `terrain_density.json` | Densidade de árvores, multiplicadores e ruído |
| `movement.json` | Escala de movimento, modos, vigor e carga |
| `terrain_speed.json` | Multiplicadores de velocidade por material e neve |

### Adicionando um novo arquivo JSON

1. Crie `data/meu_arquivo.json`.
2. Declare a interface e o validador em `src/game/dataValidator.ts`, sempre lançando `ContentValidationError(file, field, message)`.
3. Adicione o caminho em `DATA_FILE_PATHS` e no `Promise.all` de `src/game/contentLoader.ts`.
4. Inclua o catálogo em `ContentRegistry`.
5. Adicione um teste em `src/game/*.test.ts` cobrindo um valor válido e um campo inválido.
6. Rode `npm run lint && npm test && npm run build`.

Nunca coloque números de balanceamento diretamente na lógica: leia do catálogo.

## Testes e CI

`npm test` cobre validação de conteúdo, criação de personagem, salvamento, terreno procedural, vegetação, passagens estreitas e o sistema de movimento/vigor (72,2 e 111,1 px/s, 100 m andando em 55,4 s, 100 de resistência em 100 s de corrida, `intenseRun` desativado ignorado, dreno/regeneração, esgotamento, terreno, carga e independência de framerate).

O workflow `.github/workflows/ci.yml` roda em todo push e pull request:

```text
npm ci → npm run lint → npm test → npm run build
```

## Documentação

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arquitetura viva do projeto
- [`docs/FICHA_TECNICA.md`](docs/FICHA_TECNICA.md) — escala, glossário, enquadramento e decisões fechadas de design
