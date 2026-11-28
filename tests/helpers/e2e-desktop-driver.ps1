param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [Parameter(Mandatory = $true)][string]$Action,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Name,
  [string]$Dialog,
  [string]$Value,
  [string]$Prefix,
  [int]$Seconds = 30
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes

$SessionPaletteLabels = @('Buscar sessões', 'Search sessions')
$ConfirmLabels = @('Enviar', 'Submit', 'Confirm', 'Save', 'Salvar', 'OK')
$CancelLabels = @('Cancelar', 'Cancel', 'Dismiss', 'Descartar')
$deadline = (Get-Date).AddSeconds($Seconds)

function Root {
  $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $TargetPid)
  return [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children, $condition)
}

function Wait-For([scriptblock]$Find, [int]$Seconds) {
  $until = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $until) {
    $found = & $Find
    if ($found) { return $found }
    Start-Sleep -Milliseconds 250
  }
  return $null
}

function Find-ByName($Scope, [string]$Wanted, [int]$Seconds) {
  return Wait-For {
    $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $Wanted)
    $Scope.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
  } $Seconds
}

function Find-Dialog($Scope, [string]$Title, [int]$Seconds) {
  return Wait-For {
    $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $Title)
    $windows = $Scope.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
    foreach ($item in $windows) {
      if ($item.Current.ControlType.ProgrammaticName -eq 'ControlType.Window') { return $item }
    }
    return $null
  } $Seconds
}

function Confirm-Dialog($DialogElement, [int]$Seconds) {
  $until = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $until) {
    $buttons = @()
    $all = $DialogElement.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($item in $all) {
      if ($item.Current.ControlType.ProgrammaticName -eq 'ControlType.Button' -and $item.Current.IsEnabled) { $buttons += $item }
    }
    if ($buttons.Count -eq 0) {
      Start-Sleep -Milliseconds 200
      continue
    }
    $confirm = $buttons | Where-Object { $ConfirmLabels -contains $_.Current.Name } | Select-Object -Last 1
    if (-not $confirm) { $confirm = $buttons | Select-Object -Last 1 }
    try {
      $script:confirmNames = ($buttons | ForEach-Object { $_.Current.Name }) -join '|'
      $confirm.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      return $true
    } catch {
      Start-Sleep -Milliseconds 200
    }
    Start-Sleep -Milliseconds 200
  }
  return $false
}

function Set-DialogText($DialogElement, [string]$Text) {
  $all = $DialogElement.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($item in $all) {
    if ($item.Current.ControlType.ProgrammaticName -ne 'ControlType.Edit') { continue }
    $item.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Text)
    return $true
  }
  return $false
}

$result = @{ action = $Action; ok = $false; found = $false; detail = ''; name = ''; controlType = ''; id = '' }
try {
  $window = Wait-For { Root } 60
  if (-not $window) { throw 'the process has no top level window' }
  switch ($Action) {
    'find' {
      $element = Find-ByName $window $Name $Seconds
      $result.found = [bool]$element
      if ($element) {
        $result.ok = $true
        $result.name = $element.Current.Name
        $result.controlType = $element.Current.ControlType.ProgrammaticName
        $result.id = $element.Current.AutomationId
      }
    }
    'prefix' {
      $found = Wait-For {
        $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($item in $all) {
          $name = $item.Current.Name
          if (-not $name) { continue }
          if ($name.StartsWith($Prefix)) { return $item }
        }
        return $null
      } $Seconds
      $result.found = [bool]$found
      if ($found) {
        $result.ok = $true
        $result.name = $found.Current.Name
        $result.controlType = $found.Current.ControlType.ProgrammaticName
      }
    }
    'confirm' {
      $dialogElement = Find-Dialog $window $Dialog $Seconds
      if (-not $dialogElement) { throw "the dialog '$Dialog' never appeared" }
      $result.ok = Confirm-Dialog $dialogElement $Seconds
      $result.detail = $script:confirmNames
    }
    'set' {
      $dialogElement = Find-Dialog $window $Dialog $Seconds
      if (-not $dialogElement) { throw "the dialog '$Dialog' never appeared" }
      $result.ok = Set-DialogText $dialogElement $Value
      $result.detail = $Value
    }
    'palette' {
      $button = Wait-For {
        $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($item in $all) {
          if ($item.Current.ControlType.ProgrammaticName -ne 'ControlType.Button') { continue }
          if ($SessionPaletteLabels -contains $item.Current.Name) { return $item }
        }
        return $null
      } $Seconds
      if (-not $button) { throw 'the session palette button was not found' }
      $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $item = Wait-For {
        $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($each in $all) {
          if ($each.Current.ControlType.ProgrammaticName -eq 'ControlType.ListItem') { return $each }
        }
        return $null
      } $Seconds
      if (-not $item) { throw 'the session never appeared in the session palette' }
      $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $result.ok = $true
      $result.name = $item.Current.Name
    }
    'dump' {
      $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
      $names = @()
      foreach ($item in $all) {
        if (-not $item.Current.Name) { continue }
        $names += ($item.Current.ControlType.ProgrammaticName + ':' + $item.Current.Name)
        if ($names.Count -ge 80) { break }
      }
      $result.ok = $true
      $result.found = $true
      $result.detail = ($names -join ' ;; ')
    }
    'cancel' {
      $cancel = Wait-For {
        $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($item in $all) {
          if ($item.Current.ControlType.ProgrammaticName -ne 'ControlType.Button') { continue }
          if (-not $item.Current.IsEnabled) { continue }
          if ($CancelLabels -contains $item.Current.Name) { return $item }
        }
        return $null
      } $Seconds
      if (-not $cancel) { throw 'no cancel button appeared' }
      $cancel.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $result.ok = $true
      $result.name = $cancel.Current.Name
    }
    default { throw "unknown action '$Action'" }
  }
} catch {
  $result.detail = $_.Exception.Message
}
if (-not (Test-Path (Split-Path -Parent $Out))) { $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Out) }
Set-Content -Path $Out -Value ($result | ConvertTo-Json -Compress) -Encoding utf8
