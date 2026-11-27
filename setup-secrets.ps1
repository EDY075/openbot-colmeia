# Configura os segredos de produção da OpenBot Colmeia no Cloudflare Workers
# e gera automaticamente bridge-local/.env e bridge-vps/.env com o mesmo HIVE_BRIDGE_TOKEN.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function New-RandomHex([int]$bytes = 32) {
  $buf = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($buf)
  return ([System.BitConverter]::ToString($buf) -replace '-', '').ToLower()
}

Write-Host "`n=== Configuração Segura de Produção — Colmeia Office ===" -ForegroundColor Yellow
$hiveUrl = Read-Host "URL publicada do Worker (ex.: https://colmeia-office.<sua-conta>.workers.dev)"
if ([string]::IsNullOrWhiteSpace($hiveUrl)) { throw "Informe a URL publicada do seu Cloudflare Worker." }
$adminEmail = Read-Host "E-mail autorizado de acesso (ex.: voce@seudominio.com)"
if ([string]::IsNullOrWhiteSpace($adminEmail)) { throw "Informe um e-mail de acesso." }

$secPass = Read-Host "Defina uma SENHA forte para o painel" -AsSecureString
$adminPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPass))

$secResend = Read-Host "Cole sua RESEND_API_KEY (de https://resend.com/api-keys) para enviar o 2FA por e-mail" -AsSecureString
$resendKey = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secResend))

$sessionSecret = New-RandomHex 32
$bridgeToken = New-RandomHex 32

Write-Host "`nEnviando segredos para o Cloudflare Workers..." -ForegroundColor Cyan
$adminEmail | npx wrangler secret put ADMIN_EMAIL
$adminPass | npx wrangler secret put ADMIN_PASSWORD
$sessionSecret | npx wrangler secret put SESSION_SECRET
$bridgeToken | npx wrangler secret put HIVE_BRIDGE_TOKEN
if (-not [string]::IsNullOrWhiteSpace($resendKey)) {
  $resendKey | npx wrangler secret put RESEND_API_KEY
}

$defaultOpenBotDir = Join-Path $env:APPDATA "OpenBot"
# Gera bridge-local/.env pronto para uso
@"
HIVE_URL=$hiveUrl
HIVE_BRIDGE_TOKEN=$bridgeToken
OPENBOT_DATA_DIR=$defaultOpenBotDir
SYNC_INTERVAL_MS=5000
BRIDGE_EXEC_MODE=local-scripts
OPENBOT_COMMAND_HOOK=
"@ | Set-Content -Path "$PSScriptRoot\bridge-local\.env" -Encoding UTF8

# Gera bridge-vps/.env pronto para copiar para a VPS
@"
HIVE_URL=$hiveUrl
HIVE_BRIDGE_TOKEN=$bridgeToken
OPENBOT_VPS_DATA_DIR=/root/.config/OpenBot
OPENBOT_DB_PATH=/root/.config/OpenBot/openbot.db
SYNC_INTERVAL_MS=5000
BRIDGE_EXEC_MODE=inbox
OPENBOT_COMMAND_HOOK=
"@ | Set-Content -Path "$PSScriptRoot\bridge-vps\.env" -Encoding UTF8

Write-Host "`nConcluído! Segredos salvos no Cloudflare e arquivos bridge-local/.env + bridge-vps/.env gerados." -ForegroundColor Green
Write-Host "Agora rode: npm run bridge:local" -ForegroundColor Cyan
