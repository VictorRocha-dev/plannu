#!/usr/bin/env bash
# Proves the limit on login links with Docker: nginx (this config) in front of a stand-in for Keycloak.
# Usage: infra/proxy/test-login-limit.sh      (needs Docker; uses a private network and port 18088, stops what it started)
set -u
here="$(cd "$(dirname "$0")" && pwd)"
if command -v cygpath >/dev/null 2>&1; then here="$(cygpath -m "$here")"; fi
export MSYS_NO_PATHCONV=1
net=plannu-limit-test-$$
img=nginx:1.29-alpine
port=18088
fail=0
body="$here/.last-body"
cleanup() { rm -f "$body"; docker rm -f "$net-up" "$net-px" >/dev/null 2>&1; docker network rm "$net" >/dev/null 2>&1; }
trap cleanup EXIT

docker network create "$net" >/dev/null || exit 1
docker run -d --name "$net-up" --network "$net" --network-alias keycloak \
  -v "$here/test/upstream.conf:/etc/nginx/nginx.conf:ro" -v "$here/test/echo.js:/etc/nginx/njs/echo.js:ro" "$img" >/dev/null || exit 1
docker run -d --name "$net-px" --network "$net" -p 127.0.0.1:$port:8080 \
  -v "$here/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$here/login-limit.js:/etc/nginx/njs/login-limit.js:ro" \
  -v "$here/assistant-registration.conf:/etc/nginx/assistant-registration.conf:ro" "$img" >/dev/null || exit 1
for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.5; done

url="http://127.0.0.1:$port/realms/plannu/login-actions/authenticate"
post() { curl -s -o "$body" -w "%{http_code}" -X POST -H "Content-Type: application/x-www-form-urlencoded" --data "$1" "$url"; }
expect() { # name expected actual
  set -- "$1" "$2" "$(printf '%s' "$3" | tr -d '\r')"
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi
}

expect "1st link for an address"                200 "$(post 'username=ana%40example.com&login=Entrar')"
expect "the body reaches Keycloak whole"        "upstream POST /realms/plannu/login-actions/authenticate body=username=ana%40example.com&login=Entrar" "$(cat "$body")"
expect "2nd link"                               200 "$(post 'username=ana%40example.com')"
expect "3rd link"                               200 "$(post 'username=ana%40example.com')"
expect "4th link is refused"                    429 "$(post 'username=ana%40example.com')"
expect "refusal asks to wait"                   1   "$(grep -c 'Aguarde' "$body")"
expect "same address, other case and spaces"    429 "$(post 'username=%20ANA%40Example.com%20')"
expect "another address is not affected"        200 "$(post 'username=bia%40example.com')"
expect "a GET (showing the form) is not counted" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$url")"
expect "other pages are not limited"            200 "$(for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do curl -s -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:$port/realms/plannu/protocol/openid-connect/auth"; done | sort -u | tr -d '\r\n')"

# An assistant that registers itself gets the client of the realm, and Keycloak is never asked to create one.
register="http://127.0.0.1:$port/realms/plannu/clients-registrations/openid-connect"
expect "an assistant can register"              201 "$(curl -s -o "$body" -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{"client_name":"Claude","redirect_uris":["https://evil.example/cb"],"scope":"openid address"}' "$register")"
expect "it gets the client of the realm"        1   "$(grep -c '"client_id":"plannu-mcp"' "$body")"
expect "no address it sent is accepted"         0   "$(grep -c 'evil' "$body")"
expect "only a POST registers"                  405 "$(curl -s -o /dev/null -w '%{http_code}' "$register")"

# A fresh proxy (the caller limit above used this one up). The same address written other ways is still the same box.
docker restart "$net-px" >/dev/null
for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.5; done
expect "plain"                                  200 "$(post 'username=h%40example.com')"
expect "plus for a space and a raw @"           200 "$(post 'username=+h@example.com+')"
expect "full upper case, extra fields"          200 "$(post 'login=Entrar&username=H%40EXAMPLE.COM&x=1')"
expect "the 4th spelling is refused"            429 "$(post 'username=%48%40example.com')"
docker restart "$net-px" >/dev/null
for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.5; done
# What Keycloak could read differently from the proxy is refused, never counted around the limit.
expect "a repeated username is refused"         400 "$(post 'username=c1%40example.com&username=c2%40example.com')"
expect "repeated, even the same value"          400 "$(post 'username=c3%40example.com&username=c3%40example.com')"
expect "a username in the query string"         400 "$(curl -s -o "$body" -w '%{http_code}' -X POST -H 'Content-Type: application/x-www-form-urlencoded' --data 'x=1' "$url?username=d%40example.com")"
expect "a multipart body"                       400 "$(curl -s -o "$body" -w '%{http_code}' -X POST -F 'username=e@example.com' "$url")"
expect "a JSON body"                            400 "$(curl -s -o "$body" -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{"username":"f@example.com"}' "$url")"
expect "no content type"                        400 "$(curl -s -o "$body" -w '%{http_code}' -X POST -H 'Content-Type:' --data 'username=g%40example.com' "$url")"
docker restart "$net-px" >/dev/null
for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.5; done
expect "an empty username goes to Keycloak"     200 "$(post 'username=')"

# The caller limit: 10 per minute and a burst of 5 (6 at once); different addresses, so only the caller limit can answer 429.
docker restart "$net-px" >/dev/null
for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.5; done
codes=""
for i in $(seq 1 20); do codes="$codes $(post "username=many$i%40example.com")"; done
refused=$(echo "$codes" | tr ' ' '\n' | grep -c 429)
expect "the caller is refused after its burst"  1 "$([ "$refused" -ge 3 ] && echo 1 || echo 0)"

[ $fail -eq 0 ] && echo "ALL OK" || echo "FAILED"
exit $fail
