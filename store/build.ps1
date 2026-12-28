# Makes the Microsoft Store package on a Windows PC with Rust and the Windows SDK:
#   powershell -File store\build.ps1
# The result goes to store\out. The Store signs the package, so it is left unsigned.
$ErrorActionPreference = 'Stop'
$store = $PSScriptRoot; $root = Split-Path $store; $out = "$store\out"; $pkg = "$out\package"
$id = @{}
Get-Content "$store\identity.env" | Where-Object { $_ -match '^([A-Z_]+)="(.*)"$' } | ForEach-Object { $id[$Matches[1]] = $Matches[2] }
$sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1 | ForEach-Object DirectoryName

Push-Location "$root\src-tauri"
cargo build --release
if ($LASTEXITCODE) { throw 'The build failed' }
Pop-Location

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item "$pkg\assets", "$pkg\licenses" -ItemType Directory -Force | Out-Null
Copy-Item "$root\src-tauri\target\release\screens.exe" $pkg
Copy-Item "$root\LICENSE" "$pkg\LICENSE.txt"
Copy-Item "$root\ui\fonts\LICENSE-*.txt" "$pkg\licenses"
Copy-Item "$store\assets\*.png" "$pkg\assets"
$xml = Get-Content "$store\AppxManifest.xml" -Raw
foreach ($k in $id.Keys) { $xml = $xml.Replace("@$k@", [Security.SecurityElement]::Escape($id[$k])) }
[IO.File]::WriteAllText("$pkg\AppxManifest.xml", $xml)

# resources.pri tells Windows which picture to use at each size.
& "$sdk\makepri.exe" createconfig /cf "$out\priconfig.xml" /dq en-US /pv 10.0.0 /o
if ($LASTEXITCODE) { throw 'makepri createconfig failed' }
# One package holds every size, so leave out the part that splits them up.
$c = [xml](Get-Content "$out\priconfig.xml"); $n = $c.SelectSingleNode('//packaging'); if ($n) { [void]$n.ParentNode.RemoveChild($n) }; $c.Save("$out\priconfig.xml")
& "$sdk\makepri.exe" new /pr $pkg /cf "$out\priconfig.xml" /mn "$pkg\AppxManifest.xml" /of "$pkg\resources.pri" /o
if ($LASTEXITCODE) { throw 'makepri new failed' }

$file = "$out\$($id.APP_NAME)-$($id.VERSION)-x64.msix"
& "$sdk\makeappx.exe" pack /d $pkg /p $file /o
if ($LASTEXITCODE) { throw 'makeappx failed' }
Write-Host "Made $file"
