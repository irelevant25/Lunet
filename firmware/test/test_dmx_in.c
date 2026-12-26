// DMX IN from the wire to the frame, on the PC: the receiver's real program (rp2040/src/dmx_rx.pio) is read
// from its file and run cycle by cycle on a line drawn here, and the real interrupt of dmx_in_rx.c takes its
// words to dmx_in.c. It proves the timing of the program (what counts as a break) and what happens to a
// frame when the interrupt comes late; not the optocoupler, nor the RP2040 itself.
//
//   test_dmx_in.exe ..\rp2040\src\dmx_rx.pio
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "pico/stdlib.h"
#include "hardware/pio.h"
#include "hardware/irq.h"
#include "dmx_in.h"
#include "dmx_in_rx.h"

static int failures, checks;
static const char *current = "";
#define CHECK(cond) do { checks++; if (!(cond)) { failures++; \
    printf("  FAILED: %s (line %d): %s\n", current, __LINE__, #cond); } } while (0)
#define TEST(name) do { current = name; printf("- %s\n", name); } while (0)

// ---------------------------------------------------------------- the program, read from its text
// Only what dmx_rx.pio uses: wait N pin 0; set x, N; in pins/x/null, N; jmp [pin | x--] label; push; a delay [N].
typedef enum { OP_WAIT, OP_SET_X, OP_IN_PINS, OP_IN_X, OP_IN_NULL, OP_JMP, OP_JMP_PIN, OP_JMP_X, OP_PUSH } op_t;
typedef struct { op_t op; int arg; int delay; char label[24]; } instr_t;

static instr_t prog[32];
static int     prog_len;

static void give_up(const char *why, const char *line) {
    printf("The test cannot read the PIO program: %s: %s\n", why, line);
    exit(1);
}

static void load_program(const char *path) {
    static struct { char name[24]; int at; } labels[32];
    int label_count = 0;
    char line[256];
    FILE *f = fopen(path, "r");
    if (!f) give_up("no such file", path);
    while (fgets(line, sizeof line, f)) {
        char *end = strpbrk(line, ";\r\n");
        if (end) *end = 0;
        instr_t i = {0};
        char *delay = strchr(line, '[');
        if (delay) { i.delay = atoi(delay + 1); *delay = 0; }
        char word[24], a[24] = "", b[24] = "";
        for (char *c = line; *c; c++) if (*c == ',') *c = ' ';
        int n = sscanf(line, "%23s %23s %23s", word, a, b);
        if (n < 1 || word[0] == '.') continue;
        size_t len = strlen(word);
        if (word[len - 1] == ':') {
            word[len - 1] = 0;
            strcpy(labels[label_count].name, word);
            labels[label_count++].at = prog_len;
            continue;
        }
        if (prog_len == 32) give_up("more than 32 instructions", line);
        if (!strcmp(word, "wait")) { i.op = OP_WAIT; i.arg = atoi(a); }
        else if (!strcmp(word, "push")) i.op = OP_PUSH;
        else if (!strcmp(word, "set") && !strcmp(a, "x")) { i.op = OP_SET_X; i.arg = atoi(b); }
        else if (!strcmp(word, "in")) {
            i.op = !strcmp(a, "pins") ? OP_IN_PINS : !strcmp(a, "x") ? OP_IN_X : OP_IN_NULL;
            i.arg = atoi(b);
        } else if (!strcmp(word, "jmp")) {
            i.op = n == 2 ? OP_JMP : !strcmp(a, "pin") ? OP_JMP_PIN : OP_JMP_X;
            strcpy(i.label, n == 2 ? a : b);
        } else give_up("an instruction it does not know", line);
        prog[prog_len++] = i;
    }
    fclose(f);
    for (int k = 0; k < prog_len; k++) {
        if (!prog[k].label[0]) continue;
        int at = -1;
        for (int l = 0; l < label_count; l++) if (!strcmp(labels[l].name, prog[k].label)) at = labels[l].at;
        if (at < 0) give_up("a jump to nowhere", prog[k].label);
        prog[k].arg = at;
    }
}

// ---------------------------------------------------------------- the state machine
#define FIFO 8                       // joined: room for 8 words
fake_pio_t    fake_pio1;
irq_handler_t fake_irq_handler;
static pio_sm_config config;
static uint32_t fifo[FIFO], isr, x;
static int      fifo_n, pc, busy;    // busy: cycles left of the last instruction's delay
static uint64_t cycles;              // since the start, 2 MHz: 2000 a millisecond

absolute_time_t get_absolute_time(void) { return cycles / 2; }
uint32_t to_ms_since_boot(absolute_time_t t) { return (uint32_t)(t / 1000); }
bool pio_sm_is_rx_fifo_empty(PIO pio, uint sm) { (void)pio; (void)sm; return fifo_n == 0; }
void pio_sm_init(PIO pio, uint sm, uint offset, const pio_sm_config *c) { (void)pio; (void)sm; (void)offset; config = *c; }

static void step(int pin);

uint32_t pio_sm_get(PIO pio, uint sm) {
    (void)pio; (void)sm;
    uint32_t w = fifo[0];
    memmove(fifo, fifo + 1, sizeof fifo - sizeof fifo[0]);
    fifo_n--;
    if (prog[pc].op == OP_PUSH && !busy) step(1);    // one that waited for room goes in at once
    return w;
}

static void shift_in(uint32_t bits, int n) {
    isr = (isr >> n) | (bits << (32 - n));           // to the right: the first bit ends up lowest
}

// One cycle of the state machine with the line at this level.
static void step(int pin) {
    if (busy) { busy--; return; }
    const instr_t *i = &prog[pc];
    int next = pc + 1;
    switch (i->op) {
    case OP_WAIT:    if (pin != i->arg) return; break;
    case OP_SET_X:   x = (uint32_t)i->arg; break;
    case OP_IN_PINS: shift_in((uint32_t)pin & 1u, i->arg); break;
    case OP_IN_X:    shift_in(x & ((1u << i->arg) - 1u), i->arg); break;
    case OP_IN_NULL: shift_in(0, i->arg); break;
    case OP_JMP:     next = i->arg; break;
    case OP_JMP_PIN: if (pin) next = i->arg; break;
    case OP_JMP_X:   if (x-- != 0) next = i->arg; break;
    case OP_PUSH:
        if (fifo_n == FIFO) { fake_pio1.fdebug |= 1u << PIO_FDEBUG_RXSTALL_LSB; return; }   // waits
        fifo[fifo_n++] = isr;
        isr = 0;
        break;
    }
    busy = i->delay;
    pc = next == prog_len ? 0 : next;                // the end wraps to the start
}

// ---------------------------------------------------------------- the line, and the interrupt
static dmx_in_t in;
static bool     interrupts = true;
static int      watched;             // levels every frame taken must have (0: not watched); wrong: how many had not
static int      wrong;
static bool     frame_right(int levels);

static void interrupt(void) {
    uint32_t flags = fake_pio1.fdebug, frames = in.frames;
    fake_irq_handler();
    if (flags) fake_pio1.fdebug = 0;                 // the real flag is cleared by the 1 the handler writes
    if (watched && in.frames != frames && !frame_right(watched)) wrong++;
}

static void line(int level, double us) {
    for (int k = (int)(us * 2 + 0.5); k > 0; k--) {
        step(level);
        cycles++;
        if (interrupts && fifo_n) interrupt();
    }
}

// One byte as a console sends it: 4 us a bit; stops: the levels of its two stop bits (3 = both high).
static void byte_with(uint8_t b, int stops) {
    line(0, 4);
    for (int k = 0; k < 8; k++) line((b >> k) & 1, 4);
    line(stops & 1, 4);
    line((stops >> 1) & 1, 4);
}
static void byte_out(uint8_t b) { byte_with(b, 3); }
static void break_out(double us) { line(0, us); line(1, 12); }

// A frame whose level of channel n is n (1 to 255, over and over), without its end.
static uint8_t level_of(int channel) { return (uint8_t)(1 + (channel - 1) % 255); }
static void frame_out(double break_us, int levels) {
    break_out(break_us);
    byte_out(0);
    for (int ch = 1; ch <= levels; ch++) byte_out(level_of(ch));
}

static bool frame_right(int levels) {
    static uint8_t got[DMX_IN_SLOTS];
    uint16_t count;
    uint32_t when;
    if (dmx_in_read(&in, got, &count, &when) == 0 || count != levels) return false;
    for (int ch = 1; ch <= levels; ch++) if (got[ch - 1] != level_of(ch)) return false;
    return true;
}

int main(int argc, char **argv) {
    if (argc < 2) { printf("test_dmx_in.exe <dmx_rx.pio>\n"); return 1; }
    load_program(argv[1]);
    dmx_in_init(&in);
    dmx_in_rx_start(&in);
    CHECK(config.clkdiv == 62.5f && config.shift_right && !config.autopush && config.joined);   // 125 MHz / 62.5 = 2 MHz
    line(1, 100);

    TEST("a whole frame, level for level; one with fewer levels ends at the next break");
    frame_out(176, 512);
    CHECK(in.frames == 1 && frame_right(512));
    frame_out(176, 24);
    break_out(176);
    CHECK(in.frames == 2 && frame_right(24) && in.spoiled == 0);

    TEST("the standard's shortest break (88 us) is one, and so is one of a second");
    line(1, 100);
    frame_out(88, 512);
    CHECK(in.frames == 3 && frame_right(512));
    frame_out(1000000, 512);
    CHECK(in.frames == 4 && frame_right(512) && in.spoiled == 0);

    TEST("a level of 0 with a bad stop bit is no break: the frame is dropped, none begins inside it");
    for (int stops = 0; stops < 3; stops++) {        // the first, the second or both stop bits low
        uint32_t frames = in.frames, spoiled = in.spoiled;
        break_out(176);
        byte_out(0);
        for (int ch = 1; ch <= 100; ch++) byte_out(level_of(ch));
        byte_with(0, stops);
        for (int ch = 102; ch <= 512; ch++) byte_out(level_of(ch));
        break_out(176);
        CHECK(in.frames == frames && in.spoiled == spoiled + 1);
        byte_out(0);
        for (int ch = 1; ch <= 512; ch++) byte_out(level_of(ch));
        CHECK(in.frames == frames + 1 && frame_right(512));
    }

    TEST("interrupts off for a save, from any moment of a frame: no frame has its levels at wrong channels");
    int dropped = 0;
    watched = 512;
    for (int off_at = 0; off_at <= 512; off_at++) {
        dmx_in_init(&in);
        line(1, 200);
        frame_out(176, 512);                         // a good one, then the one the save falls into
        double bytes_us = 0;
        for (int part = 0; part < 3; part++) {       // three frames sent while the interrupts go off and on
            break_out(176);
            for (int slot = 0; slot <= 512; slot++) {
                if (part == 0 && slot == off_at) interrupts = false;
                if (!interrupts && (bytes_us += 44) > 30000 + off_at * 3) {
                    interrupts = true;               // on again in the middle of a later frame
                    if (fifo_n) interrupt();
                }
                byte_out(slot == 0 ? 0 : level_of(slot));
            }
        }
        interrupts = true;
        if (fifo_n) interrupt();
        dropped += (int)in.spoiled;
        uint32_t frames = in.frames;
        frame_out(176, 512);
        CHECK(in.frames == frames + 1);              // the next whole one is taken again
    }
    CHECK(wrong == 0 && dropped > 0);

    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
