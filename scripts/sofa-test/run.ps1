<#
  Skrin's stats panel sofa test, run on the TV PC by one double-click
  (notes: STATS-FINAL.md, item 5). For each plan folder beside this file
  (a Dolby Vision profile 7 film, a 3D film and a 24 Hz film, each picked
  from that PC's own library by the app: "pick" in the plan), it starts the
  Skrin in this kit in self-test mode on a fresh copy of the library, muted,
  and the plan opens the stats panel through every tab, Sound objects larger,
  compact and closed, measuring the panel after each step (panelAudit.ts).

  Each measurement writes "selftest shot: <name>" to the app's log; this
  script then photographs the screen - but only while Skrin's own window is
  the one on top, so nothing else on that screen is ever kept. shots.txt
  says which were taken and which were skipped.

  Everything comes back in "Results from the TV PC\<date>" beside the kit:
  report.json (with each measurement and the panel's text), the
  screenshots, shots.txt and app.log / mpv.log. Nothing is installed.
  ASCII only, like selftest.ps1.
#>
$ErrorActionPreference = 'Continue'
$here = $PSScriptRoot
$kit = Split-Path $here
$exe = Join-Path $kit 'Skrin\cumohled.exe'
$out = Join-Path (Join-Path $kit 'Results from the TV PC') (Get-Date -Format 'yyyy-MM-dd_HH-mm')
New-Item -ItemType Directory -Force $out | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Name Win -Namespace SkrinSofa -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint processId);
'@
# Without this, Windows reports a 4K screen at 300 % scaling as 1280x720.
[void][SkrinSofa.Win]::SetProcessDPIAware()

$summary = @()
$summary += "Skrin sofa test, $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$summary += "Screen before: $([System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size)"

function Test-SkrinOnTop([int]$id) {
  $fg = [SkrinSofa.Win]::GetForegroundWindow()
  $owner = [uint32]0
  [void][SkrinSofa.Win]::GetWindowThreadProcessId($fg, [ref]$owner)
  return ($owner -eq $id)
}

function Save-Shot([string]$path) {
  $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  # Half size: a 4K screen comes back at 1920 x 1080, enough to read the panel.
  $small = New-Object System.Drawing.Bitmap $bitmap, ([int]($bounds.Width / 2)), ([int]($bounds.Height / 2))
  $small.Save($path)
  $graphics.Dispose(); $bitmap.Dispose(); $small.Dispose()
  return "$($bounds.Width)x$($bounds.Height)"
}

foreach ($plan in Get-ChildItem $here -Recurse -Filter plan.json | Sort-Object FullName) {
  $dir = $plan.DirectoryName
  $name = Split-Path $dir -Leaf
  Write-Host ""
  Write-Host "=== $name - please do not touch anything (about two minutes) ==="
  $data = Join-Path $dir 'data'
  if (Test-Path $data) { Remove-Item $data -Recurse -Force }
  Remove-Item (Join-Path $dir 'report.json') -ErrorAction SilentlyContinue
  Get-ChildItem $dir -Filter 'shot-*.png' | Remove-Item
  $spec = Get-Content $plan.FullName -Raw | ConvertFrom-Json
  $timeout = if ($spec.usbTimeout) { [int]$spec.usbTimeout } else { 240 }
  $notes = @()

  $env:KINEMA_SELFTEST = $plan.FullName
  $process = Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
  Remove-Item Env:\KINEMA_SELFTEST
  $start = Get-Date
  $log = Join-Path $data 'logs\app.log'
  $read = 0L
  $pending = ''
  while (-not $process.HasExited -and ((Get-Date) - $start).TotalSeconds -lt $timeout) {
    Start-Sleep -Milliseconds 200
    if (-not (Test-Path $log)) { continue }
    try {
      $stream = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite')
      if ($stream.Length -lt $read) { $read = 0L }
      [void]$stream.Seek($read, 'Begin')
      $reader = New-Object IO.StreamReader($stream)
      $text = $reader.ReadToEnd()
      $read = $stream.Position
      $reader.Dispose()
    } catch { continue }
    $text = $pending + $text
    $lines = $text -split "`n"
    $pending = $lines[-1]
    foreach ($line in $lines[0..($lines.Count - 2)]) {
      if ($line -match 'selftest shot: ([A-Za-z0-9_-]+)') {
        $label = $Matches[1]
        $at = [int]((Get-Date) - $start).TotalSeconds
        if (Test-SkrinOnTop $process.Id) {
          $size = Save-Shot (Join-Path $dir "shot-$label.png")
          $notes += "$at s  $label  on-top  taken ($size, saved at half size)"
        } else {
          $notes += "$at s  $label  NOT on top  skipped (nothing kept)"
        }
      }
    }
  }
  if (-not $process.HasExited) {
    Stop-Process -Id $process.Id -Force
    $notes += "The test did not finish within $timeout s; stopped it."
  }
  Start-Sleep -Seconds 3
  $summary += "After ${name}: screen $([System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size)"
  $dest = Join-Path $out $name
  New-Item -ItemType Directory -Force $dest | Out-Null
  $notes | Set-Content (Join-Path $dest 'shots.txt')
  Copy-Item (Join-Path $dir 'report.json') $dest -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $dir 'shot-*.png') $dest -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $data 'logs\*.log') $dest -ErrorAction SilentlyContinue
}

$summary | Set-Content (Join-Path $out 'summary.txt')
Write-Host ""
Write-Host "Done. Everything is in 'Results from the TV PC' in this folder."
Write-Host "You can close this window."
