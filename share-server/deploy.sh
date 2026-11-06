#!/bin/bash
# Deploy share server to EC2
set -e

EC2_HOST="ec2-user@35.157.102.90"
REMOTE_DIR="/home/ec2-user/papervault-share"

echo "Deploying PaperVault share server to $EC2_HOST..."

# Create remote directory
ssh "$EC2_HOST" "mkdir -p $REMOTE_DIR/public"

# Copy files
scp server.js package.json "$EC2_HOST:$REMOTE_DIR/"
scp public/index.html "$EC2_HOST:$REMOTE_DIR/public/"

# Install deps and start with systemd
ssh "$EC2_HOST" "cd $REMOTE_DIR && npm install --production"

# Create systemd service
ssh "$EC2_HOST" "cat > /tmp/papervault-share.service << 'EOF'
[Unit]
Description=PaperVault Share Server
After=network.target

[Service]
Type=simple
User=ec2-user
WorkingDirectory=/home/ec2-user/papervault-share
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=5
Environment=PORT=3078
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
sudo mv /tmp/papervault-share.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable papervault-share
sudo systemctl restart papervault-share"

echo ""
echo "Deployed! Fetching admin secret..."
sleep 2
ssh "$EC2_HOST" "sudo journalctl -u papervault-share -n 5 --no-pager" | grep "Admin secret"

echo ""
echo "Share server is running at http://35.157.102.90:3078"
echo "Make sure port 3078 is open in the EC2 security group."
