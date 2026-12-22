// The presets in the PIC32's program flash: two copies, written in turn
// (presets.h, preset_copy_t), each a block of whole flash pages that the firmware
// keeps for them. Programming the chip writes them empty (0xFF), so a new firmware
// starts without presets.
//
// While a page is erased or a row written, the chip stops for some
// milliseconds: a save (9 pages, 65 rows) takes some tenths of a second. The
// DMX frame on its way just ends a little later (DMX allows that); an RDM
// answer that comes meanwhile is lost.
#include <string.h>
#include <xc.h>
#include "storage.h"

#define PAGE_SIZE  1024u     // erased at once (datasheet 5.0: 1 KB pages, 128-byte rows)
#define ROW_SIZE   128u      // written at once
#define COPY_PAGES ((sizeof(preset_copy_t) + PAGE_SIZE - 1u) / PAGE_SIZE)

#define NVMOP_ROW_PROGRAM  0x3u
#define NVMOP_PAGE_ERASE   0x4u

static const uint8_t flash_copies[2][COPY_PAGES * PAGE_SIZE] __attribute__((aligned(PAGE_SIZE))) = {
    [0 ... 1] = {[0 ... COPY_PAGES * PAGE_SIZE - 1u] = 0xFF},
};

static uint32_t row_buffer[ROW_SIZE / 4u];   // a row is written from RAM

static uint32_t physical(const volatile void *p) { return (uint32_t)p & 0x1FFFFFFFu; }

// A copy in the flash as it is now, past every cache: through the uncached address range (KSEG1).
static const preset_copy_t *copy_now(int i) {
    return (const preset_copy_t *)(physical(flash_copies[i]) | 0xA0000000u);
}

// One erase or write: Microchip's unlock sequence, with no interrupt in between.
static bool nvm(uint32_t operation) {
    unsigned int interrupts = __builtin_get_isr_state();
    __builtin_disable_interrupts();
    NVMCON = _NVMCON_WREN_MASK | operation;
    uint32_t start = _CP0_GET_COUNT();               // the voltage watcher needs 6 us: wait 7
    while (_CP0_GET_COUNT() - start < 7u * 20u) {}   // the core timer counts 20 per microsecond
    NVMKEY = 0xAA996655u;
    NVMKEY = 0x556699AAu;
    NVMCONSET = _NVMCON_WR_MASK;
    while (NVMCON & _NVMCON_WR_MASK) {}
    NVMCONCLR = _NVMCON_WREN_MASK;
    __builtin_set_isr_state(interrupts);
    return (NVMCON & (_NVMCON_WRERR_MASK | _NVMCON_LVDERR_MASK)) == 0;
}

void storage_load(preset_bank_t *b, box_settings_t *s) {
    int newest = presets_newest(copy_now(0), copy_now(1));
    if (newest < 0) presets_clear(b);            // empty flash or garbage: an empty bank
    else memcpy(b, &copy_now(newest)->bank, sizeof *b);
    if (newest >= 0 && settings_check(&copy_now(newest)->settings)) memcpy(s, &copy_now(newest)->settings, sizeof *s);
    else settings_defaults(s);                   // none stored yet
}

// A copy is the bank, then its count, the count's check and the settings, with nothing between.
_Static_assert(sizeof(preset_copy_t) == sizeof(preset_bank_t) + 8u + sizeof(box_settings_t), "the rest follows the bank");

bool storage_save(const preset_bank_t *b, const box_settings_t *s) {
    // into the copy that is not the newest, with the count after the newest one's; row by
    // row from the bank itself and the rest, without a second bank in RAM (it has 64 KB)
    int newest = presets_newest(copy_now(0), copy_now(1));
    int into = newest == 0 ? 1 : 0;
    struct { uint32_t generation, check; box_settings_t settings; } rest;
    rest.generation = (newest < 0 ? 0u : presets_generation(copy_now(newest))) + 1u;
    rest.check = ~rest.generation;
    rest.settings = *s;
    _Static_assert(sizeof rest == 8u + sizeof(box_settings_t), "no gap in the rest");
    const uint8_t *bank = (const uint8_t *)b, *count = (const uint8_t *)&rest;
    const uint8_t *place = flash_copies[into];
    for (uint32_t page = 0; page < COPY_PAGES; page++) {
        NVMADDR = physical(place + page * PAGE_SIZE);
        if (!nvm(NVMOP_PAGE_ERASE)) return false;
    }
    for (uint32_t at = 0; at < sizeof(preset_copy_t); at += ROW_SIZE) {
        uint8_t *row = (uint8_t *)row_buffer;
        memset(row_buffer, 0xFF, sizeof row_buffer);
        for (uint32_t k = 0; k < ROW_SIZE && at + k < sizeof(preset_copy_t); k++)
            row[k] = at + k < sizeof *b ? bank[at + k] : count[at + k - sizeof *b];
        NVMADDR = physical(place + at);
        NVMSRCADDR = physical(row_buffer);
        if (!nvm(NVMOP_ROW_PROGRAM)) return false;
    }
    const preset_copy_t *written = copy_now(into);            // read it back
    return memcmp(&written->bank, b, sizeof *b) == 0 && written->generation == rest.generation &&
           written->generation_check == rest.check && memcmp(&written->settings, s, sizeof *s) == 0;
}
