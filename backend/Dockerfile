# Stage 1: Use a slim Python image as the base
FROM python:3.9-slim-buster

# Set the working directory inside the container
WORKDIR /app

# Copy the requirements file first to leverage Docker layer caching
# This way, dependencies are only re-installed if requirements.txt changes
COPY requirements.txt .

# Install the Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the application code into the container
# NOTE: We are NOT copying the .env file for security reasons.
# Credentials will be injected by Cloud Run.
COPY ./data ./data
COPY main.py . 

# Expose the port the app runs on (Gunicorn will bind to this)
EXPOSE 8000

# The command to run the application using Gunicorn
# This is more robust for production than running Uvicorn directly.
# The $PORT environment variable is automatically provided by Cloud Run.
# CMD ["gunicorn", "-w", "2", "-k", "uvicorn.workers.UvicornWorker", "-b", "0.0.0.0:$PORT", "main:app"]
CMD gunicorn -w 2 -k uvicorn.workers.UvicornWorker -b 0.0.0.0:$PORT main:app

# The command to run the application using Uvicorn
# It will be accessible from outside the container on the exposed port
# CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-keep-alive", "600"]
# CMD uvicorn app:app --host 0.0.0.0 --port $PORT --timeout-keep-alive, "600"
