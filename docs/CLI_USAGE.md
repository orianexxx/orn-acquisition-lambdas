# Lambda Deployment CLI Usage

## Overview

The `push_image.sh` script is now a reusable CLI tool that allows you to interactively select and deploy lambda functions to AWS ECR.

## Prerequisites

1. **AWS CLI** configured with appropriate credentials
2. **Docker** running and accessible
3. **.env files** in each lambda directory

## Required .env File Format

Each lambda directory must contain a `.env` file with the `IMAGE_NAME` variable:

```bash
# Example .env file
IMAGE_NAME=your-image-name-here
```

### Example .env files for existing lambdas:

**lambdas/instagram/acquisition/.env:**

```bash
IMAGE_NAME=instagram-acquisition-collector
```

**lambdas/instagram/content/.env:**

```bash
IMAGE_NAME=instagram-content-collector
```

**lambdas/instagram/handles/.env:**

```bash
IMAGE_NAME=instagram-handles-collector
```

## Usage

Run the script from the project root:

```bash
./push_image.sh
```

The CLI will guide you through:

1. **Platform Selection**: Choose from available platforms (instagram, tiktok, etc.)
2. **Lambda Selection**: Choose from available lambdas within the selected platform
3. **Configuration Review**: Review the selected configuration
4. **Deployment Confirmation**: Confirm before proceeding with build and push

## Script Structure

The CLI has been broken down into modular components:

- `push_image.sh` - Main CLI script
- `lib/utils.sh` - Common utilities and configuration
- `lib/menu.sh` - Interactive menu functions
- `lib/deploy.sh` - Docker build and ECR push functionality

## Error Handling

The script will exit with an error if:

- No `.env` file exists in the selected lambda directory
- `IMAGE_NAME` is not defined in the `.env` file
- Docker is not running
- AWS CLI is not configured
- No Dockerfile exists in the lambda directory
- Build or push operations fail

## Configuration

Default AWS configuration in `lib/utils.sh`:

- Account ID: 509399609859
- Region: us-east-1
- Role: OrianeCollector

## Logs

Docker push logs are saved to `/tmp/lambda-deploy-logs/docker_push_{image_name}.log`
