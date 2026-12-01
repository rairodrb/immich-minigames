#!/bin/sh
# Generates /etc/nginx/real_ip.conf (included by nginx.conf.template) from TRUSTED_PROXIES - a
# comma-separated list of IPs/CIDRs of the reverse proxy in front of this container, if any.
# Unset or empty: an empty file, so $remote_addr stays the direct peer (right when nothing sits in
# front, and the safe default otherwise - trusting a proxy that isn't there would let any client
# spoof its IP). The nginx image's own entrypoint runs every /docker-entrypoint.d/*.sh before
# starting - as the image's unprivileged user, which owns /etc/nginx and so can still write here.
set -eu

out=/etc/nginx/real_ip.conf
: > "$out"

if [ -n "${TRUSTED_PROXIES:-}" ]; then
    for proxy in $(echo "$TRUSTED_PROXIES" | tr ',' ' '); do
        echo "set_real_ip_from $proxy;" >> "$out"
    done
    echo "real_ip_header X-Forwarded-For;" >> "$out"
    # Skips every trusted hop from the right, so a chain of trusted proxies still resolves to the
    # first untrusted address - the client.
    echo "real_ip_recursive on;" >> "$out"
    echo "15-trusted-proxies.sh: trusting X-Forwarded-For from $TRUSTED_PROXIES"
fi
