# Frontend Guide: Integrating with the Asynchronous API

This guide outlines the step-by-step process for modifying your frontend application to communicate with the newly architected asynchronous backend. The core principle is to shift from waiting for a long response to a "start-and-poll" workflow.

## Core Workflow

1. Initiate Task: The frontend sends the job payload to a `/start-scheduling` endpoint.
2. Receive Task ID: The API immediately responds with a unique `taskId`.
3. Poll for Status: The frontend uses the taskId to periodically check a `/schedule-status/{taskId}` endpoint.
4. Update UI: The frontend updates the user interface based on the status received (`PENDING, PROCESSING, COMPLETED, FAILED`).
5. Display Result: Once the status is `COMPLETED` or `FAILED`, the polling stops, and the final result or error is displayed.

## Step 1: Create the API Request Functions

It's good practice to centralize your API calls. Create functions to handle starting the task and checking its status.

```
// A file like 'api.js' or 'schedulerService.js'

const API_BASE_URL = 'YOUR_CLOUD_RUN_SERVICE_URL'; // Replace with your actual backend URL

/**
 * Sends the initial payload to start the optimization task.
 * @param {object} payload - The job payload (job cards, technicians, etc.)
 * @returns {Promise<string>} - A promise that resolves with the task ID.
 */
export const startOptimizationTask = async (payload) => {
  const response = await fetch(`${API_BASE_URL}/start-scheduling`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error('Failed to start the optimization task.');
  }

  const data = await response.json();
  return data.taskId;
};

/**
 * Fetches the status and result for a given task ID.
 * @param {string} taskId - The ID of the task to check.
 * @returns {Promise<object>} - A promise that resolves with the status object { status, result }.
 */
export const getTaskStatus = async (taskId) => {
  const response = await fetch(`${API_BASE_URL}/schedule-status/${taskId}`);

  if (!response.ok) {
    throw new Error(`Failed to get status for task ${taskId}.`);
  }

  return await response.json();
};
```

## Step 2: Implement the Polling Logic in Your Component

In your frontend component (e.g., a React, Vue, or Svelte component), you'll manage the state of the optimization process.

Here is a conceptual example using React hooks. The same principles apply to any framework.

```
import React, { useState, useEffect, useRef } from 'react';
import { startOptimizationTask, getTaskStatus } from './api'; // Import functions from Step 1

function SchedulerComponent() {
  const [status, setStatus] = useState('IDLE'); // IDLE, PENDING, PROCESSING, COMPLETED, FAILED
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [taskId, setTaskId] = useState(null);

  // Use a ref to hold the interval ID so it persists across re-renders
  const pollingIntervalRef = useRef(null);

  // Clean up the interval when the component unmounts
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);

  const handleRunOptimization = async () => {
    // 1. Reset state and provide immediate feedback
    setStatus('PENDING');
    setError(null);
    setResult(null);
    
    // Stop any previous polling
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
    }

    try {
      // 2. Call the API to start the task
      const jobPayload = { /* your job payload data */ };
      const newTaskId = await startOptimizationTask(jobPayload);
      setTaskId(newTaskId);

      // 3. Start polling for the result
      pollingIntervalRef.current = setInterval(async () => {
        try {
          const statusResult = await getTaskStatus(newTaskId);
          setStatus(statusResult.status);

          // 4. Check if the task is finished
          if (statusResult.status === 'COMPLETED' || statusResult.status === 'FAILED') {
            clearInterval(pollingIntervalRef.current); // Stop polling
            setResult(statusResult.result);
            if(statusResult.status === 'FAILED') {
                setError(statusResult.result?.error || 'An unknown error occurred.');
            }
          }
        } catch (pollError) {
          setError(pollError.message);
          clearInterval(pollingIntervalRef.current);
          setStatus('FAILED');
        }
      }, 10000); // Poll every 10 seconds

    } catch (startError) {
      setError(startError.message);
      setStatus('FAILED');
    }
  };

  // --- Render UI based on state ---
  const isProcessing = status === 'PENDING' || status === 'PROCESSING';

  return (
    <div>
      <h1>Job Scheduler</h1>
      <button onClick={handleRunOptimization} disabled={isProcessing}>
        {isProcessing ? 'Optimizing...' : 'Run Optimization'}
      </button>

      {/* Display Status and Results */}
      {status !== 'IDLE' && <div><strong>Status:</strong> {status}</div>}

      {isProcessing && (
        <div>
          <p>Your request is being processed. This may take several minutes. Please do not close this page.</p>
          <p>Task ID: {taskId}</p>
        </div>
      )}

      {status === 'COMPLETED' && (
        <div>
          <h2>Optimization Complete!</h2>
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}

      {status === 'FAILED' && (
        <div>
          <h2>Optimization Failed</h2>
          <p style={{ color: 'red' }}>{error}</p>
        </div>
      )}
    </div>
  );
}

export default SchedulerComponent;
```

## Step 3: Enhance the User Experience (UX)

1. Disable Buttons: As shown in the example, disable the "Run" button while a task is processing to prevent multiple submissions.

2. Clear Messaging: Provide clear, persistent messages to the user about the current status. Let them know the process has started and will take time.

3. Loading Indicators: Use spinners or progress bars to visually indicate that a background process is running.

4. Handle Errors Gracefully: Display user-friendly error messages if the task fails at any stage.

By following these steps, your frontend will be correctly configured to handle long-running background tasks without timeouts, providing a smooth and informative experience for your users.