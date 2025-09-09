#!/bin/bash

# Lambda Deployment CLI Tool
# Interactive or non-interactive script to build and deploy lambda functions to ECR

# Get script directory for relative imports
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Source utility functions
source "$SCRIPT_DIR/lib/utils.sh"
source "$SCRIPT_DIR/lib/menu.sh" 
source "$SCRIPT_DIR/lib/deploy.sh"

# Trap to ensure cleanup on exit
trap cleanup EXIT

usage() {
    cat <<EOF
Usage: $(basename "$0") [options]

Options:
  --platform <name>    Platform directory under lambdas/ (e.g., instagram)
  --lambda <name>      Lambda directory under lambdas/<platform>/ (e.g., handles)
  --yes                Non-interactive mode; skip confirmation
  -h, --help           Show this help

If --platform and --lambda are provided, runs non-interactively.
Otherwise, an interactive menu will be shown.
EOF
}

# Main function
main() {
    echo -e "${BLUE}===== Lambda Deployment CLI =====${NC}"
    echo ""

    # Base lambdas directory (absolute path)
    local lambdas_dir="$SCRIPT_DIR/lambdas"

    local platform=""
    local lambda=""
    local auto_yes="false"

    # Parse args
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --platform)
                platform="$2"; shift 2;;
            --lambda)
                lambda="$2"; shift 2;;
            --yes)
                auto_yes="true"; shift;;
            -h|--help)
                usage; exit 0;;
            *)
                echo -e "${RED}Unknown option: $1${NC}"; usage; exit 1;;
        esac
    done

    if [ -n "$platform" ] && [ -n "$lambda" ]; then
        # Non-interactive path
        local platform_dir="$lambdas_dir/$platform"
        local lambda_path="$platform_dir/$lambda"
        check_directory "$platform_dir"
        check_directory "$lambda_path"

        info_message "Extracting IMAGE_NAME from .env file..."
        local image_name=$(get_image_name "$lambda_path")

        display_selection "$platform" "$lambda" "$image_name" "$lambda_path"
        if [ "$auto_yes" != "true" ]; then
            confirm_action "Deploy lambda '$lambda' with image name '$image_name'?"
        fi

        deploy_lambda "$lambda_path" "$image_name"
    else
        # Interactive flow
        # Step 1: Select platform (instagram, tiktok, etc.)
        echo -e "${BLUE}Step 1: Select Platform${NC}"
        select_directory "$lambdas_dir" "Choose a platform:" platform
        echo ""

        # Step 2: Select lambda within platform
        echo -e "${BLUE}Step 2: Select Lambda${NC}"
        local platform_dir="$lambdas_dir/$platform"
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
    fi

}

# Run main function
main "$@"
