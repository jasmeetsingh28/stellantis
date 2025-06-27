"use client"

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { serviceJobs } from '@/lib/db'
import { 
  Car, 
  User, 
  Phone, 
  Calendar, 
  CheckCircle2, 
  Clock, 
  UserCheck,
  Save,
  Plus,
  Tag,
  Wand2,
  Star
} from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { JobCard } from '@/lib/types'

interface Employee {
  id: number
  name: string
  username: string
  role: string
  skillLevel: number
  availability: string
  expertise: string[]
}

interface JobCardDetailsProps {
  jobCard: JobCard
  onUpdate: () => void
  onComplete: () => void
}

// Helper function to extract time from ISO string without timezone conversion
const extractTimeFromISO = (isoString: string): string => {
  return isoString.split('T')[1]?.substring(0, 5) || '00:00'
}

export function JobCardDetails({ jobCard, onUpdate, onComplete }: JobCardDetailsProps) {
  const [employees, setEmployees] = useState<Employee[]>([])
  const [editingJobCard, setEditingJobCard] = useState(false)
  const [editingTasks, setEditingTasks] = useState(false)
  const [selectedTasks, setSelectedTasks] = useState<string[]>([])
  const [currentJobCard, setCurrentJobCard] = useState<JobCard>(jobCard)
  const [showAssignmentTab, setShowAssignmentTab] = useState(false)
  const [autoAssigning, setAutoAssigning] = useState(false)
  const [formData, setFormData] = useState({
    customerName: jobCard.customerName,
    customerPhone: jobCard.customerPhone,
    carDetails: jobCard.carDetails,
    carNumber: jobCard.carNumber,
  })

  // Check if any tasks are assigned
  const hasAssignedTasks = currentJobCard.tasks.some(task => task.technician)

  // Helper function to render skill stars
  const renderSkillStars = (level: number) => {
    return Array.from({ length: 5 }, (_, i) => (
      <Star
        key={i}
        className={`h-3 w-3 ${
          i < level ? 'text-yellow-400 fill-current' : 'text-gray-300'
        }`}
      />
    ))
  }

  // Update local state when jobCard prop changes
  useEffect(() => {
    setCurrentJobCard(jobCard)
    setSelectedTasks(jobCard.tasks.map(task => task.taskId || ''))
    setFormData({
      customerName: jobCard.customerName,
      customerPhone: jobCard.customerPhone,
      carDetails: jobCard.carDetails,
      carNumber: jobCard.carNumber,
    })
    // Show assignment tab if tasks are already assigned
    setShowAssignmentTab(jobCard.tasks.some(task => task.technician))
  }, [jobCard])

  useEffect(() => {
    fetchEmployees()
  }, [])

  const fetchEmployees = async () => {
    try {
      const response = await fetch('/api/employees')
      if (response.ok) {
        const data = await response.json()
        setEmployees(data.employees.filter((emp: Employee) => emp.role === 'Technician'))
      }
    } catch (error) {
      toast.error('Failed to fetch employees')
    }
  }

  // Fetch updated job card data
  const fetchUpdatedJobCard = async () => {
    try {
      const response = await fetch(`/api/jobcards/${currentJobCard.id}`)
      if (response.ok) {
        const data = await response.json()
        setCurrentJobCard(data.jobCard)
        setSelectedTasks(data.jobCard.tasks.map((task: any) => task.taskId))
        // Check if tasks are assigned and show assignment tab
        setShowAssignmentTab(data.jobCard.tasks.some((task: any) => task.technician))
        // Also call the parent's onUpdate to refresh the main list
        onUpdate()
      }
    } catch (error) {
      console.error('Failed to fetch updated job card:', error)
    }
  }

  const handleAutoAssign = async () => {
    setAutoAssigning(true)
    try {
      if (currentJobCard.status !== 'Created') {
        toast.warning('Only job cards with "Created" status can be auto-assigned')
        return
      }

      // Call our own auto-assign API instead of external service directly
      const response = await fetch('/api/jobcards/auto-assign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          jobCardIds: [currentJobCard.id],
          scheduledTime: new Date().toTimeString().slice(0, 5)
        })
      })
            const responseData = await response.json()

      console.log('External API Payload:', responseData.payload)

      if (response.ok) {
        const result = await response.json()
        
        toast.success(
          `${result.summary.tasks_scheduled} tasks scheduled successfully!`
        )
        
        // Fetch updated job card data
        await fetchUpdatedJobCard()
        
        // Show assignment tab since tasks are now assigned
        setShowAssignmentTab(true)
        
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || 'Failed to auto-assign tasks')
      }
    } catch (error) {
      console.error('Auto assign error:', error)
      toast.error('Failed to auto-assign tasks')
    } finally {
      setAutoAssigning(false)
    }
  }

  const handleUpdateJobCard = async () => {
    try {
      const response = await fetch(`/api/jobcards/${currentJobCard.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      })

      if (response.ok) {
        toast.success('Job card updated successfully')
        setEditingJobCard(false)
        // Fetch updated data immediately
        await fetchUpdatedJobCard()
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || 'Failed to update job card')
      }
    } catch (error) {
      toast.error('Failed to update job card')
    }
  }

  const handleUpdateTasks = async () => {
    try {
      const response = await fetch(`/api/jobcards/${currentJobCard.id}/tasks`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          selectedTasks
        }),
      })

      if (response.ok) {
        toast.success('Tasks updated successfully')
        setEditingTasks(false)
        // Fetch updated data immediately
        await fetchUpdatedJobCard()
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || 'Failed to update tasks')
      }
    } catch (error) {
      toast.error('Failed to update tasks')
    }
  }

  const handleTaskToggle = (taskId: string) => {
    setSelectedTasks(prev => {
      if (prev.includes(taskId)) {
        return prev.filter(task => task !== taskId)
      } else {
        return [...prev, taskId]
      }
    })
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Created':
        return 'status-created'
      case 'InProgress':
        return 'status-inprogress'
      case 'Completed':
        return 'status-completed'
      default:
        return 'status-created'
    }
  }

  const completedTasks = currentJobCard.tasks.filter(task => task.isCompleted).length
  const totalTasks = currentJobCard.tasks.length
  const canComplete = completedTasks === totalTasks && totalTasks > 0 && currentJobCard.status !== 'Completed'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold">{currentJobCard.customerName}</h2>
          <p className="text-muted-foreground">
            {currentJobCard.carDetails} • {currentJobCard.carNumber}
          </p>
        </div>
        
        <div className="flex items-center space-x-2">
          <Badge className={getStatusColor(currentJobCard.status)}>
            {currentJobCard.status}
          </Badge>
          {canComplete && (
            <Button 
              onClick={async () => {
                await onComplete()
                await fetchUpdatedJobCard()
              }} 
              className="bg-green-600 hover:bg-green-700"
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              Complete Job Card
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue="details" className="w-full">
        <TabsList className={`grid w-full ${showAssignmentTab ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <TabsTrigger value="details">Job Details</TabsTrigger>
          <TabsTrigger value="tasks">Task Management</TabsTrigger>
          {showAssignmentTab && <TabsTrigger value="assignment">Task Assignment</TabsTrigger>}
        </TabsList>

        <TabsContent value="details" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Job Information</CardTitle>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingJobCard(!editingJobCard)}
                >
                  {editingJobCard ? 'Cancel' : 'Edit'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {editingJobCard ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="customerName">Customer Name</Label>
                      <Input
                        id="customerName"
                        value={formData.customerName}
                        onChange={(e) => setFormData({...formData, customerName: e.target.value})}
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="customerPhone">Phone Number</Label>
                      <Input
                        id="customerPhone"
                        value={formData.customerPhone}
                        onChange={(e) => setFormData({...formData, customerPhone: e.target.value})}
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="carDetails">Car Details</Label>
                      <Input
                        id="carDetails"
                        value={formData.carDetails}
                        onChange={(e) => setFormData({...formData, carDetails: e.target.value})}
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="carNumber">License Plate</Label>
                      <Input
                        id="carNumber"
                        value={formData.carNumber}
                        onChange={(e) => setFormData({...formData, carNumber: e.target.value})}
                      />
                    </div>
                  </div>
                  
                  <div className="flex space-x-2">
                    <Button onClick={handleUpdateJobCard}>
                      <Save className="h-4 w-4 mr-2" />
                      Save Changes
                    </Button>
                    <Button variant="outline" onClick={() => setEditingJobCard(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-center space-x-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Customer:</span>
                    <span>{currentJobCard.customerName}</span>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Phone:</span>
                    <span>{currentJobCard.customerPhone}</span>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <Car className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Vehicle:</span>
                    <span>{currentJobCard.carDetails}</span>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <Tag className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Plate:</span>
                    <span>{currentJobCard.carNumber}</span>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Created:</span>
                    <span>{format(new Date(currentJobCard.createdAt), 'MMM dd, yyyy HH:mm')}</span>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Progress:</span>
                    <span>{completedTasks}/{totalTasks} tasks</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tasks" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Task Management</CardTitle>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingTasks(!editingTasks)
                      if (!editingTasks) {
                        setSelectedTasks(currentJobCard.tasks.map(task => task.taskId || ''))
                      }
                    }}
                    disabled={hasAssignedTasks} // Disable if tasks are already assigned
                  >
                    {editingTasks ? 'Cancel' : 'Edit Tasks'}
                  </Button>
                  {currentJobCard.tasks.length > 0 && !hasAssignedTasks && currentJobCard.status === 'Created' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleAutoAssign}
                      disabled={autoAssigning || hasAssignedTasks}
                    >
                      <Wand2 className="h-4 w-4 mr-2" />
                      {autoAssigning ? 'Assigning...' : 'Auto Assign'}
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {editingTasks ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {Object.entries(serviceJobs).map(([jobName, tasks]) => (
                      <div key={jobName} className="space-y-2 p-3 border rounded-lg">
                        <h4 className="font-medium text-sm">{jobName}</h4>
                        <div className="space-y-2">
                          {tasks.map((task) => (
                            <div key={task.name} className="flex items-start space-x-2">
                              <Checkbox
                                id={task.name}
                                checked={selectedTasks.includes(task.taskId)}
                                onCheckedChange={() => handleTaskToggle(task.taskId)}
                                className="mt-0.5"
                              />
                              <div className="flex-1">
                                <Label htmlFor={task.name} className="text-xs font-medium leading-tight">
                                  {task.name}
                                </Label>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {task.description}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  
                  <div className="flex space-x-2">
                    <Button onClick={handleUpdateTasks}>
                      <Save className="h-4 w-4 mr-2" />
                      Update Tasks
                    </Button>
                    <Button variant="outline" onClick={() => {
                      setEditingTasks(false)
                      setSelectedTasks(currentJobCard.tasks.map(task => task.taskId || ''))
                    }}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {currentJobCard.tasks.length === 0 ? (
                    <div className="text-center py-8">
                      <p className="text-muted-foreground">No tasks assigned to this job card.</p>
                      <Button 
                        variant="outline" 
                        className="mt-2"
                        onClick={() => setEditingTasks(true)}
                        disabled={hasAssignedTasks} // Disable if tasks are already assigned
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Tasks
                      </Button>
                    </div>
                  ) : (
                    // Group tasks by job name
                    (() => {
                      // First, create a map to group tasks by their job name
                      const tasksByJob = new Map<string, typeof currentJobCard.tasks>()
                      
                      // Find which job each task belongs to
                      currentJobCard.tasks.forEach(task => {
                        for (const [jobName, jobTasks] of Object.entries(serviceJobs)) {
                          if (jobTasks.some(jt => jt.name === task.name)) {
                            if (!tasksByJob.has(jobName)) {
                              tasksByJob.set(jobName, [])
                            }
                            tasksByJob.get(jobName)!.push(task)
                            break
                          }
                        }
                      })
                      
                      // Render grouped tasks
                      return Array.from(tasksByJob.entries()).map(([jobName, tasks]) => (
                        <div key={jobName} className="border rounded-lg p-4 space-y-3">
                          <h3 className="font-semibold text-base text-primary">{jobName}</h3>
                          <div className="space-y-2">
                            {tasks.map((task) => (
                              <div key={task.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                                <div className="flex items-center space-x-2">
                                  {task.isCompleted ? (
                                    <CheckCircle2 className="h-5 w-5 text-green-600" />
                                  ) : (
                                    <Clock className="h-5 w-5 text-muted-foreground" />
                                  )}
                                  <div>
                                    <span className={`font-medium ${task.isCompleted ? 'line-through text-muted-foreground' : ''}`}>
                                      {task.name}
                                    </span>
                                    <p className="text-sm text-muted-foreground">
                                      {task.description}
                                    </p>
                                  </div>
                                </div>
                                {task.technician && (
                                  <Badge variant="secondary">
                                    {task.technician.name}
                                  </Badge>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    })()
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {showAssignmentTab && (
          <TabsContent value="assignment" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Task Assignment Overview</CardTitle>
                <CardDescription>
                  View assigned technicians with timing and ratings for each task
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {[...currentJobCard.tasks]
                    .sort((a, b) => {
                      const aTime = a.startTime ? new Date(a.startTime).getTime() : Infinity
                      const bTime = b.startTime ? new Date(b.startTime).getTime() : Infinity
                      return aTime - bTime
                    })
                    .map((task) => (
                      <div key={task.id} className="flex items-start justify-between p-4 border rounded-lg bg-muted/10">
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center space-x-2">
                            {task.isCompleted ? (
                              <CheckCircle2 className="h-5 w-5 text-green-600" />
                            ) : (
                              <Clock className="h-5 w-5 text-muted-foreground" />
                            )}
                            <span className={`font-medium ${task.isCompleted ? 'line-through text-muted-foreground' : ''}`}>
                              {task.name}
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground ml-7">
                            {task.description}
                          </p>
                          
                          {/* Timing Information */}
                          {(task.startTime || task.endTime) && (
                            <div className="ml-7 space-y-1">
                              {task.startTime && (
                                <div className="flex items-center text-sm text-muted-foreground">
                                  <Clock className="h-3 w-3 mr-2" />
                                  <span className="font-medium">Start:</span>
                                  <span className="ml-1">{extractTimeFromISO(task.startTime)} IST</span>
                                </div>
                              )}
                              {task.endTime && (
                                <div className="flex items-center text-sm text-muted-foreground">
                                  <Clock className="h-3 w-3 mr-2" />
                                  <span className="font-medium">End:</span>
                                  <span className="ml-1">{extractTimeFromISO(task.endTime)} IST</span>
                                </div>
                              )}
                              {task.duration && (
                                <div className="flex items-center text-sm text-muted-foreground">
                                  <Clock className="h-3 w-3 mr-2" />
                                  <span className="font-medium">Duration:</span>
                                  <span className="ml-1">{task.duration}h</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        
                        <div className="text-right space-y-2">
                          {task.technician ? (
                            <div className="space-y-2">
                              <div className="flex items-center space-x-2">
                                <UserCheck className="h-4 w-4 text-blue-600" />
                                <Badge variant="secondary" className="font-medium">
                                  {task.technician.name}
                                </Badge>
                              </div>
                              
                              {/* Technician Rating */}
                              {(() => {
                                const technician = employees.find(emp => emp.id === task.technician?.id)
                                return technician ? (
                                  <div className="flex items-center justify-end space-x-1">
                                    <span className="text-xs text-muted-foreground">Rating:</span>
                                    <div className="flex items-center space-x-1">
                                      {renderSkillStars(technician.skillLevel)}
                                      <span className="text-xs text-muted-foreground ml-1">
                                        ({technician.skillLevel}/5)
                                      </span>
                                    </div>
                                  </div>
                                ) : null
                              })()}
                              
                              {/* Technician Expertise Preview */}
                              {(() => {
                                const technician = employees.find(emp => emp.id === task.technician?.id)
                                return technician && technician.expertise.length > 0 ? (
                                  <div className="text-right">
                                    <div className="flex flex-wrap justify-end gap-1 max-w-xs">
                                      {technician.expertise.slice(0, 2).map((skill, index) => (
                                        <Badge key={index} variant="outline" className="text-xs">
                                          {skill}
                                        </Badge>
                                      ))}
                                      {technician.expertise.length > 2 && (
                                        <Badge variant="outline" className="text-xs bg-muted">
                                          +{technician.expertise.length - 2}
                                        </Badge>
                                      )}
                                    </div>
                                  </div>
                                ) : null
                              })()}
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              Unassigned
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}