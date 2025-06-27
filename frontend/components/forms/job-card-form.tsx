"use client"

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { serviceJobs } from '@/lib/db'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toast } from 'sonner'
import { Wand2, Plus } from 'lucide-react'

// Define a minimal JobCard interface for the response type
interface NewJobCardResponse {
  id: number;
  status: string;
  customerName: string;
  customerPhone: string;
  carDetails: string;
  carNumber: string;
  createdAt: string;
  tasks: Array<{
    id: number;
    taskId?: string;
    name: string;
    description: string;
    isCompleted: boolean;
    technician?: {
      id: number;
      name: string;
      username: string;
    }
  }>
}

const jobCardSchema = z.object({
  customerName: z.string().min(1, 'Customer name is required'),
  customerPhone: z.string().min(1, 'Customer phone is required'),
  carDetails: z.string().min(1, 'Car details are required'),
  carNumber: z.string().min(1, 'Car number is required'),
})

type JobCardFormData = z.infer<typeof jobCardSchema>

interface JobCardFormProps {
  onSuccess: () => void
}

export function JobCardForm({ onSuccess }: JobCardFormProps) {
  const [selectedJobs, setSelectedJobs] = useState<string[]>([])
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [autoAssigning, setAutoAssigning] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<JobCardFormData>({
    resolver: zodResolver(jobCardSchema),
  })

  // --- Helper Functions for UI and Data Handling ---

  const handleJobToggle = (jobName: string) => {
    const isSelected = selectedJobs.includes(jobName)
    const jobTasks = serviceJobs[jobName as keyof typeof serviceJobs] || []
    const jobTaskIds = jobTasks.map(task => task.taskId)

    if (isSelected) {
      // Remove job and its task IDs
      setSelectedJobs(prev => prev.filter(job => job !== jobName))
      setSelectedTaskIds(prev => prev.filter(taskId => 
        !jobTaskIds.includes(taskId)
      ))
    } else {
      // Add job and its task IDs
      setSelectedJobs(prev => [...prev, jobName])
      setSelectedTaskIds(prev => [...prev, ...jobTaskIds])
    }
  }

  const handleTaskToggle = (taskId: string) => {
    setSelectedTaskIds(prev => {
      const isSelected = prev.includes(taskId)
      if (isSelected) {
        return prev.filter(id => id !== taskId)
      } else {
        return [...prev, taskId]
      }
    })
  }

  const isTaskSelected = (taskId: string) => {
    return selectedTaskIds.includes(taskId)
  }

  // Get task details by taskId for display
  const getTaskDetails = (taskId: string) => {
    for (const jobCategory of Object.values(serviceJobs)) {
      const task = jobCategory.find(task => task.taskId === taskId)
      if (task) return task
    }
    return { taskId, name: taskId, description: '' }
  }

  // Create job card function
  const createJobCard = async (data: JobCardFormData) => {
    const response = await fetch('/api/jobcards', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...data,
        selectedTaskIds,
      }),
    })

    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.error || 'Failed to create job card')
    }

    return response.json()
  }

  // --- Core Logic for Button Actions ---

  const handleCreateOnly = async (data: JobCardFormData) => {
    setLoading(true);
    try {
      await createJobCard(data);
      toast.success('Job card created successfully');
      reset();
      setSelectedJobs([]);
      setSelectedTaskIds([]);
      onSuccess();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create job card');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAndAutoAssign = async (data: JobCardFormData) => {
    setLoading(true);
    setAutoAssigning(true);

    let newJobCard: NewJobCardResponse | null = null;

    // Step 1: Create the Job Card. This is a mandatory step.
    try {
      const result = await createJobCard(data);
      newJobCard = result.jobCard || result; // Handle different response formats
      
      if (!newJobCard || !newJobCard.id) {
        throw new Error('Job card creation returned invalid data');
      }
      
      toast.success('Job card created successfully');
    } catch (error) {
      console.error('Job card creation failed:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to create job card');
      setLoading(false);
      setAutoAssigning(false);
      return; // Stop here if job card creation failed
    }

    // Step 2: Attempt to auto-assign. This is an optional step.
    // We use a nested try/catch to handle failure gracefully.
    try {
      const scheduleResponse = await fetch('/api/jobcards/auto-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobCardIds: [newJobCard.id],
          scheduledTime: new Date().toTimeString().slice(0, 5),
        }),
      });

      const responseData = await scheduleResponse.json()

      console.log('External API Payload:', responseData.payload)

      if (!scheduleResponse.ok) {
        const errorData = await scheduleResponse.json();
        throw new Error(errorData.error || 'Auto-assignment failed');
      }

      const scheduleData = await scheduleResponse.json();

      if (scheduleData.summary?.tasks_scheduled > 0) {
        toast.success(`Job card created and ${scheduleData.summary.tasks_scheduled} tasks auto-assigned successfully!`);
      } else {
        toast.warning('Job card created, but no tasks were scheduled for auto-assignment.');
      }
    } catch (scheduleError) {
      console.error("Auto-assignment failed:", scheduleError);
      toast.warning('Job card was created successfully, but auto-assignment failed. You can manually assign tasks later.');
    } finally {
      // This block runs whether auto-assign succeeded or failed.
      // The form is closed and the dashboard is refreshed.
      reset();
      setSelectedJobs([]);
      setSelectedTaskIds([]);
      onSuccess();
      setLoading(false);
      setAutoAssigning(false);
    }
  };

  return (
    <div className="flex flex-col h-full max-h-[80vh]">
      {/* Scrollable Form Content */}
            <ScrollArea className="flex-1 pr-4">
        <form className="space-y-4">
          {/* Customer Information */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Customer Information</CardTitle>
              <CardDescription className="text-sm">Enter the customer's contact details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="customerName" className="text-sm font-medium">Customer Name</Label>
                  <Input
                    id="customerName"
                    {...register('customerName')}
                    placeholder="Enter customer name"
                    className="mt-1"
                  />
                  {errors.customerName && (
                    <p className="text-xs text-destructive mt-1">{errors.customerName.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="customerPhone" className="text-sm font-medium">Phone Number</Label>
                  <Input
                    id="customerPhone"
                    {...register('customerPhone')}
                    placeholder="Enter phone number"
                    className="mt-1"
                  />
                  {errors.customerPhone && (
                    <p className="text-xs text-destructive mt-1">{errors.customerPhone.message}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Vehicle Information */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Vehicle Information</CardTitle>
              <CardDescription className="text-sm">Enter the vehicle details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="carDetails" className="text-sm font-medium">Car Model/Details</Label>
                  <select
                    id="carDetails"
                    {...register('carDetails')}
                    className="mt-1 w-full border border-gray-300 rounded-md p-2 text-sm"
                  >
                    <option value="">Select a model</option>
                    <option value="Jeep Wrangler">Jeep Wrangler</option>
                    <option value="Jeep Grand Cherokee">Jeep Grand Cherokee</option>
                    <option value="Jeep Compass">Jeep Compass</option>
                    <option value="Jeep Renegade">Jeep Renegade</option>
                    <option value="Jeep Gladiator">Jeep Gladiator</option>
                    <option value="Jeep Cherokee">Jeep Cherokee</option>
                  </select>
                  {errors.carDetails && (
                    <p className="text-xs text-destructive mt-1">{errors.carDetails.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="carNumber" className="text-sm font-medium">License Plate</Label>
                  <Input
                    id="carNumber"
                    {...register('carNumber')}
                    placeholder="Enter license plate number"
                    className="mt-1"
                  />
                  {errors.carNumber && (
                    <p className="text-xs text-destructive mt-1">{errors.carNumber.message}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Service Jobs */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Service Jobs</CardTitle>
              <CardDescription className="text-sm">Select the services to be performed</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {Object.entries(serviceJobs).map(([jobName, tasks]) => (
                  <div key={jobName} className="space-y-2 p-3 border rounded-lg">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id={jobName}
                        checked={selectedJobs.includes(jobName)}
                        onCheckedChange={() => handleJobToggle(jobName)}
                      />
                      <Label htmlFor={jobName} className="font-medium text-sm">
                        {jobName}
                      </Label>
                    </div>

                    {/* Show tasks when job is selected */}
                    {selectedJobs.includes(jobName) && (
                      <div className="ml-6 space-y-1.5">
                        {tasks.map((task) => (
                          <div key={task.taskId} className="space-y-1">
                            <div className="flex items-start space-x-2">
                              <Checkbox
                                id={task.taskId}
                                checked={isTaskSelected(task.taskId)}
                                onCheckedChange={() => handleTaskToggle(task.taskId)}
                                className="mt-0.5"
                              />
                              <div className="flex-1">
                                <Label htmlFor={task.taskId} className="text-xs font-medium leading-tight">
                                  {task.name}
                                </Label>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {task.description}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Selected Tasks Summary */}
              {selectedTaskIds.length > 0 && (
                <div className="mt-4 p-3 bg-muted rounded-lg">
                  <p className="text-sm font-medium mb-2">Selected Tasks ({selectedTaskIds.length}):</p>
                  <ScrollArea className="h-20">
                    <div className="text-xs text-muted-foreground space-y-1">
                      {selectedTaskIds.map((taskId) => {
                        const taskDetails = getTaskDetails(taskId)
                        return (
                          <div key={taskId} className="flex items-start">
                            <span className="mr-2">•</span>
                            <div>
                              <span className="font-medium">{taskDetails.name}</span>
                              <p className="text-muted-foreground">{taskDetails.description}</p>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </ScrollArea>
                </div>
              )}
            </CardContent>
          </Card>
        </form>
      </ScrollArea>

      {/* Fixed Footer with Buttons */}
      <div className="border-t mt-4 pt-4 bg-background">
        <div className="flex flex-col sm:flex-row justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              reset()
              setSelectedJobs([])
              setSelectedTaskIds([])
            }}
            disabled={loading || autoAssigning}
            className="w-full sm:w-auto"
          >
            Reset
          </Button>
          
          <Button 
            onClick={handleSubmit(handleCreateOnly)}
            disabled={loading || autoAssigning || selectedTaskIds.length === 0}
            variant="outline"
            className="w-full sm:w-auto"
          >
            <Plus className="h-4 w-4 mr-2" />
            {loading && !autoAssigning ? 'Creating...' : 'Create Job Card'}
          </Button>
          
          <Button 
            onClick={handleSubmit(handleCreateAndAutoAssign)}
            disabled={loading || autoAssigning || selectedTaskIds.length === 0}
            className="w-full sm:w-auto"
          >
            <Wand2 className="h-4 w-4 mr-2" />
            {autoAssigning ? 'Creating & Assigning...' : 'Create & Auto Assign'}
          </Button>
        </div>
      </div>
    </div>
  )
}