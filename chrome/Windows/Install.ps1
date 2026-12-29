# Installs the file opener for the current Windows user and one Chrome extension.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId,
    [Parameter(Mandatory=$true)][string]$SyncFolder
)
$ErrorActionPreference = 'Stop'
$root = Get-Item -LiteralPath $SyncFolder
if (!$root.PSIsContainer -or $root.FullName -notmatch '^[A-Za-z]:\\.' -or !$root.Parent) {
    throw 'Choose your dedicated local CourseDrop sync folder.'
}
foreach ($item in @($root, $root.Parent)) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Select a local folder without junctions or links.' }
}
$homeDir = Join-Path $env:LOCALAPPDATA 'CourseDrop\FileActions'
$exe = Join-Path $homeDir 'CourseDropFiles.exe'
$manifest = Join-Path $homeDir 'org.coursedrop.files.json'
$reg = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\org.coursedrop.files'
if ((Test-Path -LiteralPath $reg) -and (Get-Item -LiteralPath $reg).GetValue('') -ne $manifest) {
    throw 'Another file opener is registered under this name.'
}
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler)) { $compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (!(Test-Path -LiteralPath $compiler)) { throw 'The Windows .NET Framework compiler was not found.' }
$null = New-Item -ItemType Directory -Path $homeDir -Force
& $compiler /nologo /target:winexe /optimize+ /reference:System.Runtime.Serialization.dll "/out:$exe" (Join-Path $PSScriptRoot 'FileActions.cs')
if ($LASTEXITCODE -ne 0) { throw 'Could not build the Windows file helper.' }
$utf8 = [System.Text.UTF8Encoding]::new($false)
[IO.File]::WriteAllLines((Join-Path $homeDir 'binding.txt'),[string[]]@($ExtensionId,$root.FullName),$utf8)
$settings = [ordered]@{
    name = 'org.coursedrop.files'
    description = 'CourseDrop local file actions'
    path = $exe
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
[IO.File]::WriteAllText($manifest,($settings | ConvertTo-Json),$utf8)
if (!(Test-Path -LiteralPath $reg)) { $null = New-Item -Path $reg -Force }
Set-Item -LiteralPath $reg -Value $manifest
if ((Get-Item -LiteralPath $reg).GetValue('') -ne $manifest) { throw 'Could not register the Windows file helper.' }
Write-Output 'CourseDrop file actions are registered for this user.'
