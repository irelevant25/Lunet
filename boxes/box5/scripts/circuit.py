"""The circuit of dmxbox 5: every part and every net. The schematic and the board are made from this list.

dmxbox 5 is the box for the stage (the owner's plan of 2026-12-22): a USB network adapter with one DMX output with
RDM, one DMX input (a console plays the desk) and a USB hub, so that boxes can be chained: computer -> box 1 -> box 2
-> ... Each box is its own adapter on the computer. No MIDI. A Waveshare RP2040-Plus does the work, in two socket
strips; its own USB-C takes a short cable with a USB-C plug from the board (J5), and it makes the board's 3.3 V.

The owner's choices (2026-12-23): every part soldered by hand, through-hole where there is one; the USB sockets of
the box wall are panel sockets on cables with 6-pin JST PH plugs (IN and POWER: a kind whose CC wires have 5.1 kOhm
to ground inside; OUT: a kind with plain CC wires, so the board's own pull-ups say there is 5 V to take); the hub an
FE1.1s (SSOP-28); THVD2410 transceivers (SOIC-8) with PSM712 protection; a printed case. From the first review: a
soft start on OUT (H1) and a 1 MOhm high-voltage resistor between the two grounds (H9). From the second (2026-12-24):
1 kOhm from POWER's 5 V to ground (R51), the hub that always says it has its own power (R48), protection of the
three USB sockets against static (D8, D9, D10), and D+ and D- of IN and OUT laid by hand (make_board.py).

The parts that do what box 4's do keep box 4's names (Q1 to Q4, U2, U5 to U12 ...), and box 0's DMX side keeps
box 0's through-hole values.

Who fits each part (PARTS[ref]["by"]):
  user  you solder it (every part: the board comes bare)
  none  nothing to fit (holes)

Pins: the module's from KiCad's symbol of the Pico (MCU_Module:RaspberryPi_Pico: the RP2040-Plus has the Pico's
pins; Waveshare's schematic, boxes/datasheets/RP2040_Plus.pdf), the FE1.1s from KiCad's symbol and its datasheet
(Terminus, Rev. 1.0: REXT 2.7 kOhm 1 %, 10 uF on VD33_O and VD18_O, the crystal's load capacitors inside), the
6N137 and the THVD2410 (MAX485 pins) as on box 4, the Recom RKK-0505S/H as on box 0, AO3401A (SOT-23: 1 G, 2 S,
3 D), 2N7000 (TO-92: 1 S, 2 G, 3 D). The JST PH headers are drawn in two rows of the schematic (J1 to J3 odd pins
on one side, even on the other; J5 pins 1 and 2 on one side, 4 and 3 on the other), so that their 5 V and ground
stand apart from the data; on the board they are one row. The plugs: pin 1 red 5 V,
2 black GND, 3 white D-, 4 blue D+, 5 green CC1, 6 yellow CC2, by the colors such panel cables give their wires
(check the order on the cable before plugging in).
"""

RES = "Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P7.62mm_Horizontal"
RES_HV = "Resistor_THT:R_Axial_DIN0414_L11.9mm_D4.5mm_P15.24mm_Horizontal"
CER = "Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P5.00mm"
ELKO = "Capacitor_THT:CP_Radial_D5.0mm_P2.00mm"
ELKO_BIG = "Capacitor_THT:CP_Radial_D6.3mm_P2.50mm"
DIP8 = "Package_DIP:DIP-8_W7.62mm_Socket"
SOIC8 = "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm"
SOT23 = "Package_TO_SOT_SMD:SOT-23"
SOT23_6 = "Package_TO_SOT_SMD:SOT-23-6"
JST6 = "Connector_JST:JST_PH_B6B-PH-K_1x06_P2.00mm_Vertical"
JST4 = "Connector_JST:JST_PH_B4B-PH-K_1x04_P2.00mm_Vertical"
HEADER3 = "Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical"


def R(value, desc, fp=RES):
    return {"sym": "Device:R_Small", "fp": fp, "value": value, "lcsc": "", "by": "user", "desc": desc}


def C(value, desc, fp=CER, sym="Device:C_Small"):
    return {"sym": sym, "fp": fp, "value": value, "lcsc": "", "by": "user", "desc": desc}


def part(sym, fp, value, desc, by="user"):
    return {"sym": sym, "fp": fp, "value": value, "lcsc": "", "by": by, "desc": desc}


PARTS = {
    # the module, in two 1 x 20 socket strips
    "U1": part("MCU_Module:RaspberryPi_Pico", "Module:RaspberryPi_Pico_Common_THT", "Waveshare RP2040-Plus",
               "Waveshare RP2040-Plus (4 or 16 MB) in two 1 x 20 socket strips: the Pico's pins; its USB-C takes J5's "
               "cable, its 3.3 V feeds the board"),
    "J5": part("Connector_Generic:Conn_02x02_Counter_Clockwise", JST4, "MODULE USB",
               "JST PH 4-pin header for a short cable with a USB-C plug into the module: 1 5 V, 2 GND, 3 D-, 4 D+"),
    "J7": part("Connector_Generic:Conn_01x03", HEADER3, "SERVICE", "service pins: GND, RUN, LOG"),
    # USB: in (computer or the box before), out (the next box), power (an optional charger): panel sockets on cables
    "J1": part("Connector_Generic:Conn_02x03_Odd_Even", JST6, "USB IN",
               "JST PH 6-pin header for the IN panel socket (computer, or OUT of the box before); its cable has CC "
               "to ground"),
    "J2": part("Connector_Generic:Conn_02x03_Odd_Even", JST6, "USB OUT",
               "JST PH 6-pin header for the OUT panel socket (IN of the next box); a cable with plain CC wires"),
    "J3": part("Connector_Generic:Conn_02x03_Odd_Even", JST6, "USB POWER",
               "JST PH 6-pin header for the POWER panel socket (an optional 5 V charger for this box and the ones "
               "after it); its cable has CC to ground"),
    "R5": R("33k", "OUT: CC1 pull-up, tells the next box it may take 5 V"),
    "R6": R("33k", "OUT: CC2 pull-up"),
    "R7": R("1k", "OUT: CC1 to the RP2040 (sees whether a box is plugged in)"),
    "R8": R("1k", "OUT: CC2 to the RP2040"),
    # static at the sockets goes to ground before the hub: the data and the 5 V of IN and OUT, the 5 V of POWER
    "D8": part("Power_Protection:USBLC6-2SC6", SOT23_6, "USBLC6-2SC6", "protection of IN's data and 5 V against static"),
    "D9": part("Power_Protection:USBLC6-2SC6", SOT23_6, "USBLC6-2SC6", "protection of OUT's data and 5 V against static"),
    "D10": part("Device:D_Zener", "Diode_THT:D_DO-15_P10.16mm_Horizontal", "SA5.0A",
                "protection of POWER's 5 V (a 5 V suppressor diode, one way)"),
    # where the 5 V comes from: POWER wins over IN; OUT is switched on by the RP2040, softly
    "Q1": part("Transistor_FET:AO3401A", SOT23, "AO3401A", "5 V from IN, off while a charger is on POWER"),
    "R9": R("1k", "Q1 gate from POWER's 5 V"),
    "R10": R("100k", "Q1 gate to ground: on when POWER is empty"),
    "R51": R("1k", "POWER's 5 V to ground: what leaks back through D1 stays under 2 V, so Q1 stays on without a "
                   "charger; empties C2 when one is pulled out"),
    "D1": part("Device:D_Schottky", "Diode_THT:D_DO-201AD_P15.24mm_Horizontal", "1N5822",
               "5 V from POWER (Schottky, 3 A)"),
    "Q2": part("Transistor_FET:AO3401A", SOT23, "AO3401A", "OUT switch, first half"),
    "Q3": part("Transistor_FET:AO3401A", SOT23, "AO3401A", "OUT switch, second half: no current back from OUT"),
    "R11": R("100k", "OUT switch off unless driven"),
    "Q4": part("Transistor_FET:2N7000", "Package_TO_SOT_THT:TO-92_Inline", "2N7000", "turns the OUT switch on"),
    "R12": R("100k", "OUT switch off while the RP2040 starts"),
    "R42": R("22k", "soft start of OUT, with C37: the switch's gates go down slowly"),
    "C37": C("100n", "soft start of OUT: OUT's 5 V rises in about 3 ms, and the next box draws tens of mA, not amps"),
    "R13": R("47k", "empties OUT's 5 V after it is switched off"),
    "C1": C("4.7u", "IN 5 V"),
    "C2": C("4.7u", "POWER 5 V"),
    "C3": C("47u", "+5V", fp=ELKO_BIG, sym="Device:C_Polarized_Small"),
    "C4": C("100n", "+5V"),
    "C5": C("4.7u", "OUT 5 V"),
    # the USB hub: port 1 OUT, port 2 the module; it knows whether a computer is there (VBUSM). It always says it has
    # its own power (BUSJ high), charger or not: a hub that lives off the cable may not hang behind another one, and
    # Windows keeps to that, so a chain of boxes would end at the second
    "U2": part("Interface_USB:FE1.1s", "Package_SO:SSOP-28_3.9x9.9mm_P0.635mm", "FE1.1s",
               "USB 2.0 hub (Terminus FE1.1s, SSOP-28): port 1 OUT, port 2 the module"),
    "Y2": part("Device:Crystal", "Crystal:Crystal_HC49-4H_Vertical", "12MHz HC-49/S",
               "hub clock (the FE1.1s has the load capacitors inside)"),
    "R43": R("2.7k 1%", "hub's bias reference (REXT)"),
    "C9": C("100n", "hub VDD5"),
    "C10": C("10u", "hub's own 3.3 V (VD33_O): 10 uF, as the datasheet asks"),
    "C11": C("100n", "hub's own 3.3 V"),
    "C38": C("10u", "hub's own 1.8 V (VD18_O): 10 uF, as the datasheet asks"),
    "C39": C("100n", "hub's own 1.8 V"),
    "R44": R("10k", "hub reset (XRSTJ) high: its own power-on reset does it"),
    "R45": R("10k", "hub over-current input (OVCJ) high: OUT has its own switch"),
    "R46": R("10k", "hub VBUSM from IN: it connects only while a computer is there"),
    "R47": R("100k", "hub VBUSM to ground without a computer"),
    "R48": R("10k", "hub BUSJ to its own 3.3 V: it says it has its own power, so boxes chain without a charger too"),
    # LEDs
    "D4": part("Device:LED_Small", "LED_THT:LED_D3.0mm", "green", "USB: on = computer"),
    "D5": part("Device:LED_Small", "LED_THT:LED_D3.0mm", "yellow", "DMX"),
    "D6": part("Device:LED_Small", "LED_THT:LED_D3.0mm", "red", "RDM"),
    "R21": R("100", "green LED"),
    "R22": R("330", "yellow LED"),
    "R23": R("330", "red LED"),
    # the box number
    "SW1": part("Switch:SW_DIP_x08", "Button_Switch_THT:SW_DIP_SPSTx08_Piano_10.8x21.88mm_W7.62mm_P2.54mm",
                "DPL08", "box number 1 to 255 (piano DIP switch with 8 keys at the board edge)"),
    # DMX with RDM, isolated (box 0's side, with box 4's THVD2410 and PSM712)
    "U5": part("dmxbox5:DCDC_RKK", "dmxbox5:Converter_DCDC_RECOM_RKK_SIP7", "RKK-0505S/H",
               "isolated 5 V, 1 W, 4 kV (Recom RKK-0505S/H, SIP7 with 4 pins)"),
    "C26": C("100n", "DC-DC input (the module has its own input filter)"),
    "C29": C("10u", "isolated 5 V", fp=ELKO, sym="Device:C_Polarized_Small"),
    "R33": R("270", "base load of the DC-DC module: its output stays near 5 V when the lines rest"),
    "R50": R("1M HV", "between the grounds (high voltage, 1.6 kV or more: Vishay VR25 or VR37): static on the DMX "
                      "side drains to GND instead of jumping the gap", fp=RES_HV),
    "U6": part("Isolator:6N137", DIP8, "6N137", "DMX send"),
    "U7": part("Isolator:6N137", DIP8, "6N137", "DMX direction: send or listen for RDM"),
    "U8": part("Isolator:6N137", DIP8, "6N137", "DMX receive: RDM answers"),
    "R24": R("180", "U6 LED"),
    "R25": R("1k", "U6 output pull-up"),
    "R26": R("180", "U7 LED"),
    "R27": R("1k", "U7 output pull-up: sends when the RP2040 is off"),
    "R28": R("390", "U8 LED"),
    "R29": R("1k", "U8 output pull-up"),
    "C30": C("100n", "U6"),
    "C31": C("100n", "U7"),
    "C32": C("100n", "U8"),
    "U9": part("Interface_UART:MAX485E", SOIC8, "THVD2410DR",
               "RS-485 transceiver (TI THVD2410: MAX485 pins, takes up to 70 V on A and B)"),
    "C33": C("100n", "U9"),
    "R30": R("470", "RDM line bias: Data+ up"),
    "R31": R("120", "line termination at the box"),
    "R32": R("470", "RDM line bias: Data- down"),
    "D2": part("Diode:SM712_SOT23", SOT23, "PSM712", "protection of the DMX line (made for RS-485)"),
    "J4": part("Connector_Generic:Conn_01x03", HEADER3, "DMX OUT",
               "pin header to the DMX OUT socket (XLR 3-pin female) in the box wall: pin n = XLR pin n "
               "(1 common, 2 Data-, 3 Data+)"),
    # DMX IN, on the same isolated side: a receiver that never drives the line, its line bias and end (so an open
    # socket reads as a resting line), protection, and an optocoupler to the RP2040
    "U11": part("Interface_UART:MAX485E", SOIC8, "THVD2410DR",
                "RS-485 receiver of DMX IN (THVD2410, up to 70 V on A and B; DE and /RE low: it only listens)"),
    "C35": C("100n", "U11"),
    "R39": R("470", "DMX IN line bias: Data+ up"),
    "R40": R("120", "DMX IN: the end of the console's line"),
    "R41": R("470", "DMX IN line bias: Data- down"),
    "D7": part("Diode:SM712_SOT23", SOT23, "PSM712", "protection of the DMX IN line"),
    "U12": part("Isolator:6N137", DIP8, "6N137", "DMX IN to the RP2040"),
    "R37": R("390", "U12 LED"),
    "R38": R("1k", "U12 output pull-up"),
    "C36": C("100n", "U12"),
    "J8": part("Connector_Generic:Conn_01x03", HEADER3, "DMX IN",
               "pin header to the DMX IN socket (XLR 3-pin male) in the box wall: pin n = XLR pin n "
               "(1 common, 2 Data-, 3 Data+)"),
    # holes for M3 screws
    "H1": part("Mechanical:MountingHole", "MountingHole:MountingHole_3.2mm_M3", "M3", "screw", by="none"),
    "H2": part("Mechanical:MountingHole", "MountingHole:MountingHole_3.2mm_M3", "M3", "screw", by="none"),
    "H3": part("Mechanical:MountingHole", "MountingHole:MountingHole_3.2mm_M3", "M3", "screw", by="none"),
    "H4": part("Mechanical:MountingHole", "MountingHole:MountingHole_3.2mm_M3", "M3", "screw", by="none"),
}


def _jst_usb(ref, vbus, dm=None, dp=None, cc1=None, cc2=None):
    """The six pins of a panel socket's JST PH plug: 5 V, ground, and D-, D+, CC1, CC2 where they are used. Pairs of
    data nets end in - and +, as KiCad knows them."""
    nets = {vbus: [f"{ref}.1"], "GND": [f"{ref}.2"]}
    for pin, net in ((3, dm), (4, dp), (5, cc1), (6, cc2)):
        if net:
            nets[net] = [f"{ref}.{pin}"]
    return nets


def _merge(*groups):
    out = {}
    for g in groups:
        for net, pins in g.items():
            out.setdefault(net, []).extend(pins)
    return out


# The module's GPIOs by job (GPIO numbers; the firmware's boxes/box5/firmware/box.h uses the same). The supply
# reading needs no pin of the board: the RP2040-Plus has VSYS / 3 on GPIO 29 itself (its R2 and R8).
GPIO = {
    0: "OUT_EN",        # high = 5 V on OUT
    1: "LED_USB",
    2: "LED_DMX",
    3: "LED_RDM",
    4: "N1", 5: "N2", 6: "N4", 7: "N8", 8: "N16", 9: "N32", 10: "N64", 11: "N128",   # box number
    12: "LOG_TX",       # UART0 TX: service log, 250000 baud
    13: "DMX_RX",       # UART0 RX: RDM answers
    14: "DMX_TX",       # PIO: DMX and RDM out
    15: "DMX_DE",       # low = listen (RDM), high = send
    16: "DMX_IN",       # PIO: DMX IN (what a console sends)
    26: "CC1_SENSE",    # ADC0
    27: "CC2_SENSE",    # ADC1
}
PICO_GPIO_PIN = {0: 1, 1: 2, 2: 4, 3: 5, 4: 6, 5: 7, 6: 9, 7: 10, 8: 11, 9: 12, 10: 14, 11: 15, 12: 16, 13: 17,
                 14: 19, 15: 20, 16: 21, 17: 22, 18: 24, 19: 25, 20: 26, 21: 27, 22: 29, 26: 31, 27: 32, 28: 34}

NETS = _merge(
    _jst_usb("J1", "VBUS_IN", "USB_IN_D-", "USB_IN_D+"),
    _jst_usb("J2", "VBUS_OUT", "USB_OUT_D-", "USB_OUT_D+", "CC1_OUT", "CC2_OUT"),
    _jst_usb("J3", "VBUS_PWR"),
    {
        "GND": ["U1.3", "U1.8", "U1.13", "U1.18", "U1.23", "U1.28", "U1.38", "J5.2", "J7.1",
                "R10.2", "Q4.1", "R12.2", "R13.2", "C1.2", "C2.2", "C3.2", "C4.2", "C5.2",
                "U2.1", "C9.2", "C10.2", "C11.2", "C38.2", "C39.2", "R43.2", "R47.2",
                "D8.2", "D9.2", "D10.2", "R51.2",
                "D4.1", "D5.1", "D6.1",
                "SW1.1", "SW1.2", "SW1.3", "SW1.4", "SW1.5", "SW1.6", "SW1.7", "SW1.8",
                "U5.2", "C26.2", "U8.5", "C32.2", "U12.5", "C36.2", "R50.1"],
        # the power path
        "VBUS_IN": ["Q1.3", "C1.1", "R46.1", "D8.5"],
        "VBUS_PWR": ["R9.1", "D1.2", "C2.1", "R51.1", "D10.1"],
        "Q1_G": ["Q1.1", "R9.2", "R10.1"],
        "+5V": ["Q1.2", "D1.1", "Q2.3", "C3.1", "C4.1", "U2.20", "C9.1", "J5.1",
                "U5.1", "C26.1", "U8.8", "U8.7", "C32.1", "U12.8", "U12.7", "C36.1"],
        "OUT_G": ["Q2.1", "Q3.1", "R11.1", "R42.1", "C37.1"],
        "OUT_S": ["Q2.2", "Q3.2", "R11.2"],
        "OUT_DRV": ["R42.2", "Q4.3"],
        "OUT_EN": ["Q4.2", "R12.1"],
        "VBUS_OUT": ["Q3.3", "R13.1", "C5.1", "C37.2", "D9.5"],
        "CC1_OUT": ["R5.1", "R7.1"], "CC2_OUT": ["R6.1", "R8.1"],
        "CC1_SENSE": ["R7.2"], "CC2_SENSE": ["R8.2"],
        # the module's own 3.3 V for the board
        "+3V3": ["U1.36", "R5.2", "R6.2", "R24.1", "R26.1", "R29.1", "R38.1"],
        "RUN": ["U1.30", "J7.2"],
        "LOG_TX": ["J7.3"],
        # the hub
        "HUB_3V3": ["U2.21", "U2.13", "C10.1", "C11.1", "R44.1", "R45.1", "R48.1"],
        "HUB_1V8": ["U2.12", "U2.28", "C38.1", "C39.1"],
        "HUB_REXT": ["U2.14", "R43.1"],
        "HUB_XI": ["U2.3", "Y2.1"],
        "HUB_XO": ["U2.2", "Y2.2"],
        "HUB_RST": ["U2.17", "R44.2"],
        "HUB_OVC": ["U2.26", "R45.2"],
        "HUB_VBUSM": ["U2.18", "R46.2", "R47.1"],
        "HUB_BUSJ": ["U2.19", "R48.2"],
        "USB_IN_D-": ["D8.3", "D8.4", "U2.15"], "USB_IN_D+": ["D8.1", "D8.6", "U2.16"],
        "USB_OUT_D-": ["D9.3", "D9.4", "U2.10"], "USB_OUT_D+": ["D9.1", "D9.6", "U2.11"],
        "MOD_USB_D-": ["U2.8", "J5.3"], "MOD_USB_D+": ["U2.9", "J5.4"],
        # LEDs
        "LED_USB": ["R21.1"], "LED_USB_A": ["R21.2", "D4.2"],
        "LED_DMX": ["R22.1"], "LED_DMX_A": ["R22.2", "D5.2"],
        "LED_RDM": ["R23.1"], "LED_RDM_A": ["R23.2", "D6.2"],
        # box number: the key between pins k and 17-k joins pin 17-k to ground. The switch lies with its keys
        # at the board's top edge and its pin 1 at the right, so the leftmost key (pins 8 and 9) adds 1, as on box 0
        "N1": ["SW1.9"], "N2": ["SW1.10"], "N4": ["SW1.11"], "N8": ["SW1.12"],
        "N16": ["SW1.13"], "N32": ["SW1.14"], "N64": ["SW1.15"], "N128": ["SW1.16"],
        # DMX, the module's side
        "DMX_TX": ["U6.3"], "DMX_TX_LED": ["R24.2", "U6.2"],
        "DMX_DE": ["U7.3"], "DMX_DE_LED": ["R26.2", "U7.2"],
        "DMX_RX": ["U8.6", "R29.2"],
        "DMX_IN": ["U12.6", "R38.2"],
        # DMX, the isolated side
        "+5V_ISO": ["U5.7", "C29.1", "R33.1", "U6.8", "U6.7", "C30.1", "R25.1", "U7.8", "U7.7", "C31.1", "R27.1",
                    "R28.1", "U9.8", "C33.1", "R30.1", "R37.1", "U11.8", "C35.1", "R39.1"],
        "GND_ISO": ["U5.5", "C29.2", "R33.2", "U6.5", "C30.2", "U7.5", "C31.2", "U9.5", "C33.2", "R32.2", "D2.3",
                    "J4.1", "U11.5", "U11.2", "U11.3", "U11.4", "C35.2", "R41.2", "D7.3", "J8.1", "R50.2"],
        "DMX_DI": ["U6.6", "R25.2", "U9.4"],
        "DMX_DE_ISO": ["U7.6", "R27.2", "U9.2", "U9.3"],
        "DMX_RO_LED": ["R28.2", "U8.2"],
        "DMX_RO": ["U8.3", "U9.1"],
        "DMX_A": ["U9.6", "R30.2", "R31.1", "D2.1", "J4.3"],
        "DMX_B": ["U9.7", "R31.2", "R32.1", "D2.2", "J4.2"],
        "DMX_IN_RO_LED": ["R37.2", "U12.2"],
        "DMX_IN_RO": ["U12.3", "U11.1"],
        "DMX_IN_A": ["U11.6", "R39.2", "R40.1", "D7.1", "J8.3"],
        "DMX_IN_B": ["U11.7", "R40.2", "R41.1", "D7.2", "J8.2"],
    },
    # the module's GPIOs
    {net: [f"U1.{PICO_GPIO_PIN[g]}"] for g, net in GPIO.items()},
)

# Pins that join nothing (they get a no-connect mark in the schematic)
NO_CONNECT = (
    [f"U1.{PICO_GPIO_PIN[g]}" for g in PICO_GPIO_PIN if g not in GPIO]
    + ["U1.33", "U1.35", "U1.37", "U1.39", "U1.40",   # AGND (joined to GND on the module), ADC_VREF, 3V3_EN, VSYS, VBUS
       "U1.41", "U1.42", "U1.43"]                       # the debug pads: the module has a header of its own
    + ["J1.5", "J1.6", "J3.3", "J3.4", "J3.5", "J3.6"]   # IN's and POWER's CC: 5.1 kOhm in their cables; POWER has no data
    + [f"U2.{p}" for p in (4, 5, 6, 7, 22, 23, 24, 25, 27)]   # hub ports 3 and 4, its LEDs, PWRJ, TESTJ (own pull-up)
    + ["U6.1", "U6.4", "U7.1", "U7.4", "U8.1", "U8.4", "U12.1", "U12.4"]
)

# Nets of the isolated DMX side: they stay right of the isolation gap on the board
ISOLATED = {"+5V_ISO", "GND_ISO", "DMX_DI", "DMX_DE_ISO", "DMX_RO_LED", "DMX_RO", "DMX_A", "DMX_B",
            "DMX_IN_RO_LED", "DMX_IN_RO", "DMX_IN_A", "DMX_IN_B"}

# The custom symbol of the DC-DC module (not in KiCad's libraries): Recom's RKK-0505S/H pins
DCDC_NAME = "DCDC_RKK"
DCDC_PINS = [("1", "+VIN", "power_in"), ("2", "-VIN", "power_in"), ("5", "-VO", "passive"),
             ("7", "+VO", "power_out")]
DCDC_DESCRIPTION = "Isolated DC-DC 5 V to 5 V, 1 W, 4 kV, SIP7 with 4 pins: Recom RKK-0505S/H"


def check():
    """The list itself: no pin twice, every net has two pins or more, every part is used."""
    problems = []
    seen = {}
    for net, pins in NETS.items():
        for p in pins:
            if p in seen:
                problems.append(f"{p} is in {seen[p]} and in {net}")
            seen[p] = net
        if len(pins) < 2:
            problems.append(f"net {net} has only {pins}")
    for p in NO_CONNECT:
        if p in seen:
            problems.append(f"{p} is marked free but is in {seen[p]}")
    for ref, d in PARTS.items():
        if d["sym"].startswith("Mechanical:"):
            continue
        if not any(p.split(".")[0] == ref for p in seen):
            problems.append(f"{ref} has no pin in any net")
    for net, pins in NETS.items():
        for p in pins:
            if p.split(".")[0] not in PARTS:
                problems.append(f"{p} in {net}: no such part")
    return problems


if __name__ == "__main__":
    found = check()
    print("\n".join(found) if found else f"{len(PARTS)} parts, {len(NETS)} nets, "
          f"{sum(map(len, NETS.values()))} pins, fine")
