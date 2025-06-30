#!/bin/bash

# ==============================================================================
# Comprehensive and Optimized Deployment Script for Cloud Run
# ==============================================================================
# This script deploys from source ONCE, then performs a fast metadata update.
# 1. Sets up configuration variables.
# 2. Checks for prerequisites like gcloud CLI.
# 3. Enables all necessary Google Cloud APIs.
# 4. Creates a dedicated Service Account if it doesn't exist.
# 5. Creates a Cloud Tasks queue if it doesn't exist.
# 6. Deploys the service from source, which builds and pushes the image.
# 7. Binds the necessary IAM roles to allow Cloud Tasks to invoke the service.
# 8. Re-deploys the service using the previously built image (fast update)
#    to inject its own URL as an environment variable.
# ==============================================================================

# Exit immediately if a command exits with a non-zero status.
set -e

# --- Configuration (Modify these variables as needed) ---
SERVICE_NAME="scheduler-service"
REGION="asia-south1"
SERVICE_ACCOUNT_NAME="opt-backend-sa"
CLOUD_TASKS_QUEUE_ID="opt-queue"
# --------------------------------------------------------

# --- Auto-populated variables ---
PROJECT_ID=$(gcloud config get-value project)
if [ -z "$PROJECT_ID" ]; then
    echo "❌ Error: No active Google Cloud project found. Please run 'gcloud config set project YOUR_PROJECT_ID'."
    exit 1
fi
SERVICE_ACCOUNT_EMAIL="${SERVICE_ACCOUNT_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")
CLOUD_TASKS_SA_EMAIL="service-${PROJECT_NUMBER}@gcp-sa-cloudtasks.iam.gserviceaccount.com"


# --- Step 1: Prerequisite Checks ---
echo "🔎 Checking for prerequisites..."
if ! command -v gcloud &> /dev/null; then
    echo "❌ gcloud command could not be found. Please install the Google Cloud SDK."
    exit 1
fi
echo "✅ Prerequisites are available."


# --- Step 2: Enable Required Google Cloud APIs ---
echo "⚙️ Enabling necessary Google Cloud APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  iam.googleapis.com \
  cloudtasks.googleapis.com \
  artifactregistry.googleapis.com \
  cloudresourcemanager.googleapis.com


# --- Step 3: Create Service Account if it doesn't exist ---
echo "👤 Checking for Service Account: ${SERVICE_ACCOUNT_NAME}..."
if ! gcloud iam service-accounts describe "$SERVICE_ACCOUNT_EMAIL" --project="$PROJECT_ID" &> /dev/null; then
    echo "   Service Account not found. Creating..."
    gcloud iam service-accounts create "$SERVICE_ACCOUNT_NAME" \
        --display-name="Optimizer Backend Service Account" \
        --project="$PROJECT_ID"
else
    echo "   Service Account already exists."
fi


# --- Step 4: Grant Enqueuer role to our Service Account ---
echo "🔑 Binding IAM role (cloudtasks.enqueuer)..."
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:${SERVICE_ACCOUNT_EMAIL}" \
    --role="roles/cloudtasks.enqueuer" \
    --condition=None > /dev/null


# --- Step 5: Create Cloud Tasks Queue if it doesn't exist ---
echo "📨 Checking for Cloud Tasks Queue: ${CLOUD_TASKS_QUEUE_ID}..."
if ! gcloud tasks queues describe "$CLOUD_TASKS_QUEUE_ID" --location="$REGION" &> /dev/null; then
    echo "   Cloud Tasks Queue not found. Creating..."
    gcloud tasks queues create "$CLOUD_TASKS_QUEUE_ID" --location="$REGION"
else
    echo "   Cloud Tasks Queue already exists."
fi


# --- Step 6: Build Environment Variables ---
echo "📄 Building environment variables..."
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found! It is required for the DATABASE_URL."
    exit 1
fi
DATABASE_URL_VALUE=$(grep '^DATABASE_URL=' .env | cut -d'=' -f2-)
if [ -z "$DATABASE_URL_VALUE" ]; then
    echo "❌ Error: DATABASE_URL not found in .env file."
    exit 1
fi
ENV_VARS_ARGS="--set-env-vars=GOOGLE_CLOUD_PROJECT=${PROJECT_ID}"
ENV_VARS_ARGS+=" --set-env-vars=CLOUD_TASKS_QUEUE_ID=${CLOUD_TASKS_QUEUE_ID}"
ENV_VARS_ARGS+=" --set-env-vars=CLOUD_TASKS_LOCATION=${REGION}"
ENV_VARS_ARGS+=" --set-env-vars=DATABASE_URL=${DATABASE_URL_VALUE}"


# --- Step 7: First Deployment from Source (This builds the image) ---
echo "🚀 Performing initial deployment for service: $SERVICE_NAME..."
echo "📦 This step will build the container from your local source code."
gcloud run deploy "$SERVICE_NAME" \
    --source . \
    --platform managed \
    --region "$REGION" \
    --service-account "$SERVICE_ACCOUNT_EMAIL" \
    --allow-unauthenticated \
    $ENV_VARS_ARGS


# --- Step 8: Bind the Cloud Run Invoker role ---
echo "🔑 Binding IAM role (run.invoker) to allow Cloud Tasks to call this service..."
gcloud run services add-iam-policy-binding "$SERVICE_NAME" \
    --member="serviceAccount:${CLOUD_TASKS_SA_EMAIL}" \
    --role="roles/run.invoker" \
    --region="$REGION" \
    --platform=managed > /dev/null


# --- Step 9: Get URLs and Re-deploy to inject them (Fast Update) ---
echo "🔗 Fetching URLs for final (fast) deployment..."
# Get the URL of the image that was just built and deployed
LATEST_IMAGE_URL=$(gcloud run services describe "$SERVICE_NAME" --platform managed --region "$REGION" --format 'value(template.spec.containers[0].image)')
# Get the URL of the service itself
SERVICE_URL=$(gcloud run services describe "$SERVICE_NAME" --platform managed --region "$REGION" --format 'value(status.url)')

if [ -z "$SERVICE_URL" ] || [ -z "$LATEST_IMAGE_URL" ]; then
    echo "❌ Error: Could not retrieve the service or image URL after deployment."
    exit 1
fi

echo "   Re-deploying with image: $LATEST_IMAGE_URL"
# Add the final CLOUD_RUN_URL to our arguments for the last deploy
FINAL_ENV_VARS_ARGS="${ENV_VARS_ARGS} --set-env-vars=CLOUD_RUN_URL=${SERVICE_URL}"

# This deployment uses the already-built image and is much faster
gcloud run deploy "$SERVICE_NAME" \
    --image "$LATEST_IMAGE_URL" \
    --platform managed \
    --region "$REGION" \
    --service-account "$SERVICE_ACCOUNT_EMAIL" \
    --allow-unauthenticated \
    $FINAL_ENV_VARS_ARGS

# --- Final Confirmation ---
echo "✅✅✅ Deployment complete! ✅✅✅"
echo "Your service is available at: $SERVICE_URL"