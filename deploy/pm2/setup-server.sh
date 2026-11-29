#!/bin/bash
# ============================================================
#  NEXORA — DYPIU Digital Signage
#  Linux Server Auto-Setup Script
#  Run as: sudo bash setup-server.sh
# ============================================================

set -e
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}"
echo "================================================"
echo "   NEXORA TV — DYPIU Digital Signage Setup"
echo "   D.Y. Patil International University"
echo "================================================"
echo -e "${NC}"

# ── 1. Update system ─────────────────────────────────────────
echo -e "${YELLOW}[1/8] Updating system packages...${NC}"
apt-get update -y && apt-get upgrade -y

# ── 2. Install Node.js 20 ────────────────────────────────────
echo -e "${YELLOW}[2/8] Installing Node.js 20...${NC}"
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs
node --version
npm --version

# ── 3. Install MySQL ─────────────────────────────────────────
echo -e "${YELLOW}[3/8] Installing MySQL...${NC}"
apt-get install -y mysql-server
systemctl start mysql
systemctl enable mysql

# Set MySQL root password and create DB
mysql -u root <<EOF
ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY 'Nexora@2026';
CREATE DATABASE IF NOT EXISTS campuscast_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'nexora'@'localhost' IDENTIFIED BY 'Nexora@2026';
GRANT ALL PRIVILEGES ON campuscast_db.* TO 'nexora'@'localhost';
FLUSH PRIVILEGES;
EOF
echo -e "${GREEN}MySQL configured!${NC}"

# ── 4. Install PM2 ───────────────────────────────────────────
echo -e "${YELLOW}[4/8] Installing PM2 process manager...${NC}"
npm install -g pm2

# ── 5. Install Nginx ─────────────────────────────────────────
echo -e "${YELLOW}[5/8] Installing Nginx reverse proxy...${NC}"
apt-get install -y nginx

# ── 6. Setup App Directory ───────────────────────────────────
echo -e "${YELLOW}[6/8] Setting up NEXORA application...${NC}"
APP_DIR="/var/www/nexora"
mkdir -p $APP_DIR
cd $APP_DIR

# Install dependencies
npm install --production

# Create .env file
cat > .env << 'ENVEOF'
NODE_ENV=production
PORT=5000
DB_HOST=localhost
DB_USER=nexora
DB_PASSWORD=Nexora@2026
DB_NAME=campuscast_db
ENVEOF

# Create uploads directory
mkdir -p uploads
chmod 755 uploads

# ── 7. Setup Database Schema ─────────────────────────────────
echo -e "${YELLOW}[7/8] Setting up database...${NC}"
if [ -f "server/db-schema.sql" ]; then
  mysql -u nexora -pNexora@2026 campuscast_db < server/db-schema.sql
  echo -e "${GREEN}Database schema imported!${NC}"
fi

# ── 8. Configure Nginx ───────────────────────────────────────
echo -e "${YELLOW}[8/8] Configuring Nginx...${NC}"
cat > /etc/nginx/sites-available/nexora << 'NGINXEOF'
server {
    listen 80;
    server_name _;

    # Increase file upload limit for media uploads
    client_max_body_size 500M;

    # Serve React frontend (built files)
    root /var/www/nexora/dist;
    index index.html;

    # API proxy → Node.js backend on port 5000
    location /api/ {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
    }

    # Serve uploaded media files
    location /uploads/ {
        alias /var/www/nexora/uploads/;
        expires 7d;
        add_header Cache-Control "public, immutable";
    }

    # Serve static assets (APK, IPK, etc.)
    location /NEXORA-TV.apk { alias /var/www/nexora/public/NEXORA-TV.apk; }
    location /NEXORA-TV.ipk { alias /var/www/nexora/public/NEXORA-TV.ipk; }
    location /tv-compat.html { alias /var/www/nexora/public/tv-compat.html; }
    location /dypiu-logo.png { alias /var/www/nexora/public/dypiu-logo.png; }

    # React SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
}
NGINXEOF

ln -sf /etc/nginx/sites-available/nexora /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl restart nginx
systemctl enable nginx

# ── Start NEXORA with PM2 ────────────────────────────────────
echo -e "${YELLOW}Starting NEXORA backend with PM2...${NC}"
cd $APP_DIR
pm2 start server/index.js --name "nexora-backend" --env production
pm2 save
pm2 startup systemd -u root --hp /root | tail -1 | bash

echo -e "${GREEN}"
echo "================================================"
echo "   ✅ NEXORA Setup Complete!"
echo "================================================"
SERVER_IP=$(curl -s ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
echo ""
echo "   🌐 Admin Dashboard:"
echo "      http://$SERVER_IP"
echo ""
echo "   📺 TV Player URLs:"
echo "      http://$SERVER_IP/tv-compat.html?tv=DYPIU-STENDY"
echo "      http://$SERVER_IP/tv-compat.html?tv=DYPIU-GANESH MURTHI TV-1"
echo ""
echo "   📥 App Downloads:"
echo "      http://$SERVER_IP/NEXORA-TV.apk"
echo "      http://$SERVER_IP/NEXORA-TV.ipk"
echo ""
echo "   🔐 Login: superadmin / admin@123"
echo "================================================"
echo -e "${NC}"
