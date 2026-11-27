// Envio de código 2FA por e-mail (Resend API ou Webhook SMTP) compatível com Cloudflare Workers

export interface EmailEnv {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_TOKEN?: string;
  DEV_OTP_PREVIEW?: string;
}

export interface SendOtpResult {
  delivered: boolean;
  provider: 'resend' | 'webhook' | 'dev-preview';
  devPreviewCode?: string;
  error?: string;
}

export async function sendTwoFactorEmail(
  env: EmailEnv,
  toEmail: string,
  code: string,
  ttlMinutes = 5
): Promise<SendOtpResult> {
  const from = env.EMAIL_FROM || 'Colmeia Office <onboarding@resend.dev>';
  const subject = `Código de acesso 2FA: ${code} — Colmeia Office`;
  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#0f0d1f; color:#f6f1ff; padding:28px; border-radius:16px; max-width:520px; margin:0 auto;">
      <div style="font-size:12px; letter-spacing:0.12em; text-transform:uppercase; color:#f5b74f; font-weight:700;">Colmeia Office · Acesso Seguro</div>
      <h1 style="margin:10px 0 12px; font-size:22px; color:#ffffff;">Seu código de verificação (2FA)</h1>
      <p style="margin:0 0 18px; color:#cfc7e8; font-size:14px; line-height:1.5;">
        Use o código abaixo para entrar no painel de comando da Colmeia. Ele expira em <strong>${ttlMinutes} minutos</strong>.
      </p>
      <div style="background:#1c1738; border:1px solid #f5b74f55; border-radius:12px; padding:18px; text-align:center; font-size:34px; font-weight:800; letter-spacing:0.28em; color:#ffcf70;">
        ${code}
      </div>
      <p style="margin:18px 0 0; color:#9d94bd; font-size:12px;">
        Se você não solicitou este login, ignore este e-mail e revise sua senha de acesso.
      </p>
    </div>
  `;

  if (env.RESEND_API_KEY) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [toEmail],
          subject,
          html,
        }),
      });
      if (res.ok) {
        return { delivered: true, provider: 'resend' };
      }
      const errText = await res.text();
      return { delivered: false, provider: 'resend', error: `Resend HTTP ${res.status}: ${errText.slice(0, 200)}` };
    } catch (err) {
      return { delivered: false, provider: 'resend', error: err instanceof Error ? err.message : String(err) };
    }
  }

  if (env.EMAIL_WEBHOOK_URL) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (env.EMAIL_WEBHOOK_TOKEN) headers.Authorization = `Bearer ${env.EMAIL_WEBHOOK_TOKEN}`;
      const res = await fetch(env.EMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({ from, to: toEmail, subject, html, code, ttlMinutes }),
      });
      if (res.ok) {
        return { delivered: true, provider: 'webhook' };
      }
      const errText = await res.text();
      return { delivered: false, provider: 'webhook', error: `Webhook HTTP ${res.status}: ${errText.slice(0, 200)}` };
    } catch (err) {
      return { delivered: false, provider: 'webhook', error: err instanceof Error ? err.message : String(err) };
    }
  }

  // Modo desenvolvimento explícito: nunca ativa em produção se DEV_OTP_PREVIEW !== 'true'
  if (env.DEV_OTP_PREVIEW === 'true') {
    console.log(JSON.stringify({ event: 'dev_2fa_otp', toEmail, code, ttlMinutes }));
    return { delivered: true, provider: 'dev-preview', devPreviewCode: code };
  }

  return {
    delivered: false,
    provider: 'resend',
    error: 'Provedor de e-mail 2FA não configurado. Defina RESEND_API_KEY ou EMAIL_WEBHOOK_URL nos segredos do Worker.',
  };
}
