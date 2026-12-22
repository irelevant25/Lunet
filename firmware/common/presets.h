// Preset bank: PRESET_SLOTS snapshots of all channels of the box, persisted as one blob.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "config.h"

#define PRESET_MAGIC   0x44585042u  // 'DXPB'
#define PRESET_VERSION 1u

typedef struct {
    uint32_t magic;
    uint32_t version;
    uint32_t valid;   // bit n set = slot n holds data
    uint32_t crc;     // crc32 over data[]
    uint8_t  data[PRESET_SLOTS][DMX_CHANNELS];
} preset_bank_t;

// What a box keeps of its own besides the presets (since firmware 3.3), set by the
// desk (CT_SETTINGS) and stored with them:
//   quiet         what the box does when no lighting data came for quiet_s seconds
//                 (the desk speaks to it ten times a second; a PC that hangs, or Lunet
//                 stopped): hold the look (as before), fade to dark, or go to a preset
//   rdm_at_start  1: the box looks for the RDM lights on its line at power-up (as before);
//                 0: only when asked, as the search slows the DMX frames down meanwhile
enum { QUIET_HOLD = 0, QUIET_DARK = 1, QUIET_PRESET = 2 };
#define QUIET_FADE_MS   3000u          // dark or a preset comes in this time
#define QUIET_MAX_S     3600u
typedef struct {
    uint8_t  quiet;                    // QUIET_...
    uint8_t  quiet_preset;             // the preset of QUIET_PRESET, 0 to PRESET_SLOTS - 1
    uint16_t quiet_s;                  // 1 to QUIET_MAX_S
    uint8_t  rdm_at_start;
    uint8_t  reserved[3];
    uint32_t crc;                      // over the fields above; erased flash (all ones) fails it
} box_settings_t;

void settings_defaults(box_settings_t *s);
void settings_seal(box_settings_t *s);
bool settings_check(const box_settings_t *s);   // whole, and every field in its range

// One stored copy of the bank, with the count of the save that wrote it. A box keeps
// two copies and writes them in turn: a power cut in the middle of a save spoils the
// copy being written, and the other one, of the save before, is still whole.
typedef struct {
    preset_bank_t bank;
    uint32_t generation;           // 1 for the first save, one more for each save after it
    uint32_t generation_check;     // ~generation: a count left half written does not count
    box_settings_t settings;       // the box's settings, written with the bank (all ones before 3.3)
} preset_copy_t;

void     presets_clear(preset_bank_t *b);
// True when a stored bank is whole and of this version; changes nothing (it may be in flash).
bool     presets_check(const preset_bank_t *b);
// The count of the save of a copy; 0 for one without it (the one copy of a firmware of before).
uint32_t presets_generation(const preset_copy_t *c);
// Which copy to load: the whole one of the later save; 0 or 1, or -1 when neither is whole.
int      presets_newest(const preset_copy_t *a, const preset_copy_t *b);
// Validate a bank read from storage; clears it if magic/version/crc are wrong.
bool     presets_validate(preset_bank_t *b);
void     presets_seal(preset_bank_t *b);  // recompute crc before saving
uint32_t crc32_calc(const uint8_t *data, uint32_t len);
