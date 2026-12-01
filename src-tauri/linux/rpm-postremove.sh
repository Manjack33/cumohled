#!/bin/sh
# Run by rpm after the package's files are removed. The package puts its
# wrapper library in /usr/lib/cumohled and its licence and notice in
# /usr/share/doc/cumohled but does not own either folder itself, so they stayed
# behind empty. rmdir only removes an empty folder: on an upgrade the new
# version's files are already there and it does nothing.
rmdir /usr/lib/cumohled 2>/dev/null || true
rmdir /usr/share/doc/cumohled 2>/dev/null || true
exit 0
