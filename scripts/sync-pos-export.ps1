# PowerShell template: scheduled POS export -> form.price3c.com -> live on price3c.com
# Save as scripts/sync-pos-export.ps1 and run via Windows Task Scheduler (e.g. every 30 min / daily).

param(
  [string]$ApiBase = $env:PRICE3C_FORM_API,          # e.g. https://form.price3c.com/api/v1
  [string]$Email = $env:MERCHANT_EMAIL,
  [string]$Password = $env:MERCHANT_PASSWORD,
  [string]$BranchId = $env:BRANCH_ID,                # branch UUID from merchant portal
  [string]$FilePath = $env:POS_EXPORT_FILE,          # CSV/XLSX export from POS/barcode DB
  [string]$Vertical = $env:VERTICAL,                 # SUPERMARKET | AUTO_PARTS | KITCHEN_APPLIANCES
  [string]$IdType = $env:ID_TYPE,                    # EAN_UPC | OEM_PART_NO | BRAND_MODEL_SKU
  [string]$ColumnMapJson = $env:COLUMN_MAP_JSON,    # mapping JSON
  [switch]$FullUpload
)

$ErrorActionPreference = 'Stop'
if (-not $ApiBase -or -not $Email -or -not $Password -or -not $BranchId -or -not $FilePath) {
  throw "Missing required config. Set PRICE3C_FORM_API, MERCHANT_EMAIL, MERCHANT_PASSWORD, BRANCH_ID, POS_EXPORT_FILE."
}
if (-not (Test-Path $FilePath)) { throw "POS export file not found: $FilePath" }
if (-not $Vertical) { $Vertical = 'SUPERMARKET' }
if (-not $IdType) { $IdType = 'EAN_UPC' }
if (-not $ColumnMapJson) {
  # Example default mapping - CHANGE to match your POS export columns
  $ColumnMapJson = '{"universal_id":"POS_BARCODE","item_name_en":"ITEM_DESC_EN","item_name_ar":"ITEM_DESC_AR","brand":"BRAND_NAME","regular_price_aed":"SELLING_PRICE_AED","promo_price_aed":"OFFER_PRICE"}'
}

$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$loginBody = @{ email = $Email; password = $Password } | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri "$ApiBase/auth/login" -ContentType 'application/json' -Body $loginBody -WebSession $session
if (-not $login.ok) { throw "Login failed" }

$form = @{
  branch_id = $BranchId
  vertical = $Vertical
  id_type = $IdType
  column_map_json = $ColumnMapJson
  confirm_full_upload = $(if ($FullUpload) { 'true' } else { 'false' })
  file = Get-Item $FilePath
}

# Use curl.exe for reliable multipart upload on Windows PowerShell 5/7
$curl = (Get-Command curl.exe -ErrorAction SilentlyContinue).Source
if (-not $curl) { throw "curl.exe not found. Install curl or use PowerShell 7+ Invoke-WebRequest -Form." }

$cookieJar = Join-Path $env:TEMP "price3c-form-cookie.txt"
# login via curl to capture cookie
& $curl -s -c $cookieJar -X POST "$ApiBase/auth/login" -H "Content-Type: application/json" -d $loginBody | Out-Null
$full = if ($FullUpload) { 'true' } else { 'false' }
$result = & $curl -s -b $cookieJar -X POST "$ApiBase/ingestion/publish" `
  -F "branch_id=$BranchId" `
  -F "vertical=$Vertical" `
  -F "id_type=$IdType" `
  -F "column_map_json=$ColumnMapJson" `
  -F "confirm_full_upload=$full" `
  -F "file=@$FilePath"
Write-Output $result
