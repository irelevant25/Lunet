Lunet for Linux
=================

The lighting desk Lunet, for a Raspberry Pi with Raspberry Pi OS (64-bit) or another 64-bit Linux
with systemd. Phones, tablets and PCs in the same network use it in their browser.

Install it, or put this version in place of an older one:

    sudo ./install.sh

With the desk full screen on the computer's own screen as well (it installs Chromium):

    sudo ./install.sh --screen

Before that, you can check the download: SHA256SUMS.txt of the release has the checksum of each file.
In the folder of the download:

    sha256sum -c SHA256SUMS.txt --ignore-missing

Take it away again, with its users (the shows, settings and sounds stay in /var/lib/lunet):

    sudo ./install.sh --remove

At its end the script says the addresses of the desk (http://<address>:5080) and the LAN password.
A desk without a screen says them again, or makes a new password, with:

    sudo ./install.sh --password
    sudo ./install.sh --new-password

Whether a newer Lunet is out, the About tab of Settings says, on any phone or tablet.
LAN is on from the start; only a page on this computer itself, on its own screen, switches it off or
changes the password. What the desk writes to its log: journalctl -u lunet

The manual (MANUAL.md) and everything else: the repository's page on GitHub.
