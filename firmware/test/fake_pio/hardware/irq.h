// NOT the Pico SDK: see pio.h. The interrupt's handler is kept; the test calls it.
#pragma once
enum { PIO1_IRQ_0 };
typedef void (*irq_handler_t)(void);
extern irq_handler_t fake_irq_handler;
static inline void irq_set_exclusive_handler(uint irq, irq_handler_t handler) { (void)irq; fake_irq_handler = handler; }
static inline void irq_set_enabled(uint irq, bool on) { (void)irq; (void)on; }
