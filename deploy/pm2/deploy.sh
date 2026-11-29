#!/bin/bash
# ============================================================
#  NEXORA — Upload & Deploy script
#  Run this from your LAPTOP to push files to server
#  Usage: bash deploy.sh <server-ip> <server-user>
#  Example: bash deploy.sh 192.168.1.100 ubuntu
# ============================================================

SERVER_IP=${1:-"YOUR_SERVER_IP"}
SERVER_USER=${2:-"ubuntu"}
APP_DIR="/var/www/nexora"

echo "🚀 Deploying NEXORA to $SERVER_USER@$SERVER_IP..."

# 1. Upload all project files
echo "📦 Uploading files..."
rsync -avz --progress \
  --exclude='node_modules' \
  --exclude='.git' \
  --exclude='*.log' \
  ./ $SERVER_USER@$SERVER_IP:$APP_DIR/

# 2. Run setup on server
echo "⚙️  Running server setup..."
ssh $SERVER_USER@$SERVER_IP "cd $APP_DIR && npm install --production && pm2 restart nexora-backend 2>/dev/null || pm2 start server/index.js --name nexora-backend && pm2 save"

echo "✅ Deployed! Open: http://$SERVER_IP"
