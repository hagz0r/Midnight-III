#requires -Version 7.0
param(
    [switch] $Refresh,
    [switch] $SkipZip
)

$ErrorActionPreference = 'Stop'
$electron = '45.8.1'
$root = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json
$name = $manifest.productName
$dist = Join-Path $root 'dist'
$output = Join-Path $dist $name
$archive = Join-Path $dist "$name Windows x64.zip"
$stage = Join-Path $dist ('.build-' + [guid]::NewGuid().ToString('N'))

function Assert-BuildPath([string] $Path) {
    $current = [IO.Path]::GetFullPath($Path)
    if (!$current.StartsWith("$dist\", [StringComparison]::OrdinalIgnoreCase)) {
        throw "Expected a path inside $dist"
    }
    while ($current -ne $root) {
        if (Test-Path -LiteralPath $current) {
            $item = Get-Item -LiteralPath $current -Force
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked path: $current" }
        }
        $current = Split-Path -Parent $current
    }
}

function Get-VerifiedFile([string] $Url, [string] $Sha256) {
    $downloads = Join-Path $dist '.downloads'
    Assert-BuildPath $downloads
    New-Item -Path $downloads -ItemType Directory -Force | Out-Null
    $file = Join-Path $downloads (Split-Path -Leaf $Url)
    Assert-BuildPath $file
    if (!(Test-Path -LiteralPath $file) -or (Get-FileHash -LiteralPath $file).Hash -ne $Sha256) {
        & curl.exe -fsSL --retry 3 --max-time 600 --output $file $Url
        if ($LASTEXITCODE) { throw "Download failed: $Url" }
    }
    if ((Get-FileHash -LiteralPath $file).Hash -ne $Sha256) { throw "SHA-256 mismatch: $file" }
    return $file
}

function Install-Runtime([string] $Folder) {
    $runtime = Get-VerifiedFile "https://github.com/electron/electron/releases/download/v$electron/electron-v$electron-win32-x64.zip" '79952d052efe63056a11e868b1261585222a2bad42591d92ee90e7c0e10d1178'
    $editor = Get-VerifiedFile 'https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe' '3e7801db1a5edbec91b49a24a094aad776cb4515488ea5a4ca2289c400eade2a'
    $fuses = Get-VerifiedFile 'https://registry.npmjs.org/@electron/fuses/-/fuses-2.1.3.tgz' '0ae60bdcbb9ef0a123508134e55c624bb477774a7528fb00fae31e52e541e9c7'
    [IO.Compression.ZipFile]::ExtractToDirectory($runtime, $Folder)
    Remove-Item -LiteralPath (Join-Path $Folder 'resources/default_app.asar')
    Rename-Item -LiteralPath (Join-Path $Folder 'electron.exe') -NewName "$name.exe"
    $options = @(
        '--set-icon', (Join-Path $PSScriptRoot 'midnight.ico'),
        '--set-file-version', $manifest.version,
        '--set-product-version', $manifest.version,
        '--set-version-string', 'CompanyName', $name,
        '--set-version-string', 'ProductName', $name,
        '--set-version-string', 'FileDescription', $name,
        '--set-version-string', 'InternalName', $name,
        '--set-version-string', 'OriginalFilename', "$name.exe"
    )
    & $editor (Join-Path $Folder "$name.exe") @options
    if ($LASTEXITCODE) { throw 'Failed to stamp Windows resources' }
    # Keep launch behaviour independent of Node/Electron settings inherited from a development shell.
    & tar.exe -xzf $fuses -C $stage
    if ($LASTEXITCODE) { throw 'Failed to extract electron-fuses' }
    & node.exe (Join-Path $stage 'package/dist/bin.js') write --app (Join-Path $Folder "$name.exe") RunAsNode=off EnableNodeOptionsEnvironmentVariable=off EnableNodeCliInspectArguments=off
    if ($LASTEXITCODE) { throw 'Failed to configure Electron fuses' }
}

function Copy-Game([string] $Folder) {
    $assets = Join-Path $Folder 'assets'
    New-Item -Path $assets -ItemType Directory -Force | Out-Null
    foreach ($file in 'main.cjs', 'package.json', 'midnight.ico') {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $Folder
    }
    foreach ($file in 'PLAY3.html', 'src', 'styles') {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $Folder -Recurse
    }
    foreach ($file in 'assets/fonts', 'assets/textures') {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $assets -Recurse
    }
    $music = New-Item -Path (Join-Path $assets 'music') -ItemType Directory
    foreach ($index in 0..20) {
        Copy-Item -LiteralPath (Join-Path $root "assets/music/track-$index.m4a") -Destination $music.FullName
    }
    $html = Get-Content -LiteralPath (Join-Path $Folder 'PLAY3.html') -Raw
    foreach ($match in [regex]::Matches($html, '(?:src|href)="([^"]+)"')) {
        $file = $match.Groups[1].Value
        if (!(Test-Path -LiteralPath (Join-Path $Folder $file) -PathType Leaf)) { throw "Missing asset: $file" }
    }
}

function Publish-Folder([string] $Source, [string] $Target) {
    $backup = Join-Path $stage 'previous'
    Assert-BuildPath $Source
    Assert-BuildPath $Target
    Assert-BuildPath $backup
    if (Test-Path -LiteralPath $Target) { [IO.Directory]::Move($Target, $backup) }
    try {
        [IO.Directory]::Move($Source, $Target)
    } catch {
        if (Test-Path -LiteralPath $backup) {
            $script:keepBackup = $true
            [IO.Directory]::Move($backup, $Target)
            $script:keepBackup = $false
        }
        throw
    }
}

Assert-BuildPath $stage
Assert-BuildPath $output
Assert-BuildPath $archive
$app = Join-Path $output 'resources/app'
if (Test-Path -LiteralPath $output) {
    $installed = Get-Content -LiteralPath (Join-Path $app 'package.json') -Raw | ConvertFrom-Json
    if ($installed.name -ne $manifest.name) { throw "Unexpected directory: $output" }
}
$keepBackup = $false
New-Item -Path $stage -ItemType Directory -Force | Out-Null
try {
    if ($Refresh) {
        $version = Get-Content -LiteralPath (Join-Path $output 'version') -Raw
        if ($version.Trim() -ne $electron -or $installed.version -ne $manifest.version) {
            throw 'Runtime or product version changed. Build again without -Refresh.'
        }
        $game = Join-Path $stage 'app'
        Copy-Game $game
        Publish-Folder $game $app
    } else {
        $build = Join-Path $stage $name
        Install-Runtime $build
        Copy-Game (Join-Path $build 'resources/app')
        Publish-Folder $build $output
    }
    Copy-Item -LiteralPath (Join-Path $root 'README.txt') -Destination $output
    Write-Output (Join-Path $output "$name.exe")
    if (!$SkipZip) {
        $zip = Join-Path $stage 'portable.zip'
        [IO.Compression.ZipFile]::CreateFromDirectory($output, $zip, 'Optimal', $true)
        [IO.File]::Move($zip, $archive, $true)
        Write-Output $archive
    }
} finally {
    if (!$keepBackup) {
        Assert-BuildPath $stage
        Remove-Item -LiteralPath $stage -Force -Recurse
    }
}
