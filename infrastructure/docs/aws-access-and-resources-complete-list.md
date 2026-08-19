# MinRV AWS — Complete Resource & Access List (One Copy)

Platform: **MinRV v2** · Region: **`eu-west-1`** · Repo: **`4401digitalisation/minrv`** · Branch: **`v2`**

Use this document as a single checklist for AWS admins, security, and DevOps when granting access.

---

## PART A — AWS ACCOUNTS & ENVIRONMENTS

```
Environment     AWS Account ID (from repo manifests)    Region          GitHub secret
─────────────────────────────────────────────────────────────────────────────────────
dev             111111111111                            eu-west-1    AWS_ROLE_ARN_DEV
staging         222222222222                            eu-west-1    AWS_ROLE_ARN_STAGING
production      333333333333                            eu-west-1    AWS_ROLE_ARN_PRODUCTION
```

Replace account IDs with your real account IDs when granting access.

**Rule:** One AWS account per environment. Do not share runtime resources across dev/staging/prod.

---

## PART B — CLOUDFORMATION STACKS (DEPLOY PER ACCOUNT)

Deploy in this exact order (12 stacks per account):

```
#  Bootstrap (once per account — before GitHub can deploy the rest)
1.  minrv-{env}-oidc          →  infrastructure/templates/identity/github-oidc-deploy-role.yml

#  Platform (via GitHub Actions or deploy.sh)
2.  minrv-{env}-shared        →  infrastructure/templates/shared/globals.yml
3.  minrv-{env}-network       →  infrastructure/templates/networking/vpc.yml
4.  minrv-{env}-security      →  infrastructure/templates/security/kms-and-secrets.yml
5.  minrv-{env}-token         →  infrastructure/templates/identity/pre-token-claim-injector.yml
6.  minrv-{env}-identity      →  infrastructure/templates/identity/cognito-core.yml
7.  minrv-{env}-storage       →  infrastructure/templates/storage/log-archive.yml
8.  minrv-{env}-db            →  infrastructure/templates/databases/aurora-postgres.yml
9.  minrv-{env}-compute       →  infrastructure/templates/compute/ecs-fargate-platform.yml
10. minrv-{env}-monitoring    →  infrastructure/templates/monitoring/observability.yml
11. minrv-{env}-backup        →  infrastructure/templates/backup/aws-backup.yml
12. minrv-{env}-compliance    →  infrastructure/templates/compliance/security-baseline.yml
```

Replace `{env}` with: `dev`, `staging`, or `production`.

**Mandatory order:** `token` (pre-token Lambda) **before** `identity` (Cognito).

---

## PART C — ALL AWS RESOURCES CREATED (BY SERVICE)

### C.1 IAM & identity

```
AWS::IAM::OIDCProvider                    GitHub Actions federation (token.actions.githubusercontent.com)
AWS::IAM::Role                            minrv-{env}-github-actions-cfn
AWS::IAM::ManagedPolicy                   minrv-{env}-github-actions-cfn-policy
AWS::IAM::Role                            Pre-token Lambda execution role
AWS::IAM::Role                            ECS task execution role
AWS::Cognito::UserPool                    minrv-{env}-v2-users (new pool per env)
AWS::Cognito::UserPoolClient              App client for Frontend/Backend
AWS::Cognito::UserPoolGroup               SuperAdmin
AWS::Cognito::UserPoolGroup               TenantAdmin
AWS::Cognito::UserPoolGroup               ProjectManager
AWS::Cognito::UserPoolGroup               Analyst
AWS::Cognito::UserPoolGroup               Viewer
AWS::Lambda::Function                     Pre Token Generation (tenant_id / roles claims)
AWS::Lambda::Permission                   Cognito → invoke pre-token Lambda
```

### C.2 Networking (EC2 / VPC)

```
AWS::EC2::VPC
AWS::EC2::InternetGateway
AWS::EC2::VPCGatewayAttachment
AWS::EC2::Subnet                          (6 subnets: public / private app / private data × 2 AZs)
AWS::EC2::EIP                             (2)
AWS::EC2::NatGateway                        (2)
AWS::EC2::VPCEndpoint                       (S3 gateway endpoint)
AWS::EC2::SecurityGroup                     (app — from security stack)
AWS::EC2::SecurityGroup                     (data — from security stack)
```

### C.3 Security, secrets, encryption

```
AWS::KMS::Key
AWS::SecretsManager::Secret               (database credentials)
```

### C.4 Storage

```
AWS::S3::Bucket                           {SystemName}-{Environment}-{AccountId}-cfn-artifacts
AWS::S3::Bucket                           {SystemName}-{Environment}-{AccountId}-security-logs
```

### C.5 Database

```
AWS::RDS::DBSubnetGroup
AWS::RDS::DBCluster                       Aurora PostgreSQL
AWS::RDS::DBInstance                      Aurora writer instance
```

### C.6 Compute & logs

```
AWS::ECS::Cluster
AWS::ECS::TaskDefinition                  (platform baseline; extend for Frontend/Backend services)
AWS::IAM::Role                            ECS task execution
CloudWatch Logs                           (via ECS awslogs driver on tasks)
```

### C.7 Monitoring & notifications

```
AWS::SNS::Topic
AWS::SNS::Subscription
AWS::CloudWatch::Alarm
```

### C.8 Backup

```
AWS::Backup::BackupVault
AWS::Backup::BackupPlan
```

### C.9 Compliance & security services

```
AWS::SecurityHub::Hub
AWS::GuardDuty::Detector
AWS::Config::ConfigurationRecorder
AWS::IAM::AccessAnalyzer::Analyzer
```

(Service-linked role used by Config: `AWSServiceRoleForConfig` — AWS-managed)

### C.10 Not in current CloudFormation templates (target / legacy app — grant separately if used)

```
Amazon EC2 Application Load Balancer (ALB)          Ingress for Frontend + Backend (target architecture)
Amazon ECS Service + Service Discovery            Run Frontend/Backend tasks behind ALB
Amazon ECR                                          Container images (when ECS deploy is added)
AWS Certificate Manager (ACM)                       TLS on ALB
Amazon Route 53                                     DNS for app domain
AWS WAF                                             Web ACL on ALB (target architecture)
Amazon RDS Proxy                                    Connection pooling to Aurora (target architecture)
Amazon S3                                           App file-upload bucket (legacy Backend .env: S3_BUCKET)
Amazon Cognito (legacy pool)                        me-central-1 pool until v2 cutover complete
```

**Not required for v2 platform deploy today:** API Gateway, EKS, App Runner.

---

## PART D — WHO NEEDS WHAT ACCESS

### D.1 Human account admin (one-time bootstrap per AWS account)

**Purpose:** Create GitHub OIDC provider (if missing) + deploy `minrv-{env}-oidc` stack.

**Reference policy file:** `infrastructure/docs/iam-bootstrap-admin-policy.json`

**IAM actions (copy for ticket / policy):**

```
iam:CreateOpenIDConnectProvider
iam:DeleteOpenIDConnectProvider
iam:GetOpenIDConnectProvider
iam:ListOpenIDConnectProviders
iam:TagOpenIDConnectProvider
iam:UpdateOpenIDConnectProvider

cloudformation:CreateStack
cloudformation:UpdateStack
cloudformation:DeleteStack
cloudformation:DescribeStacks
cloudformation:DescribeStackEvents
cloudformation:GetTemplate
cloudformation:ListStacks

iam:CreateRole
iam:DeleteRole
iam:GetRole
iam:PassRole
iam:PutRolePolicy
iam:DeleteRolePolicy
iam:AttachRolePolicy
iam:DetachRolePolicy
iam:CreatePolicy
iam:DeletePolicy
iam:GetPolicy
iam:CreatePolicyVersion
iam:DeletePolicyVersion
iam:ListPolicyVersions
iam:TagRole
iam:TagPolicy
```

**Scripts:**

```
./infrastructure/scripts/create-github-oidc-provider.sh     # admin only, once per account
./infrastructure/scripts/bootstrap-dev-oidc.sh                # dev
./infrastructure/scripts/bootstrap-oidc.sh staging            # staging
./infrastructure/scripts/bootstrap-oidc.sh production       # production
```

---

### D.2 GitHub Actions deploy role (ongoing — all platform stacks)

**Role name:** `minrv-{env}-github-actions-cfn`

**How it is assumed:** GitHub OIDC → `sts:AssumeRoleWithWebIdentity`

**Trust conditions (copy):**

```
Principal:  Federated → GitHub OIDC provider ARN
Action:     sts:AssumeRoleWithWebIdentity
Condition:
  token.actions.githubusercontent.com:aud = sts.amazonaws.com
  token.actions.githubusercontent.com:sub LIKE:
    - repo:4401digitalisation/minrv:ref:refs/heads/v2
    - repo:4401digitalisation/minrv:environment:dev|staging|production
```

**AWS IAM policy — service namespaces (full deploy policy in repo):**

```
cloudformation:*
s3:*
iam:*
kms:*
ec2:*
rds:*
cognito-idp:*
lambda:*
ecs:*
logs:*
sns:*
secretsmanager:*
backup:*
guardduty:*
securityhub:*
config:*
access-analyzer:*
elasticloadbalancing:*
application-autoscaling:*
events:*
cloudwatch:*
```

**Resource scope in template:** `*` (bootstrap — tighten after platform is stable)

**GitHub repository configuration (copy):**

```
Repository secrets (required):
  AWS_ROLE_ARN_DEV
  AWS_ROLE_ARN_STAGING
  AWS_ROLE_ARN_PRODUCTION

GitHub Environments (required):
  dev
  staging          → enable required reviewers
  production       → enable required reviewers

Workflow:
  .github/workflows/cloudformation-infrastructure.yml

Deploy branch:
  v2
```

---

### D.3 Runtime IAM roles (created by stacks — deploy role needs iam:PassRole)

```
Pre-token Lambda execution role     →  Cognito Pre Token Generation trigger
ECS task execution role             →  ECS tasks (logs, ECR pull when added)
```

---

### D.4 Application / developer access (after platform is live — optional)

Grant separately per role (not defined in bootstrap policy):

```
CloudWatch Logs          Read logs for Backend/Frontend/DQA
Secrets Manager          Read DB secret (scoped to secret ARN)
RDS                      Connect via bastion or RDS Proxy (scoped)
Cognito User Pools       Admin user management (scoped cognito-idp actions)
S3                       PutObject/GetObject on app upload bucket
ECS                      Update service / force deployment (scoped)
```

---

## PART E — APPLICATION CONFIG AFTER DEPLOY (COPY)

Set in Backend / Frontend / CI per environment from CloudFormation outputs:

```
AWS_REGION=eu-west-1
COGNITO_USER_POOL_ID=<from minrv-{env}-identity stack output>
COGNITO_CLIENT_ID=<from minrv-{env}-identity stack output>
COGNITO_CLIENT_SECRET=<if app client uses secret>
DATABASE_URL or DB_HOST/DB_USER/DB_PASSWORD=<from Secrets Manager / Aurora outputs>
FRONTEND_URL=<public app URL>
```

Registry integrations (non-AWS — credentials in Secrets Manager or env):

```
ISOMETRIC_ACCESS_TOKEN / ISOMETRIC_CLIENT_SECRET / ISOMETRIC_API_BASE
PURO_CLIENT_ID / PURO_CLIENT_SECRET / PURO_API_BASE / PURO_TOKEN_ENDPOINT
```

---

## PART F — COMPLETE PRE-DEPLOY CHECKLIST (COPY)

Per AWS account (dev, staging, production):

```
[ ] AWS account created and billing/SCP allows required services in eu-west-1
[ ] Human admin can create OIDC provider OR OIDC provider already exists in account
[ ] Stack minrv-{env}-oidc deployed (CREATE_COMPLETE or UPDATE_COMPLETE)
[ ] GitHub secret AWS_ROLE_ARN_{ENV} = GitHubActionsDeployRoleArn output
[ ] GitHub Environment {env} exists (approvals on staging/production)
[ ] All 12 platform stacks deploy successfully in order
[ ] Cognito outputs wired to app config (new v2 pool — do not reuse legacy pool IDs)
[ ] Aurora + Secrets Manager wired to Backend
[ ] SNS alarm subscription email/endpoint confirmed
[ ] AWS Backup plan enabled and restore test scheduled
[ ] Security Hub / GuardDuty / Config enabled in compliance stack
```

---

## PART G — SINGLE COPY: ALL AWS SERVICE NAMES

Paste into access request / security review:

```
Amazon CloudFormation
AWS Identity and Access Management (IAM)
Amazon Cognito
AWS Lambda
Amazon VPC (EC2)
Amazon EC2 (subnets, NAT, IGW, EIP, security groups, VPC endpoints)
AWS Key Management Service (KMS)
AWS Secrets Manager
Amazon S3
Amazon RDS (Aurora PostgreSQL)
Amazon Elastic Container Service (ECS)
Amazon CloudWatch (Logs, Alarms)
Amazon Simple Notification Service (SNS)
AWS Backup
AWS Security Hub
Amazon GuardDuty
AWS Config
IAM Access Analyzer
Elastic Load Balancing (when ALB stack added)
Application Auto Scaling (when ECS autoscaling added)
Amazon EventBridge (optional incident routing)
```

---

## PART H — SINGLE COPY: IAM ACTION BUNDLE FOR GITHUB DEPLOY ROLE

```
cloudformation:*
s3:*
iam:*
kms:*
ec2:*
rds:*
cognito-idp:*
lambda:*
ecs:*
logs:*
sns:*
secretsmanager:*
backup:*
guardduty:*
securityhub:*
config:*
access-analyzer:*
elasticloadbalancing:*
application-autoscaling:*
events:*
cloudwatch:*
```

---

## PART I — SINGLE COPY: ONE-TIME ADMIN IAM ACTIONS (BOOTSTRAP ONLY)

```
iam:CreateOpenIDConnectProvider
iam:DeleteOpenIDConnectProvider
iam:GetOpenIDConnectProvider
iam:ListOpenIDConnectProviders
iam:TagOpenIDConnectProvider
iam:UpdateOpenIDConnectProvider
cloudformation:CreateStack
cloudformation:UpdateStack
cloudformation:DeleteStack
cloudformation:DescribeStacks
cloudformation:DescribeStackEvents
cloudformation:GetTemplate
cloudformation:ListStacks
iam:CreateRole
iam:DeleteRole
iam:GetRole
iam:PassRole
iam:PutRolePolicy
iam:DeleteRolePolicy
iam:AttachRolePolicy
iam:DetachRolePolicy
iam:CreatePolicy
iam:DeletePolicy
iam:GetPolicy
iam:CreatePolicyVersion
iam:DeletePolicyVersion
iam:ListPolicyVersions
iam:TagRole
iam:TagPolicy
```

---

## PART J — RELATED REPO PATHS

```
infrastructure/templates/                    CloudFormation templates
infrastructure/environments/*/stacks.yaml      Stack order per env
infrastructure/parameters/*/*.json           Stack parameters
infrastructure/scripts/bootstrap-dev-oidc.sh
infrastructure/scripts/bootstrap-oidc.sh
infrastructure/scripts/deploy.sh
infrastructure/docs/iam-bootstrap-admin-policy.json
infrastructure/docs/bootstrap-v2.md
infrastructure/docs/stack-dependencies.md
infrastructure/docs/resource-connectivity-diagrams.md
.github/workflows/cloudformation-infrastructure.yml
```

---

*End of complete list — MinRV v2 infrastructure access & resources.*
