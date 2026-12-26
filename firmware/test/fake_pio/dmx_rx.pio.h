// NOT made by pioasm: the test reads the program's own text (rp2040/src/dmx_rx.pio), see hardware/pio.h.
#pragma once
static const pio_program_t dmx_rx_program = {0};
static inline pio_sm_config dmx_rx_program_get_default_config(uint offset) {
    pio_sm_config c = {0};
    (void)offset;
    return c;
}
