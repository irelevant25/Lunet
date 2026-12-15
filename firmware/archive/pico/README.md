# The first Pico firmware

The firmware of the first dmxbox, a Raspberry Pi Pico on a perfboard (the first design of box 0), and of a Pico
on a breadboard wired the same way: DMX out of GP0 through a 6N137 optocoupler, the buttons on GP18 and GP19, the
log on GP16 and GP17. `build.cmd` builds it (`build\dmxbox.uf2`), `flash.cmd` puts it onto a Pico in its boot
loader (hold BOOTSEL while plugging it in).

## The box's number: pins to address

Pins GP4 to GP11 give the box a number, as the switch SW1 does on the later boxes: a pin wired to a GND pin of the
Pico counts. The pins are read once, when the box powers up, so change the wires with the box unplugged.

- **No wire:** the box is 192.168.7.1, as the first box always was.
- **A number n:** the box is 10.1.n.1 and gives the computer 10.1.n.2, where Lunet finds it by itself.
- Every box plugged into one computer needs an address of its own: two boxes without wires clash.

| Pin | Pico pin | Counts |
|---|---|---|
| GP4 | 6 | 1 |
| GP5 | 7 | 2 |
| GP6 | 9 | 4 |
| GP7 | 10 | 8 |
| GP8 | 11 | 16 |
| GP9 | 12 | 32 |
| GP10 | 14 | 64 |
| GP11 | 15 | 128 |

The GND pins near them: 3, 8 and 13 (and 18, 23, 28, 33 and 38). Pico pins are counted with the USB socket at the
top: 1 to 20 down the left side, 21 to 40 up the right side; pin 1 is GP0.

| Number | Wires to GND | The box | The computer |
|---|---|---|---|
| none | none | 192.168.7.1 | 192.168.7.2 |
| 1 | GP4 (pin 6) | 10.1.1.1 | 10.1.1.2 |
| 2 | GP5 (pin 7) | 10.1.2.1 | 10.1.2.2 |
| 3 | GP4 and GP5 | 10.1.3.1 | 10.1.3.2 |
| 4 | GP6 (pin 9) | 10.1.4.1 | 10.1.4.2 |
| 5 | GP4 and GP6 | 10.1.5.1 | 10.1.5.2 |
| 6 | GP5 and GP6 | 10.1.6.1 | 10.1.6.2 |
| 7 | GP4, GP5 and GP6 | 10.1.7.1 | 10.1.7.2 |
| 8 | GP7 (pin 10) | 10.1.8.1 | 10.1.8.2 |
| 9 | GP4 and GP7 | 10.1.9.1 | 10.1.9.2 |
| 10 | GP5 and GP7 | 10.1.10.1 | 10.1.10.2 |
| 16 | GP8 (pin 11) | 10.1.16.1 | 10.1.16.2 |
| n | the pins whose counts add up to n | 10.1.n.1 | 10.1.n.2 |

On a breadboard, press the Pico in firmly: a pin that does not touch its strip reads as no wire. A multimeter from
the pin to GND, with the box plugged in, shows 0 V for a wire that counts and 3.3 V for one that does not.

Box 0's newer firmware (`firmware/rp2040`, `boxes/box0/firmware`) reads the same pins from its switch SW1 (switch 1
is GP4, switch 8 is GP11); without a number it is 10.1.0.1, not 192.168.7.1.
