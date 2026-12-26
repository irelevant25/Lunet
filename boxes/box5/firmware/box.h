// dmxbox 5, the box for the stage: a Waveshare RP2040-Plus in socket strips, one
// DMX output with RDM, a DMX input, and a USB hub for a chain of boxes; no MIDI.
// What sets it apart from the other boxes for the shared RP2040 firmware
// (firmware/rp2040, whose config.h includes this file). Numbers only, so the
// simulator (firmware/sim) and the tests (firmware/test) use it too.
#pragma once

#define BOX_MODEL  5            // PING tells the desk which box it is
#define BOX_NAME   "dmxbox 5"   // Art-Net's short name and the USB product name
#define BOX_ABOUT  "dmxbox 5 - RP2040 USB Art-Net node with RDM and DMX IN"   // Art-Net's long name
#define BOX_MIDI   0            // no MIDI sockets and no USB MIDI port
#define BOX_CHAIN  1            // a USB hub with an OUT socket for the next box
#define BOX_DMX_IN 1            // a DMX input: a console's levels for the desk

// The module sits behind the hub chip of the board, on a short USB-C cable. 100 mA
// is what every hub port may give a device, whatever the hub says of its own power
// (box 5's says it has its own, R48); asking for more, the computer could refuse the
// box behind another hub. What the board really draws (hub, module, DMX side) is the
// hub's business, see BOM.md.
#define USB_MAX_POWER_MA 100

// ---------------------------------------------------------------- pins
// GPIO numbers of the RP2040, all on the module's two rows of pins (GP23 to GP25
// are the module's own); scripts/circuit.py has the same list.
#define PIN_OUT_EN    0         // high = 5 V on the OUT socket, for the next box
#define PIN_LED_USB   1         // green: a computer uses the box
#define PIN_LED_DMX   2         // yellow: DMX goes out, flickers with lighting data
#define PIN_LED_MIDI  3         // red: RDM traffic
#define PIN_BOX_N1    4         // SW1 switch 1 to 8: GPIO 4 to 11, ON = low
#define PIN_LOG_TX    12        // UART0 TX: the log, 250000 baud, on the service pins J7
#define PIN_DMX_RX    13        // UART0 RX: RDM answers, 250000 baud
#define PIN_DMX_TX    14        // PIO: DMX and RDM out. Low = optocoupler LED on = line low.
#define PIN_DMX_DE    15        // low = listen (RDM), high = send; the line sends while the RP2040 is off
#define PIN_DMX_IN    16        // PIO: DMX IN, from its optocoupler (high = the line rests)
#define PIN_CC1       26        // ADC0: CC1 of the OUT socket
#define PIN_CC2       27        // ADC1: CC2 of the OUT socket
#define PIN_VSENSE    29        // ADC3: the module's own VSYS / 3
#define VSENSE_DIVIDER 3        // the module's R2 and R8 divide VSYS by 3
