#!/bin/bash

# USERID=$(id -u)

# if [ $USERID -ne 0 ]
# then
#     echo "Error:: You must have sudo access to execute this command"
#     exit 1 # other than 0
# fi

set -e  # Exit immediately if a command exits with a non-zero status

echo "Installing Docker on RHEL-based system..."

# Step 1: Install required plugins
echo "Installing dnf plugins..."
sudo dnf -y install dnf-plugins-core

# Step 2: Add Docker repository
echo "Adding Docker repository..."
sudo dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo

# Step 3: Install Docker and dependencies
echo "Installing Docker packages..."
sudo dnf -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Step 4: Enable and start Docker service
echo "Enabling and starting Docker service..."
sudo systemctl enable --now docker

echo "Docker installation complete!"