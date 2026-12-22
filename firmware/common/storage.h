// Where the box keeps its presets and its settings: storage_flash.c of each box.
#pragma once
#include <stdbool.h>
#include "presets.h"

// Always yields a valid bank (maybe empty) and valid settings (the usual ones when none are stored).
void storage_load(preset_bank_t *b, box_settings_t *s);
bool storage_save(const preset_bank_t *b, const box_settings_t *s);
