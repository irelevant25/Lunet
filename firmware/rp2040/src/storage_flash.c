// The presets, in the last 24 KB of the 16 MB flash: two copies, written in turn
// (presets.h, preset_copy_t). Copy 0 is where the one copy of the firmware before
// stood (the last 12 KB), so presets saved by it are loaded, as the save of count 0.
#include <string.h>
#include "hardware/flash.h"
#include "pico/flash.h"
#include "storage.h"

#define COPY_PROG_SIZE   ((sizeof(preset_copy_t) + FLASH_PAGE_SIZE - 1) / FLASH_PAGE_SIZE * FLASH_PAGE_SIZE)
#define COPY_ERASE_SIZE  ((COPY_PROG_SIZE + FLASH_SECTOR_SIZE - 1) / FLASH_SECTOR_SIZE * FLASH_SECTOR_SIZE)
// the one copy of before took the same 12 KB: copy 0 must stand where it stood
_Static_assert(COPY_ERASE_SIZE == 3 * FLASH_SECTOR_SIZE, "copy 0 lies where the presets lay before");

static uint8_t staging[COPY_PROG_SIZE];
static uint32_t target;              // the offset in the flash of the copy being written

static uint32_t copy_offset(int i) { return PICO_FLASH_SIZE_BYTES - (uint32_t)(i + 1) * COPY_ERASE_SIZE; }
static const preset_copy_t *copy_at(int i) { return (const preset_copy_t *)(XIP_BASE + copy_offset(i)); }

void storage_load(preset_bank_t *b, box_settings_t *s) {
    int newest = presets_newest(copy_at(0), copy_at(1));
    if (newest < 0) presets_clear(b);            // fresh or spoiled flash: an empty bank
    else memcpy(b, &copy_at(newest)->bank, sizeof *b);
    if (newest >= 0 && settings_check(&copy_at(newest)->settings)) memcpy(s, &copy_at(newest)->settings, sizeof *s);
    else settings_defaults(s);                   // none stored yet (or a firmware of before 3.3 wrote it)
}

static void do_write(void *param) {
    (void)param;
    flash_range_erase(target, COPY_ERASE_SIZE);
    flash_range_program(target, staging, COPY_PROG_SIZE);
}

static preset_copy_t copy;                       // the copy to write (8 KB: not on the stack)

bool storage_save(const preset_bank_t *b, const box_settings_t *s) {
    // into the copy that is not the newest, with the count after the newest one's
    int newest = presets_newest(copy_at(0), copy_at(1));
    int into = newest == 0 ? 1 : 0;
    memcpy(&copy.bank, b, sizeof copy.bank);
    memcpy(&copy.settings, s, sizeof copy.settings);
    copy.generation = (newest < 0 ? 0u : presets_generation(copy_at(newest))) + 1u;
    copy.generation_check = ~copy.generation;
    memset(staging, 0xFF, sizeof staging);
    memcpy(staging, &copy, sizeof copy);
    target = copy_offset(into);
    // Pauses the other core (it must have called flash_safe_execute_core_init)
    // and disables interrupts while flash is unavailable. PIO + DMA keep
    // shifting out the current DMX frame from RAM; the next frame simply
    // starts a bit later, which DMX allows (inter-packet mark up to 1 s).
    if (flash_safe_execute(do_write, NULL, 500) != PICO_OK) return false;
    return memcmp(copy_at(into), &copy, sizeof copy) == 0;   // read back
}
