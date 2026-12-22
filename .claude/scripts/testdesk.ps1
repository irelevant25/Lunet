# Starts a TEST copy of the Lunet desk program: never the owner's desk (5080, or 4200 with ng serve), which
# drives real lights and holds their unsaved project. The copy is the Debug build of backend/DmxBox.Server on
# port 5081, with folders of its own (projects, autosave, LAN password, and so every file the desk keeps beside
# them: sound.json, show-state.json, recent projects), no dmxbox, outputs, OSC and timecode on loopback only, no
# sound out, and the page from a build in the scratch folder. Its process id goes to <scratch>\desk\server.pid.
#
#   .claude\scripts\testdesk.ps1                    start (an earlier copy started here is stopped first)
#   .claude\scripts\testdesk.ps1 stop               stop the copy started here (only while that id is still this exe)
#   .claude\scripts\testdesk.ps1 start -Extra '--Guard:On=true','--Guard:RestartsDesk=true'
#
# The scratch folder is $env:LUNET_SCRATCH, else lunet-check in the temp folder. Build both first, or the copy
# answers 404 for the page:
#   dotnet build backend\DmxBox.sln
#   cd frontend; npx ng build --output-path <scratch>\pagebuild
# Never build into frontend\dist\lunet: the owner's desk serves the page from there.
param([string]$Action = 'start', [string[]]$Extra = @())

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$scratch = if ($env:LUNET_SCRATCH) { $env:LUNET_SCRATCH } else { Join-Path ([System.IO.Path]::GetTempPath()) 'lunet-check' }
$exe = Join-Path $repo 'backend\DmxBox.Server\bin\Debug\net10.0\DmxBox.Server.exe'
$folder = Join-Path $scratch 'desk'
$pidFile = Join-Path $folder 'server.pid'
$page = Join-Path $scratch 'pagebuild\browser'

function Stop-TestDesk {
    if (-not (Test-Path $pidFile)) { 'no test copy recorded'; return }
    $id = [int]([System.IO.File]::ReadAllText($pidFile).Trim())
    $process = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($process -and $process.Path -eq $exe) {
        Stop-Process -Id $id -Confirm:$false
        Start-Sleep -Milliseconds 800
        "stopped $id"
    } else {
        "not running: $id"
    }
}

if ($Action -eq 'stop') { Stop-TestDesk; return }

if (-not (Test-Path $exe)) { "no Debug build at ${exe}: run dotnet build backend\DmxBox.sln first"; return }
if (-not (Test-Path (Join-Path $page 'index.html'))) { "no page build at ${page}: run npx ng build --output-path $scratch\pagebuild in frontend first"; return }
New-Item -ItemType Directory -Force (Join-Path $folder 'projects') | Out-Null

Stop-TestDesk | Out-Null
$arguments = @(
    '--Urls=http://localhost:5081',
    '--Box:Host=127.0.0.250',
    '--Box:Discover=false',
    "--Projects:Folder=$folder\projects",
    "--Projects:Examples=$repo\examples",
    "--Autosave:File=$folder\autosave.json",
    "--Lan:PasswordFile=$folder\lan-password.txt",
    "--Ui:Folder=$page",
    '--Outputs:Bind=127.0.0.1',
    '--Osc:Bind=127.0.0.1',
    '--Timecode:Bind=127.0.0.1',
    '--Timecode:ArtNetPort=6455',
    '--Outputs:ArtNetReplyPort=0',
    # its Art-Net and sACN go to ports of their own: the owner's desk takes other consoles' light in at 6454 and 5568
    '--Outputs:ArtNetPort=6457',
    '--Outputs:SacnPort=5571',
    '--Inputs:SacnPort=5569',
    '--Sound:Output=none'
) + $Extra
$process = Start-Process -FilePath $exe -ArgumentList $arguments -WorkingDirectory (Split-Path $exe) -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $folder 'server.log') -RedirectStandardError (Join-Path $folder 'server.err') -PassThru
[System.IO.File]::WriteAllText($pidFile, [string]$process.Id)
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    try {
        $answer = Invoke-WebRequest -Uri 'http://localhost:5081/api/health' -UseBasicParsing -TimeoutSec 2
        "started $($process.Id): $($answer.Content)"
        return
    } catch { }
}
"started $($process.Id), but /api/health did not answer: see $folder\server.err"
