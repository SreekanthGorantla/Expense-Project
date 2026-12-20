Expense-Project/
├── applications/
│   ├── backend/                 # Node.js API, schema, and Dockerfile
│   └── frontend/                # Static frontend and Dockerfile
├── Infrastructure/
│   ├── ansible/                 # VM-based deployment playbooks and roles
│   └── terraform/
│       └── modules/             # VPC, security groups, RDS, EKS, and ECR
├── kubernetes/
│   └── helm/
│       ├── backend/
│       └── frontend/
├── cicd/
│   └── jenkins/
│       ├── Jenkinsfile
│       └── README.md
├── Scripts/
└── README.MD