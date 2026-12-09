import {
  DeathRuleId,
  DifficultyId,
  ItemsOnDeathRuleId,
  SavingRuleId,
} from '../data/difficulties';
import type {
  EquipmentSlotId,
  InteractiveItemCategory,
} from '../game/dataValidator';

export type LocaleId = 'pt-BR' | 'en';

export interface DifficultyTextBundle {
  name: string;
  description: string;
  tableValues: {
    supplies: string;
    threats: string;
    health: string;
    sanity: string;
    events: string;
  };
  tableMetrics: {
    supplies: string;
    threats: string;
    health: string;
    sanity: string;
    events: string;
  };
}

export interface LocaleTexts {
  metaTitle: string;
  subtitle: string;
  menu: {
    ariaNav: string;
    ariaItems: string;
    newGame: string;
    loadGame: string;
    settings: string;
    exit: string;
    controlHints: string;
  };
  difficulty: {
    kicker: string;
    heading: string;
    back: string;
    customBadge: string;
    continueToRules: string;
    continueDirect: string;
    readyKicker: string;
    readyLabel: string;
    readyNextStage: string;
    readyRulesSummaryTitle: string;
    changeSettings: string;
    returnToMenu: string;
    tooltipMetricPrefix: string;
    rows: {
      supplies: string;
      threats: string;
      health: string;
      mental: string;
      events: string;
    };
    rowTooltips: {
      supplies: string;
      threats: string;
      health: string;
      mental: string;
      events: string;
    };
    rowTooltipAlerts: {
      health: string;
      events: string;
    };
    presets: Record<DifficultyId, DifficultyTextBundle>;
  };
  rules: {
    kicker: string;
    heading: string;
    backToDifficulty: string;
    baseLabel: string;
    customLabel: string;
    resetToDefaults: string;
    irreversibleBadge: string;
    startAction: string;
    confirmModalTitle: string;
    confirmModalBody: string;
    confirmModalProceed: string;
    confirmModalCancel: string;
    categories: {
      death: {
        title: string;
        options: Record<DeathRuleId, { label: string; description: string }>;
      };
      itemsOnDeath: {
        title: string;
        options: Record<ItemsOnDeathRuleId, { label: string; description: string }>;
      };
      saving: {
        title: string;
        options: Record<SavingRuleId, { label: string; description: string }>;
      };
    };
  };
  loadGame: {
    kicker: string;
    heading: string;
    back: string;
    slotPrefix: string;
    emptySlot: string;
    difficultyLabel: string;
    daysSurvivedLabel: string;
    load: string;
    delete: string;
    deleteAriaPrefix: string;
    emptyHint: string;
  };
  settings: {
    kicker: string;
    heading: string;
    back: string;
    mapSection: string;
    map: string;
    mapOptions: Record<'zona1' | 'testes', string>;
    audioSection: string;
    masterVolume: string;
    ambientVolume: string;
    sfxVolume: string;
    atmosphereSection: string;
    language: string;
    languageOptions: Record<LocaleId, string>;
    inventoryLayout: string;
    inventoryLayoutOptions: Record<'classic' | 'docked', string>;
    filmGrain: string;
    atmosphericParticles: string;
    reducedMotion: string;
    mouseSensitivity: string;
    controlHints: string;
    enabled: string;
    disabled: string;
    resetDefaults: string;
    savedNotice: string;
    saveButton: string;
  };
  exit: {
    kicker: string;
    heading: string;
    body: string;
    confirm: string;
    cancel: string;
    endedMessage: string;
    returnToMenu: string;
  };
  character: {
    kicker: string;
    heading: string;
    back: string;
    bodyTypeLabel: string;
    bodyTypes: {
      male: string;
      female: string;
    };
    proportionsSection: string;
    sliders: {
      shoulderSize: string;
      torsoWidth: string;
      torsoLength: string;
      handSize: string;
      headSize: string;
      breastSize: string;
      chestSize: string;
    };
    portraitFrameTitle: string;
    followCursorOn: string;
    frontViewOnly: string;
    canvasHintRotate: string;
    canvasHintFront: string;
    anatomyNote: string;
    resetDefaults: string;
    confirmAction: string;
    continueToIdentityAction: string;
    enterWorldAction: string;
    savedNotice: string;
    survivorNameLabel: string;
    survivorNamePlaceholder: string;
    tabs: {
      body: string;
      appearance: string;
    };
    appearance: {
      skinToneLabel: string;
      hairCategoryLabel: string;
      hairTypeLabel: string;
      hairTypePrefix: string;
      hairGrowthNote: string;
      hairColorLabel: string;
      facialHairLabel: string;
      clothingCategoryLabel: string;
      clothingVariationLabel: string;
      clothingColorLabel: string;
      clothingCostHint: string;
      accessorySlotsLabel: string;
      accessoryNoneLabel: string;
      variationPrefix: string;
    };
    traits: {
      kicker: string;
      heading: string;
      sectionTitle: string;
      helper: string;
      balanceLabel: string;
      clothingModifierLabel: string;
      positiveGroupTitle: string;
      negativeGroupTitle: string;
      positiveHint: string;
      negativeHint: string;
      incompatiblePrefix: string;
      negativeBalanceWarning: string;
      clearSelection: string;
      activeFlagsTitle: string;
      continueAction: string;
      enterZoneActions: Record<'zona1' | 'testes', string>;
    };
    identity: {
      kicker: string;
      heading: string;
      sectionTitle: string;
      artworkPlaceholderTitle: string;
      artworkPlaceholderNote: string;
      extraConfigTitle: string;
      storyLabel: string;
      objectiveLabel: string;
      flagsLabel: string;
      flagsDormantHint: string;
      continueToTraitsAction: string;
    };
  };
  world: {
    zoneLabel: string;
    objectiveLabel: string;
    presetLabel: string;
    positionLabel: string;
    controlsHint: string;
    quickSave: string;
    menuButton: string;
    pauseHeading: string;
    resumeButton: string;
    saveToSlotLabel: string;
    slotOccupiedTag: string;
    slotEmptyTag: string;
    savedFlash: string;
    switchPresetTitle: string;
    switchPresetHint: string;
    activeFlagsTitle: string;
    returnToMenu: string;
    densityLabel: string;
    pathMapLabel: string;
    movementLabel: string;
    staminaLabel: string;
    exhaustedLabel: string;
    carryLoadLabel: string;
    conditioningLabel: string;
    conditioningLevelPrefix: string;
    bodyWeightLabel: string;
    runSpeedLabel: string;
    weightBaseSpeedLabel: string;
    staminaDrainLabel: string;
    staminaRegenLabel: string;
    debugTabs: {
      physique: string;
      world: string;
      metrics: string;
    };
    movementModes: {
      idle: string;
      walk: string;
      lightRun: string;
      intenseRun: string;
    };
    layers: {
      label: string;
      trees: string;
      bushes: string;
      rocks: string;
      grass: string;
      logs: string;
      showAll: string;
    };
    seasons: {
      label: string;
      spring: string;
      summer: string;
      autumn: string;
      winter: string;
      winter_snow: string;
    };
    interaction: {
      objectTypes: {
        pickup: string;
        container: string;
        wreckage: string;
        examinable: string;
      };
      states: {
        open: string;
        closed: string;
        accessible: string;
        available: string;
      };
      searchStates: {
        unsearched: string;
        searching: string;
        paused: string;
        completed: string;
        empty: string;
      };
      actions: {
        examine: string;
        open: string;
        close: string;
        search: string;
        resumeSearch: string;
        pause_search: string;
        collect: string;
      };
      contentsHeading: string;
      unsearchedPrompt: string;
      searchingSlotPrompt: string;
      pausedSlotPrompt: string;
      searchCompletePrompt: string;
      emptyContainer: string;
      otherNearbyOne: string;
      otherNearbyMany: string;
      collectedPrefix: string;
      examinedPrefix: string;
      slotAnalyzing: string;
      slotUnexamined: string;
      clickToFocusSearch: string;
      categories: Record<InteractiveItemCategory, string>;
    };
    inventory: {
      title: string;
      slotsLabel: string;
      weightLabel: string;
      empty: string;
      unitWeightLabel: string;
      totalWeightLabel: string;
      refusedSlots: string;
      refusedWeight: string;
      openButton: string;
      closeButton: string;
      closeAria: string;
      keyboardHint: string;
      containerTitle: string;
      containerEmpty: string;
      containerHint: string;
      containerClosed: string;
      containerSearchHint: string;
      contentsLabel: string;
      equipmentTitle: string;
      equipmentHint: string;
      equipmentSlots: Record<EquipmentSlotId, string>;
      slotEmpty: string;
      inHandTitle: string;
      inHandEmpty: string;
      holdInHand: string;
      stowFromHand: string;
      dockCollapse: string;
      dockExpand: string;
      compartmentsHeading: string;
      noStorageEquipped: string;
      equip: string;
      unequip: string;
      equippedLabel: string;
      equipSlotLabel: string;
      compartmentsCountLabel: string;
      incompatibleSlot: string;
      detailsTitle: string;
      dimensionsLabel: string;
      quantityLabel: string;
      categoryLabel: string;
      rotate: string;
      cancel: string;
      collect: string;
      store: string;
      examine: string;
      split: string;
      splitConfirm: string;
      drop: string;
      sort: string;
      compact: string;
      selectedLabel: string;
      moveHint: string;
      dragHint: string;
      placementInvalid: string;
      transferUnavailable: string;
      mutationErrors: {
        compartment_not_empty: string;
        incompatible_category: string;
        out_of_bounds: string;
        occupied: string;
        weight: string;
        slots: string;
        not_equippable: string;
        slot_mismatch: string;
        invalid_quantity: string;
        generic: string;
      };
    };
  };
  dataError: {
    kicker: string;
    heading: string;
    fileLabel: string;
    fieldLabel: string;
    detailLabel: string;
    retryButton: string;
  };
}

export const LOCALE_TEXTS: Record<LocaleId, LocaleTexts> = {
  'pt-BR': {
    metaTitle: 'Strandkin — Sobrevivência Hardcore Top-Down',
    subtitle: 'Sobrevivência Hardcore Top-Down',
    menu: {
      ariaNav: 'Menu principal',
      ariaItems: 'Opções do jogo',
      newGame: 'Novo Jogo',
      loadGame: 'Carregar Jogo',
      settings: 'Configurações',
      exit: 'Sair',
      controlHints: 'Setas ou Mouse para navegar · Enter para selecionar · Esc para voltar',
    },
    difficulty: {
      kicker: 'Novo Jogo',
      heading: 'Escolha a Dificuldade',
      back: 'Voltar',
      customBadge: 'Personalizado',
      continueToRules: 'Regras Adicionais',
      continueDirect: 'Continuar',
      readyKicker: 'Novo Jogo · Preparação',
      readyLabel: 'Dificuldade',
      readyNextStage:
        'A personalização de sobrevivente em visão top-down (Etapa 1) será habilitada a seguir para esta jornada.',
      readyRulesSummaryTitle: 'Regras definidas',
      changeSettings: 'Alterar Dificuldade e Regras',
      returnToMenu: 'Voltar ao Menu',
      tooltipMetricPrefix: 'Parâmetro atual',
      rows: {
        supplies: 'Frequência de recursos',
        threats: 'Agressividade hostil',
        health: 'Ritmo de mazelas',
        mental: 'Desgaste mental',
        events: 'Preparação para eventos',
      },
      rowTooltips: {
        supplies: 'Define a frequência de ocorrência dos suprimentos pelo mapa.',
        threats: 'Define a velocidade de detecção inimiga e a probabilidade de um inimigo atacar.',
        health: 'Define a velocidade com que uma mazela progride para estágios mais letais.',
        mental: 'Define a velocidade com que eventos abalam o estado emocional dos personagens.',
        events: 'Define o tempo disponível para detecção de um evento de clima ou de invasão.',
      },
      rowTooltipAlerts: {
        health: '(!) O tratamento específico é necessário em todos os níveis de dificuldade.',
        events:
          '(!) O tempo para um evento é pré-determinado, mas a não detecção do jogador pode afetar a qualidade da preparação.',
      },
      presets: {
        normal: {
          name: 'Normal',
          description:
            'A ilha cobra, mas dá tempo para aprender. Você enfrenta fome, sede e cansaço, trata picadas e ferimentos e respeita os animais. A mente se recupera com descanso, e as ameaças dão tempo para agir.',
          tableValues: {
            supplies: 'Moderada',
            threats: 'Previsível',
            health: 'Progressão lenta',
            sanity: 'Resiliente',
            events: 'Ampla',
          },
          tableMetrics: {
            supplies: '80%',
            threats: '1,0×',
            health: '1,0×',
            sanity: '1,0×',
            events: '100%',
          },
        },
        punitivo: {
          name: 'Punitivo',
          description:
            'Os animais caçam, qualquer picada vira risco e o medo e a solidão corroem a mente. O clima muda sem pedir licença, os invasores chegam antes do esperado e cada escolha passa a pesar.',
          tableValues: {
            supplies: 'Baixa',
            threats: 'Agressiva',
            health: 'Progressão rápida',
            sanity: 'Instável',
            events: 'Curta',
          },
          tableMetrics: {
            supplies: '50%',
            threats: '1,4×',
            health: '1,5×',
            sanity: '1,5×',
            events: '50%',
          },
        },
        severo: {
          name: 'Severo',
          description:
            'O corpo falha depressa, e a mente falha junto. O frio, o calor e o escuro não esperam, e predadores e invasores chegam sem aviso. Quem não cuida de si e dos seus não vê a próxima estação.',
          tableValues: {
            supplies: 'Escassa',
            threats: 'Implacável',
            health: 'Progressão Letal',
            sanity: 'Frágil',
            events: 'Mínima',
          },
          tableMetrics: {
            supplies: '30%',
            threats: '1,8×',
            health: '2,0×',
            sanity: '2,0×',
            events: '30%',
          },
        },
      },
    },
    rules: {
      kicker: 'Novo Jogo · Regras Adicionais',
      heading: 'Regras da Incursão',
      backToDifficulty: 'Voltar',
      baseLabel: 'Base',
      customLabel: 'Personalizado',
      resetToDefaults: 'Restaurar padrão da dificuldade',
      irreversibleBadge: 'Irreversível',
      startAction: 'Confirmar e Prosseguir',
      confirmModalTitle: 'Confirmar Regras Irreversíveis',
      confirmModalBody:
        'As seguintes regras marcadas como irreversíveis não poderão ser alteradas depois do início da partida:',
      confirmModalProceed: 'Confirmar e Iniciar',
      confirmModalCancel: 'Revisar Regras',
      categories: {
        death: {
          title: 'Morte',
          options: {
            last_save: {
              label: 'Último salvamento',
              description: 'Retorna ao ponto salvo mais recente ao morrer.',
            },
            respawn_shelter: {
              label: 'Renascer em abrigo',
              description: 'Desperta novamente em um abrigo seguro após a queda.',
            },
            successor: {
              label: 'Sucessor',
              description: 'O mundo persiste e você assume um novo sobrevivente.',
            },
            permanent: {
              label: 'Morte permanente',
              description: 'A morte encerra definitivamente esta jornada e o registro é perdido.',
            },
          },
        },
        itemsOnDeath: {
          title: 'Itens ao morrer',
          options: {
            keep: {
              label: 'Manter',
              description: 'Preserva seu inventário ao retornar.',
            },
            lose_part: {
              label: 'Perder parte',
              description: 'Parte dos suprimentos e equipamentos se perde na queda.',
            },
            drop_on_body: {
              label: 'Deixar no corpo',
              description: 'Todo o inventário permanece no corpo no local da morte.',
            },
          },
        },
        saving: {
          title: 'Salvamento',
          options: {
            free: {
              label: 'Livre',
              description: 'Permite salvar manualmente a qualquer momento seguro.',
            },
            shelters: {
              label: 'Em abrigos',
              description: 'Só é possível salvar dentro de abrigos estabelecidos.',
            },
            on_sleep: {
              label: 'Ao dormir',
              description: 'O progresso é salvo apenas durante o descanso.',
            },
            auto_single: {
              label: 'Automático e único',
              description:
                'Salva automaticamente em um único registro contínuo, impedindo retornar a pontos anteriores.',
            },
          },
        },
      },
    },
    loadGame: {
      kicker: 'Registros Locais',
      heading: 'Carregar Jogo',
      back: 'Voltar',
      slotPrefix: 'Slot',
      emptySlot: 'Vazio — Nenhum registro salvo',
      difficultyLabel: 'Dificuldade',
      daysSurvivedLabel: 'Dias sobrevividos',
      load: 'Carregar',
      delete: 'Excluir',
      deleteAriaPrefix: 'Excluir Slot',
      emptyHint:
        'Nenhuma jornada foi registrada neste dispositivo ainda. Inicie um novo jogo para criar seu primeiro registro de sobrevivência.',
    },
    settings: {
      kicker: 'Preferências',
      heading: 'Configurações',
      back: 'Voltar',
      mapSection: 'Mapa',
      map: 'Mapa do Novo Jogo',
      mapOptions: {
        zona1: 'Zona 1 — Floresta da Queda',
        testes: 'Zona de testes',
      },
      audioSection: 'Áudio',
      masterVolume: 'Volume Geral',
      ambientVolume: 'Volume Ambiente',
      sfxVolume: 'Efeitos Sonoros',
      atmosphereSection: 'Idioma, Atmosfera e Controles',
      language: 'Idioma',
      languageOptions: {
        'pt-BR': 'Português (BR)',
        en: 'English',
      },
      inventoryLayout: 'Layout do Inventário',
      inventoryLayoutOptions: {
        classic: 'Clássico (Lateral)',
        docked: 'Modular (Inferior)',
      },
      filmGrain: 'Grão Cinematográfico',
      atmosphericParticles: 'Partículas de Cinza',
      reducedMotion: 'Reduzir Movimento',
      mouseSensitivity: 'Sensibilidade da Mira',
      controlHints: 'Dicas de Teclado',
      enabled: 'Ativado',
      disabled: 'Desativado',
      resetDefaults: 'Restaurar Padrões',
      savedNotice: 'Configurações salvas',
      saveButton: 'Salvar Configurações',
    },
    exit: {
      kicker: 'Encerrar',
      heading: 'Sair de Strandkin?',
      body: 'Suas preferências locais permanecem salvas neste dispositivo.',
      confirm: 'Confirmar Saída',
      cancel: 'Cancelar',
      endedMessage: 'Sessão encerrada.',
      returnToMenu: 'Retornar ao Menu',
    },
    character: {
      kicker: 'Etapa 1 · Base Corporal',
      heading: 'Criar Sobrevivente',
      back: 'Voltar',
      bodyTypeLabel: 'Biotipo',
      bodyTypes: {
        male: 'Masculino',
        female: 'Feminino',
      },
      proportionsSection: 'Proporções do Corpo',
      sliders: {
        shoulderSize: 'Tamanho dos ombros',
        torsoWidth: 'Largura do tronco',
        torsoLength: 'Comprimento do tronco',
        handSize: 'Tamanho das mãos',
        headSize: 'Tamanho da cabeça',
        breastSize: 'Tamanho do busto',
        chestSize: 'Tamanho do busto',
      },
      portraitFrameTitle: 'Moldura Facial',
      followCursorOn: 'Seguir Cursor',
      frontViewOnly: 'Vista Frontal',
      canvasHintRotate: 'Mova o mouse sobre o corpo para girar a mira top-down',
      canvasHintFront: 'Vista frontal travada para ajuste fino de proporções',
      anatomyNote: '',
      resetDefaults: 'Restaurar Padrão',
      confirmAction: 'Confirmar Base Corporal',
      continueToIdentityAction: 'Continuar: Identidade',
      enterWorldAction: 'Entrar na Zona 1',
      savedNotice: 'Sobrevivente salvo para esta jornada.',
      survivorNameLabel: 'Nome do Sobrevivente',
      survivorNamePlaceholder: 'Sobrevivente',
      tabs: {
        body: 'Corpo',
        appearance: 'Aparência',
      },
      appearance: {
        skinToneLabel: 'Tom de Pele',
        hairCategoryLabel: 'Base de Cabelo',
        hairTypeLabel: 'Tipo de Corte',
        hairTypePrefix: 'Tipo',
        hairGrowthNote: 'Estágios previstos em jogo: Raspado → Curto → Médio → Longo',
        hairColorLabel: 'Cor do Cabelo',
        facialHairLabel: 'Pelos Faciais',
        clothingCategoryLabel: 'Vestimenta Inicial',
        clothingVariationLabel: 'Variação da Peça',
        clothingColorLabel: 'Cor da Roupa',
        clothingCostHint: 'Algumas variações iniciais custam pontos de criação.',
        accessorySlotsLabel: 'Acessórios',
        accessoryNoneLabel: 'Nenhum',
        variationPrefix: 'Var.',
      },
      traits: {
        kicker: 'Etapa 3 · Predisposições',
        heading: 'Traços e Saldo de Pontos',
        sectionTitle: 'Predisposições',
        helper:
          'Começa em 0 pontos (ajustado por eventuais vestimentas pagas). Só é possível avançar com saldo igual ou maior que zero.',
        balanceLabel: 'Saldo',
        clothingModifierLabel: 'Vestimenta',
        positiveGroupTitle: 'Positivas',
        negativeGroupTitle: 'Negativas',
        positiveHint: 'Custam pontos (-)',
        negativeHint: 'Concedem pontos (+)',
        incompatiblePrefix: 'Oposto de',
        negativeBalanceWarning:
          'Saldo negativo. Escolha disposições negativas ou remova custos para atingir saldo >= 0.',
        clearSelection: 'Limpar Seleção',
        activeFlagsTitle: 'Flags Geradas em Tempo Real',
        continueAction: 'Entrar na Zona 1',
        enterZoneActions: {
          zona1: 'Entrar na Zona 1',
          testes: 'Entrar na Zona de Testes',
        },
      },
      identity: {
        kicker: 'Etapa 2 · Identidade',
        heading: 'Escolher Identidade',
        sectionTitle: 'Antecedente',
        artworkPlaceholderTitle: 'Arte da Identidade',
        artworkPlaceholderNote: 'Espaço reservado para ilustração temática desta identidade (vazio por enquanto).',
        extraConfigTitle: 'Configuração Extra da Identidade',
        storyLabel: 'História',
        objectiveLabel: 'Objetivo Inicial',
        flagsLabel: 'Flags Sugeridas (Inativas)',
        flagsDormantHint:
          'Sem efeito mecânico imediato; reservadas para afinidade, enredo, probabilidades e potenciais.',
        continueToTraitsAction: 'Continuar: Predisposições',
      },
    },
    world: {
      zoneLabel: 'Zona',
      objectiveLabel: 'Objetivo',
      presetLabel: 'Antecedente',
      positionLabel: 'Posição',
      controlsHint: 'WASD Mover · Mouse Mirar Cabeça · E Interagir · Esc Menu / Salvar',
      quickSave: 'Salvar',
      menuButton: 'Menu (Esc)',
      pauseHeading: 'Registro de Campo',
      resumeButton: 'Retomar',
      saveToSlotLabel: 'Salvar em Slot Local',
      slotOccupiedTag: 'Sobrescrever',
      slotEmptyTag: 'Vazio',
      savedFlash: 'Salvo no Slot',
      switchPresetTitle: 'Trocar Antecedente (Apenas Flags)',
      switchPresetHint: 'Altera somente as flags do antecedente sem modificar aparência, traços, objetivo, zona ou posição.',
      activeFlagsTitle: 'Flags Ativas',
      returnToMenu: 'Voltar ao Menu',
      densityLabel: 'Densidade de árvores',
      pathMapLabel: 'Mapa de caminhos',
      movementLabel: 'Movimento',
      staminaLabel: 'Vigor',
      exhaustedLabel: 'Esgotado',
      carryLoadLabel: 'Carga',
      conditioningLabel: 'Condicionamento',
      conditioningLevelPrefix: 'Nível',
      bodyWeightLabel: 'Peso',
      runSpeedLabel: 'Vel. corrida',
      weightBaseSpeedLabel: 'Base peso',
      staminaDrainLabel: 'Custo corrida',
      staminaRegenLabel: 'Recup. parado / andando',
      debugTabs: {
        physique: 'Físico',
        world: 'Mundo',
        metrics: 'Métricas',
      },
      movementModes: {
        idle: 'Parado',
        walk: 'Caminhada',
        lightRun: 'Corrida leve',
        intenseRun: 'Corrida intensa',
      },
      layers: {
        label: 'Camadas',
        trees: 'Árvores',
        bushes: 'Arbustos',
        rocks: 'Rochas',
        grass: 'Gramas',
        logs: 'Troncos',
        showAll: 'Tudo',
      },
      seasons: {
        label: 'Estação',
        spring: 'Primavera',
        summer: 'Verão',
        autumn: 'Outono',
        winter: 'Inverno',
        winter_snow: 'Neve',
      },
      interaction: {
        objectTypes: {
          pickup: 'Objeto',
          container: 'Recipiente',
          wreckage: 'Destroços',
          examinable: 'Inspecionável',
        },
        states: {
          open: 'Aberta',
          closed: 'Fechada',
          accessible: 'Acessível',
          available: 'Disponível',
        },
        searchStates: {
          unsearched: 'Não vasculhado',
          searching: 'Vasculhando',
          paused: 'Pausada',
          completed: 'Vasculhado',
          empty: 'Vazio',
        },
        actions: {
          examine: 'Examinar',
          open: 'Abrir',
          close: 'Fechar',
          search: 'Procurar',
          resumeSearch: 'Retomar',
          pause_search: 'Pausar',
          collect: 'Recolher',
        },
        contentsHeading: 'Conteúdo',
        unsearchedPrompt: 'Conteúdo ainda não verificado. Inicie uma busca para revistar o interior.',
        searchingSlotPrompt: 'Vasculhando compartimento…',
        pausedSlotPrompt: 'Restam áreas não verificadas.',
        searchCompletePrompt: 'Busca concluída.',
        emptyContainer: 'Recipiente vazio — nada útil encontrado.',
        otherNearbyOne: '+1 próximo',
        otherNearbyMany: '+{n} próximos',
        collectedPrefix: 'Recolhido',
        examinedPrefix: 'Inspeção',
        slotAnalyzing: 'Analisando objeto selecionado',
        slotUnexamined: 'Não examinado',
        clickToFocusSearch: 'Clique em ? para priorizar busca',
        categories: {
          water: 'Água',
          food: 'Alimento',
          medical: 'Médico',
          tool: 'Ferramenta',
          light: 'Iluminação',
          fuel: 'Combustível',
          material: 'Material',
          document: 'Documento',
          clothing: 'Vestimenta',
          equipment: 'Equipamento',
        },
      },
      inventory: {
        title: 'Inventário',
        slotsLabel: 'Itens',
        weightLabel: 'Carga',
        empty: 'Nenhum item guardado.',
        unitWeightLabel: 'un',
        totalWeightLabel: 'total',
        refusedSlots: 'Sem espaço disponível.',
        refusedWeight: 'Peso excedido.',
        openButton: 'Inventário (I)',
        closeButton: 'Fechar',
        closeAria: 'Fechar inventário',
        keyboardHint: 'Arraste · R girar · Clique direito ações · Esc fechar',
        containerTitle: 'Recipiente',
        containerEmpty: 'Nada encontrado.',
        containerHint: 'Aproxime-se de um recipiente para acessar seu interior.',
        containerClosed: 'Recipiente fechado. Abra para acessar o conteúdo.',
        containerSearchHint: 'Vasculhe o recipiente para revelar os itens.',
        contentsLabel: 'Itens',
        equipmentTitle: 'Equipamento',
        equipmentHint: 'Slots ativos do personagem.',
        equipmentSlots: {
          head: 'Cabeça',
          glasses: 'Óculos',
          scarf: 'Cachecol',
          torso: 'Torso',
          hands: 'Mãos',
          legs: 'Calça',
          feet: 'Pés',
          backpack: 'Mochila',
        },
        slotEmpty: 'Vazio',
        inHandTitle: 'Item na mão',
        inHandEmpty: 'Mão vazia',
        holdInHand: 'Segurar na mão',
        stowFromHand: 'Guardar',
        dockCollapse: 'Recolher equipamento e mão',
        dockExpand: 'Expandir equipamento e mão',
        compartmentsHeading: 'Compartimentos',
        noStorageEquipped: 'Nenhum compartimento equipado.',
        equip: 'Equipar',
        unequip: 'Desequipar',
        equippedLabel: 'Equipado',
        equipSlotLabel: 'Slot',
        compartmentsCountLabel: 'Compartimentos',
        incompatibleSlot: 'Esta peça não encaixa nesse slot.',
        detailsTitle: 'Detalhes',
        dimensionsLabel: 'Tamanho',
        quantityLabel: 'Qtd',
        categoryLabel: 'Categoria',
        rotate: 'Girar (R)',
        cancel: 'Cancelar',
        collect: 'Coletar',
        store: 'Guardar',
        examine: 'Examinar',
        split: 'Dividir pilha',
        splitConfirm: 'Dividir',
        drop: 'Descartar',
        sort: 'Organizar',
        compact: 'Compactar',
        selectedLabel: 'Selecionado',
        moveHint: 'Arraste ou clique em uma célula livre.',
        dragHint: 'Arraste entre compartimentos e recipientes.',
        placementInvalid: 'Posição inválida para este item.',
        transferUnavailable: 'Nenhum recipiente aberto por perto.',
        mutationErrors: {
          compartment_not_empty: 'Esvazie os bolsos desta peça antes de removê-la.',
          incompatible_category: 'Este compartimento não aceita essa categoria.',
          out_of_bounds: 'Fora dos limites do compartimento.',
          occupied: 'Espaço ocupado.',
          weight: 'Limite de carga excedido.',
          slots: 'Sem espaço livre nos compartimentos.',
          not_equippable: 'Este item não pode ser equipado.',
          slot_mismatch: 'Slot incompatível com este equipamento.',
          invalid_quantity: 'Quantidade inválida para dividir.',
          generic: 'Ação indisponível.',
        },
      },
    },
    dataError: {
      kicker: 'Erro de Inicialização',
      heading: 'Falha ao Validar Dados',
      fileLabel: 'Arquivo',
      fieldLabel: 'Campo',
      detailLabel: 'Detalhe',
      retryButton: 'Recarregar',
    },
  },
  en: {
    metaTitle: 'Strandkin — Hardcore Top-Down Survival',
    subtitle: 'Hardcore Top-Down Survival',
    menu: {
      ariaNav: 'Main menu',
      ariaItems: 'Game options',
      newGame: 'New Game',
      loadGame: 'Load Game',
      settings: 'Settings',
      exit: 'Quit',
      controlHints: 'Arrows or Mouse to navigate · Enter to select · Esc to go back',
    },
    difficulty: {
      kicker: 'New Game',
      heading: 'Choose Difficulty',
      back: 'Back',
      customBadge: 'Custom',
      continueToRules: 'Additional Rules',
      continueDirect: 'Continue',
      readyKicker: 'New Game · Preparation',
      readyLabel: 'Difficulty',
      readyNextStage:
        'Top-down survivor customization (Stage 1) will be enabled next for this run.',
      readyRulesSummaryTitle: 'Selected rules',
      changeSettings: 'Change Difficulty & Rules',
      returnToMenu: 'Back to Menu',
      tooltipMetricPrefix: 'Current rate',
      rows: {
        supplies: 'Resource frequency',
        threats: 'Hostile aggression',
        health: 'Ailment pace',
        mental: 'Mental wear',
        events: 'Event preparation',
      },
      rowTooltips: {
        supplies: 'Sets how frequently supplies spawn across the map.',
        threats: 'Sets enemy detection speed and the likelihood of an attack.',
        health: 'Sets how quickly an ailment progresses toward lethal stages.',
        mental: 'Sets how rapidly events shake survivors’ emotional stability.',
        events: 'Sets the available time window to detect a weather or raid event.',
      },
      rowTooltipAlerts: {
        health: '(!) Specific treatment is required at all difficulty levels.',
        events:
          '(!) The timer for an event is predetermined, yet failing to detect it can reduce preparation quality.',
      },
      presets: {
        normal: {
          name: 'Normal',
          description:
            'The island demands a toll, yet gives time to learn. You face hunger, thirst, and fatigue, treat bites and wounds, and respect wildlife. The mind recovers with rest, and threats allow time to prepare.',
          tableValues: {
            supplies: 'Moderate',
            threats: 'Predictable',
            health: 'Slow progression',
            sanity: 'Resilient',
            events: 'Ample',
          },
          tableMetrics: {
            supplies: '80%',
            threats: '1.0×',
            health: '1.0×',
            sanity: '1.0×',
            events: '100%',
          },
        },
        punitivo: {
          name: 'Punitive',
          description:
            'Animals hunt, any bite turns risky, and fear, solitude, and fatigue erode the mind. Weather shifts without warning, raiders arrive before you are ready, and every choice carries real weight.',
          tableValues: {
            supplies: 'Low',
            threats: 'Aggressive',
            health: 'Fast progression',
            sanity: 'Unstable',
            events: 'Short',
          },
          tableMetrics: {
            supplies: '50%',
            threats: '1.4×',
            health: '1.5×',
            sanity: '1.5×',
            events: '50%',
          },
        },
        severo: {
          name: 'Severe',
          description:
            'The body fails fast, and the mind fails with it. Cold, heat, and darkness never wait, while predators and raiders strike without warning. Those who neglect themselves never see the next season.',
          tableValues: {
            supplies: 'Scarce',
            threats: 'Relentless',
            health: 'Lethal progression',
            sanity: 'Fragile',
            events: 'Minimal',
          },
          tableMetrics: {
            supplies: '30%',
            threats: '1.8×',
            health: '2.0×',
            sanity: '2.0×',
            events: '30%',
          },
        },
      },
    },
    rules: {
      kicker: 'New Game · Additional Rules',
      heading: 'Expedition Rules',
      backToDifficulty: 'Back',
      baseLabel: 'Base',
      customLabel: 'Custom',
      resetToDefaults: 'Reset to difficulty defaults',
      irreversibleBadge: 'Irreversible',
      startAction: 'Confirm and Proceed',
      confirmModalTitle: 'Confirm Irreversible Rules',
      confirmModalBody:
        'The following rules marked as irreversible cannot be changed once the run begins:',
      confirmModalProceed: 'Confirm and Start',
      confirmModalCancel: 'Review Rules',
      categories: {
        death: {
          title: 'Death',
          options: {
            last_save: {
              label: 'Last save',
              description: 'Returns to your most recent save point upon death.',
            },
            respawn_shelter: {
              label: 'Respawn at shelter',
              description: 'Awakens again inside a safe shelter after falling.',
            },
            successor: {
              label: 'Successor',
              description: 'The world persists and you take over as a new survivor.',
            },
            permanent: {
              label: 'Permanent death',
              description: 'Death permanently ends this run and the save record is lost.',
            },
          },
        },
        itemsOnDeath: {
          title: 'Items on death',
          options: {
            keep: {
              label: 'Keep',
              description: 'Preserves your carried inventory upon returning.',
            },
            lose_part: {
              label: 'Lose part',
              description: 'Part of your supplies and gear is lost on death.',
            },
            drop_on_body: {
              label: 'Drop on body',
              description: 'All carried inventory stays on your body where you fell.',
            },
          },
        },
        saving: {
          title: 'Saving',
          options: {
            free: {
              label: 'Free',
              description: 'Allows manual saving at any safe moment.',
            },
            shelters: {
              label: 'At shelters',
              description: 'Saving is only allowed inside established shelters.',
            },
            on_sleep: {
              label: 'On sleep',
              description: 'Progress is saved only while resting.',
            },
            auto_single: {
              label: 'Automatic & single slot',
              description:
                'Saves automatically to a single continuous slot, preventing reloads to earlier points.',
            },
          },
        },
      },
    },
    loadGame: {
      kicker: 'Local Records',
      heading: 'Load Game',
      back: 'Back',
      slotPrefix: 'Slot',
      emptySlot: 'Empty — No saved record',
      difficultyLabel: 'Difficulty',
      daysSurvivedLabel: 'Days survived',
      load: 'Load',
      delete: 'Delete',
      deleteAriaPrefix: 'Delete Slot',
      emptyHint:
        'No run has been recorded on this device yet. Start a new game to create your first survival record.',
    },
    settings: {
      kicker: 'Preferences',
      heading: 'Settings',
      back: 'Back',
      mapSection: 'Map',
      map: 'New Game Map',
      mapOptions: {
        zona1: 'Zone 1 — Fall Forest',
        testes: 'Test Zone',
      },
      audioSection: 'Audio',
      masterVolume: 'Master Volume',
      ambientVolume: 'Ambient Volume',
      sfxVolume: 'Sound Effects',
      atmosphereSection: 'Language, Atmosphere & Controls',
      language: 'Language',
      languageOptions: {
        'pt-BR': 'Português (BR)',
        en: 'English',
      },
      inventoryLayout: 'Inventory Layout',
      inventoryLayoutOptions: {
        classic: 'Classic (Side)',
        docked: 'Docked (Bottom)',
      },
      filmGrain: 'Film Grain',
      atmosphericParticles: 'Ash Particles',
      reducedMotion: 'Reduce Motion',
      mouseSensitivity: 'Aim Sensitivity',
      controlHints: 'Keyboard Hints',
      enabled: 'Enabled',
      disabled: 'Disabled',
      resetDefaults: 'Restore Defaults',
      savedNotice: 'Settings saved',
      saveButton: 'Save Settings',
    },
    exit: {
      kicker: 'Exit',
      heading: 'Quit Strandkin?',
      body: 'Your local preferences remain saved on this device.',
      confirm: 'Confirm Quit',
      cancel: 'Cancel',
      endedMessage: 'Session ended.',
      returnToMenu: 'Return to Menu',
    },
    character: {
      kicker: 'Stage 1 · Body Base',
      heading: 'Create Survivor',
      back: 'Back',
      bodyTypeLabel: 'Body Type',
      bodyTypes: {
        male: 'Male',
        female: 'Female',
      },
      proportionsSection: 'Body Proportions',
      sliders: {
        shoulderSize: 'Shoulder size',
        torsoWidth: 'Torso width',
        torsoLength: 'Torso length',
        handSize: 'Hand size',
        headSize: 'Head size',
        breastSize: 'Bust size',
        chestSize: 'Bust size',
      },
      portraitFrameTitle: 'Facial Frame',
      followCursorOn: 'Follow Cursor',
      frontViewOnly: 'Front View',
      canvasHintRotate: 'Move your mouse across the figure to rotate top-down aim',
      canvasHintFront: 'Front view locked for fine proportion adjustments',
      anatomyNote: '',
      resetDefaults: 'Reset Defaults',
      confirmAction: 'Confirm Body Base',
      continueToIdentityAction: 'Continue: Identity',
      enterWorldAction: 'Enter Zone 1',
      savedNotice: 'Survivor saved for this run.',
      survivorNameLabel: 'Survivor Name',
      survivorNamePlaceholder: 'Survivor',
      tabs: {
        body: 'Body',
        appearance: 'Appearance',
      },
      appearance: {
        skinToneLabel: 'Skin Tone',
        hairCategoryLabel: 'Hair Base',
        hairTypeLabel: 'Hair Cut Type',
        hairTypePrefix: 'Type',
        hairGrowthNote: 'Planned growth stages: Shaved → Short → Medium → Long',
        hairColorLabel: 'Hair Color',
        facialHairLabel: 'Facial Hair',
        clothingCategoryLabel: 'Starting Clothing',
        clothingVariationLabel: 'Garment Variation',
        clothingColorLabel: 'Clothing Color',
        clothingCostHint: 'Some starting outfits cost creation points.',
        accessorySlotsLabel: 'Accessories',
        accessoryNoneLabel: 'None',
        variationPrefix: 'Var.',
      },
      traits: {
        kicker: 'Stage 3 · Predispositions',
        heading: 'Traits & Point Balance',
        sectionTitle: 'Predispositions',
        helper:
          'Starts at 0 points (adjusted by any paid starting outfit). You can only proceed with balance >= 0.',
        balanceLabel: 'Balance',
        clothingModifierLabel: 'Clothing',
        positiveGroupTitle: 'Positive',
        negativeGroupTitle: 'Negative',
        positiveHint: 'Cost points (-)',
        negativeHint: 'Grant points (+)',
        incompatiblePrefix: 'Opposite of',
        negativeBalanceWarning:
          'Negative balance. Pick negative predispositions or reduce costs to reach balance >= 0.',
        clearSelection: 'Clear Selection',
        activeFlagsTitle: 'Live Generated Flags',
        continueAction: 'Enter Zone 1',
        enterZoneActions: {
          zona1: 'Enter Zone 1',
          testes: 'Enter Test Zone',
        },
      },
      identity: {
        kicker: 'Stage 2 · Identity',
        heading: 'Choose Identity',
        sectionTitle: 'Background',
        artworkPlaceholderTitle: 'Identity Artwork',
        artworkPlaceholderNote: 'Reserved space for thematic artwork of this identity (empty for now).',
        extraConfigTitle: 'Extra Identity Configuration',
        storyLabel: 'Backstory',
        objectiveLabel: 'Initial Objective',
        flagsLabel: 'Suggested Flags (Dormant)',
        flagsDormantHint:
          'No immediate gameplay effect; reserved for affinity, storyline, odds, and potentials.',
        continueToTraitsAction: 'Continue: Predispositions',
      },
    },
    world: {
      zoneLabel: 'Zone',
      objectiveLabel: 'Objective',
      presetLabel: 'Background',
      positionLabel: 'Position',
      controlsHint: 'WASD Move · Mouse Aim Head · E Interact · Esc Menu / Save',
      quickSave: 'Save',
      menuButton: 'Menu (Esc)',
      pauseHeading: 'Field Log',
      resumeButton: 'Resume',
      saveToSlotLabel: 'Save to Local Slot',
      slotOccupiedTag: 'Overwrite',
      slotEmptyTag: 'Empty',
      savedFlash: 'Saved to Slot',
      switchPresetTitle: 'Switch Background (Flags Only)',
      switchPresetHint: 'Updates only background flags without altering appearance, traits, objective, zone, or position.',
      activeFlagsTitle: 'Active Flags',
      returnToMenu: 'Return to Menu',
      densityLabel: 'Tree density',
      pathMapLabel: 'Path map',
      movementLabel: 'Movement',
      staminaLabel: 'Stamina',
      exhaustedLabel: 'Exhausted',
      carryLoadLabel: 'Load',
      conditioningLabel: 'Conditioning',
      conditioningLevelPrefix: 'Level',
      bodyWeightLabel: 'Weight',
      runSpeedLabel: 'Run speed',
      weightBaseSpeedLabel: 'Weight base',
      staminaDrainLabel: 'Run drain',
      staminaRegenLabel: 'Regen idle / walk',
      debugTabs: {
        physique: 'Physique',
        world: 'World',
        metrics: 'Metrics',
      },
      movementModes: {
        idle: 'Idle',
        walk: 'Walk',
        lightRun: 'Light run',
        intenseRun: 'Intense run',
      },
      layers: {
        label: 'Layers',
        trees: 'Trees',
        bushes: 'Bushes',
        rocks: 'Rocks',
        grass: 'Grass',
        logs: 'Logs',
        showAll: 'All',
      },
      seasons: {
        label: 'Season',
        spring: 'Spring',
        summer: 'Summer',
        autumn: 'Autumn',
        winter: 'Winter',
        winter_snow: 'Snow',
      },
      interaction: {
        objectTypes: {
          pickup: 'Item',
          container: 'Container',
          wreckage: 'Wreckage',
          examinable: 'Examinable',
        },
        states: {
          open: 'Open',
          closed: 'Closed',
          accessible: 'Accessible',
          available: 'Available',
        },
        searchStates: {
          unsearched: 'Not searched',
          searching: 'Searching',
          paused: 'Paused',
          completed: 'Searched',
          empty: 'Empty',
        },
        actions: {
          examine: 'Examine',
          open: 'Open',
          close: 'Close',
          search: 'Search',
          resumeSearch: 'Resume',
          pause_search: 'Pause',
          collect: 'Collect',
        },
        contentsHeading: 'Contents',
        unsearchedPrompt: 'Compartment unverified. Start a search to uncover its contents.',
        searchingSlotPrompt: 'Searching compartment…',
        pausedSlotPrompt: 'Unchecked areas remain.',
        searchCompletePrompt: 'Search complete.',
        emptyContainer: 'Empty — nothing useful found.',
        otherNearbyOne: '+1 nearby',
        otherNearbyMany: '+{n} nearby',
        collectedPrefix: 'Collected',
        examinedPrefix: 'Inspection',
        slotAnalyzing: 'Analyzing selected item',
        slotUnexamined: 'Unexamined',
        clickToFocusSearch: 'Click ? to focus search',
        categories: {
          water: 'Water',
          food: 'Food',
          medical: 'Medical',
          tool: 'Tool',
          light: 'Light',
          fuel: 'Fuel',
          material: 'Material',
          document: 'Document',
          clothing: 'Clothing',
          equipment: 'Equipment',
        },
      },
      inventory: {
        title: 'Inventory',
        slotsLabel: 'Items',
        weightLabel: 'Load',
        empty: 'No items stored.',
        unitWeightLabel: 'ea',
        totalWeightLabel: 'total',
        refusedSlots: 'No space available.',
        refusedWeight: 'Weight limit exceeded.',
        openButton: 'Pack (I)',
        closeButton: 'Close',
        closeAria: 'Close inventory',
        keyboardHint: 'Drag · R rotate · Right-click actions · Esc close',
        containerTitle: 'Container',
        containerEmpty: 'Nothing found.',
        containerHint: 'Approach a container to inspect its contents.',
        containerClosed: 'Container closed. Open it to reach the contents.',
        containerSearchHint: 'Search the container to reveal its items.',
        contentsLabel: 'Items',
        equipmentTitle: 'Equipment',
        equipmentHint: 'Active gear slots.',
        equipmentSlots: {
          head: 'Head',
          glasses: 'Glasses',
          scarf: 'Scarf',
          torso: 'Torso',
          hands: 'Hands',
          legs: 'Pants',
          feet: 'Feet',
          backpack: 'Backpack',
        },
        slotEmpty: 'Empty',
        inHandTitle: 'Item in hand',
        inHandEmpty: 'Empty hand',
        holdInHand: 'Hold in hand',
        stowFromHand: 'Stow',
        dockCollapse: 'Collapse gear & hand',
        dockExpand: 'Expand gear & hand',
        compartmentsHeading: 'Storage',
        noStorageEquipped: 'No storage compartments equipped.',
        equip: 'Equip',
        unequip: 'Unequip',
        equippedLabel: 'Equipped',
        equipSlotLabel: 'Slot',
        compartmentsCountLabel: 'Pockets',
        incompatibleSlot: 'This item does not fit this slot.',
        detailsTitle: 'Details',
        dimensionsLabel: 'Size',
        quantityLabel: 'Qty',
        categoryLabel: 'Category',
        rotate: 'Rotate (R)',
        cancel: 'Cancel',
        collect: 'Collect',
        store: 'Store',
        examine: 'Examine',
        split: 'Split stack',
        splitConfirm: 'Split',
        drop: 'Drop',
        sort: 'Sort',
        compact: 'Compact',
        selectedLabel: 'Selected',
        moveHint: 'Drag or click a free cell.',
        dragHint: 'Drag between pockets and containers.',
        placementInvalid: 'Invalid placement for this item.',
        transferUnavailable: 'No open container nearby.',
        mutationErrors: {
          compartment_not_empty: 'Empty this piece’s pockets before removing it.',
          incompatible_category: 'This compartment does not accept that category.',
          out_of_bounds: 'Out of compartment bounds.',
          occupied: 'Space already occupied.',
          weight: 'Carry weight limit exceeded.',
          slots: 'No free slot space left.',
          not_equippable: 'This item cannot be equipped.',
          slot_mismatch: 'Slot does not match this gear.',
          invalid_quantity: 'Invalid split quantity.',
          generic: 'Action unavailable.',
        },
      },
    },
    dataError: {
      kicker: 'Startup Error',
      heading: 'Data Validation Failed',
      fileLabel: 'File',
      fieldLabel: 'Field',
      detailLabel: 'Detail',
      retryButton: 'Reload',
    },
  },
};
