import {
  buildClearSessionCookie,
  buildSessionCookie,
  getClientIp,
  isTrustedOrigin,
  parseCookie,
  signSession,
  timingSafeEqualString,
  verifySession,
} from './auth';
import { sendTwoFactorEmail, type EmailEnv } from './email';
import { HiveHub } from './hive-hub';

export { HiveHub };

export interface Env extends EmailEnv {
  ASSETS: Fetcher;
  HIVE_HUB: DurableObjectNamespace<HiveHub>;
  APP_TITLE?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  HIVE_BRIDGE_TOKEN?: string;
  REQUIRE_2FA?: string;
  SQLITE_WRITES_DISABLED?: string;
  INSTAGRAM_ACCESS_TOKEN?: string;
  INSTAGRAM_ACCOUNT_ID?: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss: https:; media-src 'self' blob:; worker-src 'self' blob:",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  const ct = request.headers.get('Content-Type') || '';
  if (!ct.includes('application/json')) {
    throw new Error('Content-Type deve ser application/json.');
  }
  const text = await request.text();
  if (text.length > 512_000) {
    throw new Error('Payload excede o limite permitido (512 KB).');
  }
  return JSON.parse(text) as T;
}

function getSessionSecret(env: Env): string {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return env.SESSION_SECRET;
  if (env.DEV_OTP_PREVIEW === 'true') return 'dev-only-openbot-colmeia-session-secret-local';
  throw new Error('SESSION_SECRET não configurado nos segredos do Cloudflare Worker.');
}

async function requireUserSession(request: Request, env: Env, hub: DurableObjectStub<HiveHub>) {
  const cookie = parseCookie(request.headers.get('Cookie'), 'openbot_hive_session');
  const session = await verifySession(cookie, getSessionSecret(env));
  if (!session) return null;
  const currentSv = await hub.getSessionVersion();
  if (typeof session.sv !== 'number' || session.sv !== currentSv) return null;
  return session;
}

async function requireBridgeAuth(request: Request, env: Env, allowQueryToken = false): Promise<boolean> {
  const auth = request.headers.get('Authorization') || '';
  let token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token && allowQueryToken) {
    token = new URL(request.url).searchParams.get('token')?.trim() || '';
  }
  if (!token) return false;
  const expected = env.HIVE_BRIDGE_TOKEN || (env.DEV_OTP_PREVIEW === 'true' ? 'dev-bridge-token' : '');
  if (!expected) return false;
  return timingSafeEqualString(token, expected);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // 1. Saúde pública mínima
    if (pathname === '/api/health' && request.method === 'GET') {
      const require2fa = env.REQUIRE_2FA === 'true';
      return jsonResponse({
        ok: true,
        app: env.APP_TITLE || 'Colmeia Office',
        twoFactorRequired: require2fa,
        twoFactorChannel: require2fa ? 'email-otp' : 'disabled',
        emailConfigured: Boolean(env.RESEND_API_KEY || env.EMAIL_WEBHOOK_URL),
        devPreviewEnabled: env.DEV_OTP_PREVIEW === 'true',
      });
    }

    const hub = env.HIVE_HUB.getByName('openbot-colmeia-main');

    // 2. Proteção anti-CSRF (Origin) para mutações de navegador e WebSocket UI
    const isBridgeRoute = pathname.startsWith('/api/bridge/') || pathname === '/ws/bridge';
    if (!isBridgeRoute && (request.method !== 'GET' || pathname === '/ws/hive')) {
      if (!isTrustedOrigin(request)) {
        return jsonResponse({ error: 'Origem não autorizada (proteção anti-CSRF).' }, 403);
      }
    }

    // 3. Autenticação com Login + 2FA por E-mail + Rate Limit
    if (pathname === '/api/auth/me' && request.method === 'GET') {
      try {
        const session = await requireUserSession(request, env, hub);
        if (!session) return jsonResponse({ authenticated: false }, 200);
        return jsonResponse({ authenticated: true, user: { email: session.email, role: session.role } });
      } catch (err) {
        return jsonResponse({ authenticated: false, error: err instanceof Error ? err.message : 'Erro de configuração' }, 500);
      }
    }

    if (pathname === '/api/auth/login-start' && request.method === 'POST') {
      try {
        const ip = getClientIp(request);
        const rl = await hub.checkRateLimit(`login:${ip}`, 8, 15 * 60_000);
        if (!rl.allowed) {
          return jsonResponse(
            { error: `Muitas tentativas de login. Aguarde ${rl.retryAfterSec}s e tente novamente.` },
            429,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }

        const body = await readJsonBody<{ email?: string; password?: string }>(request);
        const email = (body.email || '').trim().toLowerCase();
        const password = body.password || '';

        const expectedEmail = (env.ADMIN_EMAIL || (env.DEV_OTP_PREVIEW === 'true' ? 'admin@example.com' : '')).trim().toLowerCase();
        const expectedPassword = env.ADMIN_PASSWORD || (env.DEV_OTP_PREVIEW === 'true' ? 'dev-local-password' : '');

        if (!expectedEmail || !expectedPassword) {
          return jsonResponse({ error: 'ADMIN_EMAIL e ADMIN_PASSWORD não configurados no Worker.' }, 500);
        }

        const [emailOk, passOk] = await Promise.all([
          timingSafeEqualString(email, expectedEmail),
          timingSafeEqualString(password, expectedPassword),
        ]);

        if (!emailOk || !passOk) {
          return jsonResponse({ error: 'E-mail ou senha inválidos.' }, 401);
        }

        // Modo login direto (e-mail + senha) quando REQUIRE_2FA !== 'true'
        if (env.REQUIRE_2FA !== 'true') {
          const now = Date.now();
          const sv = await hub.getSessionVersion();
          const token = await signSession(
            { email, role: 'owner', sv, iat: now, exp: now + 1000 * 60 * 60 * 24 * 7 },
            getSessionSecret(env)
          );
          return jsonResponse(
            { ok: true, directLogin: true, user: { email, role: 'owner' } },
            200,
            { 'Set-Cookie': buildSessionCookie(token, request.url) }
          );
        }

        const challenge = await hub.createOtpChallenge(email, 300);
        const delivery = await sendTwoFactorEmail(env, email, challenge.code, 5);
        if (!delivery.delivered) {
          return jsonResponse({ error: delivery.error || 'Falha ao enviar código 2FA por e-mail.' }, 502);
        }

        const masked = email.replace(/(^.).*(@.*$)/, '$1***$2');
        return jsonResponse({
          ok: true,
          challengeId: challenge.challengeId,
          expiresAt: challenge.expiresAt,
          maskedEmail: masked,
          provider: delivery.provider,
          devPreviewCode: delivery.devPreviewCode,
        });
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Falha no login.' }, 400);
      }
    }

    if (pathname === '/api/auth/resend-2fa' && request.method === 'POST') {
      try {
        const ip = getClientIp(request);
        const rl = await hub.checkRateLimit(`resend:${ip}`, 5, 15 * 60_000);
        if (!rl.allowed) {
          return jsonResponse(
            { error: `Limite de reenvio atingido. Aguarde ${rl.retryAfterSec}s.` },
            429,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }
        const body = await readJsonBody<{ challengeId?: string; email?: string }>(request);
        const challengeId = (body.challengeId || '').trim();
        const email = (body.email || '').trim().toLowerCase();
        const res = await hub.resendOtpChallenge(challengeId, email, 45);
        if (!res.ok || !res.code) {
          return jsonResponse(
            { error: res.error || 'Não foi possível reenviar.', retryAfterSec: res.retryAfterSec },
            res.retryAfterSec ? 429 : 400
          );
        }
        const delivery = await sendTwoFactorEmail(env, email, res.code, 5);
        if (!delivery.delivered) {
          return jsonResponse({ error: delivery.error || 'Falha ao reenviar e-mail 2FA.' }, 502);
        }
        return jsonResponse({
          ok: true,
          expiresAt: res.expiresAt,
          provider: delivery.provider,
          devPreviewCode: delivery.devPreviewCode,
        });
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao reenviar 2FA.' }, 400);
      }
    }

    if (pathname === '/api/auth/verify-2fa' && request.method === 'POST') {
      try {
        const ip = getClientIp(request);
        const rl = await hub.checkRateLimit(`otp:${ip}`, 15, 15 * 60_000);
        if (!rl.allowed) {
          return jsonResponse(
            { error: `Muitas tentativas de 2FA. Aguarde ${rl.retryAfterSec}s.` },
            429,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }

        const body = await readJsonBody<{ challengeId?: string; email?: string; code?: string }>(request);
        const email = (body.email || '').trim().toLowerCase();
        const challengeId = (body.challengeId || '').trim();
        const code = (body.code || '').trim();
        if (!challengeId || !email || !/^\d{6}$/.test(code)) {
          return jsonResponse({ error: 'Informe o código 2FA de 6 dígitos.' }, 400);
        }

        const check = await hub.verifyOtpChallenge(challengeId, email, code);
        if (!check.ok) {
          return jsonResponse({ error: check.error || 'Código inválido.' }, 401);
        }

        const now = Date.now();
        const sv = await hub.getSessionVersion();
        const token = await signSession(
          { email, role: 'owner', sv, iat: now, exp: now + 1000 * 60 * 60 * 24 * 7 },
          getSessionSecret(env)
        );
        return jsonResponse(
          { ok: true, user: { email, role: 'owner' } },
          200,
          { 'Set-Cookie': buildSessionCookie(token, request.url) }
        );
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao validar 2FA.' }, 400);
      }
    }

    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearSessionCookie(request.url) });
    }

    if (pathname === '/api/auth/revoke-all' && request.method === 'POST') {
      const session = await requireUserSession(request, env, hub);
      if (!session) return jsonResponse({ error: 'Não autenticado.' }, 401);
      const res = await hub.revokeAllSessions();
      return jsonResponse({ ok: true, ...res }, 200, { 'Set-Cookie': buildClearSessionCookie(request.url) });
    }

    // 4. Rotas dos Bridges (Local e VPS) — autenticadas via Bearer HIVE_BRIDGE_TOKEN
    if (pathname === '/api/bridge/sync' && request.method === 'POST') {
      if (!(await requireBridgeAuth(request, env))) {
        return jsonResponse({ error: 'Token do Bridge inválido ou ausente.' }, 401);
      }
      try {
        const body = await readJsonBody<Parameters<HiveHub['syncFromBridge']>[1] & { nodeId?: 'local' | 'vps' }>(request);
        const nodeId = body.nodeId === 'vps' ? 'vps' : 'local';
        const res = await hub.syncFromBridge(nodeId, body);
        return jsonResponse(res);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro na sincronização.' }, 400);
      }
    }

    if (pathname === '/api/bridge/ack' && request.method === 'POST') {
      if (!(await requireBridgeAuth(request, env))) {
        return jsonResponse({ error: 'Token do Bridge inválido ou ausente.' }, 401);
      }
      try {
        const body = await readJsonBody<{
          commandId?: string;
          status?: 'executado' | 'erro' | 'spool';
          detail?: string;
          taskId?: string;
          messageId?: string;
          deliveryState?: 'rascunho' | 'aceito_colmeia' | 'recebido_openbot' | 'em_execucao' | 'concluido' | 'falha';
          openbotDeliveryId?: string | null;
        }>(request);
        if (!body.commandId) return jsonResponse({ error: 'commandId obrigatório.' }, 400);
        const st = body.status === 'erro' ? 'erro' : body.status === 'spool' ? 'spool' : 'executado';
        const res = await hub.ackBridgeCommand(body.commandId, st, body.detail, {
          taskId: body.taskId,
          messageId: body.messageId,
          deliveryState: body.deliveryState,
          openbotDeliveryId: body.openbotDeliveryId,
        });
        return jsonResponse(res);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao confirmar comando.' }, 400);
      }
    }

    if (pathname === '/api/bridge/chain-result' && request.method === 'POST') {
      if (!(await requireBridgeAuth(request, env))) {
        return jsonResponse({ error: 'Token do Bridge inválido ou ausente.' }, 401);
      }
      try {
        const body = await readJsonBody<{
          chainId?: string;
          stage?: string;
          agentId?: string;
          responseText?: string;
          decision?: 'aprovar' | 'reprovar';
          deliveryId?: string | null;
          mediaPreviews?: Array<{ name: string; mimeType: string; dataUrl: string; relativePath?: string; isVideo?: boolean }>;
        }>(request);
        if (!body.chainId || !body.responseText?.trim()) {
          return jsonResponse({ error: 'chainId e responseText obrigatórios.' }, 400);
        }
        return jsonResponse(
          await hub.reportChainStageResult({
            chainId: body.chainId,
            stage: body.stage,
            agentId: body.agentId,
            responseText: body.responseText,
            decision: body.decision,
            deliveryId: body.deliveryId,
            mediaPreviews: body.mediaPreviews,
          })
        );
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao processar retorno da cadeia.' }, 400);
      }
    }

    if (pathname === '/api/bridge/instagram-publish-result' && request.method === 'POST') {
      if (!(await requireBridgeAuth(request, env))) {
        return jsonResponse({ error: 'Token do Bridge inválido ou ausente.' }, 401);
      }
      try {
        const body = await readJsonBody<{
          chainId?: string;
          ok?: boolean;
          publishedUrl?: string | null;
          detail?: string;
        }>(request);
        if (!body.chainId) return jsonResponse({ error: 'chainId obrigatório.' }, 400);
        return jsonResponse(
          await hub.reportInstagramPublishResult({
            chainId: body.chainId,
            ok: body.ok !== false,
            publishedUrl: body.publishedUrl || null,
            detail: body.detail || '',
          })
        );
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao registrar publicação Instagram.' }, 400);
      }
    }

    if (pathname === '/api/bridge/org-sync-ack' && request.method === 'POST') {
      if (!(await requireBridgeAuth(request, env))) {
        return jsonResponse({ error: 'Token do Bridge inválido ou ausente.' }, 401);
      }
      try {
        const body = await readJsonBody<{
          hiveId?: string;
          ok?: boolean;
          localPath?: string | null;
          detail?: string;
        }>(request);
        if (!body.hiveId) return jsonResponse({ error: 'hiveId obrigatório.' }, 400);
        return jsonResponse(await hub.ackOrgHiveSync(body.hiveId, body.ok !== false, body.localPath || null, body.detail || ''));
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao confirmar sincronia da mini-colmeia.' }, 400);
      }
    }

    if (pathname === '/ws/bridge') {
      if (!(await requireBridgeAuth(request, env, true))) {
        return jsonResponse({ error: 'Token do Bridge inválido ou ausente.' }, 401);
      }
      const node = url.searchParams.get('node') === 'vps' ? 'vps' : 'local';
      const wsUrl = new URL(request.url);
      wsUrl.searchParams.set('role', `bridge:${node}`);
      return hub.fetch(new Request(wsUrl.toString(), request));
    }

    // 5. WebSocket autenticado da UI da Colmeia
    if (pathname === '/ws/hive') {
      const session = await requireUserSession(request, env, hub);
      if (!session) return jsonResponse({ error: 'Não autenticado.' }, 401);
      const wsUrl = new URL(request.url);
      wsUrl.searchParams.set('role', 'ui');
      return hub.fetch(new Request(wsUrl.toString(), request));
    }

    // 6. APIs protegidas da Colmeia (exigem sessão 2FA válida + sv atual)
    if (pathname.startsWith('/api/')) {
      const session = await requireUserSession(request, env, hub);
      if (!session) return jsonResponse({ error: 'Sessão expirada ou não autenticada.' }, 401);

      try {
        if (pathname === '/api/state' && request.method === 'GET') {
          return jsonResponse(await hub.getSnapshot());
        }

        if (pathname === '/api/orchestrator' && request.method === 'POST') {
          const body = await readJsonBody<{ agentId?: string }>(request);
          if (!body.agentId) return jsonResponse({ error: 'agentId obrigatório.' }, 400);
          return jsonResponse(await hub.setOrchestrator(body.agentId));
        }

        if (pathname === '/api/layout/move' && request.method === 'POST') {
          const body = await readJsonBody<{ agentId?: string; targetCell?: number }>(request);
          if (!body.agentId || typeof body.targetCell !== 'number') {
            return jsonResponse({ error: 'agentId e targetCell obrigatórios.' }, 400);
          }
          return jsonResponse(await hub.moveAgent(body.agentId, body.targetCell));
        }

        if (pathname === '/api/layout/reset' && request.method === 'POST') {
          return jsonResponse(await hub.resetLayout());
        }

        if (pathname === '/api/layout/apply' && request.method === 'POST') {
          const body = await readJsonBody<{ positions?: Record<string, number> }>(request);
          if (!body.positions || typeof body.positions !== 'object') {
            return jsonResponse({ error: 'positions obrigatório.' }, 400);
          }
          return jsonResponse(await hub.applyVisualLayout(body.positions));
        }

        if (pathname === '/api/agents' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['createAgent']>[0]>(request);
          if (!body.name?.trim()) return jsonResponse({ error: 'Nome do agente obrigatório.' }, 400);
          return jsonResponse(await hub.createAgent(body), 201);
        }

        const agentArchiveMatch = pathname.match(/^\/api\/agents\/([^/]+)\/archive$/);
        if (agentArchiveMatch && request.method === 'POST') {
          const agentId = decodeURIComponent(agentArchiveMatch[1]);
          const body = await readJsonBody<{ archived?: boolean; decision?: 'keep' | 'archive'; reason?: string }>(request);
          return jsonResponse(
            await hub.setAgentArchiveState(agentId, {
              archived: Boolean(body.archived),
              decision: body.decision,
              reason: body.reason,
            })
          );
        }

        const agentUpgradeMatch = pathname.match(/^\/api\/agents\/([^/]+)\/upgrades\/choose$/);
        if (agentUpgradeMatch && request.method === 'POST') {
          const agentId = decodeURIComponent(agentUpgradeMatch[1]);
          const body = await readJsonBody<{ offerId?: string; itemId?: string }>(request);
          if (!body.offerId || !body.itemId) return jsonResponse({ error: 'offerId e itemId obrigatórios.' }, 400);
          return jsonResponse(await hub.chooseRoomUpgrade(agentId, body.offerId, body.itemId));
        }

        const agentSkillDecisionMatch = pathname.match(/^\/api\/agents\/([^/]+)\/skills\/decision$/);
        if (agentSkillDecisionMatch && request.method === 'POST') {
          const agentId = decodeURIComponent(agentSkillDecisionMatch[1]);
          const body = await readJsonBody<{ suggestionId?: string; decision?: 'aprovada' | 'dispensada' }>(request);
          if (!body.suggestionId || (body.decision !== 'aprovada' && body.decision !== 'dispensada')) {
            return jsonResponse({ error: 'suggestionId e decision (aprovada|dispensada) obrigatórios.' }, 400);
          }
          return jsonResponse(await hub.decideSkillSuggestion(agentId, body.suggestionId, body.decision));
        }

        const agentLessonsMatch = pathname.match(/^\/api\/agents\/([^/]+)\/lessons$/);
        if (agentLessonsMatch && request.method === 'POST') {
          const agentId = decodeURIComponent(agentLessonsMatch[1]);
          const body = await readJsonBody<{ title?: string; summary?: string; sourceLabel?: string; deliveryId?: string }>(request);
          return jsonResponse(
            await hub.addAgentLesson(agentId, {
              title: body.title || '',
              summary: body.summary || '',
              sourceLabel: body.sourceLabel,
              deliveryId: body.deliveryId,
            }),
            201
          );
        }

        if (pathname === '/api/deliveries/review' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['recordDeliveryReview']>[0]>(request);
          if (!body.agentId || !body.title?.trim()) return jsonResponse({ error: 'agentId e title obrigatórios.' }, 400);
          return jsonResponse(await hub.recordDeliveryReview(body), 201);
        }

        const delivCelebMatch = pathname.match(/^\/api\/deliveries\/([^/]+)\/celebrated$/);
        if (delivCelebMatch && request.method === 'POST') {
          return jsonResponse(await hub.markDeliveryCelebrated(decodeURIComponent(delivCelebMatch[1])));
        }

        const agentMatch = pathname.match(/^\/api\/agents\/([^/]+)$/);
        if (agentMatch) {
          const agentId = decodeURIComponent(agentMatch[1]);
          if (request.method === 'PATCH') {
            const body = await readJsonBody<Parameters<HiveHub['updateAgent']>[1]>(request);
            return jsonResponse(await hub.updateAgent(agentId, body));
          }
          if (request.method === 'DELETE') {
            return jsonResponse(await hub.deleteAgent(agentId));
          }
        }

        const accMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
        if (accMatch && request.method === 'PATCH') {
          const accId = decodeURIComponent(accMatch[1]);
          const body = await readJsonBody<Parameters<HiveHub['updateAccount']>[1]>(request);
          return jsonResponse(await hub.updateAccount(accId, body));
        }

        if (pathname === '/api/tasks/preview' && request.method === 'POST') {
          const body = await readJsonBody<{ prompt?: string; [k: string]: unknown }>(request);
          if (!body.prompt?.trim()) return jsonResponse({ error: 'Informe o texto da tarefa.' }, 400);
          const plan = await hub.previewRouting(body.prompt, body as Parameters<HiveHub['previewRouting']>[1]);
          return jsonResponse(plan);
        }

        if (pathname === '/api/tasks' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['dispatchTask']>[0]>(request);
          return jsonResponse(await hub.dispatchTask(body), 201);
        }

        const taskPatchMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
        if (taskPatchMatch && request.method === 'PATCH') {
          const body = await readJsonBody<Parameters<HiveHub['updateTask']>[1]>(request);
          return jsonResponse(await hub.updateTask(decodeURIComponent(taskPatchMatch[1]), body));
        }

        const taskDelegateMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/delegate$/);
        if (taskDelegateMatch && request.method === 'POST') {
          const body = await readJsonBody<{ targetAgentIds?: string[]; instruction?: string }>(request);
          return jsonResponse(
            await hub.delegateTask(
              decodeURIComponent(taskDelegateMatch[1]),
              Array.isArray(body.targetAgentIds) ? body.targetAgentIds : [],
              body.instruction || ''
            )
          );
        }

        if (pathname === '/api/harness/orchestrate' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['orchestrateHarness']>[0]>(request);
          return jsonResponse(await hub.orchestrateHarness(body), 201);
        }

        if (pathname === '/api/studio-prefs') {
          if (request.method === 'GET') {
            return jsonResponse(await hub.getStudioPrefs());
          }
          if (request.method === 'PUT' || request.method === 'POST') {
            const body = await readJsonBody<Record<string, unknown>>(request);
            return jsonResponse(await hub.saveStudioPrefs(body));
          }
        }

        // Rede Multi-Colmeia, Organograma, Diretor FinOps, Templates e Cadeia de Aprovação
        if (pathname === '/api/org/layout-mode' && request.method === 'POST') {
          const body = await readJsonBody<{ layoutMode?: 'constelacao' | 'unica' }>(request);
          return jsonResponse(await hub.setOrgLayoutMode(body.layoutMode === 'unica' ? 'unica' : 'constelacao'));
        }

        if (pathname === '/api/org/bootstrap-missing' && request.method === 'POST') {
          return jsonResponse(await hub.bootstrapMissingOrgRoles(), 201);
        }

        if (pathname === '/api/org/hives' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['createMiniHive']>[0]>(request);
          return jsonResponse(await hub.createMiniHive(body), 201);
        }

        const orgHiveSyncMatch = pathname.match(/^\/api\/org\/hives\/([^/]+)\/sync-openbot$/);
        if (orgHiveSyncMatch && request.method === 'POST') {
          return jsonResponse(await hub.syncMiniHiveToOpenBot(decodeURIComponent(orgHiveSyncMatch[1])));
        }

        const orgHiveMatch = pathname.match(/^\/api\/org\/hives\/([^/]+)$/);
        if (orgHiveMatch) {
          const hiveId = decodeURIComponent(orgHiveMatch[1]);
          if (request.method === 'PATCH') {
            const body = await readJsonBody<Parameters<HiveHub['updateMiniHive']>[1]>(request);
            return jsonResponse(await hub.updateMiniHive(hiveId, body));
          }
          if (request.method === 'DELETE') {
            return jsonResponse(await hub.deleteMiniHive(hiveId));
          }
        }

        if (pathname === '/api/org/links' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['addHiveLink']>[0]>(request);
          return jsonResponse(await hub.addHiveLink(body), 201);
        }

        const orgLinkMatch = pathname.match(/^\/api\/org\/links\/([^/]+)$/);
        if (orgLinkMatch && request.method === 'DELETE') {
          return jsonResponse(await hub.deleteHiveLink(decodeURIComponent(orgLinkMatch[1])));
        }

        const orgAgentMatch = pathname.match(/^\/api\/org\/agents\/([^/]+)$/);
        if (orgAgentMatch && request.method === 'PATCH') {
          const body = await readJsonBody<Parameters<HiveHub['updateAgentOrgProfile']>[1]>(request);
          return jsonResponse(await hub.updateAgentOrgProfile(decodeURIComponent(orgAgentMatch[1]), body));
        }

        if (pathname === '/api/org/finops' && (request.method === 'PATCH' || request.method === 'PUT')) {
          const body = await readJsonBody<Parameters<HiveHub['updateFinOpsPolicy']>[0]>(request);
          return jsonResponse(await hub.updateFinOpsPolicy(body));
        }

        if (pathname === '/api/org/playbooks' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['addOrgPlaybook']>[0]>(request);
          return jsonResponse(await hub.addOrgPlaybook(body), 201);
        }

        const orgPlaybookDelMatch = pathname.match(/^\/api\/org\/playbooks\/([^/]+)$/);
        if (orgPlaybookDelMatch && request.method === 'DELETE') {
          return jsonResponse(await hub.deleteOrgPlaybook(decodeURIComponent(orgPlaybookDelMatch[1])));
        }

        if (pathname === '/api/org/prompt/compact' && request.method === 'POST') {
          const body = await readJsonBody<{ prompt?: string }>(request);
          return jsonResponse(await hub.compactAndMatchPrompt(body.prompt || ''));
        }

        if (pathname === '/api/org/instagram' && (request.method === 'PATCH' || request.method === 'PUT')) {
          const body = await readJsonBody<Parameters<HiveHub['updateInstagramConfig']>[0]>(request);
          return jsonResponse(await hub.updateInstagramConfig(body));
        }

        if (pathname === '/api/org/instagram/test-connection' && request.method === 'POST') {
          const snap = await hub.getSnapshot();
          const ig = snap.org.instagram;
          const mode = ig?.connectionMode || 'meta_graph_api';
          const now = Date.now();
          if (mode !== 'meta_graph_api') {
            const detail =
              mode === 'meta_business_suite'
                ? 'Modo Meta Business Suite pronto: pacotes aprovados no QA ficam disponíveis para agendamento oficial sem expor credenciais.'
                : 'Modo Sessão OpenBot Local pronto: o Publicador & Conexão IG opera no navegador conectado do seu PC após aprovação final.';
            const updated = await hub.updateInstagramConfig({
              lastTestAt: now,
              lastTestStatus: 'pronto_manual',
              lastTestDetail: detail,
            });
            return jsonResponse({ ...updated, ok: true, status: 'pronto_manual', detail });
          }

          const token = (env.INSTAGRAM_ACCESS_TOKEN || '').trim();
          const igId = (env.INSTAGRAM_ACCOUNT_ID || '').trim();
          if (!token || !igId) {
            const detail =
              'Secrets ausentes na Cloudflare. Configure com: npx wrangler secret put INSTAGRAM_ACCESS_TOKEN e npx wrangler secret put INSTAGRAM_ACCOUNT_ID.';
            const updated = await hub.updateInstagramConfig({
              lastTestAt: now,
              lastTestStatus: 'pendente_credenciais',
              lastTestDetail: detail,
            });
            return jsonResponse({ ...updated, ok: false, status: 'pendente_credenciais', detail });
          }

          try {
            const graphRes = await fetch(
              `https://graph.facebook.com/v21.0/${encodeURIComponent(igId)}?fields=id,username,name&access_token=${encodeURIComponent(token)}`
            );
            const graphData = (await graphRes.json().catch(() => ({}))) as { username?: string; name?: string; error?: { message?: string } };
            if (!graphRes.ok || graphData.error) {
              const detail = `Meta Graph API retornou erro: ${graphData.error?.message || `HTTP ${graphRes.status}`}`;
              const updated = await hub.updateInstagramConfig({ lastTestAt: now, lastTestStatus: 'erro', lastTestDetail: detail });
              return jsonResponse({ ...updated, ok: false, status: 'erro', detail }, 502);
            }
            const handle = graphData.username || ig?.accountHandle || '';
            const detail = `Conectado via Meta Graph API oficial à conta @${handle || igId}.`;
            const updated = await hub.updateInstagramConfig({
              accountHandle: handle,
              lastTestAt: now,
              lastTestStatus: 'conectado',
              lastTestDetail: detail,
            });
            return jsonResponse({ ...updated, ok: true, status: 'conectado', detail });
          } catch (err) {
            const detail = `Falha de rede ao consultar Meta Graph API: ${err instanceof Error ? err.message : String(err)}`;
            const updated = await hub.updateInstagramConfig({ lastTestAt: now, lastTestStatus: 'erro', lastTestDetail: detail });
            return jsonResponse({ ...updated, ok: false, status: 'erro', detail }, 502);
          }
        }

        if (pathname === '/api/org/instagram/publish' && request.method === 'POST') {
          const body = await readJsonBody<{
            chainId?: string;
            imageUrl?: string;
            caption?: string;
            publishTarget?: 'feed' | 'carousel' | 'stories' | 'reels' | 'highlight';
            highlightTitle?: string;
            mediaPaths?: string[];
            autoConfirmOwner?: boolean;
          }>(request);
          const snap = await hub.getSnapshot();
          const chain = (snap.org.chains || []).find((c) => c.id === body.chainId);
          if (!chain || chain.stage !== 'aprovado_final') {
            return jsonResponse({ error: 'Publicação bloqueada: a peça precisa estar 100% aprovada na cadeia (QA Visual → Diretor → Boss).' }, 400);
          }
          const igCfg = snap.org.instagram;
          const token = (env.INSTAGRAM_ACCESS_TOKEN || '').trim();
          const igId = (env.INSTAGRAM_ACCOUNT_ID || '').trim();
          const useOpenBotLocal =
            igCfg?.connectionMode === 'openbot_browser' ||
            (!token || !igId);

          if (useOpenBotLocal) {
            try {
              const res = await hub.dispatchInstagramPublishViaOpenBot({
                chainId: chain.id,
                publishTarget: body.publishTarget || 'feed',
                highlightTitle: body.highlightTitle,
                caption: body.caption,
                mediaPaths: body.mediaPaths,
                autoConfirmOwner: body.autoConfirmOwner !== false,
              });
              return jsonResponse(res);
            } catch (err) {
              return jsonResponse({ error: err instanceof Error ? err.message : 'Erro ao despachar publicação ao OpenBot.' }, 400);
            }
          }

          if (igCfg?.requireOwnerApprovalBeforePublish !== false && !chain.ownerConfirmed && !body.autoConfirmOwner) {
            return jsonResponse({ error: 'Confirme primeiro o recebimento na Caixa de Entregas Finais antes de publicar no Instagram.' }, 400);
          }
          const imageUrl = String(body.imageUrl || '').trim();
          const caption = String(body.caption || chain.deliverableText || chain.prompt).trim();
          if (!/^https:\/\//i.test(imageUrl)) {
            return jsonResponse({ error: 'Informe imageUrl pública em HTTPS para criar o container de mídia na Meta Graph API.' }, 400);
          }
          const createRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(igId)}/media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ image_url: imageUrl, caption, access_token: token }),
          });
          const createData = (await createRes.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
          if (!createRes.ok || !createData.id) {
            return jsonResponse({ error: createData.error?.message || 'Falha ao criar mídia na Meta Graph API.' }, 502);
          }
          const pubRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(igId)}/media_publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ creation_id: createData.id, access_token: token }),
          });
          const pubData = (await pubRes.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
          if (!pubRes.ok || !pubData.id) {
            return jsonResponse({ error: pubData.error?.message || 'Falha ao publicar mídia na Meta Graph API.' }, 502);
          }
          await hub.reportInstagramPublishResult({
            chainId: chain.id,
            ok: true,
            detail: `Publicado via Meta Graph API oficial (ID ${pubData.id}).`,
          });
          return jsonResponse({ ok: true, mode: 'meta_graph_api', mediaId: pubData.id, creationId: createData.id });
        }

        const matPreviewMatch = pathname.match(/^\/api\/materials\/([^/]+)\/preview$/);
        if (matPreviewMatch && request.method === 'GET') {
          return jsonResponse(await hub.getMaterialPreview(decodeURIComponent(matPreviewMatch[1])));
        }

        const agConvMatch = pathname.match(/^\/api\/agents\/([^/]+)\/conversations$/);
        if (agConvMatch && request.method === 'GET') {
          return jsonResponse(await hub.getAgentConversationsFull(decodeURIComponent(agConvMatch[1])));
        }

        if (pathname === '/api/org/chains' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['createApprovalChain']>[0]>(request);
          return jsonResponse(await hub.createApprovalChain(body), 201);
        }

        const orgChainReviewMatch = pathname.match(/^\/api\/org\/chains\/([^/]+)\/review$/);
        if (orgChainReviewMatch && request.method === 'POST') {
          const body = await readJsonBody<{ decision?: 'aprovar' | 'reprovar'; note?: string }>(request);
          if (body.decision !== 'aprovar' && body.decision !== 'reprovar') {
            return jsonResponse({ error: 'decision deve ser "aprovar" ou "reprovar".' }, 400);
          }
          return jsonResponse(await hub.reviewApprovalChain(decodeURIComponent(orgChainReviewMatch[1]), body.decision, body.note || ''));
        }

        const orgChainOwnerMatch = pathname.match(/^\/api\/org\/chains\/([^/]+)\/confirm-owner$/);
        if (orgChainOwnerMatch && request.method === 'POST') {
          return jsonResponse(await hub.confirmChainOwnerDelivery(decodeURIComponent(orgChainOwnerMatch[1])));
        }

        const orgChainReviseMatch = pathname.match(/^\/api\/org\/chains\/([^/]+)\/request-revision$/);
        if (orgChainReviseMatch && request.method === 'POST') {
          const body = await readJsonBody<{ note?: string }>(request);
          return jsonResponse(await hub.requestChainOwnerRevision(decodeURIComponent(orgChainReviseMatch[1]), body.note || ''));
        }

        if (pathname === '/api/org/council/session' && request.method === 'POST') {
          const body = await readJsonBody<{ objective?: string; hiveIds?: string[] }>(request);
          return jsonResponse(await hub.runCouncilSession({ objective: body.objective || '', hiveIds: body.hiveIds }), 201);
        }

        const taskCorrMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/correct$/);
        if (taskCorrMatch && request.method === 'POST') {
          const body = await readJsonBody<{ correctorId?: string; note?: string }>(request);
          return jsonResponse(await hub.triggerTaskCorrection(decodeURIComponent(taskCorrMatch[1]), body.correctorId, body.note));
        }

        const taskDoneMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/complete$/);
        if (taskDoneMatch && request.method === 'POST') {
          return jsonResponse(await hub.completeTask(decodeURIComponent(taskDoneMatch[1])));
        }

        if (pathname === '/api/messages' && request.method === 'POST') {
          const body = await readJsonBody<Parameters<HiveHub['recordMessage']>[0]>(request);
          return jsonResponse(await hub.recordMessage(body), 201);
        }

        // Rotas de ambiente de teste local (desativadas em produção quando DEV_OTP_PREVIEW !== 'true')
        if (env.DEV_OTP_PREVIEW === 'true' && pathname === '/api/test/scenario' && request.method === 'POST') {
          const body = await readJsonBody<{ scenario?: string }>(request);
          if (!body.scenario) return jsonResponse({ error: 'scenario obrigatório.' }, 400);
          return jsonResponse(await hub.applyTestScenario(body.scenario));
        }
        if (env.DEV_OTP_PREVIEW === 'true' && pathname === '/api/test/delivery-state' && request.method === 'POST') {
          const body = await readJsonBody<{
            taskId?: string;
            deliveryState?: 'rascunho' | 'aceito_colmeia' | 'recebido_openbot' | 'em_execucao' | 'concluido' | 'falha';
            deliveryDetail?: string;
            openbotDeliveryId?: string | null;
          }>(request);
          if (!body.taskId || !body.deliveryState) return jsonResponse({ error: 'taskId e deliveryState obrigatórios.' }, 400);
          return jsonResponse(
            await hub.updateTaskDeliveryState(body.taskId, body.deliveryState, body.deliveryDetail || '', body.openbotDeliveryId)
          );
        }

        return jsonResponse({ error: 'Rota API não encontrada.' }, 404);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro interno.';
        const status = /modo de acompanhamento|somente leitura/i.test(msg) ? 403 : 400;
        return jsonResponse({ error: msg }, status);
      }
    }

    // 7. Assets estáticos da Colmeia Office (sem cache obsoleto para HTML/CSS/JS)
    const assetRes = await env.ASSETS.fetch(request);
    const res = new Response(assetRes.body, assetRes);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    if (pathname === '/' || /\.(html|css|js|webmanifest)$/i.test(pathname)) {
      res.headers.set('Cache-Control', 'no-cache, must-revalidate');
    }
    return res;
  },
};
