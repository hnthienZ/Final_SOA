param(
  [string]$GatewayUrl = "http://localhost:8010",
  [string]$FrontendUrl = "http://localhost:3010",
  [string]$PrometheusUrl = "http://localhost:9091",
  [string]$GrafanaUrl = "http://localhost:3001",
  [string]$MailpitUrl = "http://localhost:8025"
)

$ErrorActionPreference = "Stop"

Write-Host "=== [1/6] Checking API Gateway & 5 Core Microservices Health ===" -ForegroundColor Cyan
$health = Invoke-RestMethod -Uri "$GatewayUrl/api/health" -Method Get
if ($health.status -ne "UP") { throw "Gateway health degraded: $($health | ConvertTo-Json -Compress)" }
Write-Host "Gateway & all 5 microservices are UP." -ForegroundColor Green

Write-Host "=== [2/6] Checking Storefront & Admin SPA via Nginx ===" -ForegroundColor Cyan
$web = Invoke-WebRequest -Uri "$FrontendUrl/" -UseBasicParsing
if ($web.StatusCode -ne 200) { throw "Frontend returned $($web.StatusCode)" }
Write-Host "Frontend reachable on $FrontendUrl (HTTP 200)." -ForegroundColor Green

Write-Host "=== [3/6] Checking Catalog, Facets & OpenAPI 3.0 Spec ===" -ForegroundColor Cyan
$products = Invoke-RestMethod -Uri "$GatewayUrl/api/products?limit=12" -Method Get
$categories = Invoke-RestMethod -Uri "$GatewayUrl/api/categories" -Method Get
$spec = Invoke-RestMethod -Uri "$GatewayUrl/api/openapi.json" -Method Get
Write-Host "Loaded $($products.total) products across $($categories.Count) categories (OpenAPI $($spec.openapi))." -ForegroundColor Green

Write-Host "=== [4/6] Checking API Gateway RBAC Protection on /api/admin/* ===" -ForegroundColor Cyan
try {
  Invoke-RestMethod -Uri "$GatewayUrl/api/admin/users" -Method Get | Out-Null
  throw "Expected 401 on unauthenticated /api/admin/users"
} catch {
  if ($_.Exception.Response.StatusCode.value__ -ne 401) { throw }
  Write-Host "Unauthenticated /api/admin/users blocked with 401 as expected." -ForegroundColor Green
}

Write-Host "=== [5/6] Checking Prometheus Scrape Targets & Grafana Health ===" -ForegroundColor Cyan
$targets = Invoke-RestMethod -Uri "$PrometheusUrl/api/v1/targets" -Method Get
$upCount = ($targets.data.activeTargets | Where-Object { $_.labels.job -eq "fashion-services" -and $_.health -eq "up" }).Count
if ($upCount -lt 6) { throw "Expected 6 healthy fashion-services targets in Prometheus, got $upCount" }
$gf = Invoke-RestMethod -Uri "$GrafanaUrl/api/health" -Method Get
$mp = Invoke-RestMethod -Uri "$MailpitUrl/api/v1/info" -Method Get
Write-Host "Prometheus ($upCount/6 targets UP), Grafana ($($gf.database)), Mailpit SMTP (v$($mp.Version)) ready." -ForegroundColor Green

Write-Host "=== [6/6] Running Full Automated Integration & Concurrency Suite ===" -ForegroundColor Cyan
node "$PSScriptRoot\integration-test.mjs"
if ($LASTEXITCODE -ne 0) { throw "Integration test suite failed!" }

Write-Host "`nALL SMOKE & INTEGRATION CHECKS PASSED!" -ForegroundColor Green
