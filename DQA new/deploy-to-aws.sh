#!/bin/bash

# =============================================================================
# DQA Service - AWS EC2 Deployment Script
# =============================================================================

echo "🚀 DQA AWS Deployment Guide"
echo "================================"
echo ""
echo "STEP 1: Launch AWS EC2 Instance"
echo "--------------------------------"
echo "1. Go to AWS Console → EC2 → Launch Instance"
echo "2. Choose: Ubuntu Server 22.04 LTS (Free tier: t2.medium recommended)"
echo "3. Instance Type: t2.medium (2 vCPU, 4 GB RAM) or larger"
echo "4. Configure Security Group:"
echo "   - SSH (22) - Your IP"
echo "   - Custom TCP (8000) - 0.0.0.0/0 (DQA API)"
echo "   - Custom TCP (6379) - 127.0.0.1/32 (Redis - local only)"
echo "5. Create/Download Key Pair (.pem file)"
echo "6. Launch Instance"
echo ""

echo "STEP 2: Connect to EC2"
echo "--------------------------------"
echo "Run this on your local machine:"
echo ""
echo "chmod 400 your-key.pem"
echo "ssh -i your-key.pem ubuntu@YOUR_EC2_PUBLIC_IP"
echo ""

echo "STEP 3: Install Docker on EC2"
echo "--------------------------------"
echo "Run these commands on EC2:"
echo ""
cat << 'INSTALL_SCRIPT'
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
sudo apt install -y apt-transport-https ca-certificates curl software-properties-common
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /usr/share/keyrings/docker-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/docker-archive-keyring.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# Add user to docker group
sudo usermod -aG docker ubuntu
newgrp docker

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Verify installation
docker --version
docker-compose --version
INSTALL_SCRIPT

echo ""
echo "STEP 4: Upload DQA Code to EC2"
echo "--------------------------------"
echo "On your LOCAL machine, compress the DQA folder:"
echo ""
echo "cd /Users/mohammed/Documents/Fullcode"
echo "tar -czf dqa-service.tar.gz 'DQA new/'"
echo ""
echo "Upload to EC2:"
echo "scp -i your-key.pem dqa-service.tar.gz ubuntu@YOUR_EC2_PUBLIC_IP:~/"
echo ""
echo "On EC2, extract:"
echo "tar -xzf dqa-service.tar.gz"
echo "cd 'DQA new'"
echo ""

echo "STEP 5: Configure Environment"
echo "--------------------------------"
echo "Create .env file on EC2:"
cat << 'ENV_FILE'
# DQA Service Configuration
API_HOST=0.0.0.0
API_PORT=8000
DEBUG=False

# Redis
REDIS_HOST=redis
REDIS_PORT=6379

# CORS
CORS_ORIGINS=["*"]

# Logging
LOG_LEVEL=INFO
ENV_FILE

echo ""
echo "STEP 6: Start DQA Service"
echo "--------------------------------"
echo "On EC2, run:"
echo ""
echo "cd 'DQA new'"
echo "docker-compose up -d --build"
echo ""
echo "Check status:"
echo "docker-compose ps"
echo "docker-compose logs -f"
echo ""

echo "STEP 7: Test DQA Service"
echo "--------------------------------"
echo "On EC2:"
echo "curl http://localhost:8000/health"
echo ""
echo "From your local machine:"
echo "curl http://YOUR_EC2_PUBLIC_IP:8000/health"
echo ""

echo "STEP 8: Update Backend .env"
echo "--------------------------------"
echo "In your Backend/.env file, add:"
echo ""
echo "DQA_SERVICE_URL=http://YOUR_EC2_PUBLIC_IP:8000"
echo ""

echo "✅ DONE! Your DQA service is now hosted on AWS!"
echo ""
echo "Your DQA URL will be: http://YOUR_EC2_PUBLIC_IP:8000"

