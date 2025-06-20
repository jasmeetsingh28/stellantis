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
import { Calendar, Clock, User, Edit, Save, X } from 'lucide-react'
import { format } from 'date-fns'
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
  duration: number | null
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

// Extended time slots from 9 AM to 8 PM (but no restrictions in form)
const timeSlots = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00'
]

const timeSlotLabels = [
  '9:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '1:00 PM',
  '2:00 PM',
  '3:00 PM',
  '4:00 PM',
  '5:00 PM',
  '6:00 PM',
  '7:00 PM',
  '8:00 PM'
]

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
    duration: 1
  })

  useEffect(() => {
    fetchData()
  }, [])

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
      const tasksResponse = await fetch('/api/tasks?forTimesheet=true&includeCompleted=false')
      if (tasksResponse.ok) {
        const tasksData = await tasksResponse.json()
        setTasks(tasksData.tasks)

        // Assign colors to job cards
        const colors: Record<number, string> = {}
        const uniqueJobCardIds: number[] = Array.from(
          new Set(tasksData.tasks.map((task: Task) => task.jobCard.id))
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

  const updateTaskTiming = async (taskId: number, startTime: string, duration: number) => {
    try {
      const today = format(selectedDate, 'yyyy-MM-dd')
      const startDateTime = `${today}T${startTime}:00`
      
      // Calculate end time
      const start = new Date(startDateTime)
      const end = new Date(start.getTime() + duration * 60 * 60 * 1000)

      const response = await fetch(`/api/tasks/${taskId}/timing`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          duration
        }),
      })

      if (response.ok) {
        toast.success('Task schedule updated successfully')
        fetchData() // Refresh data
        setEditingTask(null)
      } else {
        toast.error('Failed to update task schedule')
      }
    } catch (error) {
      console.error('Error updating task timing:', error)
      toast.error('Failed to update task schedule')
    }
  }

  const getTasksForTimeSlot = (technicianId: number, timeSlot: string) => {
    return tasks.filter(task => {
      if (!task.technician || task.technician.id !== technicianId) return false
      if (!task.startTime || !task.duration) return false
      
      const taskStart = new Date(task.startTime)
      const taskStartTime = format(taskStart, 'HH:mm')
      const taskStartIndex = timeSlots.indexOf(taskStartTime)
      const slotIndex = timeSlots.indexOf(timeSlot)
      
      // If task starts outside our displayed time slots, still check if it overlaps
      if (taskStartIndex === -1) {
        // For tasks starting before or after our time slots, check if they overlap with current slot
        const slotTime = parseInt(timeSlot.split(':')[0])
        const taskStartHour = taskStart.getHours()
        const taskEndHour = taskStartHour + task.duration
        
        return slotTime >= taskStartHour && slotTime < taskEndHour
      }
      
      return slotIndex >= taskStartIndex && slotIndex < taskStartIndex + task.duration
    })
  }

  const getTaskPosition = (task: Task, timeSlot: string) => {
    if (!task.startTime || !task.duration) return 'start'
    
    const taskStart = new Date(task.startTime)
    const taskStartTime = format(taskStart, 'HH:mm')
    const taskStartIndex = timeSlots.indexOf(taskStartTime)
    const slotIndex = timeSlots.indexOf(timeSlot)
    
    // Handle tasks that start outside our displayed time range
    if (taskStartIndex === -1) {
      const slotTime = parseInt(timeSlot.split(':')[0])
      const taskStartHour = taskStart.getHours()
      const taskEndHour = taskStartHour + task.duration
      
      if (slotTime === taskStartHour) return 'start'
      if (slotTime === taskEndHour - 1) return 'end'
      return 'middle'
    }
    
    if (taskStartIndex === slotIndex) return 'start'
    if (slotIndex === taskStartIndex + task.duration - 1) return 'end'
    return 'middle'
  }

  const openEditDialog = (task: Task) => {
    setEditingTask(task)
    if (task.startTime) {
      const taskStart = new Date(task.startTime)
      setScheduleForm({
        startTime: format(taskStart, 'HH:mm'),
        duration: task.duration || 1
      })
    } else {
      setScheduleForm({
        startTime: '09:00',
        duration: 1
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
                    {format(selectedDate, 'EEEE, MMMM d, yyyy')}
                  </span>
                </div>
              </div>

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
                  </div>
                </CardContent>
              </Card>

              {/* Timesheet Grid */}
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left p-4 font-medium sticky left-0 z-[3] bg-background min-w-[200px] shadow-md">
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4" />
                              Technician
                            </div>
                          </th>
                          {timeSlotLabels.map((label, index) => (
                            <th
                              key={timeSlots[index]}
                              className="text-center p-4 font-medium min-w-[120px] border-l"
                            >
                              <div className="flex items-center justify-center gap-1">
                                <Clock className="h-3 w-3" />
                                {label}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {technicians.map((technician) => (
                          <tr key={technician.id} className="border-b hover:bg-muted/50">
                            <td className="p-4 font-medium sticky left-0 z-[2] bg-background min-w-[200px] shadow-md">
                              <div>
                                <div className="font-semibold">{technician.name}</div>
                                <div className="text-sm text-muted-foreground">@{technician.username}</div>
                              </div>
                            </td>
                            {timeSlots.map((slot, slotIndex) => {
                              const slotTasks = getTasksForTimeSlot(technician.id, slot)
                              return (
                                                                <td key={slot} className="p-2 border-l relative h-20 min-w-[120px]">
                                  {slotTasks.map((task) => {
                                    const position = getTaskPosition(task, slot)
                                    const color = jobCardColors[task.jobCard.id]
                                    return (
                                      <TooltipProvider key={task.id}>
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <div
                                              className={`
                                                absolute inset-2 ${color} text-white text-xs p-2 
                                                cursor-pointer hover:opacity-90 transition-opacity
                                                ${position === 'start' ? 'rounded-l-md' : ''}
                                                ${position === 'end' ? 'rounded-r-md' : ''}
                                                ${position === 'start' || position === 'end' ? '' : 'rounded-none'}
                                                ${position !== 'middle' ? 'overflow-hidden' : ''}
                                                group
                                              `}
                                              onClick={() => position === 'start' && openEditDialog(task)}
                                            >
                                              {position === 'start' && (
                                                <>
                                                  <div className="font-medium truncate pr-6">{task.name}</div>
                                                  <Edit className="h-3 w-3 absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity" />
                                                </>
                                              )}
                                            </div>
                                          </TooltipTrigger>
                                          <TooltipContent className="max-w-xs">
                                            <div className="space-y-2">
                                              <div className="font-semibold">{task.name}</div>
                                              <div className="text-sm space-y-1">
                                                <div>Job Card: JC-{task.jobCard.id}</div>
                                                <div>Customer: {task.jobCard.customerName}</div>
                                                <div>Vehicle: {task.jobCard.carNumber}</div>
                                                <div>
                                                  Duration: {task.duration || 1} hour
                                                  {(task.duration || 1) > 1 ? 's' : ''}
                                                </div>
                                                {position === 'start' && (
                                                  <div className="text-xs text-blue-200 mt-2">
                                                    Click to edit schedule
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          </TooltipContent>
                                        </Tooltip>
                                      </TooltipProvider>
                                    )
                                  })}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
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
                              <div className="font-medium">{task.name}</div>
                              <div className="text-sm text-muted-foreground">
                                {task.technician?.name} • JC-{task.jobCard.id} • {task.jobCard.customerName}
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
                  <div className="font-medium">{editingTask.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {editingTask.technician?.name} • JC-{editingTask.jobCard.id} • {editingTask.jobCard.customerName}
                  </div>
                </div>
              )}
              
              <div className="grid gap-4">
                <div>
                  <Label htmlFor="startTime">Start Time</Label>
                  <Input
                    id="startTime"
                    type="time"
                    value={scheduleForm.startTime}
                    onChange={(e) => setScheduleForm(prev => ({ ...prev, startTime: e.target.value }))}
                    // Removed min and max restrictions - now open for any time
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    You can set any time. Grid shows 9 AM - 8 PM for reference.
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="duration">Duration (hours)</Label>
                  <Input
                    id="duration"
                    type="number"
                    min="1"
                    // Removed max restriction - now open for any duration
                    value={scheduleForm.duration}
                    onChange={(e) => setScheduleForm(prev => ({ ...prev, duration: parseInt(e.target.value) || 1 }))}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Set duration in hours. No maximum limit.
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