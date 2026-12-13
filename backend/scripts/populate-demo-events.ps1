[CmdletBinding()]
param(
    [switch] $VerifyOnly,
    [string] $LocalOrigin
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$eventOrigin = 'https://eventline-5okp.onrender.com'
if ($LocalOrigin) {
    if ($LocalOrigin -cnotmatch '^http://127\.0\.0\.1:[1-9][0-9]{0,4}$' -or [int]($LocalOrigin.Split(':')[-1]) -gt 65535) {
        throw 'LocalOrigin must be a numeric loopback address with an explicit port.'
    }
    $eventOrigin = $LocalOrigin
}

Add-Type -AssemblyName System.Net.Http
$handler = [System.Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$handler.UseCookies = $false
$handler.UseProxy = -not $LocalOrigin
$client = [System.Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromSeconds(90)

function Invoke-EventlineRequest {
    param(
        [string] $Method,
        [string] $Path,
        [string] $Json,
        [string] $Bearer,
        [switch] $ReadBody
    )
    $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::new($Method), "$eventOrigin$Path")
    $response = $null
    try {
        if ($Bearer) {
            $request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $Bearer)
        }
        if ($Json) {
            $request.Content = [System.Net.Http.StringContent]::new($Json, [Text.Encoding]::UTF8, 'application/json')
        }
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        $body = $null
        if ($ReadBody -and $response.IsSuccessStatusCode) {
            $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        }
        $contentType = if ($response.Content.Headers.ContentType) { $response.Content.Headers.ContentType.MediaType }
        [pscustomobject]@{ Status = [int]$response.StatusCode; Body = $body; ContentType = $contentType }
    } catch {
        throw "Request did not complete ($Method $Path). A write may have committed; check the public catalog before retrying."
    } finally {
        if ($response) { $response.Dispose() }
        $request.Dispose()
    }
}

function Get-PublicEvents {
    $byCode = @{}
    for ($page = 1; $page -le 10000; $page++) {
        $response = Invoke-EventlineRequest GET "/api/events?page=$page&limit=100" -ReadBody
        if ($response.Status -ne 200 -or $response.ContentType -ne 'application/json') {
            throw "Could not read the public event list (HTTP $($response.Status))."
        }
        $result = ConvertFrom-Json -InputObject $response.Body
        foreach ($event in $result.items) { $byCode[$event.code] = $event }
        if ($page * 100 -ge $result.total) {
            return @{ Events = $byCode; Total = $result.total }
        }
    }
    throw 'The public catalog exceeds the supported pagination range.'
}

try {
    $catalog = @(Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'demo-events.json') | ConvertFrom-Json)
    $today = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromMinutes(330)).Date
    $planned = foreach ($fixture in $catalog) {
        $day = $today.AddDays($fixture.days)
        if ($fixture.code -eq 'EL-06') {
            $day = $day.AddDays((6 - [int]$day.DayOfWeek + 7) % 7)
        }
        [ordered]@{
            code = $fixture.code
            name = $fixture.name
            venue = $fixture.venue
            category = $fixture.category
            date = "$($day.ToString('yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture))T$($fixture.time):00+05:30"
            price = $fixture.price
            totalSeats = $fixture.totalSeats
        }
    }

    $public = Get-PublicEvents
    $missing = @($planned | Where-Object { -not $public.Events.ContainsKey($_.code) })
    $created = @{}
    $skipped = 0
    $failed = $false
    if (-not $VerifyOnly) {
        Write-Host "Target $eventOrigin. $($missing.Count) demo codes are absent from the public catalog."
        if ($missing.Count -gt 0) {
            $confirmation = Read-Host 'Type the exact target URL to confirm event creation'
            if ($confirmation -cne $eventOrigin) {
                Write-Host 'Confirmation did not match. No credentials requested and no writes attempted.'
                return
            }
            $operatorEmail = Read-Host 'Administrator email'
            $operatorPassword = Read-Host 'Administrator password' -AsSecureString
            $session = $null
            try {
                $loginJson = ConvertTo-Json -Compress -InputObject @{
                    email = $operatorEmail
                    password = [System.Net.NetworkCredential]::new('', $operatorPassword).Password
                }
                $login = Invoke-EventlineRequest POST '/api/auth/login' -Json $loginJson -ReadBody
                if ($login.Status -ne 200 -or $login.ContentType -ne 'application/json') {
                    throw "Administrator sign-in failed (HTTP $($login.Status)). No event writes attempted."
                }
                try {
                    $session = ConvertFrom-Json -InputObject $login.Body
                } catch {
                    throw 'Eventline returned an invalid sign-in response. No event writes attempted.'
                }
                if ($session.user.role -cne 'admin' -or -not $session.token) {
                    throw 'This account is not an administrator. No event writes attempted.'
                }
            } finally {
                if ($operatorPassword) { $operatorPassword.Dispose() }
                Remove-Variable -Name operatorPassword,operatorEmail,loginJson,login -ErrorAction SilentlyContinue
            }
        }

        try {
            foreach ($event in $planned) {
                if ($public.Events.ContainsKey($event.code)) {
                    $skipped++
                    Write-Host "Skipped $($event.code) (already public)."
                    continue
                }
                try {
                    $response = Invoke-EventlineRequest POST '/api/events' -Json (ConvertTo-Json -InputObject $event -Compress) -Bearer $session.token
                } catch {
                    Write-Warning "Stopped at $($event.code) after an incomplete request. Its outcome is unknown."
                    $failed = $true
                    break
                }
                if ($response.Status -eq 201) {
                    $created[$event.code] = $event.date
                    Write-Host "Created $($event.code) $($event.name)."
                } elseif ($response.Status -eq 409) {
                    $skipped++
                    Write-Host "Skipped $($event.code) (API reports a conflict)."
                } else {
                    Write-Warning "Stopped at $($event.code) after HTTP $($response.Status)."
                    $failed = $true
                    break
                }
            }
        } finally {
            Remove-Variable -Name session -ErrorAction SilentlyContinue
        }
        Write-Host "Created $($created.Count); skipped $skipped; not confirmed $($planned.Count - $created.Count - $skipped)."
        $public = Get-PublicEvents
    }

    $verified = foreach ($expected in $planned) {
        $actual = $public.Events[$expected.code]
        if (-not $actual) {
            Write-Warning "$($expected.code) is not visible in the public API."
            continue
        }
        $date = [DateTimeOffset]$actual.date
        if ($actual.name -cne $expected.name -or $actual.venue -cne $expected.venue -or
            $actual.category -cne $expected.category -or $actual.price -ne $expected.price -or
            $actual.totalSeats -ne $expected.totalSeats -or $actual.availableSeats -lt 0 -or
            $actual.availableSeats -gt $actual.totalSeats -or $date -le [DateTimeOffset]::UtcNow -or
            ($created.ContainsKey($expected.code) -and $date -ne [DateTimeOffset]$created[$expected.code])) {
            Write-Warning "$($expected.code) has unexpected public event data; left unchanged."
            continue
        }
        Write-Host "$($actual.code) | $($actual.category) | $($date.ToString('u')) | $($actual.price) paise | $($actual.availableSeats)/$($actual.totalSeats) seats"
        $actual
    }
    $matched = @($verified)
    $groups = @($matched | Group-Object category | ForEach-Object { "$($_.Name) $($_.Count)" })
    Write-Host "Verified $($matched.Count)/$($planned.Count) fixture events; public catalog total $($public.Total)."
    if ($groups.Count -gt 0) { Write-Host ($groups -join ', ') }

    $homepage = Invoke-EventlineRequest GET '/' -ReadBody
    if ($homepage.Status -ne 200 -or $homepage.ContentType -ne 'text/html' -or $homepage.Body -notmatch '<title>Eventline</title>') {
        throw 'Eventline homepage check failed.'
    }
    foreach ($image in 'live-hero', 'conference', 'sports', 'theatre', 'photowalk', 'workshop') {
        $asset = Invoke-EventlineRequest GET "/images/$image.webp"
        if ($asset.Status -ne 200 -or $asset.ContentType -ne 'image/webp') {
            throw "Event artwork check failed for $image.webp (HTTP $($asset.Status))."
        }
    }
    Write-Host 'Homepage and all six artwork URLs responded successfully.'
    if ($failed -or $matched.Count -ne $planned.Count) {
        throw 'Catalog verification is incomplete. Review the reported codes before retrying.'
    }
} finally {
    $client.Dispose()
}
