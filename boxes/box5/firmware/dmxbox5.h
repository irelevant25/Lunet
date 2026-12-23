// The dmxbox 5 board for the Pico SDK (PICO_BOARD=dmxbox5): a Waveshare RP2040-Plus,
// as the SDK's waveshare_rp2040_plus_4mb.h describes it (a 4 MB W25Q32JV flash; the
// 16 MB module runs the same build), with the log on the pin the box uses. The
// pins are in box.h.

#ifndef _BOARDS_DMXBOX5_H
#define _BOARDS_DMXBOX5_H

pico_board_cmake_set(PICO_PLATFORM, rp2040)

// The log goes out of UART0 TX on GPIO12 (the service pins J7). GPIO13, the RX
// of the same UART, takes the RDM answers: the firmware sets it up itself.
#ifndef PICO_DEFAULT_UART
#define PICO_DEFAULT_UART 0
#endif
#ifndef PICO_DEFAULT_UART_TX_PIN
#define PICO_DEFAULT_UART_TX_PIN 12
#endif

// No LED for the SDK: the module's LED (GPIO25) stays dark, the three LEDs of the
// board are the firmware's.

// ---------------------------------------------------------------- flash
#define PICO_BOOT_STAGE2_CHOOSE_W25Q080 1
#ifndef PICO_FLASH_SPI_CLKDIV
#define PICO_FLASH_SPI_CLKDIV 2
#endif
pico_board_cmake_set_default(PICO_FLASH_SIZE_BYTES, (4 * 1024 * 1024))
#ifndef PICO_FLASH_SIZE_BYTES
#define PICO_FLASH_SIZE_BYTES (4 * 1024 * 1024)
#endif

// The module's 3.3 V converter: high on GPIO23 forces it into PWM, with less
// ripple at small loads. The firmware leaves it as it starts.
#define PICO_SMPS_MODE_PIN 23

// Every RP2040-Plus has an RP2040 B1 or newer
#ifndef PICO_RP2040_B0_SUPPORTED
#define PICO_RP2040_B0_SUPPORTED 0
#endif

#endif
