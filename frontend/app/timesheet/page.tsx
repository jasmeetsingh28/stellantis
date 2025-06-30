"use client"

import { useEffect, useState } from 'react'
import { AuthGuard } from '@/components/auth/auth-guard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { 
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Calendar, Clock, User, Edit, Save, X, CheckCircle } from 'lucide-react'
import { format, parseISO, isSameDay, differenceInMinutes } from 'date-fns'
import MainLayout from '@/components/MainLayout'
import { toast } from 'sonner'

interface Task {
  id: number
  taskId: string
  name: string
  description: string
  isCompleted: boolean
  startTime: string | null
  endTime: string | null
  duration: number | null // This is in minutes
  jobCard: {
    id: number
    customerName: string
    carNumber: string
  }
  technician: {
    id: number
    name: string
    username: string
  } | null
}

interface Technician {
  id: number
  name: string
  username: string
}

// Helper function to extract time from ISO string without timezone conversion
const extractTimeFromISO = (isoString: string): string => {
  // Extract just the time part from ISO string (HH:mm)
  return isoString.split('T')[1]?.substring(0, 5) || '00:00'
}

// Helper function to extract date from ISO string without timezone conversion
const extractDateFromISO = (isoString: string): string => {
  // Extract just the date part from ISO string (YYYY-MM-DD)
  return isoString.split('T')[0]
}

// Create ISO string for IST time without timezone conversion
const createISTDateTime = (date: string, time: string): string => {
  return `${date}T${time}:00.000Z`
}

// Helper function to add minutes to a time string
const addMinutesToTime = (timeString: string, minutes: number): string => {
  const [hours, mins] = timeString.split(':').map(Number)
  const totalMinutes = hours * 60 + mins + minutes
  const newHours = Math.floor(totalMinutes / 60)
  const newMins = totalMinutes % 60
  return `${newHours.toString().padStart(2, '0')}:${newMins.toString().padStart(2, '0')}`
}

// 15-minute time slots from 9 AM to 8 PM
const generateTimeSlots = () => {
  const slots = []
  for (let hour = 9; hour <= 20; hour++) {
    for (let minute = 0; minute < 60; minute += 15) {
      const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
      slots.push(timeString)
    }
  }
  return slots
}

const timeSlots = generateTimeSlots()

// Helper function to get display label for time slots (only show on the hour)
const getTimeLabel = (timeSlot: string) => {
  const [hour, minute] = timeSlot.split(':')
  if (minute === '00') {
    return `${hour}:00`
  }
  return ''
}

// Color palette for different job cards
const colorPalette = [
  'bg-blue-500',
  'bg-green-500',
  'bg-purple-500',
  'bg-orange-500',
  'bg-pink-500',
  'bg-indigo-500',
  'bg-yellow-500',
  'bg-red-500',
  'bg-teal-500',
  'bg-cyan-500'
]

export default function TimesheetPage() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [selectedDate, setSelectedDate] = useState(new Date())
  const [jobCardColors, setJobCardColors] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [scheduleForm, setScheduleForm] = useState({
    startTime: '',
    duration: 15 // Duration in minutes
  })

  useEffect(() => {
    fetchData()
  }, [selectedDate])

  const fetchData = async () => {
    try {
      setLoading(true)
      
      // Fetch employees (technicians)
      const employeesResponse = await fetch('/api/employees')
      if (employeesResponse.ok) {
        const employeesData = await employeesResponse.json()
        const technicianList = employeesData.employees.filter(
          (emp: any) => emp.role === 'Technician'
        )
        setTechnicians(technicianList)
      }

      // Fetch tasks assigned to technicians
      const tasksResponse = await fetch('/api/tasks?forTimesheet=true&includeCompleted=true')
      if (tasksResponse.ok) {
        const tasksData = await tasksResponse.json()
        
        // Filter tasks for selected date using string comparison
        const selectedDateString = format(selectedDate, 'yyyy-MM-dd')
        const filteredTasks = tasksData.tasks.filter((task: Task) => {
          if (!task.startTime) return false
          // Extract date from ISO string and compare directly
          const taskDateString = extractDateFromISO(task.startTime)
          return taskDateString === selectedDateString
        })
        
        setTasks(filteredTasks)

        // Assign colors to job cards
        const colors: Record<number, string> = {}
        const uniqueJobCardIds: number[] = Array.from(
          new Set(filteredTasks.map((task: Task) => task.jobCard.id))
        )

        uniqueJobCardIds.forEach((id, index) => {
          colors[id] = colorPalette[index % colorPalette.length]
        })
        setJobCardColors(colors)
      }
    } catch (error) {
      console.error('Error fetching data:', error)
      toast.error('Failed to fetch data')
    } finally {
      setLoading(false)
    }
  }

  const updateTaskTiming = async (taskId: number, startTime: string, durationMinutes: number) => {
    try {
      // Use selected date and create IST datetime string
      const selectedDateString = format(selectedDate, 'yyyy-MM-dd')
      const startDateTime = createISTDateTime(selectedDateString, startTime)
      
      // Calculate end time by adding duration in minutes
      const endTime = addMinutesToTime(startTime, durationMinutes)
      const endDateTime = createISTDateTime(selectedDateString, endTime)

      const response = await fetch(`/api/tasks/${taskId}/timing`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startTime: startDateTime,
          endTime: endDateTime,
          duration: durationMinutes // Send duration in minutes
        }),
      })

      if (response.ok) {
        toast.success('Task schedule updated successfully')
        fetchData() // Refresh data
        setEditingTask(null)
      } else {
        const errorData = await response.json()
        toast.error(`Failed to update task schedule: ${errorData.error || 'Unknown error'}`)
      }
    } catch (error) {
      console.error('Error updating task timing:', error)
      toast.error('Failed to update task schedule')
    }
  }

  // Convert time string to slot index
  const timeToSlotIndex = (timeString: string) => {
    const [hour, minute] = timeString.split(':').map(Number)
    const totalMinutes = (hour - 9) * 60 + minute
    return Math.floor(totalMinutes / 15)
  }

  // Calculate task position and styling - Fixed to use duration in minutes
  const getTaskSpan = (task: Task) => {
    if (!task.startTime || !task.duration) return { startSlot: 0, span: 1 }
    
    // Extract time directly from ISO string without timezone conversion
    const taskStartTime = extractTimeFromISO(task.startTime)
    const startSlot = timeToSlotIndex(taskStartTime)
    
    // Calculate span based on duration in minutes (each slot is 15 minutes)
    const span = Math.max(1, Math.ceil(task.duration / 15))
    
    return { startSlot, span }
  }

  const openEditDialog = (task: Task) => {
    setEditingTask(task)
    if (task.startTime) {
      // Extract time directly from ISO string
      const taskStartTime = extractTimeFromISO(task.startTime)
      setScheduleForm({
        startTime: taskStartTime,
        duration: task.duration || 15 // Duration in minutes
      })
    } else {
      setScheduleForm({
        startTime: '09:00',
        duration: 15 // Default 15 minutes
      })
    }
  }

  const handleScheduleSubmit = () => {
    if (editingTask) {
      updateTaskTiming(editingTask.id, scheduleForm.startTime, scheduleForm.duration)
    }
  }

  if (loading) {
    return (
      <AuthGuard requiredRole="Manager">
        <MainLayout>
          <div className="min-h-screen bg-background flex items-center justify-center">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
              <p className="mt-4 text-muted-foreground">Loading timesheet...</p>
            </div>
          </div>
        </MainLayout>
      </AuthGuard>
    )
  }

  return (
    <AuthGuard requiredRole="Manager">
      <MainLayout>
        <div className="min-h-screen bg-background">
          <div className="p-6">
            <div className="space-y-6">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-3xl font-bold">Timesheet</h1>
                  <p className="text-muted-foreground">
                    View and manage technician schedules and task assignments
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-muted-foreground" />
                  <span className="text-sm font-medium">
                    {format(selectedDate, 'EEEE, MMMM d, yyyy')} (IST)
                  </span>
                </div>
              </div>

              {/* Date Selector */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Select Date</CardTitle>
                </CardHeader>
                <CardContent>
                  <Input
                    type="date"
                    value={format(selectedDate, 'yyyy-MM-dd')}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedDate(new Date(e.target.value + 'T00:00:00'))
                      }
                    }}
                    className="w-auto"
                  />
                </CardContent>
              </Card>

              {/* Legend */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Active Job Cards</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-3">
                    {Object.entries(jobCardColors).map(([jobCardId, color]) => {
                      const jobCardTask = tasks.find(t => t.jobCard.id === Number(jobCardId))
                      return (
                        <Badge 
                          key={jobCardId} 
                          className={`${color} text-white`}
                        >
                          JC-{jobCardTask?.jobCard.id} - {jobCardTask?.jobCard.customerName}
                        </Badge>
                      )
                    })}
                    <Badge variant="outline" className="border-green-500 text-green-500">
                      <CheckCircle className="h-3 w-3 mr-1" />
                      Completed Tasks (Striped)
                    </Badge>
                  </div>
                </CardContent>
              </Card>

              {/* Timesheet Grid */}
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <div className="relative">
                      {/* Time header */}
                      <div className="flex sticky top-0 z-[4] bg-background border-b">
                        <div className="min-w-[200px] p-3 font-medium sticky left-0 z-[5] bg-background shadow-md">
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4" />
                            Technician
                          </div>
                        </div>
                        <div className="flex">
                          {timeSlots.map((slot, index) => {
                            const label = getTimeLabel(slot)
                            return (
                              <div
                                key={slot}
                                className={`min-w-[40px] border-l text-center text-xs ${
                                  label ? 'p-2 font-medium' : 'p-1'
                                }`}
                                style={{ minHeight: '48px' }}
                              >
                                {label && (
                                  <div className="flex flex-col items-center">
                                    <Clock className="h-3 w-3 mb-1" />
                                    <span className="whitespace-nowrap text-[10px]">{label}</span>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      {/* Technician rows */}
                      {technicians.map((technician) => (
                        <div key={technician.id} className="flex border-b hover:bg-muted/30">
                          <div className="min-w-[200px] p-3 sticky left-0 z-[2] bg-background shadow-md">
                            <div>
                              <div className="font-semibold text-sm">{technician.name}</div>
                              <div className="text-xs text-muted-foreground">@{technician.username}</div>
                            </div>
                          </div>
                          
                          <div className="flex relative" style={{ height: '56px' }}>
                            {/* Render time slot grid */}
                            {timeSlots.map((slot, slotIndex) => (
                              <div
                                key={slot}
                                className="min-w-[40px] border-l relative"
                                style={{ height: '56px' }}
                              />
                            ))}
                            
                            {/* Render tasks as continuous blocks */}
                            {tasks
                              .filter(task => task.technician?.id === technician.id && task.startTime && task.duration)
                              .map((task) => {
                                const { startSlot, span } = getTaskSpan(task)
                                const color = jobCardColors[task.jobCard.id]
                                const leftPosition = startSlot * 40 // 40px per slot
                                const width = span * 40
                                
                                return (
                                  <TooltipProvider key={task.id}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <div
                                          className={`
                                            absolute top-1 bottom-1 ${color} text-white text-xs p-2 
                                            cursor-pointer hover:opacity-90 transition-opacity
                                            rounded-md overflow-hidden group border-2
                                            ${task.isCompleted 
                                              ? 'border-green-400 opacity-75' 
                                              : 'border-transparent'
                                            }
                                          `}
                                          style={{
                                            left: `${leftPosition}px`,
                                            width: `${width}px`,
                                            minWidth: '80px',
                                            backgroundImage: task.isCompleted ? 
                                              `linear-gradient(45deg, transparent 25%, rgba(255,255,255,0.2) 25%, rgba(255,255,255,0.2) 50%, transparent 50%, transparent 75%, rgba(255,255,255,0.2) 75%)` : 
                                              'none',
                                            backgroundSize: task.isCompleted ? '8px 8px' : 'auto'
                                          }}
                                          onClick={() => openEditDialog(task)}
                                        >
                                          <div className="flex items-center justify-between h-full">
                                            <div className="flex-1 overflow-hidden">
                                              <div className="font-medium truncate text-[10px] leading-tight">
                                                {task.name}
                                              </div>
                                              <div className="text-[9px] opacity-75 truncate">
                                                {task.startTime && extractTimeFromISO(task.startTime)} - 
                                                {task.startTime && task.duration && addMinutesToTime(extractTimeFromISO(task.startTime), task.duration)}
                                              </div>
                                              <div className="text-[9px] opacity-75 truncate">
                                                {task.duration} min
                                              </div>
                                            </div>
                                            <div className="flex flex-col items-center ml-1">
                                              {task.isCompleted && (
                                                <CheckCircle className="h-3 w-3 text-white mb-1" />
                                              )}
                                              <Edit className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                                            </div>
                                          </div>
                                          
                                          {/* Additional striped overlay for better visibility */}
                                          {task.isCompleted && (
                                            <div 
                                              className="absolute inset-0 opacity-20"
                                              style={{
                                                backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(255,255,255,0.8) 3px, rgba(255,255,255,0.8) 6px)',
                                                borderRadius: 'inherit'
                                              }}
                                            />
                                          )}
                                        </div>
                                      </TooltipTrigger>
                                      <TooltipContent className="max-w-xs">
                                        <div className="space-y-2">
                                          <div className="font-semibold flex items-center gap-2">
                                            {task.name}
                                            {task.isCompleted && <CheckCircle className="h-4 w-4 text-green-400" />}
                                          </div>
                                          <div className="text-sm space-y-1">
                                            <div>Job Card: JC-{task.jobCard.id}</div>
                                            <div>Customer: {task.jobCard.customerName}</div>
                                            <div>Vehicle: {task.jobCard.carNumber}</div>
                                            <div>Status: {task.isCompleted ? 'Completed' : 'In Progress'}</div>
                                            {task.startTime && task.duration && (
                                              <div>
                                                Time: {extractTimeFromISO(task.startTime)} - 
                                                {addMinutesToTime(extractTimeFromISO(task.startTime), task.duration)} (IST)
                                              </div>
                                            )}
                                            {task.duration && (
                                              <div>Duration: {task.duration} minutes</div>
                                            )}
                                            <div className="text-xs text-blue-200 mt-2">
                                              Click to edit schedule
                                            </div>
                                          </div>
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )
                              })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Tasks without schedule */}
              {tasks.filter(task => !task.startTime && task.technician).length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Unscheduled Tasks</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      {tasks
                        .filter(task => !task.startTime && task.technician)
                        .map((task) => (
                          <div key={task.id} className="flex items-center justify-between p-3 border rounded-lg">
                            <div className="flex-1">
                              <div className="font-medium flex items-center gap-2">
                                {task.name}
                                {task.isCompleted && <CheckCircle className="h-4 w-4 text-green-600" />}
                              </div>
                              <div className="text-sm text-muted-foreground">
                                {task.technician?.name} • JC-{task.jobCard.id} • {task.jobCard.customerName}
                                {task.isCompleted && <span className="ml-2 text-green-600 font-medium">• Completed</span>}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditDialog(task)}
                            >
                              <Clock className="h-4 w-4 mr-2" />
                              Schedule
                            </Button>
                          </div>
                        ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>

        {/* Schedule Task Dialog */}
        <Dialog open={!!editingTask} onOpenChange={() => setEditingTask(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Schedule Task</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {editingTask && (
                <div className="p-4 bg-muted rounded-lg">
                  <div className="font-medium flex items-center gap-2">
                    {editingTask.name}
                    {editingTask.isCompleted && <CheckCircle className="h-4 w-4 text-green-600" />}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {editingTask.technician?.name} • JC-{editingTask.jobCard.id} • {editingTask.jobCard.customerName}
                    {editingTask.isCompleted && <span className="ml-2 text-green-600 font-medium">• Completed</span>}
                  </div>
                </div>
              )}
              
              <div className="grid gap-4">
                <div>
                  <Label htmlFor="startTime">Start Time (IST)</Label>
                  <Input
                    id="startTime"
                    type="time"
                    value={scheduleForm.startTime}
                    onChange={(e) => setScheduleForm(prev => ({ ...prev, startTime: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Set time in Indian Standard Time. Grid shows 9 AM - 8 PM for reference.
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="duration">Duration (minutes)</Label>
                  <Input
                    id="duration"
                    type="number"
                    min="15"
                    step="15"
                    value={scheduleForm.duration}
                    onChange={(e) => setScheduleForm(prev => ({ ...prev, duration: parseInt(e.target.value) || 15 }))}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Set duration in minutes (minimum 15 minutes, increments of 15).
                  </p>
                </div>
              </div>
              
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setEditingTask(null)}>
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button onClick={handleScheduleSubmit}>
                  <Save className="h-4 w-4 mr-2" />
                  Save Schedule
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </MainLayout>
    </AuthGuard>
  )
}