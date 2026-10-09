├── architecture/
│   ├── aws-architecture.drawio
│   ├── network-diagram.png
│   └── README.md
│
├── infrastructure/
│   ├── terraform/
│   │   ├── modules/
│   │   │   ├── vpc/
│   │   │   ├── eks/
│   │   │   ├── rds/
│   │   │   ├── alb/
│   │   │   ├── security-groups/
│   │   │   └── iam/
│   │   ├── dev/
│   │   ├── qa/
│   │   ├── uat/
│   │   └── prod/
│   │
│   └── ansible/
│       ├── playbooks/
│       └── inventory/
│
├── kubernetes/
│   ├── frontend/
│   ├── accounts-service/
│   ├── transactions-service/
│   ├── customer-service/
│   ├── notifications-service/
│   ├── ingress/
│   └── monitoring/
│
├── applications/
│   ├── frontend/
│   ├── accounts/
│   ├── transactions/
│   ├── customers/
│   └── notifications/
│
├── cicd/
│   ├── github-actions/
│   ├── jenkins/
│   └── sonar/
│
├── monitoring/
│   ├── prometheus/
│   ├── grafana/
│   ├── loki/
│   └── alertmanager/
│
├── security/
│   ├── trivy/
│   ├── tfsec/
│   └── secrets/
│
├── scripts/
│
├── docs/