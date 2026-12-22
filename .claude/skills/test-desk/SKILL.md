---
name: test-desk
description: Start, use and stop a TEST copy of the Lunet desk (port 5081, folders of its own) to check a change in a real browser or through the hub, and never the owner's desk. Use before any scripted check, screenshot, guide picture, example made through the desk, or simulated device.
---

# The test desk

The owner's desk (port 5080, or 4200 under `ng serve`) may be driving real lights and holds their unsaved
project. Nothing scripted ever touches it: no clicks, no hub calls, no builds into the folder it serves. It is
never restarted unless the owner says "restart". Every check runs on a copy of its own.

## Start

1. `dotnet build backend/DmxBox.sln` (the Debug build: the owner's desk locks the Release one). The test copy
   locks `bin/Debug` in turn: stop it before a backend build or a backend test run.
2. In `frontend/`: `npx ng build --output-path <scratch>/pagebuild`. Never into `frontend/dist/lunet`: the
   owner's desk serves the page from there, and a build swaps the page under their running desk.
3. `powershell -File .claude/scripts/testdesk.ps1` prints `started <id>: {"name":"Lunet",...}`. It refuses
   without both builds (a copy started without the page answers 404).

The scratch folder is `$env:LUNET_SCRATCH`, else `lunet-check` in the temp folder; the copy keeps its projects,
autosave, LAN password, sound setup and show state in `<scratch>/desk`. More arguments go after `-Extra`, for
example `-Extra '--Guard:On=true','--Guard:RestartsDesk=true'` for the guard that restarts a crashed desk.

## Use

- From a script in the scratch folder, with `.claude/scripts/cdp.mjs`, imported by its file URL
  (`import { desk, openBrowser, openHub, sleep } from 'file:///<repo>/.claude/scripts/cdp.mjs'`; Node refuses a
  plain Windows path with a drive letter):
  - `openHub()`: a hub client; a show to continue is started clean, and the stack is not live.
    `hub.ask('LoadExample', '9 A concert')` (Save, Load and the like are streams of one item); the state is `(await hub.invoke('Hello')).desk`.
  - `openBrowser(profile, width, height)`: headless Edge or Chrome with `send`, `run`, `shot`, `middle`,
    `click(x, y, { ctrl: true })` and `drag` (HTML drag and drop only). After `Page.navigate`, wait until
    `location.href.startsWith(desk) && document.readyState === 'complete'`.
  - A frame drawn on a plan follows pointer events: send `mouseMoved` events with `buttons: 1` yourself.
  - The usual sizes: 1366×768, 1600×900, 1920×1080; a phone 390×844 with
    `Emulation.setDeviceMetricsOverride({ mobile: true })` and `Emulation.setTouchEmulationEnabled`.
  - A device's settings live in its browser profile (localStorage `lumenet-settings`): one profile per check.
- Simulated devices (DEV.md, "Simulated devices: sim.cmd"): `sim.cmd music --bpm 120`, `sim.cmd dmxbox --lights 5`,
  `sim.cmd artnet --port 6457`, `sim.cmd sacn --port 5571`, a MIDI controller, each with
  `--folder <scratch>/desk/Simulators`, so that only this copy finds them. Keep a simulator's input open; the line
  `q` stops it.
- The test copy sends Art-Net to port 6457 and sACN to 5571, never to 6454 or 5568: the owner's desk takes other
  consoles' light in there (its inputs), and a copy's frames sent there would light their stage. Send nothing to
  6454 or 5568 yourself either; the copy's own inputs are heard at its Art-Net socket's port and at 5569.
- Never press **Allow** (Settings, LAN: Windows' admin prompt) or **Open file** (Windows' Open window) in a
  script: either shows on the owner's screen.
- Look at every picture you take before it goes anywhere: the LAN tab shows the PC's real address, adapter and
  network name, the Backup tab a folder with the Windows user name. Mask them (see the guide-pictures skill).

## Stop

`powershell -File .claude/scripts/testdesk.ps1 stop` stops only the process it started (by its id, and only while
that id is still the Debug exe). Stop the browsers and simulators you started, by their ids, and nothing else.
