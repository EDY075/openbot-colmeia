<p align="center">
  <img src="docs/screenshots/01-constelacao-3d.png" alt="Colmeia Office — Escritório 3D de Orquestração de Agentes de IA" width="100%">
</p>

<p align="center">
  <img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-fbbf24">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Durable%20Objects-f38020?logo=cloudflare&logoColor=white">
  <img alt="Three.js WebGL" src="https://img.shields.io/badge/Three.js-WebGL%203D-000000?logo=threedotjs">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white">
  <img alt="PWA Ready" src="https://img.shields.io/badge/PWA-Mobile%20Ready-38bdf8">
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-34d399"></a>
</p>

# Colmeia Office

**Colmeia Office** é um escritório 3D interativo em formato de constelação para orquestrar equipes de agentes de IA com hierarquia clara, revisão em camadas antes da entrega final e controle inteligente de modelos (FinOps).

Pensada para funcionar tanto em operações técnicas (**Dev, Blue Team, Red Team, Edição, Social Media, FinOps**) quanto no dia a dia de qualquer profissional — como uma **professora** organizando planos de aula, exercícios e slides em 1 clique.

<p align="center">
  <a href="https://openbot-colmeia.edy-scanurl-family-worker.workers.dev/?demo=1"><strong>Explorar demonstração interativa (sem cadastro) →</strong></a>
</p>

> **Nota sobre o Modo Demonstração:** o link acima abre uma sandbox 100% client-side com 19 agentes fictícios em 8 mini-colmeias, cadeia de aprovação funcional e entregas prontas. Nenhum dado privado é exposto ou consultado.

---

## Veja em ação

<p align="center">
  <img src="docs/assets/colmeia-office-demo.gif" alt="Demonstração real da Colmeia Office 3D — Constelação, Zoom Semântico, Cadeia de Aprovação e FinOps" width="880">
</p>

A captura acima vem diretamente da aplicação real em execução no Modo Demonstração (`?demo=1`), mostrando a constelação 3D, o foco na mini-colmeia **Dev** com Zoom Semântico, a caixa de **Entregas Finais Aprovadas** e o **Diretor FinOps**.

---

## Destaques

- **Constelação 3D com cadeia de comando** — `Boss Master` isolado no núcleo central conectado por fios 3D luminosos aos líderes (`CTOs`) de cada mini-colmeia, com handoffs explícitos entre equipes (`Red Team → Blue Team → Dev`, `Edição → Social Media`).
- **Zoom Semântico (LOD inteligente)** — na visão ampla aparecem apenas os títulos das equipes, o Boss Master e os líderes; ao aproximar ou clicar em uma mini-colmeia, todos os agentes revelam nome completo e estado em tempo real.
- **Cadeia de Aprovação em camadas** — cada demanda percorre `Execução → Revisão Squad/PR → CTO → Boss Master → Aprovado Final`. Apenas entregas aprovadas chegam à Caixa de Entregas Finais (prontas para copiar ou baixar em `.md`).
- **Diretor de Modelos & FinOps** — escolhe modelos leves para tarefas rotineiras e escala automaticamente para modelos mais fortes quando há reprovação na revisão ou demanda crítica.
- **Templates em 1 clique** — inclui **Equipe de Professora (Aulas)**, **Squad Red Team** e **Atualização & Filtros**, além de criação livre de novas mini-colmeias e fios 3D.
- **PWA instalável no celular** — interface responsiva com Service Worker e auto-atualização limpa.

---

## Capturas reais da aplicação

### Constelação 3D completa (Zoom Semântico à distância)

![Constelação 3D da Colmeia Office](docs/screenshots/01-constelacao-3d.png)

### Foco na Mini-Colmeia Dev (nomes e status completos)

![Foco na Mini-Colmeia Dev](docs/screenshots/02-foco-minicolmeia-dev.png)

### Cadeia de Aprovação e Diretor FinOps

![Cadeia de Aprovação e FinOps](docs/screenshots/03-cadeia-aprovacao-finops.png)

### Experiência Mobile / PWA

<p align="center">
  <img src="docs/screenshots/04-mobile-constelacao.png" alt="Colmeia Office em dispositivo móvel (PWA)" width="340">
</p>

---

## Como funciona

```mermaid
flowchart LR
  UI["Frontend 3D (Three.js + PWA)"] <-->|"HTTPS + WebSocket"| WK["Cloudflare Worker (src/index.ts)"]
  WK <--> DO["Durable Object · HiveHub (SQLite)"]
  DO <-->|"Bearer Token"| BL["Bridge Local (PC Windows)"]
  DO <-->|"Bearer Token"| BV["Bridge VPS (Docker / Linux)"]
```

- **Frontend (`public/`)**: cena 3D em Three.js puro, sem build step obrigatório, com `InstancedMesh` colorido por instância, fusão prévia de geometrias e sincronização ao vivo via WebSocket.
- **Backend na borda (`src/`)**: Cloudflare Worker + Durable Object (`HiveHub`) com persistência em SQLite para estado da constelação, organograma, cadeias de aprovação e política FinOps.
- **Bridges opcionais (`bridge-local/`, `bridge-vps/`)**: conectores autenticados via `Bearer HIVE_BRIDGE_TOKEN` para integrar instâncias locais ou remotas do OpenBot.

### Engenharia de desempenho 3D

| Métrica (Desktop Ultra) | Antes | Depois | Ganho |
|---|---:|---:|---:|
| Draw calls por frame | `1.185` | `~330` | **`-72%`** |
| Taxa de quadros (FPS) | instável | **`53–55 FPS`** | estável em Ultra |
| Geometrias / malhas inativas | individuais | `InstancedMesh` + fusão prévia | memória e GPU reduzidas |

---

## Segurança e privacidade

- Nenhuma credencial, e-mail pessoal, token ou banco local é versionado neste repositório.
- O Modo Demonstração (`?demo=1`) é 100% isolado no navegador (`public/js/demo-sandbox.js`).
- A instância real exige autenticação por sessão assinada (`SESSION_SECRET`) e suporta 2FA por e-mail via Resend (`REQUIRE_2FA=true`).
- Consulte a política completa em [SECURITY.md](SECURITY.md).

---

## Rodar localmente

Requisitos: **Node.js 20+** e conta Cloudflare (apenas se for fazer deploy).

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Abra `http://127.0.0.1:8787` (ou `http://127.0.0.1:8787/?demo=1` para entrar direto no Modo Demonstração).

### Testes automatizados

```bash
npm test
npx tsc --noEmit
```

### Deploy na Cloudflare Workers

1. Configure os segredos via Wrangler (ou usando o auxiliar [setup-secrets.ps1](setup-secrets.ps1)):
   ```bash
   npx wrangler secret put ADMIN_EMAIL
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put HIVE_BRIDGE_TOKEN
   ```
2. Publique o Worker:
   ```bash
   npm run deploy
   ```

---

## Estrutura do repositório

- `src/` — Worker Cloudflare, autenticação, roteador, Durable Object (`HiveHub`) e motor de hierarquia/FinOps (`org-hierarchy.ts`)
- `public/` — interface web 3D (`colmeia3d.js`, `engine/*`), painel organizacional (`org-ui.js`), sandbox de demonstração (`demo-sandbox.js`) e PWA (`sw.js`, `manifest.webmanifest`)
- `bridge-local/` e `bridge-vps/` — conectores opcionais com exemplos `.env.example` higienizados
- `tests/` — testes unitários e de contrato (`node --test`)
- `docs/` — capturas reais (`docs/screenshots/`) e demonstração animada (`docs/assets/colmeia-office-demo.gif`)

## Licença

Distribuído sob licença [MIT](LICENSE).
