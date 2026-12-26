// NOT the Pico SDK: see pio.h.
#pragma once
enum { clk_sys };
static inline uint32_t clock_get_hz(int clock) { (void)clock; return 125000000u; }
