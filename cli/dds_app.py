"""Starts the DDS CLI for the app.

The CLI is made for a terminal, and the app has none. This file adapts what is needed for that,
without any changes in dds_cli. Everything else is the normal CLI, with the same arguments.
"""

import getpass
import os
import socket
import sys
import time

import rich.console
import urllib3.util.connection

for stream in (sys.stdin, sys.stdout, sys.stderr):
    if stream:
        stream.reconfigure(encoding="utf-8")


def read_password(prompt="Password: ", stream=None, **_):
    """Read the password from the app. The original reads from the terminal, on Windows always."""
    sys.stderr.write(prompt)
    sys.stderr.flush()
    return sys.stdin.readline().rstrip("\r\n")


getpass.getpass = read_password

# Without a terminal, Rich assumes a very old Windows and draws the progress bars in another way
rich.console.detect_legacy_windows = lambda: False

# The local backend refers to its storage by the name it has inside Docker. The storage's port is
# also open on this computer, so look there instead of requiring a line in /etc/hosts.
if os.getenv("DDS_CLI_ENV") == "development":
    original_getaddrinfo = socket.getaddrinfo

    def getaddrinfo(host, *args, **kwargs):
        return original_getaddrinfo("127.0.0.1" if host == "weedmini" else host, *args, **kwargs)

    socket.getaddrinfo = getaddrinfo


# The CLI gives up at once if the server refuses the connection, e.g. during a short interruption.
# Trying again is always safe: nothing has been sent yet.
original_create_connection = urllib3.util.connection.create_connection


def create_connection(*args, **kwargs):
    for wait in (1, 2, 4):
        try:
            return original_create_connection(*args, **kwargs)
        except ConnectionRefusedError:
            time.sleep(wait)
    return original_create_connection(*args, **kwargs)


urllib3.util.connection.create_connection = create_connection

if __name__ == "__main__":
    from dds_cli.__main__ import dds_main

    dds_main()
