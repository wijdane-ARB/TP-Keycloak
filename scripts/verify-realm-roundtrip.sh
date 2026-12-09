#!/usr/bin/env bash
# Run inside a disposable Keycloak 19.0.3 environment. The live realm is not used.
set -euo pipefail
realm_fixture=${1:-keycloak/bdcc-realm-realm.json}
kc_home=${KC_HOME:-/opt/keycloak}
[[ -r "$realm_fixture" && -x "$kc_home/bin/kc.sh" ]] || {
  echo "Fournir le JSON du TP et KC_HOME (Keycloak 19.0.3)." >&2
  exit 1
}
umask 077
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

run_kc() {
  local name=$1; shift
  if ! "$kc_home/bin/kc.sh" "$@" >"$tmp/$name.log" 2>&1; then
    printf 'Échec Keycloak : %s (aucune donnée de realm affichée).\n' "$name" >&2
    exit 1
  fi
}

run_kc version --version
grep -q '19\.0\.3' "$tmp/version.log"
KC_DB=dev-file KC_DB_URL="jdbc:h2:file:$tmp/first" run_kc import import --file "$realm_fixture"
KC_DB=dev-file KC_DB_URL="jdbc:h2:file:$tmp/first" run_kc export export --realm bdcc-realm --file "$tmp/private-export.json"
KC_DB=dev-file KC_DB_URL="jdbc:h2:file:$tmp/second" run_kc reimport import --file "$tmp/private-export.json"
KC_DB=dev-file KC_DB_URL="jdbc:h2:file:$tmp/second" run_kc confirm export --realm bdcc-realm --file "$tmp/reimported.json"

for exported in "$tmp/private-export.json" "$tmp/reimported.json"; do
  test -s "$exported"
  for name in bdcc-realm USER ADMIN alice sara nadir ecom-client-ang tp-machine tp-postman; do
    grep -Fq "\"$name\"" "$exported"
  done
done
printf '%s\n' 'OK : Keycloak 19.0.3 — import, export et réimport vérifiés dans deux bases H2 temporaires.' \
  'Realm, rôles, comptes et clients attendus présents après réimport ; aucun export publié.'
