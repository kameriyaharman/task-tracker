# -----------------------------------------------------------------------------
#  Keshav ERP -> TallyPrime connector  (v2)
#  Runs on the PC where TallyPrime is open. Keep this file plain ASCII.
#
#  One-time setup in TallyPrime:
#    F1 (Help) > Settings > Connectivity > Client/Server configuration
#      TallyPrime acts as: Both    Port: 9000
#    Open the company whose name is saved in Keshav admin > Tally sync.
#
#  Start: double-click KeshavTally.bat (downloaded from Keshav admin > Tally sync).
#  Auto-start: Task Scheduler > Create task > At log on > Program: the .bat file
#
#  Safe to stop and start any time: pending vouchers wait on the server.
#  Every voucher has a fixed REMOTEID, so a retry never creates a duplicate.
# -----------------------------------------------------------------------------

$ApiUrl   = "__API_URL__"
$Token    = "__TOKEN__"
$TallyUrl = "__TALLY_URL__"
$EverySec = 30
$Version  = "2"

try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
$Headers = @{ "X-Tally-Token" = $Token }

function Post-Tally([string]$xml) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($xml)
    return Invoke-WebRequest -Uri $TallyUrl -Method Post -Body $bytes -ContentType "text/xml; charset=utf-8" -UseBasicParsing -TimeoutSec 60
}

function Tally-Status() {
    try {
        $r = Invoke-WebRequest -Uri $TallyUrl -Method Get -UseBasicParsing -TimeoutSec 10
        if ($r.Content -match "Running") { return "ok" }
        return "ok"
    } catch { return "down" }
}

function Tally-Ok([string]$resp) {
    $created = 0; $altered = 0; $errors = 0; $exceptions = 0
    if ($resp -match "<CREATED>(\d+)</CREATED>") { $created = [int]$Matches[1] }
    if ($resp -match "<ALTERED>(\d+)</ALTERED>") { $altered = [int]$Matches[1] }
    if ($resp -match "<ERRORS>(\d+)</ERRORS>")   { $errors  = [int]$Matches[1] }
    if ($resp -match "<EXCEPTIONS>(\d+)</EXCEPTIONS>") { $exceptions = [int]$Matches[1] }
    $lineErr = ""
    if ($resp -match "<LINEERROR>(.*?)</LINEERROR>") { $lineErr = $Matches[1] }
    if (-not $lineErr -and $exceptions -gt 0) { $lineErr = "Tally rejected the voucher (exception). Check ledger names and that the right company is open." }
    return @{ ok = (($created + $altered) -gt 0 -and $errors -eq 0 -and $exceptions -eq 0); error = $lineErr; raw = $resp }
}

Write-Host "Keshav -> Tally connector v$Version started." -ForegroundColor Green
Write-Host "Server: $ApiUrl" 
Write-Host "Tally : $TallyUrl"
Write-Host "Keep this window open (you can minimise it)." -ForegroundColor Green

while ($true) {
    $ts = Get-Date -Format "HH:mm:ss"
    $tally = Tally-Status
    try {
        $data = Invoke-RestMethod -Uri "$ApiUrl/tally/pending?tally=$tally&v=$Version" -Headers $Headers -Method Get -TimeoutSec 60
        if ($data.tally_url -and $data.tally_url -ne $TallyUrl) { $TallyUrl = $data.tally_url; $tally = Tally-Status }
        $n = @($data.items).Count
        if ($tally -ne "ok") {
            Write-Host "$ts  Tally not reachable at $TallyUrl - open TallyPrime, load the company, and check F1 > Settings > Connectivity (Both, port 9000). $n waiting." -ForegroundColor Red
        } elseif ($n -eq 0) {
            Write-Host "$ts  Connected. Nothing new to send." -ForegroundColor DarkGray
        } else {
            foreach ($item in $data.items) {
                try {
                    if ($item.ledger_xml) { try { Post-Tally $item.ledger_xml | Out-Null } catch { } }
                    $r = Post-Tally $item.voucher_xml
                    $res = Tally-Ok $r.Content
                    $err = $res.error
                    if (-not $res.ok -and -not $err) { $err = ($res.raw -replace "\s+", " "); $err = $err.Substring(0, [Math]::Min(400, $err.Length)) }
                    $body = @{ id = $item.id; ok = $res.ok; error = $err } | ConvertTo-Json
                    Invoke-RestMethod -Uri "$ApiUrl/tally/result" -Headers $Headers -Method Post -Body $body -ContentType "application/json" | Out-Null
                    if ($res.ok) { Write-Host "$ts  OK    $($item.voucher_type) $($item.ref)" -ForegroundColor Cyan }
                    else { Write-Host "$ts  FAIL  $($item.voucher_type) $($item.ref)  $err" -ForegroundColor Yellow }
                } catch {
                    Write-Host "$ts  Tally stopped answering at $TallyUrl - will try again." -ForegroundColor Red
                    break
                }
            }
        }
    } catch {
        $msg = $_.Exception.Message
        if ($msg -match "401") { $msg = "Token not accepted - download a fresh KeshavTally.bat from Keshav admin > Tally sync." }
        Write-Host "$ts  Server not reachable: $msg" -ForegroundColor Red
    }
    Start-Sleep -Seconds $EverySec
}
