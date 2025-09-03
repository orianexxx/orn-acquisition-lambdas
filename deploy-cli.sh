#!/bin/bash

# Lambda Deployment CLI Tool
# Interactive script to build and deploy lambda functions to ECR

# Get script directory for relative imports
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Source utility functions
source "$SCRIPT_DIR/lib/utils.sh"
source "$SCRIPT_DIR/lib/menu.sh" 
source "$SCRIPT_DIR/lib/deploy.sh"

# Trap to ensure cleanup on exit
trap cleanup EXIT

# Main function
main() {
    echo -e "${BLUE}===== Lambda Deployment CLI =====${NC}"
    echo ""
    
    # Base lambdas directory
    local lambdas_dir="$SCRIPT_DIR/lambdas"
    
    # Step 1: Select platform (instagram, tiktok, etc.)
    echo -e "${BLUE}Step 1: Select Platform${NC}"
    local platform
    select_directory "$lambdas_dir" "Choose a platform:" platform
    echo ""
    
    # Step 2: Select lambda within platform
    echo -e "${BLUE}Step 2: Select Lambda${NC}"
    local platform_dir="$lambdas_dir/$platform"
    local lambda
    select_directory "$platform_dir" "Choose a lambda function:" lambda
    echo ""
    
    # Step 3: Build lambda path and validate
    local lambda_path="$platform_dir/$lambda"
    
    # Step 4: Extract IMAGE_NAME from .env file
    info_message "Extracting IMAGE_NAME from .env file..."
    local image_name=$(get_image_name "$lambda_path")
    
    # Step 5: Display selection and confirm
    display_selection "$platform" "$lambda" "$image_name" "$lambda_path"
    confirm_action "Deploy lambda '$lambda' with image name '$image_name'?"
    
    # Step 6: Deploy the lambda
    deploy_lambda "$lambda_path" "$image_name"
    
    echo ""
    success_message "🎉 Lambda deployment completed successfully!"
    info_message "Platform: $platform"
    info_message "Lambda: $lambda"  
    info_message "Image: ${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${image_name}:latest"
}

# Run main function
main "$@"
