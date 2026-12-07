# Settings shared by this kit's scripts. Dot-source after lib.ps1.
# EXAMPLE values: check the port, script name and labels against the real app.
$AppPort = Get-Port 5173
$AppUrl  = "http://localhost:$AppPort"
$ApiUrl  = Get-ApiUrl 5080

# Environment for the dev server: the local API and the app's test sign-in.
# EXAMPLE variable names: match them to what the app reads.
function Set-AppEnvironment {
  $env:VITE_API_URL   = $ApiUrl
  $env:VITE_AUTH_MODE = 'password'
  $env:BROWSER        = 'none'     # stop the dev server opening a window
}

# npm on Windows is a .cmd file, so it runs through cmd.
function Invoke-Npm([string[]]$Arguments) {
  Invoke-NativeOrFail 'cmd' (@('/c', 'npm') + $Arguments) | Out-Null
}
