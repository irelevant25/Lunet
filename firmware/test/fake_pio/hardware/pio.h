// NOT the Pico SDK: the few declarations of hardware/pio.h that dmx_in_rx.c uses. test_dmx_in.c plays
// the state machine behind them: it reads the real program (rp2040/src/dmx_rx.pio) and runs it cycle by
// cycle on a line it draws, so the program and the interrupt that reads its words are tested on the PC.
#pragma once
#include <stdbool.h>
#include <stdint.h>

typedef struct { volatile uint32_t fdebug; } fake_pio_t;
typedef fake_pio_t *PIO;
extern fake_pio_t fake_pio1;
#define pio1 (&fake_pio1)

#define PIO_FDEBUG_RXSTALL_LSB 0
enum { PIO_FIFO_JOIN_RX = 2 };
typedef struct { float clkdiv; bool shift_right, autopush, joined; uint in_pin, jmp_pin; } pio_sm_config;
typedef struct { int unused; } pio_program_t;

bool     pio_sm_is_rx_fifo_empty(PIO pio, uint sm);
uint32_t pio_sm_get(PIO pio, uint sm);
void     pio_sm_init(PIO pio, uint sm, uint offset, const pio_sm_config *c);

static inline uint pio_claim_unused_sm(PIO pio, bool required) { (void)pio; (void)required; return 0; }
static inline uint pio_add_program(PIO pio, const pio_program_t *program) { (void)pio; (void)program; return 0; }
static inline void sm_config_set_in_pins(pio_sm_config *c, uint pin) { c->in_pin = pin; }
static inline void sm_config_set_jmp_pin(pio_sm_config *c, uint pin) { c->jmp_pin = pin; }
static inline void sm_config_set_in_shift(pio_sm_config *c, bool right, bool autopush, uint threshold) {
    (void)threshold;
    c->shift_right = right;
    c->autopush = autopush;
}
static inline void sm_config_set_fifo_join(pio_sm_config *c, int join) { c->joined = join == PIO_FIFO_JOIN_RX; }
static inline void sm_config_set_clkdiv(pio_sm_config *c, float div) { c->clkdiv = div; }
static inline void pio_sm_set_consecutive_pindirs(PIO pio, uint sm, uint pin, uint count, bool out) {
    (void)pio; (void)sm; (void)pin; (void)count; (void)out;
}
static inline void pio_gpio_init(PIO pio, uint pin) { (void)pio; (void)pin; }
static inline int  pio_get_rx_fifo_not_empty_interrupt_source(uint sm) { return (int)sm; }
static inline void pio_set_irq0_source_enabled(PIO pio, int source, bool on) { (void)pio; (void)source; (void)on; }
static inline void pio_sm_set_enabled(PIO pio, uint sm, bool on) { (void)pio; (void)sm; (void)on; }
