# 🚀 Lambda Deployment CLI Usage Guide

> **Interactive deployment system for seamless AWS Lambda deployment**

The `deploy-cli.sh` script provides an interactive CLI tool that allows you to select and deploy lambda functions to AWS ECR with comprehensive validation and error handling.

## 🌟 Overview

The deployment CLI system features:

- **🎯 Interactive Selection**: Choose platforms and lambdas visually
- **✅ Automatic Validation**: Verify configurations and dependencies
- **🐳 Docker Integration**: Build optimized containers automatically
- **🛡️ Error Handling**: Comprehensive validation and rollback
- **📊 Progress Tracking**: Color-coded output and status updates
- **🔧 Modular Architecture**: Reusable components for different deployment scenarios

## 📋 Prerequisites

### Required Tools

1. **AWS CLI** configured with appropriate credentials
2. **Docker** running and accessible
3. **Bun** package manager [[memory:8422907]] for testing
4. **Environment files** configured for each lambda

### AWS Configuration

- **Account ID**: 509399609859
- **Region**: us-east-1
- **Role**: OrianeCollector
- **ECR Repository**: Auto-created if not exists

## 🔧 Environment Configuration

### Required .env File Format

Each lambda directory must contain a `.env` file with deployment and runtime configuration:

#### 👤 **Handles Lambda** (`lambdas/instagram/handles/.env`)

```bash
# Deployment Configuration
IMAGE_NAME=instagram-handles-collector
FUNCTION_NAME=orn-instagram-handles

# Database Configuration
DB_HOST=your_aurora_endpoint
DB_PORT=5432
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name

# API Configuration
HIKER_API_KEY=your_hiker_api_key
HIKER_API_URL=https://api.hikerapi.com

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-handles
AWS_S3_REGION=us-east-1

# Performance Tuning
RETRIES=3
HIKER_REQUEST_DELAY_MS=300
PROCESSING_CONCURRENCY=3
DEBUG_HIKER=false
ENVIRONMENT=production
```

#### 📹 **Content Lambda** (`lambdas/instagram/content/.env`)

```bash
# Deployment Configuration
IMAGE_NAME=instagram-content-collector
FUNCTION_NAME=orn-instagram-content

# Database Configuration
DB_HOST=your_aurora_endpoint
DB_PORT=5432
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name

# API Configuration
HIKER_API_KEY=your_hiker_api_key
HIKER_API_URL=https://api.hikerapi.com

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-contents
AWS_S3_REGION=us-east-1

# Performance Tuning
HIKER_REQUEST_DELAY_MS=300
PROCESSING_CONCURRENCY=3
MAX_COMMENTS_PER_VIDEO=1000
COMMENTS_PER_PAGE=50
DEBUG_HIKER=false
```

#### 📊 **Acquisition Lambda** (`lambdas/instagram/acquisition/.env`)

```bash
# Deployment Configuration
IMAGE_NAME=instagram-acquisition-collector
FUNCTION_NAME=orn-instagram-acquisition

# Database Configuration
DB_HOST=your_aurora_endpoint
DB_PORT=5432
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name

# API Configuration
HIKER_API_KEY=your_hiker_api_key
HIKER_API_URL=https://api.hikerapi.com

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-contents
AWS_S3_REGION=us-east-1

# Content Processing
LOOKBACK_MONTHS=3
RETRIES=3
HIKER_REQUEST_DELAY_MS=300
MAX_VIDEO_DURATION=300
VIDEO_QUALITY=720
PROCESSING_CONCURRENCY=2
REFRESH_COOLDOWN_MINUTES=60

# Behavior Flags
DISABLE_COMMENTS=false

# Development
DEBUG_HIKER=false
```

## 🚀 Usage

### Interactive Deployment

Run the deployment script from the project root:

```bash
./deploy-cli.sh
```

The CLI will guide you through:

1. **🎯 Platform Selection**: Choose from available platforms (instagram, tiktok, etc.)
2. **📱 Lambda Selection**: Choose from available lambdas within the selected platform
3. **🔍 Configuration Review**: Review the selected configuration and environment variables
4. **✅ Deployment Confirmation**: Confirm before proceeding with build and push
5. **🐳 Docker Build**: Build optimized container image
6. **📤 ECR Push**: Push image to AWS ECR repository
7. **📊 Status Report**: Display deployment results and next steps

### Quick Deployment (Non-Interactive)

For automated deployments, use the `--yes` flag:

```bash
./deploy-cli.sh --platform instagram --lambda acquisition --yes
```

### Available Options

```bash
./deploy-cli.sh [OPTIONS]

Options:
  --platform PLATFORM    Target platform (instagram, tiktok)
  --lambda LAMBDA         Target lambda (acquisition, content, handles)
  --yes                   Skip confirmation prompts
  --help                  Show help message
```

## 🏗️ Script Architecture

The CLI has been broken down into modular components:

### Core Scripts

- **`deploy-cli.sh`** - Main CLI script with interactive menus
- **`lib/utils.sh`** - Common utilities and AWS configuration
- **`lib/menu.sh`** - Interactive menu functions and user prompts
- **`lib/deploy.sh`** - Docker build and ECR push functionality

### Key Functions

- **Platform Detection**: Automatically discovers available platforms
- **Lambda Discovery**: Finds available lambdas within each platform
- **Configuration Validation**: Verifies .env files and required variables
- **Docker Integration**: Builds optimized multi-stage containers
- **ECR Management**: Creates repositories and pushes images
- **Error Recovery**: Comprehensive error handling with rollback capabilities

## 🛡️ Error Handling & Validation

The script performs comprehensive validation and will exit with descriptive errors if:

### Pre-Deployment Checks

- ❌ No `.env` file exists in the selected lambda directory
- ❌ Required environment variables are missing or invalid
- ❌ Docker is not running or accessible
- ❌ AWS CLI is not configured or credentials are invalid
- ❌ No Dockerfile exists in the lambda directory

### Build & Deployment Checks

- ❌ Docker build fails due to syntax errors or missing dependencies
- ❌ ECR repository creation fails due to permissions
- ❌ Image push fails due to network or authentication issues
- ❌ Lambda function update fails due to configuration errors

### Recovery & Rollback

- 🔄 Automatic cleanup of failed builds
- 📊 Detailed error logging for troubleshooting
- 🛡️ Graceful degradation with informative error messages
- 🔍 Comprehensive validation before each deployment step

## 📊 Deployment Process

### 1. **Pre-Deployment Validation**

```bash
✅ Checking Docker availability
✅ Validating AWS credentials
✅ Verifying .env configuration
✅ Checking Dockerfile existence
```

### 2. **Docker Build Process**

```bash
🐳 Building optimized container image
📦 Installing dependencies with Bun
🔧 Compiling TypeScript code
📏 Optimizing image size
```

### 3. **ECR Push Process**

```bash
📤 Authenticating with ECR
🏗️ Creating repository if needed
📦 Tagging and pushing image
✅ Verifying push success
```

### 4. **Post-Deployment**

```bash
📊 Generating deployment report
🔗 Providing Lambda function URLs
📝 Logging deployment details
🎯 Next steps and recommendations
```

## 📋 Logging & Monitoring

### Log Locations

- **Docker Build Logs**: `/tmp/lambda-deploy-logs/docker_build_{image_name}.log`
- **ECR Push Logs**: `/tmp/lambda-deploy-logs/docker_push_{image_name}.log`
- **Deployment Logs**: `/tmp/lambda-deploy-logs/deployment_{timestamp}.log`

### Log Content

- **Build Process**: Docker build steps, dependency installation, compilation
- **Push Process**: ECR authentication, image tagging, upload progress
- **Error Details**: Comprehensive error messages with troubleshooting hints
- **Performance Metrics**: Build time, image size, upload speed

## 🔧 Advanced Configuration

### Custom AWS Settings

Modify `lib/utils.sh` for custom AWS configuration:

```bash
# AWS Configuration
AWS_ACCOUNT_ID="509399609859"
AWS_REGION="us-east-1"
AWS_ROLE="OrianeCollector"
ECR_REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
```

### Docker Build Optimization

The deployment system uses optimized multi-stage Docker builds:

```dockerfile
# Build stage with Bun
FROM oven/bun:1 as builder
WORKDIR /app
COPY package.json bun.lockb ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

# Runtime stage
FROM public.ecr.aws/lambda/nodejs:18
COPY --from=builder /app/dist/index.js ${LAMBDA_TASK_ROOT}/
COPY --from=builder /app/node_modules ${LAMBDA_TASK_ROOT}/node_modules/
CMD ["index.handler"]
```

## 🎯 Best Practices

### Environment Management

- 🔐 Use separate .env files for different environments (dev, staging, prod)
- 🔑 Store sensitive credentials in AWS Secrets Manager
- 📝 Document all environment variables in lambda READMEs
- ✅ Validate configurations before deployment

### Deployment Strategy

- 🧪 Test locally with `bun test` before deployment
- 📊 Monitor deployment logs for any issues
- 🔄 Use blue-green deployments for production updates
- 📈 Monitor Lambda function metrics after deployment

### Security Considerations

- 🛡️ Use IAM roles with minimal required permissions
- 🔐 Enable VPC endpoints for secure database access
- 📊 Monitor access logs and unusual activity
- 🔒 Regularly rotate API keys and credentials

## 🆘 Troubleshooting

### Common Issues

#### Docker Build Failures

```bash
# Check Docker daemon status
docker info

# Verify Dockerfile syntax
docker build --no-cache -t test-image .
```

#### AWS Authentication Issues

```bash
# Verify AWS credentials
aws sts get-caller-identity

# Check ECR permissions
aws ecr describe-repositories
```

#### Environment Configuration Issues

```bash
# Validate .env file format
source .env && echo $IMAGE_NAME

# Check required variables
grep -E "^(DB_HOST|HIKER_API_KEY|AWS_S3_BUCKET)" .env
```

### Getting Help

1. **Check Logs**: Review deployment logs in `/tmp/lambda-deploy-logs/`
2. **Validate Configuration**: Ensure all required environment variables are set
3. **Test Locally**: Run `bun test` to verify lambda functionality
4. **Review Documentation**: Check individual lambda README files for specific requirements

## 🎉 Success Indicators

A successful deployment will show:

```bash
✅ Docker build completed successfully
✅ Image pushed to ECR repository
✅ Lambda function updated
📊 Deployment completed in X minutes
🔗 Function URL: https://...
📝 Next steps: Configure triggers and test function
```

Your lambda is now ready for production use! 🚀
