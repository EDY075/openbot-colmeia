// Domínio da Colmeia Office: classificação de mapa (Arquivados / Função mista),
// catálogo de upgrades 3D do quarto, regras de recompensa por entregas e fluxo de aprendizado/skills separado.

export const PRODUCT_NAME = 'Colmeia Office';

export type UpgradeCategory = 'pc' | 'cadeira' | 'tapete' | 'quadro' | 'led';

export interface RoomUpgradeItem {
  id: string;
  name: string;
  category: UpgradeCategory;
  shortLabel: string;
  description: string;
}

export const ROOM_UPGRADE_CATALOG: RoomUpgradeItem[] = [
  {
    id: 'pc-pro',
    name: 'PC Estação Pro',
    category: 'pc',
    shortLabel: 'PC',
    description: 'Monitor secundário vertical e destaque sutil na torre dentro da mesa do favo.',
  },
  {
    id: 'cadeira-pro',
    name: 'Cadeira Ergonômica Pro',
    category: 'cadeira',
    shortLabel: 'Cadeira',
    description: 'Encosto executivo estofado e apoio de cabeça acoplados à cadeira do agente.',
  },
  {
    id: 'tapete-premium',
    name: 'Tapete Geométrico',
    category: 'tapete',
    shortLabel: 'Tapete',
    description: 'Tapete roxo com borda dourada ajustado ao piso interno do favo.',
  },
  {
    id: 'quadro-galeria',
    name: 'Quadro Galeria',
    category: 'quadro',
    shortLabel: 'Quadro',
    description: 'Moldura dourada minimalista aplicada na parede interna do quarto.',
  },
  {
    id: 'led-perimetral',
    name: 'Fita LED Ambiente',
    category: 'led',
    shortLabel: 'LED',
    description: 'Iluminação linear suave na borda superior interna das paredes do favo.',
  },
];

export interface ScopeClassification {
  archivedByDefault: boolean;
  archiveReason: string | null;
  mixedRole: boolean;
  mixedRoleReason: string | null;
  area: 'orquestracao' | 'engenharia' | 'video' | 'design' | 'audio' | 'qa' | 'seguranca' | 'produto' | 'social' | 'gta' | 'creditos' | 'geral';
}

export function classifyAgentWorkspaceScope(name: string, role: string): ScopeClassification {
  const text = `${name || ''} ${role || ''}`.toLowerCase();

  // 1. Dedicados a GTA / clipes de GTA
  const isGta = /\bgta\b|gta\s*vi|clipe[s]?\s+de\s+gta|opera[çc][ãa]o\s+gta/i.test(text);
  // 2. Dedicados a créditos de API / nuvem / IA / benefícios
  const isCredits =
    /cr[eé]ditos\s*[—–-]|cr[eé]ditos\s+de\s+api|cr[eé]ditos\s+e\s+benef|benef[ií]cios\s+de\s+(nuvem|ia)|inscri[çc][õo]es\s+gratuitas/i.test(text);

  // Detecta se também possui atribuição de produção atual (função mista com GTA/Créditos)
  const hasCoreProduction =
    /engenhar|software|arquitetura|interface|desktop|integra[çc][õo]es|produto|ux|acessibilidade|sistema\s+de\s+design|seguran[çc]a/i.test(text);

  if (isGta && !hasCoreProduction) {
    return {
      archivedByDefault: true,
      archiveReason: 'Dedicado a GTA / clipes de GTA (arquivado da vista principal)',
      mixedRole: false,
      mixedRoleReason: null,
      area: 'gta',
    };
  }

  if (isCredits && !hasCoreProduction) {
    return {
      archivedByDefault: true,
      archiveReason: 'Dedicado a créditos de API / benefícios (arquivado da vista principal)',
      mixedRole: false,
      mixedRoleReason: null,
      area: 'creditos',
    };
  }

  if ((isGta || isCredits) && hasCoreProduction) {
    return {
      archivedByDefault: false,
      archiveReason: null,
      mixedRole: true,
      mixedRoleReason: 'Combina tarefas de GTA/créditos com funções úteis aos projetos atuais.',
      area: 'geral',
    };
  }

  // Função mista em agentes transversais (ex.: Social & Design, Social/Distribuição, Ponte WhatsApp)
  if (/social\s*&\s*design/i.test(text)) {
    return {
      archivedByDefault: false,
      archiveReason: null,
      mixedRole: true,
      mixedRoleReason: 'Atua em função mista entre Design visual e Social media — decida manter ou arquivar.',
      area: 'design',
    };
  }
  if (/social\s+media|estrat[eé]gia\s+editorial\s+e\s+distribui[çc][ãa]o/i.test(text)) {
    return {
      archivedByDefault: false,
      archiveReason: null,
      mixedRole: true,
      mixedRoleReason: 'Função mista de conteúdo editorial e distribuição entre canais — decida manter ou arquivar.',
      area: 'social',
    };
  }
  if (/ponte\s+whatsapp|entrada\s+de\s+mensagens/i.test(text)) {
    return {
      archivedByDefault: false,
      archiveReason: null,
      mixedRole: true,
      mixedRoleReason: 'Canal de entrada (ponte WhatsApp) de apoio ao coordenador — decida manter no mapa ou arquivar.',
      area: 'orquestracao',
    };
  }

  // Classificação de área principal útil aos projetos atuais
  let area: ScopeClassification['area'] = 'geral';
  if (/orquestra|coordenador/i.test(text)) area = 'orquestracao';
  else if (/qa|qualidade|regress[ãa]o|aceite|revis[ãa]o\s+independente\s+de\s+c[óo]digo/i.test(text)) area = 'qa';
  else if (/[áa]udio|sonor|mix/i.test(text)) area = 'audio';
  else if (/v[íi]deo|audiovisual|editor\s+de\s+v[íi]deo/i.test(text)) area = 'video';
  else if (/design|ux|acessibilidade|interface\s+e\s+acess/i.test(text)) area = 'design';
  else if (/seguran[çc]a|privacidade/i.test(text)) area = 'seguranca';
  else if (/produto|requisitos|planejamento|pesquisa|redac|documenta/i.test(text)) area = 'produto';
  else if (/dev|engenheir|software|arquitetura|integra|desktop/i.test(text)) area = 'engenharia';

  return {
    archivedByDefault: false,
    archiveReason: null,
    mixedRole: false,
    mixedRoleReason: null,
    area,
  };
}

export interface RoleSkillSuggestionTemplate {
  skillName: string;
  category: string;
  reason: string;
  sourceLabel: string;
}

export interface RoleLearningProfile {
  area: ScopeClassification['area'];
  baseSkills: string[];
  nextSkillPool: RoleSkillSuggestionTemplate[];
}

export function getRoleLearningProfile(name: string, role: string): RoleLearningProfile {
  const { area } = classifyAgentWorkspaceScope(name, role);
  const profiles: Record<ScopeClassification['area'], { baseSkills: string[]; nextSkillPool: RoleSkillSuggestionTemplate[] }> = {
    orquestracao: {
      baseSkills: ['Decomposição de demandas', 'Roteamento por esforço', 'Critérios claros de aceite'],
      nextSkillPool: [
        {
          skillName: 'Checklist de entrega sem retrabalho',
          category: 'Orquestração',
          reason: 'A entrega foi aprovada de primeira; formalizar critérios de saída reduz ciclos de revisão.',
          sourceLabel: 'Revisão de entrega aprovada na Colmeia Office',
        },
        {
          skillName: 'Gestão de contexto enxuto',
          category: 'Orquestração',
          reason: 'Manter resumos objetivos entre agentes preserva precisão e economiza turnos.',
          sourceLabel: 'Padrão interno de orquestração',
        },
      ],
    },
    engenharia: {
      baseSkills: ['Contratos de API e tipos', 'Isolamento de efeitos colaterais', 'Testes automatizados'],
      nextSkillPool: [
        {
          skillName: 'Idempotência e recuperação de falhas',
          category: 'Engenharia',
          reason: 'Boa entrega técnica; reforçar chaves idempotentes e rollback evita regressões em produção.',
          sourceLabel: 'Revisão técnica da entrega',
        },
        {
          skillName: 'Observabilidade e diagnósticos objetivos',
          category: 'Engenharia',
          reason: 'Registrar telemetria clara encurta o tempo de depuração em novas integrações.',
          sourceLabel: 'Trilha de Engenharia Colmeia Office',
        },
      ],
    },
    qa: {
      baseSkills: ['Testes E2E e regressão', 'Matriz responsiva', 'Validação de bordas e erros'],
      nextSkillPool: [
        {
          skillName: 'Verificação de acessibilidade e movimento reduzido',
          category: 'QA',
          reason: 'Entrega validada sem retrabalho; incluir contraste, foco por teclado e reduced-motion amplia cobertura.',
          sourceLabel: 'Revisão de qualidade da entrega',
        },
        {
          skillName: 'Automação de cenários de falha de rede',
          category: 'QA',
          reason: 'Simular quedas e reenvios garante estabilidade dos fluxos críticos.',
          sourceLabel: 'Trilha de QA Colmeia Office',
        },
      ],
    },
    video: {
      baseSkills: ['Ritmo de corte e narrativa', 'Revisão de enquadramento', 'Padronização de exportação'],
      nextSkillPool: [
        {
          skillName: 'Consistência de cor e legendagem segura',
          category: 'Vídeo',
          reason: 'A entrega passou de primeira; padronizar safe-zones e cor acelera aprovações futuras.',
          sourceLabel: 'Revisão audiovisual da entrega',
        },
      ],
    },
    design: {
      baseSkills: ['Hierarquia visual e tokens', 'Acessibilidade WCAG', 'Consistência de componentes'],
      nextSkillPool: [
        {
          skillName: 'Microinterações com movimento reduzido',
          category: 'Design',
          reason: 'Entrega bem avaliada; combinar feedback sutil com alternativas sem movimento eleva o polimento.',
          sourceLabel: 'Revisão de design da entrega',
        },
      ],
    },
    audio: {
      baseSkills: ['Nivelamento LUFS', 'Limpeza de ruído e voz', 'Sincronismo de trilha'],
      nextSkillPool: [
        {
          skillName: 'Masterização adaptativa para mobile e fones',
          category: 'Áudio',
          reason: 'Boa entrega sonora; validar clareza em alto-falantes pequenos evita retrabalho pós-publicação.',
          sourceLabel: 'Revisão de áudio da entrega',
        },
      ],
    },
    seguranca: {
      baseSkills: ['Menor privilégio', 'Revisão de superfície de ataque', 'Proteção de credenciais'],
      nextSkillPool: [
        {
          skillName: 'Auditoria de fronteiras entre UI e conectores',
          category: 'Segurança',
          reason: 'Garantir separação estrita entre ações visuais e permissões de execução reduz risco operacional.',
          sourceLabel: 'Revisão de segurança da entrega',
        },
      ],
    },
    produto: {
      baseSkills: ['Especificação verificável', 'Priorização de escopo', 'Documentação clara'],
      nextSkillPool: [
        {
          skillName: 'Critérios de aceite orientados a evidência',
          category: 'Produto',
          reason: 'Especificações testáveis aumentam a taxa de aprovação de primeira.',
          sourceLabel: 'Revisão de produto da entrega',
        },
      ],
    },
    social: {
      baseSkills: ['Clareza de narrativa', 'Adaptação por formato', 'Revisão de consistência'],
      nextSkillPool: [
        {
          skillName: 'Checklist editorial alinhado à marca',
          category: 'Editorial',
          reason: 'Padronizar tom e evidências reais reduz ajustes finais.',
          sourceLabel: 'Revisão editorial da entrega',
        },
      ],
    },
    gta: {
      baseSkills: ['Pauta e verificação', 'Roteiro estruturado'],
      nextSkillPool: [
        {
          skillName: 'Verificação dupla de fontes públicas',
          category: 'Editorial',
          reason: 'Aumenta confiabilidade antes da publicação.',
          sourceLabel: 'Revisão de entrega',
        },
      ],
    },
    creditos: {
      baseSkills: ['Checagem de elegibilidade', 'Registro de evidências'],
      nextSkillPool: [
        {
          skillName: 'Documentação auditável de prazos',
          category: 'Operação',
          reason: 'Evita perda de janelas de renovação.',
          sourceLabel: 'Revisão de entrega',
        },
      ],
    },
    geral: {
      baseSkills: ['Clareza de entrega', 'Autochecagem antes da revisão'],
      nextSkillPool: [
        {
          skillName: 'Resumo objetivo de validação',
          category: 'Operação',
          reason: 'Anexar evidência de teste agiliza revisão e reduz retrabalho.',
          sourceLabel: 'Revisão de entrega na Colmeia Office',
        },
      ],
    },
  };

  return { area, ...profiles[area] };
}

export function pickThreeUpgradeOptions(installedIds: string[]): RoomUpgradeItem[] {
  const installed = new Set(installedIds);
  const available = ROOM_UPGRADE_CATALOG.filter((item) => !installed.has(item.id));
  if (available.length >= 3) return available.slice(0, 3);
  // Se restarem menos de 3 não instalados, retorna todos os disponíveis
  return available;
}

export interface DeliveryEvaluationInput {
  qualityScore: number; // 0..100 — qualidade vem primeiro!
  speedVsDeadline: 'adiantado' | 'no_prazo' | 'atrasado';
  reworkAvoided: boolean;
  firstPassApproved: boolean;
}

export interface DeliveryEvaluationResult {
  qualifiedForUpgrade: boolean;
  celebrationEligible: boolean;
  qualityFirstPass: boolean;
  badgeLabel: string;
}

export function evaluateDeliveryReview(input: DeliveryEvaluationInput): DeliveryEvaluationResult {
  const q = Math.max(0, Math.min(100, Math.round(Number(input.qualityScore || 0))));
  // Regra explícita: Qualidade vem primeiro! Rapidez sem qualidade alta nunca qualifica recompensa nem fogos.
  const qualityOk = q >= 85;
  const celebrationEligible = qualityOk && Boolean(input.firstPassApproved);
  const qualifiedForUpgrade = qualityOk && (Boolean(input.firstPassApproved) || Boolean(input.reworkAvoided));

  let badgeLabel = 'Em revisão';
  if (celebrationEligible && input.reworkAvoided) {
    badgeLabel = 'Aprovada de 1ª · Sem retrabalho';
  } else if (celebrationEligible) {
    badgeLabel = 'Aprovada de 1ª';
  } else if (qualifiedForUpgrade) {
    badgeLabel = 'Entrega qualificada';
  } else if (!qualityOk) {
    badgeLabel = 'Qualidade abaixo do mínimo (85)';
  }

  return {
    qualifiedForUpgrade,
    celebrationEligible,
    qualityFirstPass: celebrationEligible,
    badgeLabel,
  };
}
