# Jenkins on EKS

`Jenkinsfile` validates the application and Helm charts on every branch. On `main`, it builds and pushes backend and frontend images to ECR, then deploys both Helm releases to the `expense` namespace. Set `PROVISION_INFRA` when manually running the main-branch job to plan ECR/EKS changes; Jenkins pauses for approval before applying them. There is deliberately no automated destroy action.

## Required infrastructure

The pipeline provisions only the ECR repositories and EKS cluster. The network, security groups, remote Terraform state, and database must already exist:

- The VPC, private subnets, EKS control-plane security group, and EKS node security group must publish these SSM parameters: `/expense/dev/vpc_id`, `/expense/dev/private_subnet_ids`, `/expense/dev/eks_control_plane_sg_id`, and `/expense/dev/eks_node_sg_id`.
- The Terraform state bucket and DynamoDB lock table configured in the `40-eks` and `70-ecr` modules must exist and be accessible to Jenkins.
- The RDS database/schema and its network access from EKS nodes must be configured. Run `applications/backend/schema/backend.sql` against the database, and create a database user with only the required privileges. Supply its host, username, password, and database name through a Kubernetes Secret; credentials are not stored in Git.
- The Jenkins AWS identity must be permitted to manage ECR and EKS and to create the resources declared by the Terraform modules. The identity used for deployment must be the same cluster creator (or separately granted EKS access).
- The EKS node group is created without an SSH key pair. Use AWS Systems Manager for node access if required. The backend verifies TLS when connecting to MySQL; ensure the RDS CA certificate is trusted by the Node.js image.

## Jenkins agent and credentials

Create a Jenkins agent with label `expense-eks` and install Terraform, AWS CLI v2, Docker, `kubectl`, Helm 3, Node.js 24, and the Jenkins AWS Steps and AnsiColor plugins. Docker must be usable by the Jenkins agent account. Configure an AWS credential in Jenkins with ID `aws-creds`; the pipeline expects the AWS Steps `withAWS` wrapper. Configure the repository as a Jenkins Multibranch Pipeline so only the `main` branch publishes/deploys.

Before the first application deployment, provision the cluster and create the database Secret in the `expense` namespace. Its keys must be `DB_HOST`, `DB_USER`, `DB_PWD`, and `DB_DATABASE`. For example, create a protected, temporary env file outside the repository with those four values and apply it with:

```sh
kubectl create namespace expense --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic expense-db --namespace expense \
  --from-env-file=/secure/path/expense-db.env
```

Remove the temporary file using your organization's secret-handling procedure. Never commit it or put actual database values in a Jenkinsfile. The pipeline checks that this Secret exists and fails before deploying if it does not.

The frontend Service uses `LoadBalancer`, so AWS provisions a public load balancer and associated billable resources. Retrieve its endpoint with `kubectl get service frontend -n expense`. Adjust the Service type and AWS networking annotations if the application should not be internet-facing.

## First run

1. Complete the network, security-group, Terraform state, and RDS prerequisites above.
2. Run the `main` job with `PROVISION_INFRA` enabled and approve the displayed Terraform plans. This creates ECR and EKS only.
3. Configure the database Secret in the new cluster.
4. Run the `main` job again with `PROVISION_INFRA` disabled to build, publish, and deploy the application.

The cluster module currently enables the public EKS API endpoint. Restrict its allowed CIDRs to the Jenkins agent's trusted egress addresses before using it outside a learning environment.
