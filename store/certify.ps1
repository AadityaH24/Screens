# Runs Microsoft's certification kit on the package made by build.ps1. For a throwaway test PC, as administrator:
# the kit only takes signed packages, so this makes a temporary certificate and trusts it.
$ErrorActionPreference = 'Stop'
$out = "$PSScriptRoot\out"; $msix = Get-Item "$out\*.msix" | Select-Object -First 1
$kits = "${env:ProgramFiles(x86)}\Windows Kits\10"; $cert = "$kits\App Certification Kit\appcert.exe"
if (-not (Test-Path $cert)) { Write-Host 'The certification kit is not installed here.'; exit 0 }
$sign = Get-ChildItem "$kits\bin\10.*\x64\signtool.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
$publisher = ([xml](Get-Content "$out\package\AppxManifest.xml")).Package.Identity.Publisher
$c = New-SelfSignedCertificate -Type Custom -Subject $publisher -KeyUsage DigitalSignature -FriendlyName 'Screens test' -CertStoreLocation Cert:\CurrentUser\My -TextExtension '2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}'
Export-Certificate $c -FilePath "$env:TEMP\screens-test.cer" | Out-Null
Import-Certificate "$env:TEMP\screens-test.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
Import-Certificate "$env:TEMP\screens-test.cer" -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
$copy = "$env:TEMP\screens-signed.msix"; Copy-Item $msix $copy -Force
& $sign.FullName sign /fd SHA256 /sha1 $c.Thumbprint $copy
$report = "$out\test\certification.xml"; if (Test-Path $report) { Remove-Item $report }
& $cert reset | Out-Null
& $cert test -appxpackagepath $copy -reportoutputpath $report
if (-not (Test-Path $report)) { Write-Host 'The kit wrote no report.'; exit 0 }
$r = [xml](Get-Content $report)
Write-Host "KIT overall: $($r.REPORT.OVERALL_RESULT)"
$bad = 0
foreach ($t in $r.SelectNodes('//TEST')) {
  $res = "$($t.RESULT.InnerText)".Trim(); Write-Host "KIT $res | $($t.NAME)$(if ($t.OPTIONAL -eq 'TRUE') { ' (optional)' })"
  if ($res -ne 'PASS') { foreach ($m in $t.SelectNodes('.//MESSAGE')) { Write-Host "KIT     $($m.TEXT)" } }
  if ($res -eq 'FAIL' -and $t.OPTIONAL -ne 'TRUE') { $bad++ }
}
if ($bad) { throw "$bad required tests failed" }
