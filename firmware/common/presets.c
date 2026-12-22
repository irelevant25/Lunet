#include "presets.h"
#include <stddef.h>
#include <string.h>

uint32_t crc32_calc(const uint8_t *data, uint32_t len) {
    uint32_t crc = 0xFFFFFFFFu;
    for (uint32_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (int k = 0; k < 8; k++)
            crc = (crc >> 1) ^ (0xEDB88320u & (uint32_t)-(int32_t)(crc & 1u));
    }
    return ~crc;
}

void presets_clear(preset_bank_t *b) {
    memset(b, 0, sizeof *b);
    b->magic = PRESET_MAGIC;
    b->version = PRESET_VERSION;
    presets_seal(b);
}

void presets_seal(preset_bank_t *b) {
    b->crc = crc32_calc(&b->data[0][0], sizeof b->data);
}

void settings_defaults(box_settings_t *s) {
    memset(s, 0, sizeof *s);
    s->quiet = QUIET_HOLD;
    s->quiet_s = 10;
    s->rdm_at_start = 1;
    settings_seal(s);
}

void settings_seal(box_settings_t *s) {
    s->crc = crc32_calc((const uint8_t *)s, (uint32_t)offsetof(box_settings_t, crc));
}

bool settings_check(const box_settings_t *s) {
    return s->crc == crc32_calc((const uint8_t *)s, (uint32_t)offsetof(box_settings_t, crc)) &&
           s->quiet <= QUIET_PRESET && s->quiet_preset < PRESET_SLOTS && s->quiet_s >= 1 &&
           s->quiet_s <= QUIET_MAX_S && s->rdm_at_start <= 1;
}

bool presets_check(const preset_bank_t *b) {
    return b->magic == PRESET_MAGIC && b->version == PRESET_VERSION &&
           b->crc == crc32_calc(&b->data[0][0], sizeof b->data);
}

uint32_t presets_generation(const preset_copy_t *c) {
    return c->generation_check == ~c->generation ? c->generation : 0u;
}

int presets_newest(const preset_copy_t *a, const preset_copy_t *b) {
    bool whole_a = presets_check(&a->bank), whole_b = presets_check(&b->bank);
    if (!whole_a && !whole_b) return -1;
    if (!whole_b) return 0;
    if (!whole_a) return 1;
    return presets_generation(b) > presets_generation(a) ? 1 : 0;
}

bool presets_validate(preset_bank_t *b) {
    if (b->magic == PRESET_MAGIC && b->version == PRESET_VERSION &&
        b->crc == crc32_calc(&b->data[0][0], sizeof b->data))
        return true;
    presets_clear(b);
    return false;
}
