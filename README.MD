# Expense Project: AWS, Docker, Kubernetes and Jenkins

A three-tier expense tracker packaged as one repository. This project is intended for learning and practice: build and run the app locally first, then provision AWS infrastructure, publish images to Amazon ECR, and deploy to Amazon EKS with Helm through Jenkins.

> **AWS costs and security:** The VPC, NAT gateways, RDS, EKS worker nodes, ECR storage, and load balancers can incur ongoing charges. Use a disposable development account, review every Terraform plan, and remove resources when finished. Do not commit credentials, state files, generated plans, or real `.env` files.

## What is included

| Path | Purpose |
| --- | --- |
| `applications/backend` | Node.js/Express transactions API, MySQL schema, and Dockerfile |
| `applications/frontend` | Static expense UI, Nginx reverse proxy, and Dockerfile |
| `Infrastructure/terraform/modules/00-vpc` | VPC, public/private/database subnets, and database subnet group |
| `Infrastructure/terraform/modules/10-sg` | Security groups for MySQL, EKS, the ALB, bastion, and VPN |
| `Infrastructure/terraform/modules/20-bastion` | Optional bastion host |
| `Infrastructure/terraform/modules/30-rds` | MySQL RDS instance |
| `Infrastructure/terraform/modules/40-eks` | EKS cluster and managed node group |
| `Infrastructure/terraform/modules/50-acm`, `60-ingress-alb` | Optional certificate and ALB/DNS resources; not used by the default Helm deployment |
| `Infrastructure/terraform/modules/70-ecr` | ECR repositories for backend and frontend images |
| `kubernetes/helm` | Backend and frontend Helm charts |
| `cicd/jenkins/Jenkinsfile` | Validation, optional infrastructure provisioning, image publishing, and deployment |
| `cicd/jenkins/README.md` | Jenkins setup details and prerequisites |
| `Scripts` | Existing shell and Docker helper scripts |

The default deployment exposes the frontend with a Kubernetes `LoadBalancer` Service. The frontend proxies `/api/` requests to the in-cluster backend Service. RDS is external to Kubernetes; this repository does not run MySQL as a pod.

## End-to-end sequence

1. Prepare AWS access, Terraform remote state, and the required tools.
2. Create the VPC and its subnets.
3. Create security groups and publish their IDs to SSM Parameter Store.
4. Create RDS, initialize its schema, and create an application database user.
5. Configure a Jenkins agent, AWS credentials, and the repository pipeline.
6. Run Jenkins with `PROVISION_INFRA` enabled to plan and provision ECR/EKS.
7. Create the Kubernetes database Secret.
8. Run Jenkins with `PROVISION_INFRA` disabled to build, publish, and deploy the app.
9. Verify the app, and clean up resources deliberately when finished.

Follow the steps in order. **The pipeline provisions ECR and EKS only**; VPC, security groups, RDS, and the remote Terraform backend are prerequisites.

## 1. Prepare your workstation and AWS account

Install and configure:

- AWS CLI v2, Terraform, Docker, `kubectl`, Helm 3, Node.js 24, MySQL client, `jq`, and OpenSSL.
- An AWS profile with permission to create the resources in the Terraform modules and read/write the configured S3 state bucket and DynamoDB lock table.
- A GitHub checkout and, for the cloud pipeline, a Jenkins controller and agent.

Set your AWS profile and region, then confirm that the identity is the account where you intend to practice:

```sh
export AWS_PROFILE=your-dev-profile
export AWS_REGION=us-east-1
aws sts get-caller-identity
```

The Terraform provider files currently use `us-east-1`, an S3 backend named `sreeaws-remote-state-dev`, a DynamoDB lock table with the same name, and fixed state keys. Use those resources only if they belong to your account. Otherwise, update the `backend "s3"` settings in the Terraform modules you plan to run to a unique bucket/table in your account **before** running `terraform init`. Keep a different state key for every module. The AWS access key/profile is not stored in these Terraform files.

The commands below assume a fresh Terraform state. If a module already has resources in a different backend, back up its current state and migrate it with `terraform init -migrate-state`; do not just point the module at an empty state bucket. Preserve each module's state key and never overwrite another module's key.

Create the state bucket and lock table once, if you do not already have them. S3 bucket names are globally unique; substitute a name you control and update the Terraform backend settings to match:

```sh
export TF_STATE_BUCKET=replace-with-your-globally-unique-bucket
export TF_LOCK_TABLE=expense-terraform-locks

aws s3api create-bucket \
  --bucket "$TF_STATE_BUCKET" \
  --region "$AWS_REGION"

aws s3api put-bucket-versioning \
  --bucket "$TF_STATE_BUCKET" \
  --versioning-configuration Status=Enabled

aws s3api put-bucket-encryption \
  --bucket "$TF_STATE_BUCKET" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

aws s3api put-public-access-block \
  --bucket "$TF_STATE_BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

aws dynamodb create-table \
  --table-name "$TF_LOCK_TABLE" \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region "$AWS_REGION"
```

If either resource already exists in your account, do not create it again. Confirm its name, region, versioning, encryption, and access controls instead. Terraform remote state may contain sensitive infrastructure data; restrict access and do not put it in Git.

## 2. Create the network

The Terraform modules use SSM Parameter Store to pass resource IDs between stages. Start with the VPC module:

```sh
cd Infrastructure/terraform/modules/00-vpc
terraform init
terraform validate
terraform plan -out=tfplan
terraform apply tfplan
cd -
```

Review the plan before applying. The default network is `10.0.0.0/16` with two public, two private, and two database subnets. Check for CIDR overlap with your existing networks and confirm that private EKS nodes can reach ECR and RDS as required.

## 3. Create security groups

The next module expects the VPC parameter from the previous step. It writes the MySQL, bastion, ALB, EKS control-plane, and EKS node security group IDs to SSM:

```sh
cd Infrastructure/terraform/modules/10-sg
terraform init
terraform validate
terraform plan -out=tfplan
terraform apply tfplan
cd -
```

SSH ingress to bastion/VPN is disabled by default. If you intentionally need SSH, allow only a trusted fixed address such as your own VPN egress address, never `0.0.0.0/0`:

```sh
cd Infrastructure/terraform/modules/10-sg
export TF_VAR_authorized_ssh_cidrs='["203.0.113.10/32"]' # Replace with your trusted public IP/CIDR
terraform plan -out=tfplan
terraform apply tfplan
unset TF_VAR_authorized_ssh_cidrs
cd -
```

The SSM values needed by the EKS module are `/expense/dev/vpc_id`, `/expense/dev/private_subnet_ids`, `/expense/dev/eks_control_plane_sg_id`, and `/expense/dev/eks_node_sg_id`. Confirm them before continuing:

```sh
for parameter in vpc_id private_subnet_ids eks_control_plane_sg_id eks_node_sg_id; do
  aws ssm get-parameter \
    --name "/expense/dev/$parameter" \
    --query 'Parameter.Value' \
    --output text
done
```

If you deployed an older version of this repository's security-group module, re-run `terraform plan` and `terraform apply` here to update the EKS SSM parameter names before provisioning EKS. The EKS cluster security group must also allow HTTPS (`443`) from the Jenkins agent. Prefer placing the agent in the VPC and allow its security group; if it is outside the VPC, restrict ingress to its fixed trusted egress CIDR. Do not open the Kubernetes API to the whole internet.

For an agent running in your VPC, you can add its security group to the cluster-control-plane rule (replace the placeholder with the Jenkins agent's security group ID):

```sh
export EKS_CONTROL_PLANE_SG_ID=$(aws ssm get-parameter \
  --name /expense/dev/eks_control_plane_sg_id \
  --query 'Parameter.Value' \
  --output text)

aws ec2 authorize-security-group-ingress \
  --group-id "$EKS_CONTROL_PLANE_SG_ID" \
  --protocol tcp \
  --port 443 \
  --source-group JENKINS_AGENT_SECURITY_GROUP_ID
```

## 4. Create RDS and initialize the application database

The RDS module uses the security group, database subnet group, and DNS settings. Its master password is managed by AWS Secrets Manager; it is not configured in source code. If you own a Route 53 hosted zone, pass its zone ID and your domain. If not, remove or adapt the Route 53 record in `Infrastructure/terraform/modules/30-rds/main.tf` before applying:

```sh
cd Infrastructure/terraform/modules/30-rds
terraform init
terraform validate
terraform plan -out=tfplan \
  -var='zone_id=YOUR_ROUTE53_HOSTED_ZONE_ID' \
  -var='domain_name=example.com'
terraform apply tfplan
cd -
```

Get the RDS endpoint and managed master-secret ARN. Retrieve the master password through the AWS console or a protected terminal; never paste it into a command argument or commit it:

```sh
export RDS_ENDPOINT=$(aws rds describe-db-instances \
  --db-instance-identifier expense-dev \
  --query 'DBInstances[0].Endpoint.Address' \
  --output text)

export RDS_SECRET_ARN=$(aws rds describe-db-instances \
  --db-instance-identifier expense-dev \
  --query 'DBInstances[0].MasterUserSecret.SecretArn' \
  --output text)

printf 'RDS endpoint: %s\nMaster secret ARN: %s\n' "$RDS_ENDPOINT" "$RDS_SECRET_ARN"
```

Use the secret in AWS Secrets Manager to connect from an approved workstation, bastion, or other host with network access to RDS. The database security group allows MySQL from the EKS node and bastion security groups, not from arbitrary internet addresses. Apply the schema and create a least-privilege app user. Generate a unique app password and keep it only in a protected local shell until you create the Kubernetes Secret:

```sh
export APP_DB_PASSWORD=$(openssl rand -hex 32)
export MYSQL_PWD=$(aws secretsmanager get-secret-value \
  --secret-id "$RDS_SECRET_ARN" \
  --query SecretString \
  --output text | jq -r '.password')

mysql --host="$RDS_ENDPOINT" --user=root --database=transactions \
  < applications/backend/schema/backend.sql

mysql --host="$RDS_ENDPOINT" --user=root --database=transactions <<SQL
CREATE USER IF NOT EXISTS 'expense'@'%' IDENTIFIED BY '${APP_DB_PASSWORD}';
GRANT SELECT, INSERT, UPDATE, DELETE ON transactions.* TO 'expense'@'%';
FLUSH PRIVILEGES;
SQL

umask 077
cat > "$HOME/expense-db.env" <<EOF
DB_HOST=$RDS_ENDPOINT
DB_USER=expense
DB_PWD=$APP_DB_PASSWORD
DB_DATABASE=transactions
EOF

unset MYSQL_PWD
unset APP_DB_PASSWORD
```

The RDS master password is read into the protected shell environment so it is not exposed as a command-line argument. The app password is saved to a mode-`0600`-equivalent file outside the repository so it is available after EKS is ready. Protect that workstation and remove the file after creating the Kubernetes Secret. The generated app password contains only hexadecimal characters, so it is safe for the SQL statement shown. Run user creation once; if rotating a password later, use `ALTER USER` and update the Kubernetes Secret at the same time.

If you previously applied an older RDS configuration that embedded a master password, rotate that database credential and review access to the Terraform state and Git history. Changing the Terraform file does not rotate a password on an already-created database.

## 5. Run the application locally with Docker

This is a low-cost way to practice before using AWS. Use test-only passwords; these commands create a local MySQL container, initialize the schema, and run both application containers on a private Docker network:

```sh
docker network create expense-local

docker run -d \
  --name expense-mysql \
  --network expense-local \
  --network-alias mysql \
  -e MYSQL_ROOT_PASSWORD=local-root-only \
  -e MYSQL_DATABASE=transactions \
  -e MYSQL_USER=expense \
  -e MYSQL_PASSWORD=local-app-only \
  -v "$PWD/applications/backend/schema:/docker-entrypoint-initdb.d:ro" \
  mysql:8.4 --mysql-native-password=ON
```

Wait until MySQL is ready:

```sh
until docker exec expense-mysql mysqladmin ping -h 127.0.0.1 -uroot -plocal-root-only --silent; do
  sleep 2
done
```

The local test password is intentionally passed in the command only for this disposable container; do not use this pattern with real credentials. Then build and run the services:

```sh
docker exec expense-mysql mysql -uroot -plocal-root-only \
  -e "ALTER USER 'expense'@'%' IDENTIFIED WITH mysql_native_password BY 'local-app-only';"

docker build -t expense-backend:local applications/backend
docker build -t expense-frontend:local applications/frontend

docker run -d \
  --name expense-backend \
  --network expense-local \
  -e DB_HOST=mysql \
  -e DB_USER=expense \
  -e DB_PWD=local-app-only \
  -e DB_DATABASE=transactions \
  -e DB_SSL=false \
  expense-backend:local

docker run -d \
  --name expense-frontend \
  --network expense-local \
  -p 8080:8080 \
  expense-frontend:local
```

Open `http://localhost:8080`. Check the backend health endpoint and container logs:

```sh
curl http://localhost:8080/health
docker logs expense-backend
```

`DB_SSL=false` is only for the isolated local practice network. The Kubernetes deployment enables verified TLS to RDS. To stop and remove the local practice resources:

```sh
docker rm -f expense-frontend expense-backend expense-mysql
docker network rm expense-local
```

## 6. Configure Jenkins

Create a Jenkins Multibranch Pipeline pointing at this GitHub repository. Set the Jenkins Pipeline script path to:

```text
cicd/jenkins/Jenkinsfile
```

Create an agent labeled `expense-eks` with Terraform, AWS CLI v2, Docker, `kubectl`, Helm 3, and Node.js 24 installed. Install the Jenkins AWS Steps and AnsiColor plugins, and create an AWS credential with ID `aws-creds`. The agent must be allowed to build Docker images and access the AWS APIs, ECR, and EKS Kubernetes endpoint. Give the Jenkins AWS identity only the IAM permissions it needs for the declared ECR/EKS resources, state access, EKS authentication, and image publication.

The Kubernetes API endpoint is public in the current EKS Terraform configuration, but it should be reachable only from trusted network locations. Ensure the Jenkins agent network is allowed by the cluster security group, and that the AWS identity can authenticate to EKS. More setup detail is in [`cicd/jenkins/README.md`](cicd/jenkins/README.md).

## 7. Provision ECR and EKS with Jenkins

Before provisioning, confirm that the state backend works, the four SSM parameters from step 3 exist, and the Jenkins identity is authorized. In Jenkins, run the `main` branch job with:

```text
PROVISION_INFRA = true
```

The pipeline validates and plans the `70-ecr` and `40-eks` modules, then waits for manual approval before applying. Review the plan and the AWS account/region before approving. This run **does not** build or deploy the application.

If you prefer to create ECR/EKS manually, run these commands from the repository root. Create and review both plans before applying either:

```sh
for module in 70-ecr 40-eks; do
  terraform -chdir="Infrastructure/terraform/modules/$module" init
  terraform -chdir="Infrastructure/terraform/modules/$module" validate
  terraform -chdir="Infrastructure/terraform/modules/$module" plan -out=tfplan
done

for module in 70-ecr 40-eks; do
  terraform -chdir="Infrastructure/terraform/modules/$module" show tfplan
done

for module in 70-ecr 40-eks; do
  terraform -chdir="Infrastructure/terraform/modules/$module" apply tfplan
done
```

The EKS module creates the `expense-dev` cluster and a managed node group. Do not rerun or destroy these modules casually; Terraform state must remain available and current.

## 8. Add the RDS credentials to Kubernetes

After EKS is ready, configure `kubectl` and verify cluster access:

```sh
aws eks update-kubeconfig --region "$AWS_REGION" --name expense-dev
kubectl get nodes
kubectl create namespace expense --dry-run=client -o yaml | kubectl apply -f -
```

Use the protected environment file created in step 4. Do not copy it into the repository:

```sh
kubectl create secret generic expense-db \
  --namespace expense \
  --from-env-file="$HOME/expense-db.env" \
  --dry-run=client -o yaml | kubectl apply -f -

rm -f "$HOME/expense-db.env"
unset APP_DB_PASSWORD
```

Kubernetes Secrets are not automatically encrypted just because values are base64 encoded. Enable EKS/KMS secret encryption and restrict RBAC in a real environment; consider AWS Secrets Manager with External Secrets instead of a manually managed file.

## 9. Build, publish, and deploy with Jenkins

Run the `main` job again with:

```text
PROVISION_INFRA = false
```

The pipeline validates the code and charts, builds version-tagged Docker images, pushes them to ECR, updates the EKS kubeconfig, and deploys backend and frontend Helm releases into the `expense` namespace. It checks that `expense-db` exists and waits for both rollouts to become healthy.

## 10. Verify the deployment

```sh
kubectl get nodes
kubectl get pods,services -n expense
kubectl rollout status deployment/backend -n expense
kubectl rollout status deployment/frontend -n expense
kubectl get service frontend -n expense
```

Wait for the frontend Service to receive an external address. Open that address in a browser. The AWS load balancer is billable and internet-facing by default; change the Service type and AWS networking configuration if that is not desired.

For app logs:

```sh
kubectl logs deployment/backend -n expense
kubectl logs deployment/frontend -n expense
```

For a manual chart render without deploying:

```sh
helm lint kubernetes/helm/backend
helm lint kubernetes/helm/frontend
helm template backend kubernetes/helm/backend --namespace expense
helm template frontend kubernetes/helm/frontend --namespace expense
```

## Updating the application

Commit and push application, Dockerfile, or Helm changes to a feature branch and review the pull request. After merging to `main`, the Jenkins Multibranch Pipeline can deploy the new version with `PROVISION_INFRA=false`. Infrastructure changes should be reviewed separately; use `PROVISION_INFRA=true` only when intentionally changing the ECR/EKS modules.

## Clean up and avoid surprise charges

Destroying cloud resources is destructive. Back up any database data first. Review each plan and destroy dependent resources in reverse order; do not destroy shared VPC/state resources that other projects use. The RDS module currently disables deletion protection and skips the final snapshot, so do not run `terraform destroy` against a database containing data you need.

Remove the Kubernetes releases and namespace only if you intend to delete the deployment:

```sh
helm uninstall frontend --namespace expense
helm uninstall backend --namespace expense
kubectl delete namespace expense
```

Then review AWS resources and Terraform state before removing EKS, ECR, RDS, network resources, or shared state infrastructure. Keep the S3 state bucket and lock table until all Terraform-managed resources are safely removed.

## Troubleshooting

- **Terraform cannot find an SSM parameter:** Apply the prerequisite module first and confirm the parameter name in step 3.
- **Terraform cannot access state:** Check the S3 bucket, DynamoDB lock table, region, IAM permissions, and backend settings.
- **Jenkins cannot reach the cluster:** Check agent networking, cluster security-group HTTPS ingress, AWS credentials, and EKS access entries.
- **Backend pods fail readiness:** Check `kubectl logs deployment/backend -n expense`, the `expense-db` Secret keys, RDS DNS/network access, database grants, and trusted RDS TLS certificates.
- **Frontend cannot reach API:** Check that backend pods are ready and that the frontend Nginx proxy points to the in-cluster Service `backend:8080`.
- **Frontend Service has no external address:** Check AWS load-balancer provisioning events, subnet tags, and security-group rules; cloud load balancers can take several minutes to provision.

## Contributing and learning

Practice one layer at a time: run the app locally, inspect rendered Helm templates, understand Terraform plans, then automate deployment. Keep changes small, avoid real credentials in source control, and review infrastructure changes before applying them.
