# Brings one tab of the user's own Chrome to the front, the one whose title holds the given words. Alo wrote
# those words into the title himself (page.js, flag). Reads nothing but tab titles, and changes nothing else.
param([Parameter(Mandatory = $true)][string]$Mark)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Tnet -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
$El = [System.Windows.Automation.AutomationElement]; $Scope = [System.Windows.Automation.TreeScope]
$isTab = New-Object System.Windows.Automation.PropertyCondition($El::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)
$isChrome = New-Object System.Windows.Automation.PropertyCondition($El::ClassNameProperty, 'Chrome_WidgetWin_1')
foreach ($w in $El::RootElement.FindAll($Scope::Children, $isChrome)) {
  $p = Get-Process -Id $w.Current.ProcessId -ErrorAction SilentlyContinue
  if (-not $p -or $p.ProcessName -ne 'chrome') { continue }
  $h = [IntPtr]$w.Current.NativeWindowHandle
  # A window that is minimized shows no tabs until it is back.
  $was = [Tnet.Win]::IsIconic($h)
  foreach ($x in $w.FindAll($Scope::Descendants, $isTab)) {
    if (-not $x.Current.Name.Contains($Mark)) { continue }
    $s = $null
    if ($x.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$s)) { $s.Select() }
    if ($was) { [void][Tnet.Win]::ShowWindow($h, 9) }
    [void][Tnet.Win]::SetForegroundWindow($h)
    'found'; exit 0
  }
}
'none'
