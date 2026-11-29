$ErrorActionPreference = 'Stop'
$api = 'http://127.0.0.1:8010/api'
$passed = 0

function Assert-Check([bool]$condition, [string]$message) {
  if (-not $condition) { throw "FAIL: $message" }
  $script:passed++
  Write-Host "PASS: $message" -ForegroundColor Green
}

function Get-StatusCode([scriptblock]$request) {
  try { & $request | Out-Null; return 200 }
  catch {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
    throw
  }
}

$health = Invoke-RestMethod -Uri 'http://127.0.0.1:8010/health'
$required = @('auth','products','inventory','orders','payments')
Assert-Check ($health.gateway -eq 'UP' -and @($required | Where-Object { $health.services.$_ -ne 'UP' }).Count -eq 0) 'Gateway and all five business services report UP'

$frontendPage = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3010'
Assert-Check ($frontendPage.StatusCode -eq 200) 'Frontend responds HTTP 200'

$customer = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"customer@shop.com","password":"123456"}'
$admin = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"admin@shop.com","password":"123456"}'
Assert-Check ($customer.token -and $customer.user.role -eq 'CUSTOMER') 'Demo Customer can authenticate'
Assert-Check ($admin.token -and $admin.user.role -eq 'ADMIN') 'Demo Admin can authenticate'

$products = Invoke-RestMethod -Uri "$api/products"
$categories = Invoke-RestMethod -Uri "$api/categories"
Assert-Check ($products.Count -ge 5 -and @($products | Where-Object { -not $_._id -or [double]$_.price -le 0 -or @($_.variants).Count -eq 0 }).Count -eq 0) 'Catalog has products with valid IDs, prices and variants'
Assert-Check ($categories.Count -ge 1) 'Catalog categories are available'

$customerHeaders = @{ Authorization = "Bearer $($customer.token)" }
$adminHeaders = @{ Authorization = "Bearer $($admin.token)" }
$customerStatus = Get-StatusCode { Invoke-RestMethod -Uri "$api/inventory/movements" -Headers $customerHeaders }
Assert-Check ($customerStatus -eq 403) 'Customer is forbidden from Admin inventory history'
$adminStats = Invoke-RestMethod -Uri "$api/orders/stats" -Headers $adminHeaders
$movements = Invoke-RestMethod -Uri "$api/inventory/movements" -Headers $adminHeaders
Assert-Check ($null -ne $adminStats.total_orders) 'Admin order statistics endpoint is authorized and responds'
Assert-Check ($null -ne $movements) 'Admin inventory history endpoint is authorized'

$targets = @()
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  try {
    $prometheus = Invoke-RestMethod -Uri 'http://127.0.0.1:9091/api/v1/targets'
    $targets = @($prometheus.data.activeTargets | Where-Object { $_.scrapePool -eq 'fashion-services' })
    if ($targets.Count -eq 6 -and @($targets | Where-Object { $_.health -ne 'up' }).Count -eq 0) { break }
  } catch { }
  Start-Sleep -Seconds 2
}
Assert-Check ($targets.Count -eq 6 -and @($targets | Where-Object { $_.health -ne 'up' }).Count -eq 0) 'Prometheus scrapes Gateway and all five services'

$grafana = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3001/api/health'
Assert-Check ($grafana.StatusCode -eq 200) 'Grafana health endpoint responds HTTP 200'

Write-Host ''
Write-Host ($passed.ToString() + ' read-only smoke checks passed.') -ForegroundColor Cyan

