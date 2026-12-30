[CmdletBinding(DefaultParameterSetName = 'BuildAndSubmit')]
param(
    [Parameter(Mandatory, ParameterSetName = 'ByBuildId')]
    [Guid]$BuildId,

    [Parameter(Mandatory, ParameterSetName = 'ByIpaUrl')]
    [ValidatePattern('^https://\S+$')]
    [string]$IpaUrl
)

$ErrorActionPreference = 'Stop'
$mobilePath = Join-Path $PSScriptRoot '..\apps\mobile'
Push-Location -LiteralPath $mobilePath
try {
    $app = (Get-Content -Raw -LiteralPath app.json | ConvertFrom-Json).expo
    $submit = (Get-Content -Raw -LiteralPath eas.json | ConvertFrom-Json).submit.production
    if (!$app.extra.eas.projectId -or $app.extra.eas.projectId -eq '817898fb-79f0-40a6-bb6f-fdbb0b3e2199') {
        throw 'Vincule apps/mobile ao projeto EAS do Nacional antes de publicar.'
    }
    if ($submit.ios.ascAppId -notmatch '^\d+$' -or $submit.ios.ascAppId -eq '6843010288') {
        throw 'Configure submit.production.ios.ascAppId com o Apple ID do app Nacional no eas.json.'
    }
    if ($PSCmdlet.ParameterSetName -eq 'ByBuildId') {
        & npx.cmd --yes eas-cli@latest submit --platform ios --profile production --id $BuildId.ToString() --wait
    } elseif ($PSCmdlet.ParameterSetName -eq 'ByIpaUrl') {
        & npx.cmd --yes eas-cli@latest submit --platform ios --profile production --url $IpaUrl --wait
    } else {
        & npx.cmd --yes eas-cli@latest build --platform ios --profile production --auto-submit --wait
    }
    $result = $LASTEXITCODE
} finally {
    Pop-Location
}

exit $result
