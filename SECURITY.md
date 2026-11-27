# Política de Segurança — Colmeia Office

## Segredos e variáveis sensíveis

Este repositório público **não contém** credenciais, tokens, bancos de dados locais ou URLs administrativas privadas.

- Nunca versione `.dev.vars`, `bridge-local/.env`, `bridge-vps/.env`, `bridge-local/inbox/`, `bridge-local/spool/`, `bridge-vps/inbox/`, `bridge-vps/spool/` ou arquivos `.sqlite` / `.db`.
- Em produção na Cloudflare, configure todas as credenciais via `wrangler secret put`:
  - `ADMIN_EMAIL`
  - `ADMIN_PASSWORD`
  - `SESSION_SECRET` (mínimo 32 caracteres aleatórios)
  - `HIVE_BRIDGE_TOKEN` (token compartilhado com os bridges)
  - `RESEND_API_KEY` (quando 2FA por e-mail estiver ativo)
- Mantenha `DEV_OTP_PREVIEW=false` em produção.

## Modo Demonstração (`?demo=1`)

O Modo Demonstração roda 100% no navegador com dados fictícios (`public/js/demo-sandbox.js`). Ele não consulta nem altera o Durable Object de produção e não expõe agentes, conversas ou configurações privadas.

## Reportar vulnerabilidades

Caso encontre qualquer falha de autenticação, controle de acesso ou exposição de dados, abra um aviso privado ou entre em contato diretamente pelo perfil do mantenedor no GitHub antes de divulgar detalhes publicamente.
