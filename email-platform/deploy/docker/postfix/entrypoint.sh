#!/bin/sh
set -e

# Runtime-configurable identity + trusted networks.
: "${MAIL_HOSTNAME:=mail.localhost}"
: "${MYNETWORKS:=127.0.0.0/8 [::1]/128 172.16.0.0/12 10.0.0.0/8 192.168.0.0/16}"

postconf -e "myhostname=${MAIL_HOSTNAME}"
postconf -e "myorigin=${MAIL_HOSTNAME}"
postconf -e "mynetworks=${MYNETWORKS}"

# Outbound-only: drop the default public :25 smtpd (the inbound daemon is the MX)...
postconf -MX 'smtp/inet' 2>/dev/null || true

# ...and add a no-auth submission listener on :587 that only relays for mynetworks (the internal
# compose network — :587 is NOT published to the host, so it is unreachable from outside).
postconf -M 'submission/inet=submission inet n - n - - smtpd'
postconf -P 'submission/inet/smtpd_tls_security_level=none'
postconf -P 'submission/inet/smtpd_sasl_auth_enable=no'
postconf -P 'submission/inet/smtpd_relay_restrictions=permit_mynetworks,reject'
postconf -P 'submission/inet/smtpd_client_restrictions=permit_mynetworks,reject'
postconf -P 'submission/inet/milter_default_action=accept'

postfix set-permissions 2>/dev/null || true
newaliases 2>/dev/null || true

echo "[postfix] outbound MTA starting: myhostname=${MAIL_HOSTNAME} submission=:587 relayhost=direct-to-MX"
exec postfix start-fg
