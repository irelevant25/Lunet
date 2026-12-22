#!/bin/sh
# Installs Lunet from the folder this script is in (the unpacked lunet-linux-arm64.tar.gz or
# lunet-linux-x64.tar.gz) on Raspberry Pi OS (64-bit) or another Linux with systemd, or puts a newer
# version in place of the one there is:
#
#   sudo ./install.sh            the desk as a service that starts with the computer, LAN on
#   sudo ./install.sh --screen   and the desk full screen on the computer's own screen (Chromium)
#   sudo ./install.sh --remove   takes Lunet away again, and its users; the shows, settings and sounds stay
#   sudo ./install.sh --password       says the LAN password and the addresses (a desk without a screen)
#   sudo ./install.sh --new-password   makes a new LAN password: every phone gives it again
#
# The program goes to /opt/lunet, the shows, settings and sounds to /var/lib/lunet, the home of the
# user "lunet" the service runs as. Phones, tablets and PCs in the network open the desk at port 5080
# with the LAN password, which this script says at its end.

set -eu

here=$(cd "$(dirname "$0")" && pwd)
target=/opt/lunet
data=/var/lib/lunet
units=/etc/systemd/system
screen_bin=/usr/lib/lunet-screen
autostart=/etc/xdg/autostart/lunet-screen.desktop
password_file=$data/.local/share/Lunet/lan-password.txt
page=http://localhost:5080

say() { printf '[lunet] %s\n' "$*"; }
fail() { printf '[lunet] %s\n' "$*" >&2; exit 1; }

screen=no
mode=install
for arg in "$@"; do
    case "$arg" in
        --screen) screen=yes ;;
        --remove) mode=remove ;;
        --password) mode=password ;;
        --new-password) mode=new-password ;;
        -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
        *) fail "Not known: $arg. It takes --screen, --remove, --password or --new-password." ;;
    esac
done

[ "$(id -u)" -eq 0 ] || fail "It needs root: sudo ./install.sh"
command -v systemctl >/dev/null 2>&1 || fail "This Linux has no systemd, which keeps Lunet running."

# ---- taking it away ----

if [ "$mode" = remove ]; then
    for unit in lunet-screen.service lunet.service; do
        systemctl disable --now "$unit" >/dev/null 2>&1 || true
        rm -f "$units/$unit"
    done
    systemctl daemon-reload
    rm -rf "$target" "$screen_bin"
    rm -f "$autostart"
    # its two users go too. The home of "lunet" stays (the shows), given to root and closed first: a user made
    # later may get the number "lunet" had, and with it the LAN password and the key of the cookies. That of the
    # screen's browser goes.
    if id -u lunet-screen >/dev/null 2>&1; then
        userdel -r lunet-screen >/dev/null 2>&1 || userdel lunet-screen || true
    fi
    rm -rf /var/lib/lunet-screen
    if [ -d "$data" ]; then
        chown -hR root:root "$data"
        chmod 0700 "$data"
    fi
    if id -u lunet >/dev/null 2>&1; then
        userdel lunet || true
    fi
    say "Lunet is gone. The shows, settings and sounds stay in $data, which only root can read now; delete it to have them gone too."
    exit 0
fi

# ---- the password of a desk without a screen ----

# The files in the home of "lunet" are read and written as lunet, never as root: a link that user put there must give
# root's rights to nothing (it is the user a broken desk would run as).
as_lunet() {
    command -v runuser >/dev/null 2>&1 || fail "This needs runuser (util-linux)."
    runuser -u lunet -- "$@"
}

# The addresses of the desk in the network and its LAN password, as at the end of an install.
tell_password() {
    say "In this network, open the desk on a phone, tablet or PC:"
    for address in $(hostname -I 2>/dev/null || true); do
        case "$address" in
            *:*) ;;   # IPv6: the IPv4 addresses are easier to type
            192.168.7.*|10.1.*) ;;   # the cable of a dmxbox
            *) say "    http://$address:5080" ;;
        esac
    done
    password=$(as_lunet head -n 1 "$password_file" 2>/dev/null || true)
    if [ -n "$password" ]; then
        say "LAN password: $password"
    else
        say "The desk has made no LAN password yet: it makes one when it starts."
    fi
}

if [ "$mode" = password ]; then
    tell_password
    exit 0
fi

if [ "$mode" = new-password ]; then
    as_lunet test -f "$password_file" || fail "There is no LAN password yet: the desk makes one when it starts."
    # The desk makes a new password, and a new key for the cookies, when the file has none: the address chosen for
    # LAN (its third line, kept only when it is an address) stays. Every phone gives the new password.
    systemctl stop lunet.service >/dev/null 2>&1 || true
    chosen=$(as_lunet sed -n '3p' "$password_file")
    case "$chosen" in
        *[!0-9A-Fa-f.:]*) chosen="" ;;
    esac
    as_lunet sh -c 'printf "%s\n%s\n%s\n" "-" "-" "$1" > "$2" && rm -f "$3"' sh "$chosen" "$password_file" "$(dirname "$password_file")/lan-devices.json"
    systemctl start lunet.service
    tries=0
    until [ "$(as_lunet head -n 1 "$password_file" 2>/dev/null)" != "-" ]; do
        tries=$((tries + 1))
        [ "$tries" -lt 60 ] || fail "The desk did not make a new password within a minute: journalctl -u lunet says why."
        sleep 1
    done
    say "A new LAN password: every phone and tablet gives it again."
    tell_password
    exit 0
fi

# ---- the program ----

[ -x "$here/lunet" ] || [ -f "$here/lunet" ] || fail "There is no program \"lunet\" beside this script: run it in the unpacked folder."
built_for=$(cat "$here/arch" 2>/dev/null || echo unknown)
case "$(uname -m)" in
    aarch64|arm64) machine=arm64 ;;
    x86_64|amd64) machine=x64 ;;
    *) machine=$(uname -m) ;;
esac
if [ "$built_for" != "$machine" ]; then
    case "$machine" in
        armv6l|armv7l) fail "Lunet needs a 64-bit Linux: Raspberry Pi OS (64-bit) on a Raspberry Pi 3, 4 or 5." ;;
        *) fail "This is Lunet for $built_for, and this computer is $machine: take lunet-linux-$machine.tar.gz." ;;
    esac
fi

# What the desk needs from the system and Raspberry Pi OS has: OpenSSL (.NET), the certificates of the web
# (the updates of the About tab), and ALSA's library (sounds, sound to light, MIDI). A smaller Debian may lack
# them. Debian 13 and Ubuntu 24.04 name two of the packages with "t64".
needed=""
if ! ldconfig -p 2>/dev/null | grep -q 'libssl\.so\.3'; then
    needed="libssl"
fi
if [ ! -e /etc/ssl/certs/ca-certificates.crt ]; then
    needed="$needed ca-certificates"
fi
if ! ldconfig -p 2>/dev/null | grep -q 'libasound\.so\.2'; then
    needed="$needed alsa"
fi
if [ -n "$needed" ]; then
    command -v apt-get >/dev/null 2>&1 || fail "Lunet needs OpenSSL 3, ca-certificates and ALSA (libasound2); install them first."
    say "Installing what the desk needs:$needed..."
    apt-get update -qq
    case "$needed" in
        *libssl*) apt-get install -y -qq --no-install-recommends libssl3t64 >/dev/null 2>&1 \
            || apt-get install -y -qq --no-install-recommends libssl3 >/dev/null ;;
    esac
    case "$needed" in
        *ca-certificates*) apt-get install -y -qq --no-install-recommends ca-certificates >/dev/null ;;
    esac
    case "$needed" in
        *alsa*) apt-get install -y -qq --no-install-recommends libasound2t64 >/dev/null 2>&1 \
            || apt-get install -y -qq --no-install-recommends libasound2 >/dev/null ;;
    esac
fi

# The user the desk runs as, at home in the folder of the shows: sound cards and MIDI ports (audio),
# USB DMX interfaces (dialout).
if ! id -u lunet >/dev/null 2>&1; then
    useradd --system --home-dir "$data" --create-home --shell /usr/sbin/nologin --comment "Lunet lighting desk" lunet
    say "Made the user lunet, at home in $data."
fi
for group in audio dialout; do
    if getent group "$group" >/dev/null 2>&1; then
        usermod -aG "$group" lunet
    fi
done
# Its home only it can read: the LAN password and the key of the cookies are there. Everything in it is its
# own (a user made anew after --remove may have another number).
mkdir -p "$data/tmp"
chown -hR lunet:lunet "$data"
chmod 0700 "$data"

systemctl stop lunet.service >/dev/null 2>&1 || true
if [ "$here" != "$target" ]; then
    rm -rf "$target.new"
    mkdir -p "$target.new"
    cp -R "$here/." "$target.new/"
    rm -rf "$target"
    mv "$target.new" "$target"
fi
chmod 0755 "$target/lunet" "$target/install.sh"
install -m 0644 "$target/lunet.service" "$units/lunet.service"
systemctl daemon-reload
systemctl enable --quiet lunet.service
systemctl start lunet.service
say "Lunet $(cat "$target/version" 2>/dev/null || echo) is in $target and runs as a service."

# ---- the screen ----

if [ "$screen" = yes ]; then
    command -v apt-get >/dev/null 2>&1 || fail "The screen needs apt-get (Raspberry Pi OS, Debian, Ubuntu)."
    if systemctl is-enabled display-manager.service >/dev/null 2>&1; then
        desktop=yes
    else
        desktop=no
    fi

    say "Installing the browser for the screen (this takes a while the first time)..."
    apt-get update -qq
    if [ "$desktop" = no ]; then
        apt-get install -y -qq --no-install-recommends cage >/dev/null
    fi
    apt-get install -y -qq --no-install-recommends chromium-browser >/dev/null 2>&1 \
        || apt-get install -y -qq --no-install-recommends chromium >/dev/null
    browser=$(command -v chromium-browser || command -v chromium || true)
    [ -n "$browser" ] || fail "No Chromium could be installed."

    if [ "$desktop" = yes ]; then
        # A desktop: the browser full screen as the desktop starts, for whoever logs in.
        mkdir -p "$(dirname "$autostart")"
        cat > "$autostart" <<EOF
[Desktop Entry]
Type=Application
Name=Lunet
Comment=The Lunet desk, full screen
Exec=$browser --kiosk --noerrdialogs --disable-infobars --no-first-run --disable-session-crashed-bubble --password-store=basic --app=$page
X-GNOME-Autostart-enabled=true
EOF
        say "The desk opens full screen when the desktop starts (after the next start of the computer)."
    else
        # No desktop: cage on tty1 shows the browser alone, as a user of its own.
        if ! id -u lunet-screen >/dev/null 2>&1; then
            useradd --system --create-home --home-dir /var/lib/lunet-screen --shell /usr/sbin/nologin --comment "Lunet on the screen" lunet-screen
        fi
        for group in video render input audio; do
            if getent group "$group" >/dev/null 2>&1; then
                usermod -aG "$group" lunet-screen
            fi
        done
        mkdir -p "$screen_bin"
        printf '#!/bin/sh\nexec %s "$@"\n' "$browser" > "$screen_bin/browser"
        chmod 0755 "$screen_bin/browser"
        install -m 0644 "$target/lunet-screen.service" "$units/lunet-screen.service"
        systemctl daemon-reload
        systemctl enable --quiet lunet-screen.service
        if systemctl start lunet-screen.service >/dev/null 2>&1 && systemctl is-active --quiet lunet-screen.service; then
            say "The desk is on the screen."
        else
            say "No screen is connected now: the desk shows on one connected when the computer starts."
        fi
    fi
fi

# ---- how to reach it ----

say "Waiting for the desk..."
answers() {
    if command -v curl >/dev/null 2>&1; then
        curl -fs -o /dev/null "$page/api/health" 2>/dev/null
    elif command -v wget >/dev/null 2>&1; then
        wget -q -O /dev/null "$page/api/health" 2>/dev/null
    else
        # neither: the service runs, and its password file is there
        systemctl is-active --quiet lunet.service && [ -s "$password_file" ]
    fi
}
tries=0
until answers; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ]; then
        fail "The desk did not answer within a minute: journalctl -u lunet says why."
    fi
    sleep 1
done

say "The desk runs."
tell_password
say "sudo ./install.sh --password says it again, --new-password makes a new one (so does a page on this computer)."
