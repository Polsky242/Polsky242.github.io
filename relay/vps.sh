#!/usr/bin/env bash
# Пересылка (TURN) для «ДнД с ИИ-мастером» на своём сервере с Ubuntu или Debian.
# Запуск: curl -fsSL https://polsky242.github.io/relay/vps.sh | sudo bash
# Повторный запуск безопасен: пароль останется прежним.
set -euo pipefail

main() {
  [ "$(id -u)" = 0 ] || { echo "Запусти от root: добавь sudo перед bash."; exit 1; }
  command -v apt-get >/dev/null || { echo "Нужна Ubuntu или Debian."; exit 1; }
  local conf=/etc/turnserver.conf mark="# dnd-relay" port=3478 from=49152 to=49999 ip="${1:-}" own pass nat=""

  echo "Ставлю coturn…"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq </dev/null
  apt-get install -y -qq coturn curl openssl </dev/null >/dev/null

  [ -n "$ip" ] || ip=$(curl -4fsS -m 10 https://api.ipify.org || curl -4fsS -m 10 https://ifconfig.me || true)
  [[ "$ip" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || { echo "Не узнал внешний IPv4. Запусти так: … | sudo bash -s -- 1.2.3.4"; exit 1; }
  own=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' || true)
  # Если внешний адрес не висит на самом сервере, говорим coturn, под каким адресом его видно.
  if [ -n "$own" ] && ! ip -4 addr | grep -q "inet $ip/"; then nat=$(printf 'external-ip=%s/%s\nallowed-peer-ip=%s' "$ip" "$own" "$own"); fi

  pass=""
  if grep -qs "^$mark" "$conf"; then pass=$(sed -n 's/^user=dnd://p' "$conf"); elif [ -s "$conf" ]; then cp -n "$conf" "$conf.before-dnd"; fi
  [ -n "$pass" ] || pass=$(openssl rand -hex 16)

  ( umask 077; cat >"$conf.new" <<EOF
$mark
listening-port=$port
min-port=$from
max-port=$to
realm=dnd
lt-cred-mech
user=dnd:$pass
fingerprint
no-tls
no-dtls
no-cli
no-multicast-peers
total-quota=100
syslog
# Через пересылку нельзя добраться до внутренних сетей хостера.
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
$nat
EOF
  )
  chown root:turnserver "$conf.new"; chmod 640 "$conf.new"; mv "$conf.new" "$conf"
  [ ! -f /etc/default/coturn ] || sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn

  if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
    ufw allow $port >/dev/null; ufw allow $from:$to/udp >/dev/null
  fi
  systemctl enable coturn >/dev/null 2>&1; systemctl restart coturn
  sleep 2
  systemctl is-active --quiet coturn || { echo "coturn не запустился. Пришли вывод: journalctl -u coturn -n 30 (пароль закрой)"; exit 1; }

  cat <<EOF

Готово. Скопируй блок и вставь на сайте: «Друг не может войти?», потом «У меня есть свой сервер TURN».

iceServers: [
  { urls: "turn:$ip:$port", username: "dnd", credential: "$pass" },
  { urls: "turn:$ip:$port?transport=tcp", username: "dnd", credential: "$pass" }
]

Если проверка на сайте не пройдёт, открой в панели хостера порты $port (TCP и UDP) и $from-$to (UDP).
EOF
}
main "$@"
