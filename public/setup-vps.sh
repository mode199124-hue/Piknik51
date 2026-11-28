#!/usr/bin/env bash
set -e

DOMAIN="edaknd.ru"
PORT=3001
APP_DIR="/var/www/piknik"
ARCHIVE_URL="https://ais-dev-qptaeuordy42zusc7tuwf2-1019392954801.europe-west2.run.app/piknik-site.tar.gz"

echo ""
echo "============================================================"
echo "🚀 Установка магазина «ПИКНИК» на VPS (домен: $DOMAIN, порт: $PORT)"
echo "============================================================"
echo ""

export DEBIAN_FRONTEND=noninteractive

echo "==> [1/6] Обновление пакетов и установка системных утилит..."
apt-get update -y
apt-get install -y curl wget git nginx certbot python3-certbot-nginx tar ufw

echo "==> [2/6] Проверка и установка Node.js 22 и PM2..."
NEED_NODE=0
if ! command -v node >/dev/null 2>&1; then
  NEED_NODE=1
else
  NODE_MAJOR=$(node -v | tr -d 'v' | cut -d'.' -f1)
  if [ "$NODE_MAJOR" -lt 20 ]; then
    NEED_NODE=1
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "Версия Node.js: $(node -v), npm: $(npm -v)"
npm install -g pm2 tsx

echo "==> [3/6] Скачивание и распаковка сайта в $APP_DIR..."
mkdir -p "$APP_DIR"
cd "$APP_DIR"

curl -fsSL "$ARCHIVE_URL" -o /tmp/piknik-site.tar.gz
tar -xzf /tmp/piknik-site.tar.gz -C "$APP_DIR"
rm -f /tmp/piknik-site.tar.gz

echo "==> [4/6] Установка npm зависимостей и сборка приложения..."
npm install --include=dev
npm run build

# Создаем рабочий .env файл
RANDOM_SECRET=$(head -c 24 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' || echo "piknik_secret_2026_production")
cat > "$APP_DIR/.env" <<EOF
NODE_ENV=production
PORT=$PORT
APP_URL=https://$DOMAIN
TELEGRAM_BOT_TOKEN=9050195041:AAGi7MwU8RPKZFdp8JaAU1sMkLFDDdqguWk
TELEGRAM_CHAT_ID=735817550,5678128892
SESSION_SECRET=$RANDOM_SECRET
EOF

echo "==> [5/6] Запуск службы через PM2 на порту $PORT..."
pm2 delete piknik 2>/dev/null || true
pm2 start npx --name piknik --cwd "$APP_DIR" -- tsx server.ts
pm2 save
pm2 startup systemd -u root --hp /root 2>/dev/null || true

echo "==> [6/6] Настройка Nginx для $DOMAIN..."
NGINX_CONF="/etc/nginx/sites-available/$DOMAIN"
cat > "$NGINX_CONF" <<EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;

    client_max_body_size 25M;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
    }
}
EOF

ln -sf "$NGINX_CONF" "/etc/nginx/sites-enabled/$DOMAIN"
rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true

nginx -t
systemctl reload nginx || systemctl restart nginx

echo ""
echo "==> Проверка выпуска бесплатного SSL-сертификата (HTTPS)..."
certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect 2>/dev/null || {
  echo "⚠️ Примечание: SSL пока не выпущен (если DNS для $DOMAIN ещё не успел обновиться)."
  echo "Как только домен будет указывать на этот сервер, просто запустите:"
  echo "certbot --nginx -d $DOMAIN -d www.$DOMAIN"
}

echo ""
echo "============================================================"
echo "🎉 ГОТОВО! Магазин «ПИКНИК» запущен на порту $PORT."
echo "Сайт доступен: http://$DOMAIN (или https://$DOMAIN)"
echo "Управление сервером:"
echo "  pm2 status        - проверить статус"
echo "  pm2 logs piknik   - смотреть живые логи"
echo "  pm2 restart piknik - перезапустить сайт"
echo "============================================================"
