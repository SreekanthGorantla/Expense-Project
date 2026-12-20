# Expense Project

This repository consolidates the Expense frontend, Node.js backend, AWS Terraform modules, and Kubernetes Helm charts.

## Deployment

The Jenkins pipeline is documented in [`cicd/jenkins/README.md`](cicd/jenkins/README.md). It builds and publishes the application images to ECR and deploys them to the `expense-dev` EKS cluster. Network, security-group, Terraform state, and RDS prerequisites must be configured first; database credentials belong in a Kubernetes Secret, never in Git.

## Main paths

- `applications/backend` and `applications/frontend`: application code and Dockerfiles
- `Infrastructure/terraform/modules`: AWS infrastructure modules, including EKS and ECR
- `kubernetes/helm`: backend and frontend charts
- `cicd/jenkins`: Jenkins pipeline and setup instructions