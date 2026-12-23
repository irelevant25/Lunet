# dmxbox 1: the PIC32 firmware (archived)

Box 1, a PIC32MX270F256B on box 0's board, was archived with this firmware on 2026-12-23, when box 5 took the
place of boxes 1 to 4 ([boxes/archive/box1](../../../boxes/archive/box1/README.md)). Nothing of it was built. This
is DEV.md's text about it as it stood that day, with the folders of today; it still builds on the shared code of
today (`firmware/common`).

Box 1 has its own firmware, here, on the same shared code (`firmware/common`) and settings (`common/config.h`):
the same network adapter, Art-Net, DX protocol, RDM, presets and LEDs; PING says model 1. One core does
everything. The main loop serves USB and the network, works out the next frame while the last one goes out, and
starts each packet on the line; UART1's interrupt feeds the bytes and collects the RDM answers (`src/dmx_line.c`,
its registers in `src/uart1.h`). The break is a 0 sent at 50 000 baud: 180 µs low, then 40 µs of mark. As on the
RP2040, a frame is followed by up to 20 ms of RDM, with E1.20's waits. The PIC has no serial number, so its RDM ID
is 7FF0:0001 (its model) and then the box number in two bytes; and it has no USB boot loader, so new firmware
comes through J2 (the DX message `BOOTLOADER` does nothing there).

**Build:** `boxes\archive\box1\firmware\build.cmd` runs `build.cmd` here. It needs MPLAB XC32 (free; built with
v6.00) in `C:\Program Files\Microchip\xc32`, the PIC32MX device pack (PIC32MX_DFP, built with 1.7.380) in
`%USERPROFILE%\.mchp_packs\Microchip`, where MPLAB puts it, and TinyUSB, the copy in the Pico SDK
(`.pico-sdk\sdk\2.3.1\lib\tinyusb`); `XC32`, `DFP` and `TINYUSB` can name other folders. It makes
`build\dmxbox1.hex` (67 KB of the 256 KB of flash, 38 KB of the 64 KB of RAM) and a copy in
`boxes\archive\box1\firmware`.

**Flash:** a programmer on J2 (an MPLAB Snap, or a PICkit 4 or 5) and the box on USB, which powers the PIC:
`boxes\archive\box1\firmware\flash.cmd` runs `ipecmd`, the command-line tool of MPLAB IPE (installed with MPLAB X
IDE), for a Snap; `flash.cmd PK4` or `flash.cmd PK5` for a PICkit. It has not been run: should `ipecmd` want other
options, `ipecmd -?` lists them, and MPLAB IPE's window does the same job. The log comes out of J2's pin 4 (PGD)
at 250000 baud while no programmer is on it.

**Test:** `test\build.cmd` (Visual Studio C compiler) builds and runs `test_line`: box 1's DMX line
(`src/dmx_line.c`) on a pretend UART with the simulator's lights on the line, time going by in microseconds:
frames with their break and mark, the search with 0 to 30 lights while the frames go on, requests (an answer, a
refusal, a light that is not there, a broadcast, a slow light, a pulled cable) and an answer too long for the
buffer while the PIC stands still (56 checks, passed on 2026-12-23 from here). On Linux or macOS, the `cc` line at
the top of `test_line.c`.
