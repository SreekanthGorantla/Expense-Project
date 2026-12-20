variable "project_name" {
  default = "expense"
}

variable "environment" {
  default = "dev"
}

variable "authorized_ssh_cidrs" {
  description = "Trusted IPv4 CIDRs allowed to SSH to bastion and VPN hosts. Empty disables public SSH ingress."
  type        = list(string)
  default     = []
}

variable "common_tags" {
  default = {
    Project     = "expense"
    Environment = "dev"
    Terraform   = "true"
  }
}

