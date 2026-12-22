// The identity of a box: who it is comes from its chip, where it is from its switch.
//
// The USB serial number and the Ethernet addresses of both ends of the box's USB
// network are made from the flash chip's unique 64-bit number, so that two boxes left
// at the same number on their switches are still two USB devices (the desk sees both
// and says that they share a number). The IP addresses (10.1.n.1 and 10.1.n.2) and the
// Art-Net universe come from the switch, as before.
#pragma once
#include <stdint.h>

// serial: "box-" and the 16 hex digits of the chip's number, ended by 0 (21 bytes).
// box_mac, pc_mac: 0x02 (an address made up locally, not bought), then five bytes of
// the chip's number; the box's own ends in an even byte, the computer's in the odd one.
static inline void identity_from_chip(const uint8_t id[8], char serial[21], uint8_t box_mac[6], uint8_t pc_mac[6]) {
    static const char hex[] = "0123456789ABCDEF";
    serial[0] = 'b'; serial[1] = 'o'; serial[2] = 'x'; serial[3] = '-';
    for (int i = 0; i < 8; i++) {
        serial[4 + 2 * i] = hex[id[i] >> 4];
        serial[5 + 2 * i] = hex[id[i] & 0x0F];
    }
    serial[20] = 0;
    box_mac[0] = 0x02;
    for (int i = 0; i < 5; i++) box_mac[1 + i] = id[3 + i];
    box_mac[5] &= 0xFE;
    for (int i = 0; i < 6; i++) pc_mac[i] = box_mac[i];
    pc_mac[5] |= 0x01;
}
