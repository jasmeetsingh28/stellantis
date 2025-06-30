# Stage 1: Use a slim Python image as the base
FROM python:3.9-slim-buster

# Set the working directory inside the container
WORKDIR /app

# Copy the requirements file first to leverage Docker layer caching
# This way, dependencies are only re-installed if requirements.txt changes
COPY requirements.txt .

# Install the Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the application code and model artifact into the container
COPY ./data ./data
COPY config.py config.py
COPY connect.py connect.py
COPY main.py app.py

# Expose the port the app runs on
EXPOSE 8000

# The command to run the application using Uvicorn
# It will be accessible from outside the container on the exposed port
# CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
CMD uvicorn app:app --host 0.0.0.0 --port $PORT