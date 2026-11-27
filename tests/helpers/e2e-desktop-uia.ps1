param(
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][int]$Port,
  [Parameter(Mandatory = $true)][string]$Password,
  [Parameter(Mandatory = $true)][string]$Project,
  [Parameter(Mandatory = $true)][string]$Vault
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class PrivateDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct STARTUPINFO {
    public int cb;
    public string lpReserved;
    public string lpDesktop;
    public string lpTitle;
    public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    public short wShowWindow, cbReserved2;
    public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct PROCESS_INFORMATION {
    public IntPtr hProcess, hThread;
    public int dwProcessId, dwThreadId;
  }

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr devmode, int flags, uint access, IntPtr sa);
  [DllImport("user32.dll", SetLastError = true)] public static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("user32.dll", SetLastError = true)] public static extern bool EnumDesktopWindows(IntPtr desktop, EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll", SetLastError = true)] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll", SetLastError = true)] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CreateProcess(string application, string command, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr handle);

  public static IntPtr Create(string name) {
    return CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, 0x000F01FF, IntPtr.Zero);
  }

  public static IntPtr Start(string application, string command, string desktopName, string cwd) {
    var si = new STARTUPINFO();
    si.cb = Marshal.SizeOf(si);
    si.lpDesktop = "WinSta0\\" + desktopName;
    var pi = new PROCESS_INFORMATION();
    var ok = CreateProcess(application, command, IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, cwd, ref si, out pi);
    if (!ok) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return new IntPtr(pi.dwProcessId);
  }

  static bool InSet(uint owner, IntPtr pids) {
    var list = (int[])System.Runtime.InteropServices.GCHandle.FromIntPtr(pids).Target;
    return Array.IndexOf(list, (int)owner) >= 0;
  }

  public static List<IntPtr> DesktopWindows(IntPtr desktop, int[] pids) {
    var found = new List<IntPtr>();
    var handle = GCHandle.Alloc(pids);
    try {
      EnumDesktopWindows(desktop, delegate(IntPtr h, IntPtr l) {
        uint owner;
        GetWindowThreadProcessId(h, out owner);
        if (InSet(owner, l)) found.Add(h);
        return true;
      }, GCHandle.ToIntPtr(handle));
    } finally { handle.Free(); }
    return found;
  }

  public static List<IntPtr> DefaultWindows(int[] pids) {
    var found = new List<IntPtr>();
    var handle = GCHandle.Alloc(pids);
    try {
      EnumWindows(delegate(IntPtr h, IntPtr l) {
        uint owner;
        GetWindowThreadProcessId(h, out owner);
        if (InSet(owner, l)) found.Add(h);
        return true;
      }, GCHandle.ToIntPtr(handle));
    } finally { handle.Free(); }
    return found;
  }
}
'@

function Process-Tree([int]$Top) {
  $all = @($Top)
  $pending = @($Top)
  while ($pending.Count -gt 0) {
    $current = $pending[0]
    $pending = @($pending | Select-Object -Skip 1)
    $kids = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$current" | Select-Object -ExpandProperty ProcessId)
    foreach ($kid in $kids) {
      if ($all -notcontains $kid) { $all += $kid; $pending += $kid }
    }
  }
  return $all
}

$SessionPaletteLabels = @('Buscar sessões', 'Search sessions')
$NameTitle = 'Project name (empty keeps the suggested one)'
$VaultTitle = 'Project vault folder (absolute path; created if missing)'
$RegistryTitle = 'Project registered:'
$ObserverStarted = 'Memory observer started:'
$ObservingStatus = 'memory: observing'
$CompleteTypeTitle = 'Complete this blank note: which type is it?'

$env:OPENCODE_DESKTOP_TEST_ROOT = Join-Path $Root 'desktop-root'
$env:OPENCODE_DB = Join-Path $Root 'desktop-root\test.db'
$env:OPENCODE_CONFIG_DIR = Join-Path $Root 'config'
$env:APPDATA = Join-Path $Root 'home\AppData\Roaming'
$env:LOCALAPPDATA = Join-Path $Root 'home\AppData\Local'
$env:HOME = Join-Path $Root 'home'
$env:USERPROFILE = Join-Path $Root 'home'
$env:OPENCODE_DISABLE_CLAUDE_CODE = '1'

$Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("opencode:$Password"))
$Headers = @{ Authorization = $Authorization }
$BaseUrl = "http://127.0.0.1:$Port"

function Send-Result([hashtable]$Result) {
  [Console]::Out.WriteLine('RESULT ' + ($Result | ConvertTo-Json -Compress -Depth 5))
}

function Invoke-Driver([string]$Action, [string]$Seconds, [string]$Name, [string]$Dialog, [string]$Value, [string]$Prefix) {
  $out = Join-Path $DriverFolder ([guid]::NewGuid().ToString('N') + '.json')
  $arguments = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $DriverScript + '" -TargetPid ' + $AppPid + ' -Action ' + $Action + ' -Out "' + $out + '" -Seconds ' + $Seconds
  if ($Name) { $arguments += ' -Name "' + $Name + '"' }
  if ($Dialog) { $arguments += ' -Dialog "' + $Dialog + '"' }
  if ($Value) { $arguments += ' -Value "' + $Value + '"' }
  if ($Prefix) { $arguments += ' -Prefix "' + $Prefix + '"' }
  $driverPid = [PrivateDesktop]::Start($PwshPath, ('"' + $PwshPath + '" ' + $arguments), $DesktopName, $DriverFolder)
  $driver = Get-Process -Id $driverPid.ToInt32() -ErrorAction SilentlyContinue
  if ($driver) { $null = $driver.WaitForExit(([int]$Seconds + 60) * 1000) }
  if (-not (Test-Path $out)) { throw "The driver action '$Action' wrote no result" }
  return Get-Content $out -Raw | ConvertFrom-Json
}

function Stop-Tree([int]$Top, [string]$RegistryPath) {
  $descendants = @()
  $pending = @($Top)
  while ($pending.Count -gt 0) {
    $current = $pending[0]
    $pending = @($pending | Select-Object -Skip 1)
    $kids = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$current" | Select-Object -ExpandProperty ProcessId)
    foreach ($kid in $kids) {
      if ($descendants -notcontains $kid) { $descendants += $kid; $pending += $kid }
    }
  }
  if (Test-Path $RegistryPath) {
    $info = Get-Content $RegistryPath -Raw | ConvertFrom-Json
    if ($descendants -notcontains $info.pid) { $descendants += $info.pid }
  }
  Stop-Process -Id $Top -Force -ErrorAction SilentlyContinue
  foreach ($id in $descendants) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  return $descendants
}

$ObservationPrompt = 'Background on the orders page for this project, so that you know it. The orders page lives in src/orders/OrdersPage.tsx and lists every order of the shop with its customer, its total and its status. Today it has a button that exports the visible rows to a CSV file, and the export is written in src/orders/export.ts by a function called exportOrdersCsv. The shop owner, Marta, asked for a second button next to it that exports all the orders instead of only the visible ones. Marta also decided that CSV files must use a semicolon as the separator, because her spreadsheet program is set to the Brazilian locale, and that the new button must read Exportar tudo in the interface even though the rest of it is in English. The tests for the export live in tests/orders/export.test.ts and there are 214 tests in the whole project, all passing today. Davy wants the export function to stream the rows instead of building the whole file in memory, since the shop has 80000 orders. Do not call any tool; reply with only OK.'

$ReviewPrompt = 'Second piece of background for the same project. The release of this change is planned for next Thursday and the deploy has to go through release.sh, because the pipeline refuses anything else. Davy will review the pull request on Wednesday morning. The orders page must keep working when the shop has no orders at all, showing an empty table with the column headings, and the export must write the same semicolon separated file in that case. A previous attempt at this feature was reverted because it exported the visible rows twice when the user clicked the button quickly, so the new button must ignore a second click while the export is running, and the export must show a spinner with the text Exportando in Portuguese while it runs. The customer list of the page must keep the same pagination it has today, and the orders of a cancelled order must stay visible with their status crossed out. Do not call any tool; reply with only OK.'

$RegistryPath = Join-Path $Root 'home\.local\state\opencode\service.json'
$DatabasePath = Join-Path $Root 'desktop-root\test.db'
$DriverScript = Join-Path $PSScriptRoot 'e2e-desktop-driver.ps1'
$DriverFolder = Join-Path $Root 'driver'
if (-not (Test-Path $DriverFolder)) { $null = New-Item -ItemType Directory -Force -Path $DriverFolder }
$PwshPath = (Get-Command pwsh).Source
$DesktopName = 'opencode-e2e-' + [guid]::NewGuid().ToString('N').Substring(0, 10)
$Desktop = [PrivateDesktop]::Create($DesktopName)
if ($Desktop -eq [IntPtr]::Zero) { throw "CreateDesktop failed: $([ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error()).Message)" }
$AppPid = 0
$job = $null
$doctor = $null
try {
  $command = '"' + $Exe + '" --force-renderer-accessibility --disable-features=CalculateNativeWinOcclusion'
  $started = [PrivateDesktop]::Start($Exe, $command, $DesktopName, $Root)
  $AppPid = $started.ToInt32()
  Send-Result @{ step = 'desktop'; name = $DesktopName; pid = $AppPid }

  $private = @()
  $until = (Get-Date).AddSeconds(120)
  while ($private.Count -eq 0 -and (Get-Date) -lt $until) {
    Start-Sleep -Milliseconds 300
    $private = [PrivateDesktop]::DesktopWindows($Desktop, [int[]](Process-Tree $AppPid))
  }
  if ($private.Count -eq 0) { throw 'The desktop app opened no window on the private desktop' }
  $onDefault = [PrivateDesktop]::DefaultWindows([int[]](Process-Tree $AppPid))
  if ($onDefault.Count -ne 0) { throw "The desktop app put $($onDefault.Count) window(s) on the default desktop" }
  Send-Result @{ step = 'hidden'; windows = $private.Count; defaultWindows = 0 }

  $document = Invoke-Driver 'find' '120' 'OpenCode'
  if (-not $document.found) { throw 'The desktop window never exposed its document' }
  Send-Result @{ step = 'document'; name = $document.name }

  $until = (Get-Date).AddSeconds(90)
  while (-not (Test-Path $RegistryPath) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 250 }
  if (-not (Test-Path $RegistryPath)) { throw "The app registered no service at $RegistryPath" }
  $registration = Get-Content $RegistryPath -Raw | ConvertFrom-Json
  if ($registration.url -ne $BaseUrl) { throw "The desktop app uses $($registration.url), not the isolated $BaseUrl" }
  if ($registration.password -ne $Password) { throw 'The desktop app uses a service password that is not the isolated one' }
  $sessions = Invoke-RestMethod -Uri "$BaseUrl/api/session?limit=10" -Headers $Headers -TimeoutSec 10
  if (@($sessions.data).Count -ne 0) { throw "The isolated service already lists $(@($sessions.data).Count) sessions" }
  if (-not (Test-Path $DatabasePath)) { throw "The isolated service did not use $DatabasePath" }
  Send-Result @{ step = 'isolation'; url = $registration.url; sessions = 0; database = $DatabasePath }

  $created = Invoke-RestMethod -Uri "$BaseUrl/api/session" -Headers $Headers -Method Post -ContentType 'application/json' -Body (@{ location = @{ directory = $Project } } | ConvertTo-Json) -TimeoutSec 30
  $sessionID = $created.data.id
  Send-Result @{ step = 'session'; sessionID = $sessionID }

  $palette = Invoke-Driver 'palette' '90'
  if (-not $palette.ok) { throw "The session palette failed: $($palette.detail)" }
  Send-Result @{ step = 'opened'; item = $palette.name }

  $job = Start-Job -ScriptBlock {
    param($uri, $auth)
    try {
      $null = Invoke-RestMethod -Uri $uri -Headers @{ Authorization = $auth } -Method Post -ContentType 'application/json' -Body (@{ name = 'memory-init'; text = '' } | ConvertTo-Json) -TimeoutSec 300
      'ok'
    } catch { "failed: $($_.Exception.Message)" }
  } -ArgumentList "$BaseUrl/api/session/$sessionID/command", $Authorization

  $nameDialog = Invoke-Driver 'find' '120' $NameTitle
  if (-not $nameDialog.found) { throw "The desktop part showed no dialog: $($nameDialog.detail)" }
  Send-Result @{ step = 'dialog'; title = $nameDialog.name }
  $projectName = Split-Path -Leaf $Project
  $typedName = Invoke-Driver 'set' '60' '' $NameTitle $projectName
  if (-not $typedName.ok) { throw "The name dialog could not be filled: $($typedName.detail)" }
  $confirmedName = Invoke-Driver 'confirm' '60' '' $NameTitle
  if (-not $confirmedName.ok) { throw "The name dialog could not be confirmed: $($confirmedName.detail)" }
  Send-Result @{ step = 'name'; value = $projectName; buttons = $confirmedName.detail }

  $vaultDialog = Invoke-Driver 'find' '120' $VaultTitle
  if (-not $vaultDialog.found) { throw "The desktop part showed no vault dialog: $($vaultDialog.detail)" }
  $typed = Invoke-Driver 'set' '60' '' $VaultTitle $Vault
  if (-not $typed.ok) { throw "The vault dialog could not be filled: $($typed.detail)" }
  Send-Result @{ step = 'typed'; title = $vaultDialog.name; value = $Vault }
  $confirmedVault = Invoke-Driver 'confirm' '60' '' $VaultTitle
  if (-not $confirmedVault.ok) { throw "The vault dialog could not be confirmed: $($confirmedVault.detail)" }

  $dump = Invoke-Driver 'dump' '60'
  Send-Result @{ step = 'after-vault'; detail = $dump.detail }

  $toast = Invoke-Driver 'prefix' '120' '' '' '' $RegistryTitle
  if (-not $toast.found) { throw "The desktop part showed no registration toast: $($toast.detail)" }
  Send-Result @{ step = 'toast'; name = $toast.name }

  $answer = Receive-Job -Job $job -Wait -AutoRemoveJob
  Send-Result @{ step = 'command'; answer = ($answer -join ' ') }
  $job = $null

  $doctor = Start-Job -ScriptBlock {
    param($uri, $auth)
    try {
      $null = Invoke-RestMethod -Uri $uri -Headers @{ Authorization = $auth } -Method Post -ContentType 'application/json' -Body (@{ name = 'memory-doctor'; text = '' } | ConvertTo-Json) -TimeoutSec 300
      'ok'
    } catch { "failed: $($_.Exception.Message)" }
  } -ArgumentList "$BaseUrl/api/session/$sessionID/command", $Authorization

  $warning = Invoke-Driver 'prefix' '240' '' '' '' 'Warning: '
  Send-Result @{ step = 'warning'; found = $warning.found; name = $warning.name; detail = $warning.detail }
  $doctorAnswer = Receive-Job -Job $doctor -Wait -AutoRemoveJob
  $doctor = $null
  Send-Result @{ step = 'doctor'; answer = ($doctorAnswer -join ' ') }

  $null = Invoke-RestMethod -Uri "$BaseUrl/api/session/$sessionID/prompt" -Headers $Headers -Method Post -ContentType 'application/json' -Body (@{ text = $ObservationPrompt } | ConvertTo-Json) -TimeoutSec 300
  Send-Result @{ step = 'turn' }

  $status = Invoke-Driver 'prefix' '180' '' '' '' $ObservingStatus
  if (-not $status.found) {
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/session/$sessionID/prompt" -Headers $Headers -Method Post -ContentType 'application/json' -Body (@{ text = $ReviewPrompt } | ConvertTo-Json) -TimeoutSec 300
    Send-Result @{ step = 'turn2' }
    $status = Invoke-Driver 'prefix' '180' '' '' '' $ObservingStatus
  }
  Send-Result @{ step = 'status'; found = $status.found; name = $status.name; detail = $status.detail }
  $observer = Invoke-Driver 'prefix' '120' '' '' '' $ObserverStarted
  Send-Result @{ step = 'observer'; found = $observer.found; name = $observer.name; detail = $observer.detail }
  Send-Result @{ step = 'done' }
} catch {
  Send-Result @{ step = 'failure'; error = $_.Exception.Message }
  exit 1
} finally {
  if ($job) { Stop-Job -Job $job -ErrorAction SilentlyContinue; Remove-Job -Job $job -Force -ErrorAction SilentlyContinue }
  if ($doctor) { Stop-Job -Job $doctor -ErrorAction SilentlyContinue; Remove-Job -Job $doctor -Force -ErrorAction SilentlyContinue }
  if ($AppPid -ne 0) { $null = Stop-Tree $AppPid $RegistryPath }
  $null = [PrivateDesktop]::CloseDesktop($Desktop)
  Send-Result @{ step = 'closed'; desktop = $DesktopName }
}
