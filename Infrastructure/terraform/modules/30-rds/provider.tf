terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.28"
    }
  }

  backend "s3" {
    bucket         = "sreeaws-remote-state-dev"
    key            = "expense-dev-rds" # Should be unique
    region         = "us-east-1"
    dynamodb_table = "sreeaws-remote-state-dev"
  }
}

provider "aws" {
  # Configuration options
  region = "us-east-1"
}