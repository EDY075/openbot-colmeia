// Controlador da Rede Multi-Colmeia (Constelação 3D), Organograma, Regras/Comandos,
// Diretor de Modelos & FinOps, Cadeia de Aprovação (PR/QA -> CTO -> Boss -> Dono),
// Reunião do Conselho, Caixa de Entregas Finais e Templates (incluindo Professora).

const RANK_LABELS = {
  boss: 'Boss Supremo',
  finops: 'Diretor FinOps',
  cto: 'CTO / Diretor',
  lead: 'Líder / PR Review',
  specialist: 'Especialista',
};

const STAGE_STEPS = [
  { key: 'execucao', label: 'Execução' },
  { key: 'revisao_squad', label: 'PR / Líder' },
  { key: 'revisao_cto', label: 'CTO' },
  { key: 'revisao_boss', label: 'Boss' },
  { key: 'aprovado_final', label: 'Dono' },
];

export function createOrgController(ctx) {
  const { $, api, esc, renderRichText, nomeCurtoMapa, showToast, applySnapshot, getColmeia, getState, openChatForAgent } = ctx;
  let activeHiveId = 'all';
  let activeOrgModalTab = 'templates';

  function getOrg() {
    return getState().snapshot?.org || null;
  }

  function getActiveAgents() {
    const all = getState().snapshot?.agents || [];
    const reals = all.filter((a) => a.originKind === 'real' && !a.archived);
    if (reals.length) return reals;
    return all.filter((a) => !a.archived);
  }

  function selectHiveFocus(hiveId = 'all') {
    activeHiveId = hiveId || 'all';
    const col = getColmeia();
    col?.setActiveHiveFilter(activeHiveId);
    col?.focarMiniColmeia(activeHiveId);
    renderConstellationBar();
  }

  function renderConstellationBar() {
    const bar = $('hive-constellation-bar');
    const org = getOrg();
    if (!bar || !org) return;

    const agents = getActiveAgents();
    const counts = new Map();
    for (const ag of agents) {
      const hid = org.profiles?.[ag.id]?.hiveId || 'conselho';
      counts.set(hid, (counts.get(hid) || 0) + 1);
    }

    const chips = [
      `<button type="button" class="hive-chip ${activeHiveId === 'all' ? 'active' : ''}" data-hive-focus="all" title="Ver todas as mini-colmeias conectadas">
        <i class="hive-dot" style="background:var(--gold)"></i><span>Constelação</span><em>${agents.length}</em>
      </button>`,
      ...org.hives.map((h) => {
        const c = counts.get(h.id) || 0;
        return `<button type="button" class="hive-chip ${activeHiveId === h.id ? 'active' : ''}" data-hive-focus="${esc(h.id)}" style="--chip-accent:${esc(h.accent)}" title="${esc(h.name)} — ${esc(h.mission)}">
          <i class="hive-dot" style="background:${esc(h.accent)}"></i><span>${esc(h.shortName || h.name)}</span><em>${c}</em>
        </button>`;
      }),
    ].join('');

    const missingBtn =
      (org.missingRolesCount || 0) > 0
        ? `<button type="button" id="btn-org-bootstrap-missing" class="btn sm active" title="Criar cargos essenciais que faltam (Diretor FinOps, Red Team, Blue Team)">+ Completar cargos (${org.missingRolesCount})</button>`
        : '';

    const modeLabel = org.layoutMode === 'constelacao' ? 'Constelação' : 'Colmeia única';
    bar.innerHTML = `
      <div class="hive-chips-scroll" role="tablist" aria-label="Mini-Colmeias">${chips}</div>
      <div class="hive-bar-actions">
        ${missingBtn}
        <button type="button" id="btn-open-council" class="btn sm cyan" title="Reunir Boss Supremo e CTOs para definir o Plano Master">Conselho</button>
        <button type="button" id="btn-open-org-studio" class="btn sm" title="Gerenciar Mini-Colmeias, Fios 3D, Templates (Professora) e Diretor FinOps">Mini-Colmeias</button>
        <button type="button" id="btn-toggle-org-layout" class="btn sm" title="Alternar entre Modo Constelação e Colmeia Única">${esc(modeLabel)}</button>
      </div>
    `;

    bar.querySelectorAll('[data-hive-focus]').forEach((btn) => {
      btn.addEventListener('click', () => selectHiveFocus(btn.dataset.hiveFocus));
    });
    $('btn-org-bootstrap-missing')?.addEventListener('click', async () => {
      const btn = $('btn-org-bootstrap-missing');
      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/org/bootstrap-missing', { method: 'POST', body: '{}' });
        if (res.snapshot) applySnapshot(res.snapshot);
        showToast(res.created?.length ? `Cargos criados: ${res.created.join(', ')}` : 'Todos os cargos essenciais já estão completos!');
      } catch (err) {
        showToast(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
    $('btn-open-council')?.addEventListener('click', openCouncilModal);
    $('btn-open-org-studio')?.addEventListener('click', () => openOrgStudioModal('templates'));
    $('btn-toggle-org-layout')?.addEventListener('click', async () => {
      const next = org.layoutMode === 'constelacao' ? 'unica' : 'constelacao';
      try {
        const res = await api('/api/org/layout-mode', { method: 'POST', body: JSON.stringify({ layoutMode: next }) });
        if (res.snapshot) applySnapshot(res.snapshot);
        getColmeia()?.resetCamera();
        showToast(next === 'constelacao' ? 'Modo Constelação (Multi-Colmeia) ativado!' : 'Modo Colmeia Única ativado.');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  function renderFinalDeliveriesBadge() {
    const org = getOrg();
    const finals = (org?.chains || []).filter((c) => c.stage === 'aprovado_final');
    const unconfirmed = finals.filter((c) => !c.ownerConfirmed).length;
    const el = $('final-deliveries-count');
    if (el) el.textContent = String(finals.length);
    const btn = $('btn-open-deliveries');
    if (btn) btn.classList.toggle('active', unconfirmed > 0);
  }

  function renderApprovalChainsPanel() {
    const host = $('org-chains-list');
    const org = getOrg();
    if (!host || !org) return;

    const chains = org.chains || [];
    const fin = org.finops;
    const finBadge = $('org-finops-summary');
    if (finBadge && fin) {
      const modeNames = { equilibrado: 'Equilibrado', economia: 'Economia', velocidade: 'Velocidade', max_qualidade: 'Máx. Qualidade' };
      finBadge.textContent = `FinOps: ${modeNames[fin.mode] || fin.mode}`;
    }

    if (!chains.length) {
      host.innerHTML = `<div class="card" style="font-size:11.5px; color:var(--muted); line-height:1.45;">
        Nenhuma demanda rodando na cadeia ainda. Use <strong>Nova Demanda</strong> ou <strong>Conselho</strong> para disparar o fluxo completo (<em>FinOps → Especialista → PR/Líder → CTO → Boss → Você</em>).
      </div>`;
      return;
    }

    host.innerHTML = chains
      .slice(0, 20)
      .map((c) => {
        const curIdx = STAGE_STEPS.findIndex((s) => s.key === c.stage);
        const stepsHtml = STAGE_STEPS.map((st, i) => {
          const cls = i < curIdx ? 'done' : i === curIdx ? (c.status === 'retrabalho' ? 'rework' : 'current') : '';
          return `<span class="chain-step ${cls}">${st.label}</span>`;
        }).join('');

        const isFinal = c.stage === 'aprovado_final';
        const approveLabel =
          c.stage === 'execucao'
            ? 'Enviar p/ PR Review'
            : c.stage === 'revisao_squad'
              ? 'PR OK → Subir ao CTO'
              : c.stage === 'revisao_cto'
                ? 'CTO OK → Subir ao Boss'
                : 'Boss OK → Entregar ao Dono';

        const lastHist = c.history?.[c.history.length - 1];
        return `
          <article class="harness-task-card chain-card ${c.status === 'retrabalho' ? 'is-rework' : isFinal ? 'is-final' : ''}">
            <div class="task-head">
              <strong>${esc(c.title)}</strong>
              <span style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">
                ${c.autonomous && !isFinal ? '<span class="badge cyan" title="Avanço automático entre estágios via Bridge Local">Autônomo</span>' : ''}
                ${c.finopsPlan?.failoverApplied ? '<span class="badge warn" title="Failover automático aplicado pelo Diretor FinOps">Failover</span>' : ''}
                <span class="badge ${isFinal ? 'ok' : c.status === 'retrabalho' ? 'err' : 'warn'}">
                  ${isFinal ? 'Aprovado Final' : c.status === 'retrabalho' ? `Retrabalho #${c.reworkCount}` : esc(c.hiveName)}
                </span>
              </span>
            </div>
            <div class="chain-stepper">${stepsHtml}</div>
            <div style="font-size:10.5px; color:var(--muted); display:flex; flex-wrap:wrap; gap:6px;">
              <span>⚡ ${esc(c.finopsPlan?.model || 'auto')} (${esc(c.finopsPlan?.effortLabelPt || 'Médio')})</span>
              <span>· Exec: <strong>${esc(nomeCurtoMapa(c.executorName))}</strong></span>
              <span>→ PR: ${esc(nomeCurtoMapa(c.squadLeadName))}</span>
              <span>→ CTO: ${esc(nomeCurtoMapa(c.ctoName))}</span>
            </div>
            ${lastHist ? `<div style="font-size:10.5px; color:var(--text); opacity:.86;">${esc(lastHist.actorName)}: ${esc(lastHist.note)}</div>` : ''}
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:3px;">
              ${!isFinal ? `<button type="button" class="btn primary sm" data-chain-approve="${esc(c.id)}">${approveLabel}</button>` : ''}
              ${!isFinal && c.stage !== 'execucao' ? `<button type="button" class="btn danger sm" data-chain-reject="${esc(c.id)}">Reprovar & Devolver</button>` : ''}
              ${isFinal ? `<button type="button" class="btn cyan sm" data-chain-open-final="${esc(c.id)}">Abrir Entrega Final</button>` : ''}
              <button type="button" class="btn sm" data-chain-focus="${esc(c.hiveId)}">Ver Mini-Colmeia</button>
            </div>
          </article>
        `;
      })
      .join('');

    host.querySelectorAll('[data-chain-approve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.chainApprove;
        const c = chains.find((x) => x.id === id);
        let note = '';
        if (c?.stage === 'execucao') {
          note = window.prompt('Resumo da entrega / PR (opcional):', c.deliverableText || '') ?? '';
        }
        btn.disabled = true;
        try {
          const res = await api(`/api/org/chains/${encodeURIComponent(id)}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'aprovar', note }),
          });
          if (res.snapshot) applySnapshot(res.snapshot);
          showToast(
            res.chain?.stage === 'aprovado_final'
              ? 'Entrega 100% aprovada pelo Boss Supremo e liberada na Caixa de Entregas!'
              : 'Etapa aprovada e encaminhada na cadeia!'
          );
        } catch (err) {
          showToast(err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });

    host.querySelectorAll('[data-chain-reject]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.chainReject;
        const reason = window.prompt('Motivo da reprovação / o que corrigir:', 'Ajustar critérios técnicos e adicionar evidência de teste.');
        if (reason === null) return;
        btn.disabled = true;
        try {
          const res = await api(`/api/org/chains/${encodeURIComponent(id)}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'reprovar', note: reason }),
          });
          if (res.snapshot) applySnapshot(res.snapshot);
          showToast('Devolvido para correção! FinOps revisou o nível de esforço.');
        } catch (err) {
          showToast(err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });

    host.querySelectorAll('[data-chain-open-final]').forEach((btn) => {
      btn.addEventListener('click', openDeliveriesModal);
    });
    host.querySelectorAll('[data-chain-focus]').forEach((btn) => {
      btn.addEventListener('click', () => selectHiveFocus(btn.dataset.chainFocus));
    });
  }

  // Renderiza seção de Hierarquia, Chefe, Regras e Comandos na aba Editar do agente selecionado
  function renderAgentOrgEditCard() {
    const card = $('agent-org-edit-card');
    const org = getOrg();
    const agId = getState().selectedAgentId;
    if (!card || !org || !agId) {
      card?.classList.add('hidden');
      return;
    }
    const agents = getActiveAgents();
    const ag = agents.find((a) => a.id === agId);
    if (!ag) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const p = org.profiles?.[agId] || {
      agentId: agId,
      hiveId: 'dev',
      rank: 'specialist',
      reportsTo: null,
      rules: [],
      commands: [],
      approvalGate: '',
    };

    const selHive = $('org-ed-hive');
    selHive.innerHTML = org.hives
      .map((h) => `<option value="${esc(h.id)}" ${h.id === p.hiveId ? 'selected' : ''}>${esc(h.name)}</option>`)
      .join('');
    $('org-ed-rank').value = p.rank || 'specialist';

    const selBoss = $('org-ed-reports');
    selBoss.innerHTML =
      `<option value="">Nenhum (Responde direto ao Dono)</option>` +
      agents
        .filter((a) => a.id !== agId)
        .map((a) => {
          const rLbl = RANK_LABELS[org.profiles?.[a.id]?.rank || 'specialist'] || '';
          return `<option value="${esc(a.id)}" ${a.id === p.reportsTo ? 'selected' : ''}>${esc(nomeCurtoMapa(a.name))} · ${esc(rLbl)}</option>`;
        })
        .join('');

    $('org-ed-gate').value = p.approvalGate || '';
    $('org-ed-rules').value = (p.rules || []).join('\n');
    $('org-ed-commands').value = (p.commands || []).map((c) => `${c.label} | ${c.prompt}`).join('\n');
  }

  // Renderiza badge de cargo/mini-colmeia + comandos rápidos clicáveis na Ficha Contextual do agente
  function renderPopoverOrgExtras(agentId) {
    const box = $('pop-org-box');
    const org = getOrg();
    if (!box || !org || !agentId) {
      box?.classList.add('hidden');
      return;
    }
    const p = org.profiles?.[agentId];
    if (!p) {
      box.classList.add('hidden');
      return;
    }
    const hive = org.hives.find((h) => h.id === p.hiveId);
    const boss = getActiveAgents().find((a) => a.id === p.reportsTo);
    const cmds = (p.commands || []).slice(0, 3);
    box.classList.remove('hidden');
    box.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
        <strong style="font-size:11px; color:${esc(hive?.accent || 'var(--gold)')};">${esc(hive?.name || 'Colmeia')} · ${esc(RANK_LABELS[p.rank] || p.rank)}</strong>
        ${boss ? `<span style="font-size:10.5px; color:var(--muted);">Chefe: ${esc(nomeCurtoMapa(boss.name))}</span>` : '<span style="font-size:10.5px; color:var(--gold);">Reporta ao Dono</span>'}
      </div>
      ${p.rules?.[0] ? `<div style="font-size:10.5px; color:var(--muted); margin-bottom:5px;">Regra: ${esc(p.rules[0])}</div>` : ''}
      ${
        cmds.length
          ? `<div style="display:flex; gap:4px; flex-wrap:wrap;">${cmds
              .map((c, idx) => `<button type="button" class="btn sm" data-org-quick-cmd="${idx}">${esc(c.label)}</button>`)
              .join('')}</div>`
          : ''
      }
    `;
    box.querySelectorAll('[data-org-quick-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = cmds[Number(btn.dataset.orgQuickCmd)];
        if (!cmd) return;
        openChatForAgent(agentId, cmd.prompt);
      });
    });
  }

  // ---------- Modal: Mini-Colmeias, Fios 3D, Templates & FinOps ----------
  function openOrgStudioModal(tab = 'templates') {
    activeOrgModalTab = tab;
    $('org-studio-modal')?.classList.remove('hidden');
    renderOrgStudioModal();
  }

  function closeOrgStudioModal() {
    $('org-studio-modal')?.classList.add('hidden');
  }

  function renderOrgStudioModal() {
    const org = getOrg();
    if (!org) return;

    document.querySelectorAll('[data-org-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orgTab === activeOrgModalTab);
    });
    ['templates', 'links', 'finops', 'instagram'].forEach((t) => {
      $(`org-pane-${t}`)?.classList.toggle('hidden', t !== activeOrgModalTab);
    });

    // Sub-aba 1: Templates prontos + Lista de mini-colmeias
    const tplHost = $('org-templates-list');
    if (tplHost) {
      tplHost.innerHTML = (org.templates || [])
        .map(
          (t) => `
          <div class="org-tpl-card">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <strong style="color:${esc(t.accent)}">${esc(t.name)}</strong>
              <button type="button" class="btn primary sm" data-create-tpl="${esc(t.id)}">Criar em 1 clique</button>
            </div>
            <div style="font-size:11px; color:var(--muted); margin-top:4px;">${esc(t.mission)}</div>
            <div style="font-size:10.5px; color:var(--text); opacity:.85; margin-top:4px;">
              Cargos incluídos: ${t.roles.map((r) => esc(r.name)).join(' · ')}
            </div>
          </div>`
        )
        .join('');
      tplHost.querySelectorAll('[data-create-tpl]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const res = await api('/api/org/hives', {
              method: 'POST',
              body: JSON.stringify({ templateId: btn.dataset.createTpl }),
            });
            if (res.snapshot) applySnapshot(res.snapshot);
            showToast(`Mini-Colmeia "${res.hive?.name}" criada com ${res.createdAgents?.length || 0} agentes e conectada ao Conselho!`);
            selectHiveFocus(res.hive?.id || 'all');
            closeOrgStudioModal();
          } catch (err) {
            showToast(err.message);
          } finally {
            btn.disabled = false;
          }
        });
      });
    }

    // Sub-aba 2: Fios 3D conectando mini-colmeias
    const selFrom = $('org-link-from');
    const selTo = $('org-link-to');
    if (selFrom && selTo) {
      const opts = org.hives.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
      selFrom.innerHTML = opts;
      selTo.innerHTML = opts;
      if (org.hives.length > 1) selTo.value = org.hives[1].id;
    }
    const linksHost = $('org-links-list');
    if (linksHost) {
      const byId = new Map(org.hives.map((h) => [h.id, h]));
      linksHost.innerHTML = (org.links || [])
        .map((l) => {
          const f = byId.get(l.fromHiveId);
          const t = byId.get(l.toHiveId);
          return `
            <div class="org-link-row">
              <span><i class="hive-dot" style="background:${esc(l.color)}"></i> <strong>${esc(f?.shortName || l.fromHiveId)}</strong> → <strong>${esc(t?.shortName || l.toHiveId)}</strong> <small style="color:var(--muted)">· ${esc(l.label)}</small></span>
              <button type="button" class="btn danger sm" data-del-link="${esc(l.id)}">Remover</button>
            </div>`;
        })
        .join('');
      linksHost.querySelectorAll('[data-del-link]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const res = await api(`/api/org/links/${encodeURIComponent(btn.dataset.delLink)}`, { method: 'DELETE' });
            if (res.snapshot) applySnapshot(res.snapshot);
            renderOrgStudioModal();
          } catch (err) {
            showToast(err.message);
          }
        });
      });
    }

    // Sub-aba 3: Política do Diretor de Modelos & FinOps + Telemetria Real de Cotas (B3)
    const fin = org.finops;
    if (fin) {
      if ($('finops-mode')) $('finops-mode').value = fin.mode || 'equilibrado';
      if ($('finops-auto-escalate')) $('finops-auto-escalate').checked = fin.autoEscalateOnReject !== false;
      if ($('finops-eco-simple')) $('finops-eco-simple').checked = fin.preferEconomyForSimple !== false;
      if ($('finops-sec-high')) $('finops-sec-high').checked = fin.maxEffortForSecurityAndPR !== false;
      if ($('finops-daily-budget')) $('finops-daily-budget').value = String(fin.dailyBudgetUsd ?? 25);
      if ($('finops-auto-budget')) $('finops-auto-budget').checked = fin.autoEconomyOnBudget !== false;
      const selDir = $('finops-director');
      if (selDir) {
        selDir.innerHTML = getActiveAgents()
          .map((a) => `<option value="${esc(a.id)}" ${a.id === fin.directorAgentId ? 'selected' : ''}>${esc(nomeCurtoMapa(a.name))} · ${esc(a.role.slice(0, 32))}</option>`)
          .join('');
      }
      const bBox = $('finops-budget-box');
      if (bBox) {
        const bs = org.budgetStatus || { spentUsd24h: 0, dailyBudgetUsd: fin.dailyBudgetUsd ?? 25, pctUsed: 0, alertLevel: 'ok' };
        const pct = Math.min(100, Math.max(0, Number(bs.pctUsed || 0)));
        const color = bs.alertLevel === 'limite' ? '#fb7185' : bs.alertLevel === 'alerta' ? '#fbbf24' : '#34d399';
        const lbl = bs.dailyBudgetUsd > 0
          ? `US$${Number(bs.spentUsd24h || 0).toFixed(2)} / US$${Number(bs.dailyBudgetUsd).toFixed(2)} (${bs.pctUsed}%)`
          : `US$${Number(bs.spentUsd24h || 0).toFixed(2)} (sem teto definido)`;
        bBox.innerHTML = `
          <div style="font-size:11px; display:flex; justify-content:space-between; margin-bottom:4px;">
            <span style="color:var(--muted);">Consumo 24h vs Teto</span>
            <strong style="color:${color};">${esc(lbl)}</strong>
          </div>
          ${bs.dailyBudgetUsd > 0 ? `<div style="height:6px; border-radius:999px; background:rgba(255,255,255,.08); overflow:hidden;"><div style="width:${pct}%; height:100%; background:${color};"></div></div>` : ''}
        `;
      }
    }

    const telBox = $('finops-telemetry-box');
    if (telBox) {
      const tel = org.finopsTelemetry || {};
      const entries = Object.values(tel).filter(Boolean);
      if (!entries.length) {
        telBox.innerHTML = `<div style="font-size:11px; color:var(--muted);">Aguardando primeiro ciclo de telemetria do Bridge Local (sem leitura de tokens/segredos).</div>`;
      } else {
        const provNames = { codex: 'ChatGPT / Codex', gemini: 'Gemini', claude: 'Claude' };
        const statusCls = { saudavel: 'ok', atencao: 'warn', limitado: 'err', indisponivel: 'err' };
        const statusLbl = { saudavel: 'Saudável', atencao: 'Atenção', limitado: 'Limitado · Failover', indisponivel: 'Indisponível' };
        const lastFo = org.lastFailover
          ? `<div style="font-size:10.5px; color:var(--gold); padding:6px 8px; border-radius:8px; background:rgba(255,209,102,.08); border:1px solid rgba(255,209,102,.25); margin-bottom:6px;">
              <strong>Último failover FinOps:</strong> ${esc(org.lastFailover.fromProvider)} → ${esc(org.lastFailover.toProvider)} · ${esc(org.lastFailover.reason)}
            </div>`
          : '';
        telBox.innerHTML =
          lastFo +
          entries
            .map((t) => {
              const pct = Math.max(0, Math.min(100, Number(t.avgQuotaPct || 0)));
              const tokK = t.measuredTokens24h >= 1000 ? `${(t.measuredTokens24h / 1000).toFixed(1)}k tok` : `${t.measuredTokens24h || 0} tok`;
              const barColor = pct <= 15 ? '#fb7185' : pct <= 40 ? '#fbbf24' : '#34d399';
              return `
                <div class="org-link-row" style="flex-direction:column; align-items:stretch; gap:4px; padding:8px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <strong>${esc(provNames[t.provider] || t.provider)}</strong>
                    <span class="badge ${statusCls[t.status] || 'warn'}">${esc(statusLbl[t.status] || t.status)} · ${pct}%</span>
                  </div>
                  <div style="height:6px; border-radius:999px; background:rgba(255,255,255,.08); overflow:hidden;">
                    <div style="width:${pct}%; height:100%; background:${barColor};"></div>
                  </div>
                  <div style="font-size:10.5px; color:var(--muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                    <span>${t.healthyAccounts}/${t.accountsCount} contas ativas · ${t.activeTurns || 0} turno(s)</span>
                    <span>${tokK} · US$${Number(t.measuredCostUsd24h || 0).toFixed(3)} · 429s: ${t.recentRateLimitErrors || 0}</span>
                  </div>
                </div>`;
            })
            .join('');
      }
    }

    // Sub-aba 4: Instagram Studio (Conexão + Checklist de QA Visual)
    const ig = org.instagram;
    if (ig) {
      if ($('ig-account-handle')) $('ig-account-handle').value = ig.accountHandle || '';
      if ($('ig-default-aspect')) $('ig-default-aspect').value = ig.defaultAspect || '4:5';
      if ($('ig-connection-mode')) $('ig-connection-mode').value = ig.connectionMode || 'meta_graph_api';
      if ($('ig-prefer-authentic')) $('ig-prefer-authentic').checked = ig.preferAuthenticMedia !== false;
      if ($('ig-require-owner')) $('ig-require-owner').checked = ig.requireOwnerApprovalBeforePublish !== false;
      const stBox = $('ig-connection-status');
      if (stBox) {
        const badgeMap = {
          conectado: ['ok', 'Conectado'],
          pronto_manual: ['ok', 'Pronto p/ envio'],
          pendente_credenciais: ['warn', 'Faltam secrets Meta'],
          erro: ['err', 'Erro na conexão'],
          nao_testado: ['warn', 'Não testado'],
        };
        const [cls, lbl] = badgeMap[ig.lastTestStatus] || ['warn', 'Não testado'];
        stBox.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
          <strong>Status da conexão ${ig.accountHandle ? `(@${esc(ig.accountHandle)})` : ''}</strong>
          <span class="badge ${cls}">${esc(lbl)}</span>
        </div><div style="color:var(--muted);">${esc(ig.lastTestDetail || '')}</div>`;
      }
      const chkList = $('ig-qa-checklist');
      if (chkList) {
        chkList.innerHTML = (ig.qaChecklist || []).map((item) => `<li>${esc(item)}</li>`).join('');
      }
    }
  }

  // ---------- Modal: Reunião do Conselho Supremo ----------
  function openCouncilModal() {
    const org = getOrg();
    if (!org) return;
    const host = $('council-hives-checklist');
    if (host) {
      host.innerHTML = org.hives
        .filter((h) => h.id !== 'conselho')
        .map(
          (h) => `
          <label class="delegate-item">
            <input type="checkbox" value="${esc(h.id)}" checked>
            <i class="hive-dot" style="background:${esc(h.accent)}"></i>
            <span>${esc(h.name)}</span>
          </label>`
        )
        .join('');
    }
    $('council-objective').value = '';
    $('council-modal')?.classList.remove('hidden');
    setTimeout(() => $('council-objective')?.focus(), 40);
  }

  function closeCouncilModal() {
    $('council-modal')?.classList.add('hidden');
  }

  // ---------- Modal: Nova Demanda na Cadeia de Aprovação (+ Playbooks & Compactador) ----------
  function renderChainPlaybooksBar() {
    const bar = $('chain-playbooks-bar');
    const org = getOrg();
    if (!bar || !org) return;
    const pbs = org.playbooks || [];
    bar.innerHTML = pbs
      .map(
        (pb) => `
        <span style="display:inline-flex; align-items:center; gap:2px;">
          <button type="button" class="btn sm" data-apply-playbook="${esc(pb.id)}" title="${esc(pb.promptTemplate)}">${esc(pb.name)}</button>
          ${!pb.builtIn ? `<button type="button" class="btn sm danger" data-del-playbook="${esc(pb.id)}" title="Remover playbook" style="padding:2px 6px;">×</button>` : ''}
        </span>`
      )
      .join('');
    bar.querySelectorAll('[data-apply-playbook]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pb = pbs.find((x) => x.id === btn.dataset.applyPlaybook);
        if (!pb) return;
        const sel = $('chain-hive-select');
        if (sel) {
          const opt = [...sel.options].find((o) => o.value === pb.hiveId || o.value.includes(pb.hiveId));
          if (opt) sel.value = opt.value;
        }
        if ($('chain-title-input')) $('chain-title-input').value = pb.titleTemplate || pb.name;
        if ($('chain-prompt-input')) $('chain-prompt-input').value = pb.promptTemplate || '';
        if ($('chain-autonomous-mode') && typeof pb.autonomous === 'boolean') $('chain-autonomous-mode').checked = pb.autonomous;
        showToast(`Playbook "${pb.name}" aplicado!`);
      });
    });
    bar.querySelectorAll('[data-del-playbook]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await api(`/api/org/playbooks/${encodeURIComponent(btn.dataset.delPlaybook)}`, { method: 'DELETE' });
          if (res.snapshot) applySnapshot(res.snapshot);
          renderChainPlaybooksBar();
          showToast('Playbook removido.');
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }

  function openNewChainModal() {
    const org = getOrg();
    if (!org) return;
    const sel = $('chain-hive-select');
    if (sel) {
      sel.innerHTML = org.hives
        .filter((h) => h.id !== 'conselho')
        .map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`)
        .join('');
      if (activeHiveId && activeHiveId !== 'all' && activeHiveId !== 'conselho') sel.value = activeHiveId;
    }
    $('chain-title-input').value = '';
    $('chain-prompt-input').value = '';
    if ($('chain-related-deliverables')) $('chain-related-deliverables').innerHTML = '';
    renderChainPlaybooksBar();
    $('new-chain-modal')?.classList.remove('hidden');
    setTimeout(() => $('chain-prompt-input')?.focus(), 40);
  }

  function closeNewChainModal() {
    $('new-chain-modal')?.classList.add('hidden');
  }

  // ---------- Modal: Caixa de Entregas Finais (só aprovado por toda a cadeia!) ----------
  function openDeliveriesModal() {
    $('deliveries-modal')?.classList.remove('hidden');
    renderDeliveriesModal();
  }

  function closeDeliveriesModal() {
    $('deliveries-modal')?.classList.add('hidden');
  }

  function renderDeliveriesModal() {
    const host = $('final-deliveries-list');
    const org = getOrg();
    if (!host || !org) return;
    const finals = (org.chains || []).filter((c) => c.stage === 'aprovado_final');
    if (!finals.length) {
      host.innerHTML = `<div class="card" style="font-size:12px; color:var(--muted); line-height:1.5;">
        Nenhuma entrega final liberada ainda. Aqui entram <strong>somente resultados que passaram por Especialista → PR/Líder → CTO → Boss Supremo</strong> — já com prévia visual e publicação direta no Instagram.
      </div>`;
      return;
    }

    const pubBadgeMap = {
      nao_publicado: { cls: '', label: 'Aguardando seu OK' },
      enfileirado_openbot: { cls: 'warn', label: 'Publicando via OpenBot…' },
      publicado: { cls: 'ok', label: '✓ Publicado no Instagram' },
      erro: { cls: 'err', label: 'Falha ao publicar' },
    };

    host.innerHTML = finals
      .map((c) => {
        const previews = Array.isArray(c.mediaPreviews) ? c.mediaPreviews : [];
        const isIgLike = c.hiveId === 'instagram' || c.hiveId === 'social' || /instagram|reels|stories|carrossel|destaque/i.test(`${c.title} ${c.hiveName}`);
        const pubStatus = c.publishStatus || 'nao_publicado';
        const pb = pubBadgeMap[pubStatus] || pubBadgeMap.nao_publicado;
        const defaultTarget = c.publishTarget || (previews.length > 1 ? 'carousel' : /reels/i.test(c.title) ? 'reels' : /stor/i.test(c.title) ? 'stories' : /destaque/i.test(c.title) ? 'highlight' : 'feed');

        const galleryHtml = previews.length
          ? `
          <div class="ig-preview-box" data-ig-gallery="${esc(c.id)}" data-idx="0">
            <div class="ig-preview-head">
              <span>Prévia Visual (${previews.length} mídia${previews.length > 1 ? 's' : ''})</span>
              <span class="ig-preview-counter">1 / ${previews.length}</span>
            </div>
            <div class="ig-preview-stage">
              ${previews.length > 1 ? `<button type="button" class="btn sm ig-nav-prev" aria-label="Slide anterior">‹</button>` : ''}
              <img class="ig-preview-img" src="${esc(previews[0].dataUrl)}" alt="${esc(previews[0].name || 'Prévia')}" data-lightbox-title="${esc(c.title)} · ${esc(previews[0].name || 'Slide 1')}">
              ${previews.length > 1 ? `<button type="button" class="btn sm ig-nav-next" aria-label="Próximo slide">›</button>` : ''}
            </div>
            <div class="ig-preview-caption-file">${esc(previews[0].name || '')}${previews[0].isVideo ? ' · Vídeo (capa)' : ''} · clique na imagem para ampliar</div>
          </div>`
          : '';

        const publishPanelHtml = isIgLike
          ? `
          <div class="ig-publish-bar">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
              <strong style="font-size:11.5px; color:#f472b6;">Publicação Direta no Instagram (OpenBot conectado)</strong>
              <span class="badge ${pb.cls}">${esc(pb.label)}</span>
            </div>
            <div class="ig-publish-controls">
              <select class="ig-target-select" data-ig-target="${esc(c.id)}" aria-label="Formato de publicação">
                <option value="feed" ${defaultTarget === 'feed' ? 'selected' : ''}>Feed (Post 4:5)</option>
                <option value="carousel" ${defaultTarget === 'carousel' ? 'selected' : ''}>Carrossel no Feed (4:5)</option>
                <option value="stories" ${defaultTarget === 'stories' ? 'selected' : ''}>Stories (9:16)</option>
                <option value="reels" ${defaultTarget === 'reels' ? 'selected' : ''}>Reels (Vídeo 9:16)</option>
                <option value="highlight" ${defaultTarget === 'highlight' ? 'selected' : ''}>Destaque no perfil</option>
              </select>
              <input type="text" class="ig-highlight-input ${defaultTarget === 'highlight' ? '' : 'hidden'}" data-ig-highlight="${esc(c.id)}" value="${esc(c.highlightTitle || '')}" placeholder="Nome do Destaque (ex.: Projetos)">
            </div>
            ${c.publishDetail ? `<div style="font-size:10.5px; color:var(--muted); margin-top:5px;">${esc(c.publishDetail)}${c.publishedUrl ? ` · <a href="${esc(c.publishedUrl)}" target="_blank" rel="noopener" style="color:var(--cyan);">Abrir post</a>` : ''}</div>` : ''}
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
              <button type="button" class="btn primary sm" data-ig-publish="${esc(c.id)}" ${pubStatus === 'enfileirado_openbot' ? 'disabled' : ''}>
                ${pubStatus === 'publicado' ? 'Publicar em outro formato' : '✓ Aprovar & Publicar agora'}
              </button>
              <button type="button" class="btn sm danger" data-revise-final="${esc(c.id)}">✎ Pedir ajuste</button>
            </div>
          </div>`
          : '';

        return `
        <article class="card final-delivery-card">
          <div class="task-head">
            <strong>${esc(c.title)}</strong>
            <span class="badge ok">${c.ownerConfirmed ? '✓ Aprovado por você' : 'Pronto p/ sua revisão'}</span>
          </div>
          <div style="font-size:11px; color:var(--muted); margin-bottom:6px;">
            ${esc(c.hiveName)} · Modelo: <strong>${esc(c.finopsPlan?.model || '')}</strong> (${esc(c.finopsPlan?.effortLabelPt || '')}) · Retrabalhos: ${c.reworkCount} · Aprovado por ${esc(nomeCurtoMapa(c.squadLeadName))} → ${esc(nomeCurtoMapa(c.ctoName))} → ${esc(nomeCurtoMapa(c.bossName))}
          </div>
          ${galleryHtml}
          <div class="final-delivery-body">${renderRichText(c.deliverableText || c.prompt)}</div>
          ${publishPanelHtml}
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
            <button type="button" class="btn sm" data-copy-final="${esc(c.id)}">Copiar legenda</button>
            <button type="button" class="btn sm cyan" data-dl-final="${esc(c.id)}">Baixar .md</button>
            ${!c.ownerConfirmed ? `<button type="button" class="btn sm" data-confirm-final="${esc(c.id)}">Confirmar recebimento</button>` : ''}
            ${!isIgLike ? `<button type="button" class="btn sm danger" data-revise-final="${esc(c.id)}">✎ Pedir ajuste</button>` : ''}
          </div>
        </article>`;
      })
      .join('');

    // Navegação de carrossel + Lightbox nas prévias visuais
    host.querySelectorAll('[data-ig-gallery]').forEach((box) => {
      const id = box.dataset.igGallery;
      const c = finals.find((x) => x.id === id);
      const previews = Array.isArray(c?.mediaPreviews) ? c.mediaPreviews : [];
      if (!previews.length) return;
      const img = box.querySelector('.ig-preview-img');
      const counter = box.querySelector('.ig-preview-counter');
      const cap = box.querySelector('.ig-preview-caption-file');
      const showSlide = (nextIdx) => {
        const idx = ((nextIdx % previews.length) + previews.length) % previews.length;
        box.dataset.idx = String(idx);
        const item = previews[idx];
        img.src = item.dataUrl;
        img.alt = item.name || `Slide ${idx + 1}`;
        img.dataset.lightboxTitle = `${c.title} · ${item.name || `Slide ${idx + 1}`}`;
        if (counter) counter.textContent = `${idx + 1} / ${previews.length}`;
        if (cap) cap.textContent = `${item.name || ''}${item.isVideo ? ' · Vídeo (capa)' : ''} · clique na imagem para ampliar`;
      };
      box.querySelector('.ig-nav-prev')?.addEventListener('click', () => showSlide(Number(box.dataset.idx || 0) - 1));
      box.querySelector('.ig-nav-next')?.addEventListener('click', () => showSlide(Number(box.dataset.idx || 0) + 1));
      img?.addEventListener('click', () => {
        window.__openColmeiaLightbox?.(img.src, img.dataset.lightboxTitle || c.title);
      });
    });

    // Alterna campo de nome do Destaque
    host.querySelectorAll('[data-ig-target]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.dataset.igTarget;
        const inp = host.querySelector(`[data-ig-highlight="${CSS.escape(id)}"]`);
        inp?.classList.toggle('hidden', sel.value !== 'highlight');
      });
    });

    // Aprovar & Publicar diretamente no Instagram conectado no OpenBot
    host.querySelectorAll('[data-ig-publish]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.igPublish;
        const sel = host.querySelector(`[data-ig-target="${CSS.escape(id)}"]`);
        const hi = host.querySelector(`[data-ig-highlight="${CSS.escape(id)}"]`);
        const publishTarget = sel?.value || 'feed';
        const highlightTitle = hi?.value?.trim() || '';
        btn.disabled = true;
        btn.textContent = 'Enviando ao OpenBot…';
        try {
          const res = await api('/api/org/instagram/publish', {
            method: 'POST',
            body: JSON.stringify({
              chainId: id,
              publishTarget,
              highlightTitle,
              autoConfirmOwner: true,
            }),
          });
          if (res.snapshot) applySnapshot(res.snapshot);
          renderDeliveriesModal();
          showToast(`Aprovado! Ordem de publicação (${publishTarget.toUpperCase()}) enviada ao seu OpenBot.`, 4500);
        } catch (err) {
          showToast(err.message, 4500);
          btn.disabled = false;
          btn.textContent = '✓ Aprovar & Publicar agora';
        }
      });
    });

    // Pedir ajuste direto da prévia visual -> devolve ao Editor & QA automaticamente!
    host.querySelectorAll('[data-revise-final]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.reviseFinal;
        const note = window.prompt('O que você quer ajustar nesta peça/prévia? (ex.: aumentar a fonte do título, trocar a foto do slide 2, encurtar a legenda)');
        if (!note || !note.trim()) return;
        btn.disabled = true;
        try {
          const res = await api(`/api/org/chains/${encodeURIComponent(id)}/request-revision`, {
            method: 'POST',
            body: JSON.stringify({ note: note.trim() }),
          });
          if (res.snapshot) applySnapshot(res.snapshot);
          renderDeliveriesModal();
          showToast('Ajuste enviado ao Editor & QA! Assim que a nova prévia ficar pronta você será avisado.', 4500);
        } catch (err) {
          showToast(err.message);
          btn.disabled = false;
        }
      });
    });

    host.querySelectorAll('[data-copy-final]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = finals.find((x) => x.id === btn.dataset.copyFinal);
        if (!c) return;
        navigator.clipboard?.writeText(`# ${c.title}\n\n${c.deliverableText || c.prompt}`);
        showToast('Entrega copiada!');
      });
    });
    host.querySelectorAll('[data-dl-final]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = finals.find((x) => x.id === btn.dataset.dlFinal);
        if (!c) return;
        const md = `# ${c.title}\n\n- Mini-Colmeia: ${c.hiveName}\n- Modelo FinOps: ${c.finopsPlan?.model} (${c.finopsPlan?.effortLabelPt})\n- Cadeia aprovada: ${c.executorName} -> ${c.squadLeadName} -> ${c.ctoName} -> ${c.bossName}\n- Retrabalhos: ${c.reworkCount}\n\n---\n\n${c.deliverableText || c.prompt}\n`;
        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${c.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'entrega'}.md`;
        a.click();
        URL.revokeObjectURL(a.href);
      });
    });
    host.querySelectorAll('[data-confirm-final]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const res = await api(`/api/org/chains/${encodeURIComponent(btn.dataset.confirmFinal)}/confirm-owner`, { method: 'POST', body: '{}' });
          if (res.snapshot) applySnapshot(res.snapshot);
          renderDeliveriesModal();
          showToast('Recebimento confirmado!');
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }

  function bindEvents() {
    $('btn-open-deliveries')?.addEventListener('click', openDeliveriesModal);
    $('btn-close-deliveries')?.addEventListener('click', closeDeliveriesModal);
    $('deliveries-modal')?.addEventListener('click', (e) => {
      if (e.target === $('deliveries-modal')) closeDeliveriesModal();
    });

    $('btn-close-org-studio')?.addEventListener('click', closeOrgStudioModal);
    $('org-studio-modal')?.addEventListener('click', (e) => {
      if (e.target === $('org-studio-modal')) closeOrgStudioModal();
    });
    document.querySelectorAll('[data-org-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeOrgModalTab = btn.dataset.orgTab;
        renderOrgStudioModal();
      });
    });

    $('form-create-custom-hive')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('org-new-hive-name').value.trim();
      if (!name) return;
      try {
        const res = await api('/api/org/hives', {
          method: 'POST',
          body: JSON.stringify({
            name,
            shortName: name.slice(0, 14),
            accent: $('org-new-hive-accent').value || '#a78bfa',
            mission: $('org-new-hive-mission').value.trim(),
          }),
        });
        $('org-new-hive-name').value = '';
        $('org-new-hive-mission').value = '';
        if (res.snapshot) applySnapshot(res.snapshot);
        showToast(`Mini-Colmeia "${name}" criada e conectada ao Conselho!`);
        renderOrgStudioModal();
      } catch (err) {
        showToast(err.message);
      }
    });

    $('form-add-hive-link')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/org/links', {
          method: 'POST',
          body: JSON.stringify({
            fromHiveId: $('org-link-from').value,
            toHiveId: $('org-link-to').value,
            label: $('org-link-label').value.trim(),
            kind: $('org-link-kind').value,
          }),
        });
        $('org-link-label').value = '';
        if (res.snapshot) applySnapshot(res.snapshot);
        renderOrgStudioModal();
        showToast('Fio 3D conectado entre as mini-colmeias!');
      } catch (err) {
        showToast(err.message);
      }
    });

    $('form-finops-policy')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/org/finops', {
          method: 'PATCH',
          body: JSON.stringify({
            mode: $('finops-mode').value,
            autoEscalateOnReject: $('finops-auto-escalate').checked,
            preferEconomyForSimple: $('finops-eco-simple').checked,
            maxEffortForSecurityAndPR: $('finops-sec-high').checked,
            directorAgentId: $('finops-director').value || null,
            dailyBudgetUsd: Number($('finops-daily-budget')?.value || 0),
            autoEconomyOnBudget: $('finops-auto-budget') ? $('finops-auto-budget').checked : true,
          }),
        });
        if (res.snapshot) applySnapshot(res.snapshot);
        showToast('Política do Diretor de Modelos & FinOps atualizada!');
      } catch (err) {
        showToast(err.message);
      }
    });

    $('form-instagram-config')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/org/instagram', {
          method: 'PATCH',
          body: JSON.stringify({
            accountHandle: $('ig-account-handle')?.value.trim() || '',
            defaultAspect: $('ig-default-aspect')?.value || '4:5',
            connectionMode: $('ig-connection-mode')?.value || 'meta_graph_api',
            preferAuthenticMedia: $('ig-prefer-authentic') ? $('ig-prefer-authentic').checked : true,
            requireOwnerApprovalBeforePublish: $('ig-require-owner') ? $('ig-require-owner').checked : true,
          }),
        });
        if (res.snapshot) applySnapshot(res.snapshot);
        renderOrgStudioModal();
        showToast('Configuração do Instagram Studio salva!');
      } catch (err) {
        showToast(err.message);
      }
    });

    $('btn-test-ig-connection')?.addEventListener('click', async () => {
      const btn = $('btn-test-ig-connection');
      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/org/instagram/test-connection', { method: 'POST', body: '{}' });
        if (res.snapshot) applySnapshot(res.snapshot);
        renderOrgStudioModal();
        showToast(res.detail || 'Teste de conexão concluído.');
      } catch (err) {
        showToast(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    $('btn-new-ig-demand')?.addEventListener('click', () => {
      closeOrgStudioModal();
      activeHiveId = 'instagram';
      openNewChainModal();
      const pbBtn = $('chain-playbooks-bar')?.querySelector('[data-apply-playbook="pb-instagram-completo"]');
      pbBtn?.click();
    });

    $('btn-close-council')?.addEventListener('click', closeCouncilModal);
    $('btn-cancel-council')?.addEventListener('click', closeCouncilModal);
    $('council-modal')?.addEventListener('click', (e) => {
      if (e.target === $('council-modal')) closeCouncilModal();
    });
    $('form-council-session')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const objective = $('council-objective').value.trim();
      const hiveIds = [...$('council-hives-checklist').querySelectorAll('input:checked')].map((el) => el.value);
      if (!objective || !hiveIds.length) return;
      const btn = $('btn-submit-council');
      btn.disabled = true;
      try {
        const res = await api('/api/org/council/session', {
          method: 'POST',
          body: JSON.stringify({ objective, hiveIds }),
        });
        if (res.snapshot) applySnapshot(res.snapshot);
        closeCouncilModal();
        showToast(`Conselho fechou o Plano Master e abriu ${res.chains?.length || 0} cadeias nas mini-colmeias!`);
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    $('btn-compact-chain-prompt')?.addEventListener('click', async () => {
      const inp = $('chain-prompt-input');
      const raw = inp?.value.trim() || '';
      if (!raw) return showToast('Digite o pedido antes de compactar.');
      try {
        const res = await api('/api/org/prompt/compact', { method: 'POST', body: JSON.stringify({ prompt: raw }) });
        if (res.compacted) inp.value = res.compacted;
        showToast(
          res.savedCharsPct > 0
            ? `Prompt compactado! Economia de ${res.savedCharsPct}% (${res.originalChars} → ${res.compactedChars} chars).`
            : 'Prompt já está enxuto e bem estruturado.'
        );
        const relBox = $('chain-related-deliverables');
        if (relBox) {
          const rels = res.relatedDeliverables || [];
          if (!rels.length) {
            relBox.innerHTML = '';
          } else {
            relBox.innerHTML = `
              <div style="font-size:10.5px; color:var(--ok); margin-bottom:4px;">Entregas aprovadas relacionadas (clique para reaproveitar como base):</div>
              ${rels
                .map(
                  (r, i) => `
                  <div class="org-link-row" style="padding:6px 8px; margin-bottom:4px;">
                    <span style="font-size:11px;"><strong>${esc(r.title)}</strong> <small style="color:var(--muted);">(${esc(r.hiveName)})</small></span>
                    <button type="button" class="btn sm cyan" data-reuse-deliv="${i}">Anexar base</button>
                  </div>`
                )
                .join('')}
            `;
            relBox.querySelectorAll('[data-reuse-deliv]').forEach((b) => {
              b.addEventListener('click', () => {
                const item = rels[Number(b.dataset.reuseDeliv)];
                if (!item || !inp) return;
                inp.value = `${inp.value.trim()}\n\nBase já aprovada (${item.title}):\n${item.excerpt}`;
                showToast(`Contexto de "${item.title}" anexado!`);
              });
            });
          }
        }
      } catch (err) {
        showToast(err.message);
      }
    });

    $('btn-save-playbook')?.addEventListener('click', async () => {
      const promptTemplate = $('chain-prompt-input')?.value.trim() || '';
      if (!promptTemplate) return showToast('Escreva o pedido antes de salvar como playbook.');
      const defaultName = $('chain-title-input')?.value.trim() || 'Meu Playbook';
      const name = window.prompt('Nome curto do playbook reutilizável:', defaultName);
      if (!name?.trim()) return;
      try {
        const res = await api('/api/org/playbooks', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            hiveId: $('chain-hive-select')?.value || 'dev',
            titleTemplate: $('chain-title-input')?.value.trim() || name.trim(),
            promptTemplate,
            autonomous: $('chain-autonomous-mode') ? $('chain-autonomous-mode').checked : true,
          }),
        });
        if (res.snapshot) applySnapshot(res.snapshot);
        renderChainPlaybooksBar();
        showToast(`Playbook "${name.trim()}" salvo para uso em 1 clique!`);
      } catch (err) {
        showToast(err.message);
      }
    });

    $('btn-new-chain-quick')?.addEventListener('click', openNewChainModal);
    $('btn-council-from-tasks')?.addEventListener('click', openCouncilModal);
    $('btn-close-new-chain')?.addEventListener('click', closeNewChainModal);
    $('btn-cancel-new-chain')?.addEventListener('click', closeNewChainModal);
    $('new-chain-modal')?.addEventListener('click', (e) => {
      if (e.target === $('new-chain-modal')) closeNewChainModal();
    });
    $('form-new-chain')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const prompt = $('chain-prompt-input').value.trim();
      if (!prompt) return;
      const btn = $('btn-submit-new-chain');
      btn.disabled = true;
      try {
        const res = await api('/api/org/chains', {
          method: 'POST',
          body: JSON.stringify({
            title: $('chain-title-input').value.trim(),
            prompt,
            hiveId: $('chain-hive-select').value,
            dispatchToOpenBot: $('chain-dispatch-openbot').checked,
            autonomous: $('chain-autonomous-mode') ? $('chain-autonomous-mode').checked : true,
          }),
        });
        if (res.snapshot) applySnapshot(res.snapshot);
        closeNewChainModal();
        showToast(`Demanda aberta em ${res.chain?.hiveName} (${res.chain?.finopsPlan?.model})!`);
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    $('btn-save-org-profile')?.addEventListener('click', async () => {
      const agId = getState().selectedAgentId;
      if (!agId) return;
      const rules = $('org-ed-rules')
        .value.split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const commands = $('org-ed-commands')
        .value.split('\n')
        .map((line) => {
          const [label, ...rest] = line.split('|');
          return { label: (label || '').trim(), prompt: rest.join('|').trim() };
        })
        .filter((c) => c.label && c.prompt);
      try {
        const res = await api(`/api/org/agents/${encodeURIComponent(agId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            hiveId: $('org-ed-hive').value,
            rank: $('org-ed-rank').value,
            reportsTo: $('org-ed-reports').value || null,
            approvalGate: $('org-ed-gate').value.trim(),
            rules,
            commands,
          }),
        });
        if (res.snapshot) applySnapshot(res.snapshot);
        showToast('Cargo, hierarquia e regras do agente salvos!');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  bindEvents();

  return {
    renderAll() {
      renderConstellationBar();
      renderFinalDeliveriesBadge();
      renderApprovalChainsPanel();
      renderAgentOrgEditCard();
      if (!$('deliveries-modal')?.classList.contains('hidden')) renderDeliveriesModal();
    },
    renderAgentOrgEditCard,
    renderPopoverOrgExtras,
    selectHiveFocus,
    selectHiveByShortcutIndex(num1to9) {
      const org = getOrg();
      if (!org) return false;
      if (num1to9 === 1) {
        selectHiveFocus('all');
        showToast('Constelação completa (atalho 1)');
        return true;
      }
      const list = org.hives || [];
      const target = list[num1to9 - 2];
      if (!target) return false;
      selectHiveFocus(target.id);
      showToast(`Foco: ${target.name} (atalho ${num1to9})`);
      return true;
    },
    openOrgStudioModal,
    openCouncilModal,
    openDeliveriesModal,
    openNewChainModal,
  };
}
