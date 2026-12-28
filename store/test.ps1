# Installs the package made by build.ps1, runs it and looks at the result. For a throwaway test PC:
# it turns on developer mode, changes the desktop and removes the package again.
$ErrorActionPreference = 'Stop'
$out = "$PSScriptRoot\out"; $shots = "$out\test"; New-Item $shots -ItemType Directory -Force | Out-Null
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class U {
  [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
}
'@
function Shot($n) {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  try { [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save("$shots\$n.png") } catch { Write-Host "No screenshot: $_" }
}
function Bar { $h = [U]::FindWindow('Shell_TrayWnd', $null); if ($h -eq 0) { 'none' } else { [U]::IsWindowVisible($h) } }
$fail = @(); function Check($n, $ok) { Write-Host "$(if ($ok) { 'ok  ' } else { 'FAIL' }) $n"; if (-not $ok) { $script:fail += $n } }

Write-Host "Windows $([Environment]::OSVersion.Version), Explorer: $([bool](Get-Process explorer -ErrorAction SilentlyContinue)), taskbar visible: $(Bar)"
reg add 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' /t REG_DWORD /f /v AllowDevelopmentWithoutDevLicense /d 1 | Out-Null
Add-AppxPackage -Register "$out\package\AppxManifest.xml"
$p = Get-AppxPackage | Where-Object { $_.InstallLocation -eq "$out\package" }
Check 'package installs' ($null -ne $p)
$data = "$env:LOCALAPPDATA\Packages\$($p.PackageFamilyName)\LocalState"

$j = "$shots\selftest.json"
Invoke-CommandInDesktopPackage -PackageFamilyName $p.PackageFamilyName -AppId Screens -Command "$out\package\screens.exe" -Args "--selftest `"$j`""
for ($i = 0; $i -lt 40 -and -not (Test-Path $j)) { Start-Sleep 1; $i++ }
Start-Sleep 1; Get-Content $j
$r = Get-Content $j -Raw | ConvertFrom-Json
Check 'knows it is a package' $r.packaged
Check 'uses the package folder' ($r.package_folder -eq $data)
Check 'start with Windows turns on and off' (($r.starts_with_windows -join ',') -eq 'True,True,False')
Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process

# The settings of a downloaded version, which the package should take over.
$old = "$env:APPDATA\app.screens.desktop"; New-Item $old -ItemType Directory -Force | Out-Null
[IO.File]::WriteAllText("$old\config.json", '{"name":"Night City","layout":"dock","skin":"cyber","shelf":"covers","place":"bottom","pets":["volt","byte"],"live":true,"hideTaskbar":true,"saved":[]}')
$was = Bar
Start-Process "shell:AppsFolder\$($p.PackageFamilyName)!Screens"
Start-Sleep 25; Shot 'running'
$run = @(Get-Process screens -ErrorAction SilentlyContinue); Check "keeps running ($($run.Count) processes)" ($run.Count -ge 1)
Check 'settings came along' ((Test-Path "$data\config.json") -and (Get-Content "$data\config.json" -Raw) -match 'cyber')
Get-ChildItem $data | Select-Object Name, Length | Format-Table | Out-String | Write-Host
if ($was -eq $true) { Check 'hides the taskbar' ((Bar) -eq $false) }

# A newer version arrives while the app runs, as from the Store.
function State($n) { Write-Host "$n bar=$(Bar) procs=$((Get-CimInstance Win32_Process -Filter "name like 'screens%'" | ForEach-Object { "$($_.ProcessId):$($_.CommandLine)" }) -join ' | ')" }
State 'before'
$next = "$out\next"; Copy-Item "$out\package" $next -Recurse
$x = [xml](Get-Content "$next\AppxManifest.xml"); $x.Package.Identity.Version = '9.0.0.0'; $x.Save("$next\AppxManifest.xml")
Add-AppxPackage -Register "$next\AppxManifest.xml" -ForceApplicationShutdown; Start-Sleep 4; State 'updated'
Get-Content "$env:PUBLIC\leave.log" -ErrorAction SilentlyContinue
if ($was -eq $true) { Check 'taskbar is back after an update' ((Bar) -eq $true) }
$p = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq $p.PackageFamilyName }; Check "is now $($p.Version)" ($p.Version -eq '9.0.0.0')

# Removed while it runs.
Get-Process screens* -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process "shell:AppsFolder\$($p.PackageFamilyName)!Screens"; Start-Sleep 15; State 'again'
if ($was -eq $true) { Check 'hides the taskbar again' ((Bar) -eq $false) }
Remove-AppxPackage $p.PackageFullName; Start-Sleep 6; State 'removed'; Shot 'removed'
Get-Content "$env:PUBLIC\leave.log" -ErrorAction SilentlyContinue
Check 'closes when removed' (-not (Get-Process screens* -ErrorAction SilentlyContinue))
if ($was -eq $true) { Check 'taskbar is back after removal' ((Bar) -eq $true) }
Check 'leaves no data behind' (-not (Test-Path $data))
if ($fail) { throw "Failed: $($fail -join '; ')" }
