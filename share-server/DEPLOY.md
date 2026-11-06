# Deploying PaperVault Share Server

## Quick Deploy (one-liner on EC2)

```bash
# 1. Copy the tarball to EC2
scp /tmp/papervault-share-server.tar.gz ec2-user@35.157.102.90:~/

# 2. SSH into the instance
ssh ec2-user@35.157.102.90

# 3. Run this on the EC2 instance:
mkdir -p ~/papervault-share && cd ~/papervault-share && tar -xzf ~/papervault-share-server.tar.gz && npm install --production && sudo tee /etc/systemd/system/papervault-share.service > /dev/null << 'EOF'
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
sudo systemctl daemon-reload && sudo systemctl enable papervault-share && sudo systemctl start papervault-share && sleep 2 && sudo journalctl -u papervault-share -n 10 --no-pager
```

## Important: Note the Admin Secret

After starting, the server prints an admin secret in its logs:
```
Admin secret: <hex string>
```

Copy this value and paste it into the PaperVault app's Share dialog when prompted.

## Port Setup

Make sure port **3078** is open in the EC2 Security Group (inbound TCP 3078 from 0.0.0.0/0).

## If Node.js is not installed

```bash
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo yum install -y nodejs
```

Or for Amazon Linux 2023:
```bash
sudo dnf install -y nodejs
```

## Management

```bash
# Check status
sudo systemctl status papervault-share

# View logs
sudo journalctl -u papervault-share -f

# Restart
sudo systemctl restart papervault-share

# Set a fixed admin secret (optional - add to service file)
# Environment=ADMIN_SECRET=your_chosen_secret_here
```

## How it works

- Local PaperVault pushes collection snapshots to this server when sharing
- Anyone with the link can view the shared collection at `http://35.157.102.90:3078/#/shared/<token>`
- Links expire after 30 days
- Re-syncing from PaperVault updates the papers and extends expiry by 30 more days
- Expired shares are automatically cleaned up every 6 hours
