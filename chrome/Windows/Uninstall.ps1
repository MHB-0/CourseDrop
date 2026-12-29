# Remove only this helper and the matching per-user Chrome registration.
$ErrorActionPreference = 'Stop'
$homeDir = Join-Path $env:LOCALAPPDATA 'CourseDrop\FileActions'
$manifest = Join-Path $homeDir 'org.coursedrop.files.json'
$reg = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\org.coursedrop.files'
if (Test-Path -LiteralPath $reg) {
    $key = Get-Item -LiteralPath $reg
    if ($key.GetValue('') -ne $manifest -or $key.SubKeyCount -ne 0 -or $key.ValueCount -ne 1) {
        throw 'The registered host has changed. No files have been removed.'
    }
    Remove-Item -LiteralPath $reg
}
if (Test-Path -LiteralPath $homeDir) {
    foreach ($file in @('org.coursedrop.files.json','binding.txt','CourseDropFiles.exe')) {
        $target = Join-Path $homeDir $file
        if (Test-Path -LiteralPath $target -PathType Leaf) { Remove-Item -LiteralPath $target }
    }
    if (!(Get-ChildItem -LiteralPath $homeDir -Force)) { Remove-Item -LiteralPath $homeDir }
}
Write-Output 'CourseDrop file actions removed. Your course files have not been changed.'
