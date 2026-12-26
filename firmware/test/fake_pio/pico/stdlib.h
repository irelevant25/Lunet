// NOT the Pico SDK: the little of pico/stdlib.h that dmx_in_rx.c uses, see ../hardware/pio.h.
#pragma once
#include <stdbool.h>
#include <stdint.h>

typedef unsigned int uint;
typedef uint64_t absolute_time_t;
absolute_time_t get_absolute_time(void);
uint32_t to_ms_since_boot(absolute_time_t t);
static inline void gpio_pull_up(uint pin) { (void)pin; }
