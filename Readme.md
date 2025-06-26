To Run the App follow the following steps

# Backend

run the FastAPI server locally
```
cd ./backend
fastapi dev stellantis.py
```

# Creating Docker Image

### Windows 
`docker build  -t scheduler-opt:v2 .`

### Mac OS - M1 + 
`docker build --platform linux/amd64 -t scheduler-opt:v2 .`

# Deploying Model Container to Cloud Run

Assuming the Google Cloud SDK is installed and that you've already done your authentication.

```
docker tag scheduler-opt:v2 asia-south1-docker.pkg.dev/uae-idc-sts-poc/scheduler-opt/scheduler-service:v2

docker push asia-south1-docker.pkg.dev/uae-idc-sts-poc/scheduler-opt/scheduler-service:v2

gcloud run deploy scheduler-service --image=asia-south1-docker.pkg.dev/uae-idc-sts-poc/scheduler-opt/scheduler-service:v2 --platform=managed --region=asia-south1 --allow-unauthenticated
```
