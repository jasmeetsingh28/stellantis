"use client"

import { useEffect, useState } from 'react'
import { AuthGuard } from '@/components/auth/auth-guard'
import MainLayout from '@/components/MainLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { 
  CheckCircle2, 
  Clock, 
  Car, 
  User, 
  Phone,
  AlertCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { format } from 'date-fns'

interface Task {
  id: number
  taskId: string
  name: string
  description: string
  isCompleted: boolean
  jobCard: {
    id: number
    customerName: string
    customerPhone: string
    carDetails: string
    carNumber: string
    status: string
    createdAt: string
  }
}

export default function MyTasksPage() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [completingTask, setCompletingTask] = useState<number | null>(null)

  const fetchTasks = async () => {
    try {
      const response = await fetch('/api/tasks')
      if (response.ok) {
        const data = await response.json()
        setTasks(data.tasks)
      }
    } catch (error) {
      toast.error('Failed to fetch tasks')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTasks()
  }, [])

  const handleCompleteTask = async (taskId: number) => {
    setCompletingTask(taskId)

    try {
      const response = await fetch(`/api/tasks/${taskId}/complete`, {
        method: 'PATCH'
      })

      if (response.ok) {
        toast.success('Task completed successfully!')
        fetchTasks() // Refresh tasks
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || 'Failed to complete task')
      }
    } catch (error) {
      toast.error('Network error. Please try again.')
    } finally {
      setCompletingTask(null)
    }
  }

  const getFirstTask = () => {
    return tasks.length > 0 ? tasks[0] : null
  }

  const getQueuedTasks = () => {
    return tasks.slice(1)
  }

  const firstTask = getFirstTask()
  const queuedTasks = getQueuedTasks()

  return (
    <AuthGuard requiredRole="Technician">
      <MainLayout>
        <div className="space-y-6">
          {/* Header */}
          <div>
            <h1 className="text-3xl font-bold">My Tasks</h1>
            <p className="text-muted-foreground">
              Complete your assigned tasks in order
            </p>
          </div>

          {
          loading
           ? (
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <Card key={i} className="animate-pulse">
                  <CardHeader>
                    <div className="h-4 bg-muted rounded w-3/4"></div>
                    <div className="h-3 bg-muted rounded w-1/2"></div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <div className="h-3 bg-muted rounded"></div>
                      <div className="h-3 bg-muted rounded w-5/6"></div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : tasks.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <CheckCircle2 className="h-12 w-12 text-green-600 mb-4" />
                <h3 className="text-lg font-semibold mb-2">All caught up!</h3>
                <p className="text-muted-foreground text-center">
                  You have no pending tasks at the moment.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {/* {[...Array(3)].map((_, i) => (
                <Card key={i} className="animate-pulse">
                  <CardHeader>
                    <div className="h-4 bg-muted rounded w-3/4"></div>
                    <div className="h-3 bg-muted rounded w-1/2"></div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <div className="h-3 bg-muted rounded"></div>
                      <div className="h-3 bg-muted rounded w-5/6"></div>
                    </div>
                  </CardContent>
                </Card>
              ))} */}
              {/* Current Task */}
              {firstTask && (
                <div>
                  <div className="flex items-center space-x-2 mb-4">
                    <AlertCircle className="h-5 w-5 text-orange-500" />
                    <h2 className="text-xl font-semibold">Current Task</h2>
                    <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200">
                      Next to Complete
                    </Badge>
                  </div>
                  
                  <Card className="border-orange-200 bg-orange-50/50 dark:bg-orange-900/10">
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-lg">{firstTask.name}</CardTitle>
                          <CardDescription>{firstTask.description}</CardDescription>
                        </div>
                        <Button
                          onClick={() => handleCompleteTask(firstTask.id)}
                          disabled={completingTask === firstTask.id}
                          className="bg-green-600 hover:bg-green-700"
                        >
                          {completingTask === firstTask.id ? (
                            <>
                              <Clock className="h-4 w-4 mr-2 animate-spin" />
                              Completing...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-4 w-4 mr-2" />
                              Mark Complete
                            </>
                          )}
                        </Button>
                      </div>
                    </CardHeader>
                    
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="flex items-center space-x-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium">Customer:</span>
                          <span>{firstTask.jobCard.customerName}</span>
                        </div>
                        
                        <div className="flex items-center space-x-2">
                          <Phone className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium">Phone:</span>
                          <span>{firstTask.jobCard.customerPhone}</span>
                        </div>
                        
                        <div className="flex items-center space-x-2">
                          <Car className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium">Vehicle:</span>
                          <span>{firstTask.jobCard.carDetails}</span>
                        </div>
                        
                        <div className="flex items-center space-x-2">
                          <span className="font-medium">Plate:</span>
                          <span>{firstTask.jobCard.carNumber}</span>
                        </div>
                      </div>
                      
                      <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                        <Clock className="h-4 w-4" />
                        <span>Created: {format(new Date(firstTask.jobCard.createdAt), 'MMM dd, yyyy HH:mm')}</span>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Queued Tasks */}
              {queuedTasks.length > 0 && (
                <div>
                  <div className="flex items-center space-x-2 mb-4">
                    <Clock className="h-5 w-5 text-muted-foreground" />
                    <h2 className="text-xl font-semibold">Queued Tasks</h2>
                    <Badge variant="secondary">
                      {queuedTasks.length} remaining
                    </Badge>
                  </div>
                  
                  <div className="space-y-4">
                    {queuedTasks.map((task, index) => (
                      <Card key={task.id} className="opacity-75">
                        <CardHeader>
                          <div className="flex items-center justify-between">
                            <div>
                              <CardTitle className="text-lg flex items-center space-x-2">
                                <span className="text-sm bg-muted text-muted-foreground px-2 py-1 rounded">
                                  #{index + 2}
                                </span>
                                <span>{task.name}</span>
                              </CardTitle>
                              <CardDescription>{task.description}</CardDescription>
                            </div>
                            <Badge variant="outline" className="opacity-50">
                              Waiting
                            </Badge>
                          </div>
                        </CardHeader>
                        
                        <CardContent>
                          <div className="grid grid-cols-2 gap-4 text-sm">
                            <div className="flex items-center space-x-2">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span>{task.jobCard.customerName}</span>
                            </div>
                            
                            <div className="flex items-center space-x-2">
                              <Car className="h-4 w-4 text-muted-foreground" />
                              <span>{task.jobCard.carDetails}</span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </MainLayout>
    </AuthGuard>
  )
}