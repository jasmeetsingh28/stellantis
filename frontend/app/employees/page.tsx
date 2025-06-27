"use client"

import { useEffect, useState } from 'react'
import { AuthGuard } from '@/components/auth/auth-guard'
import MainLayout from '@/components/MainLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmployeeForm } from '@/components/forms/employee-form'
import { 
  Plus, 
  Users, 
  Phone, 
  Mail, 
  Star,
  CheckCircle2,
  AlertCircle,
  Activity,
  Edit,
  Trash2,
  User,
  Briefcase,
  Calendar,
  Clock
} from 'lucide-react'
import { toast } from 'sonner'
import { format } from 'date-fns'

interface Employee {
  id: number
  name: string
  username: string
  email?: string
  phone?: string
  role: 'Manager' | 'Technician'
  skillLevel: number
  availability: string
  expertise: string[]
  createdAt?: string
  _count: {
    tasks: number
  }
}

interface Task {
  id: number
  taskId?: string
  name: string
  description: string
  isCompleted: boolean
  startTime?: string
  endTime?: string
  duration?: number
  technician?: {
    id: number
    name: string
    username: string
  }
  jobCard: {
    id: number
    customerName: string
    carDetails: string
    carNumber: string
    status: string
  }
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([])
  const [loading, setLoading] = useState(true)
  const [showNewEmployee, setShowNewEmployee] = useState(false)
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null)
  const [employeeTasks, setEmployeeTasks] = useState<Task[]>([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const fetchEmployees = async () => {
    try {
      const response = await fetch('/api/employees')
      if (response.ok) {
        const data = await response.json()
        setEmployees(data.employees)
      } else {
        toast.error('Failed to fetch employees')
      }
    } catch (error) {
      toast.error('Failed to fetch employees')
    } finally {
      setLoading(false)
    }
  }

  const fetchEmployeeTasks = async (employeeId: number) => {
    setTasksLoading(true)
    try {
      const response = await fetch(`/api/employees/${employeeId}/tasks`)
      if (response.ok) {
        const data = await response.json()
        setEmployeeTasks(data.tasks || [])
      } else {
        console.error('Failed to fetch employee tasks')
        setEmployeeTasks([])
      }
    } catch (error) {
      console.error('Failed to fetch employee tasks:', error)
      setEmployeeTasks([])
    } finally {
      setTasksLoading(false)
    }
  }

  useEffect(() => {
    fetchEmployees()
  }, [])

  const handleEmployeeClick = (employee: Employee) => {
    setSelectedEmployee(employee)
    if (employee.role === 'Technician') {
      fetchEmployeeTasks(employee.id)
    }
  }

  const handleCloseModal = () => {
    setSelectedEmployee(null)
    setEmployeeTasks([])
    setEditing(false)
    setDeleting(false)
  }

  const handleDeleteEmployee = async (employeeId: number) => {
    if (!confirm('Are you sure you want to delete this employee? This action cannot be undone.')) {
      return
    }

    setDeleting(true)
    try {
      const response = await fetch(`/api/employees/${employeeId}`, {
        method: 'DELETE'
      })

      if (response.ok) {
        toast.success('Employee deleted successfully')
        fetchEmployees()
        handleCloseModal()
      } else {
        const error = await response.json()
        toast.error(error.error || 'Failed to delete employee')
      }
    } catch (error) {
      toast.error('Failed to delete employee')
    } finally {
      setDeleting(false)
    }
  }

  const handleUpdateSuccess = () => {
    setEditing(false)
    fetchEmployees()
    // Update the selected employee with fresh data
    if (selectedEmployee) {
      const updatedEmployee = employees.find(emp => emp.id === selectedEmployee.id)
      if (updatedEmployee) {
        setSelectedEmployee(updatedEmployee)
      }
    }
  }

  const getAvailabilityColor = (availability: string) => {
    switch (availability.toLowerCase()) {
      case 'available':
        return 'bg-green-100 text-green-800 hover:bg-green-200 border-green-300'
      case 'busy':
        return 'bg-yellow-100 text-yellow-800 hover:bg-yellow-200 border-yellow-300'
      case 'unavailable':
        return 'bg-red-100 text-red-800 hover:bg-red-200 border-red-300'
      default:
        return 'bg-gray-100 text-gray-800 hover:bg-gray-200 border-gray-300'
    }
  }

  const getRoleColor = (role: string) => {
    return role === 'Manager' 
      ? 'bg-purple-100 text-purple-800 hover:bg-purple-200 border-purple-300'
      : 'bg-blue-100 text-blue-800 hover:bg-blue-200 border-blue-300'
  }

  const renderSkillStars = (level: number) => {
    return Array.from({ length: 5 }, (_, i) => (
      <Star
        key={i}
        className={`h-4 w-4 ${
          i < level ? 'text-yellow-400 fill-current' : 'text-gray-300'
        }`}
      />
    ))
  }

  const getActivityStatus = (employee: Employee) => {
    if (employee._count.tasks === 0) {
      return { icon: AlertCircle, text: 'No active tasks', color: 'text-gray-500' }
    } else if (employee._count.tasks <= 3) {
      return { icon: CheckCircle2, text: `${employee._count.tasks} active task${employee._count.tasks > 1 ? 's' : ''}`, color: 'text-green-600' }
    } else {
      return { icon: Activity, text: `${employee._count.tasks} active tasks`, color: 'text-orange-600' }
    }
  }

  // Get active and upcoming tasks
  const activeTasks = employeeTasks.filter(task => !task.isCompleted)
  const completedTasks = employeeTasks.filter(task => task.isCompleted)
  const upcomingTasks = activeTasks.slice(0, 3)

  return (
    <AuthGuard requiredRole="Manager">
      <MainLayout>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Team Management</h1>
              <p className="text-muted-foreground">
                Manage your dealership team and technicians
              </p>
            </div>
            
            <Dialog open={showNewEmployee} onOpenChange={setShowNewEmployee}>
              <DialogTrigger asChild>
                <Button size="lg" className="shadow-sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Employee
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-4xl w-[95vw] max-h-[90vh] p-0">
                <DialogHeader className="p-6 pb-0">
                  <DialogTitle>Add New Employee</DialogTitle>
                </DialogHeader>
                <div className="px-6 pb-6 h-full">
                  <EmployeeForm
                    onSuccess={() => {
                      setShowNewEmployee(false)
                      fetchEmployees()
                    }}
                  />
                </div>
              </DialogContent>
            </Dialog>
          </div>

          {/* Employees Grid */}
          {loading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[...Array(8)].map((_, i) => (
                <Card key={i} className="animate-pulse">
                  <CardHeader className="pb-3">
                    <div className="flex items-center space-x-3">
                      <div className="h-12 w-12 bg-muted rounded-full"></div>
                      <div className="space-y-2">
                        <div className="h-4 bg-muted rounded w-24"></div>
                        <div className="h-3 bg-muted rounded w-16"></div>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="h-3 bg-muted rounded"></div>
                      <div className="h-3 bg-muted rounded w-3/4"></div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : employees.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16">
                <Users className="h-16 w-16 text-muted-foreground mb-4" />
                <h3 className="text-xl font-semibold mb-2">No employees found</h3>
                <p className="text-muted-foreground text-center mb-6 max-w-md">
                  Start building your team by adding your first employee. You can add managers and technicians to help run your dealership.
                </p>
                <Button onClick={() => setShowNewEmployee(true)} size="lg">
                  <Plus className="h-4 w-4 mr-2" />
                  Add First Employee
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {employees.map((employee) => {
                const activity = getActivityStatus(employee)
                const ActivityIcon = activity.icon
                
                return (
                  <Card 
                    key={employee.id} 
                    className="group cursor-pointer hover:drop-shadow-sm transition-all duration-200 hover:-translate-y-1 border-0 shadow-md hover:shadow-xl"
                    onClick={() => handleEmployeeClick(employee)}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-center space-x-3">
                        <div className="flex-1 min-w-0">
                          <CardTitle className="text-lg truncate group-hover:text-blue-600 transition-colors">
                            {employee.name}
                          </CardTitle>
                          <CardDescription className="text-sm">
                            @{employee.username}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    
                    <CardContent className="space-y-4">
                      {/* Role and Availability */}
                      <div className="flex gap-2">
                        <Badge className={`${getRoleColor(employee.role)} text-xs font-medium`}>
                          {employee.role}
                        </Badge>
                        <Badge className={`${getAvailabilityColor(employee.availability)} text-xs font-medium`}>
                          {employee.availability}
                        </Badge>
                      </div>

                      {/* Contact Info */}
                      <div className="space-y-2">
                        {employee.email && (
                          <div className="flex items-center text-sm text-muted-foreground">
                            <Mail className="h-4 w-4 mr-2 flex-shrink-0" />
                            <span className="truncate">{employee.email}</span>
                          </div>
                        )}
                        {employee.phone && (
                          <div className="flex items-center text-sm text-muted-foreground">
                            <Phone className="h-4 w-4 mr-2 flex-shrink-0" />
                            <span>{employee.phone}</span>
                          </div>
                        )}
                      </div>

                      {/* Skill Level */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1">
                          {renderSkillStars(employee.skillLevel)}
                        </div>
                      </div>

                      {/* Activity Status */}
                      <div className="flex items-center text-sm">
                        <ActivityIcon className={`h-4 w-4 mr-2 ${activity.color}`} />
                        <span className={activity.color}>{activity.text}</span>
                      </div>

                      {/* Expertise Preview */}
                      {employee.expertise.length > 0 && (
                        <div>
                          <p className="text-sm font-medium mb-2 text-muted-foreground">Expertise:</p>
                          <div className="flex flex-wrap gap-1">
                            {employee.expertise.slice(0, 2).map((skill, index) => (
                              <Badge key={index} variant="outline" className="text-xs">
                                {skill}
                              </Badge>
                            ))}
                            {employee.expertise.length > 2 && (
                              <Badge variant="outline" className="text-xs bg-muted">
                                +{employee.expertise.length - 2} more
                              </Badge>
                            )}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>

        {/* Employee Details Modal */}
        {selectedEmployee && (
          <Dialog open={!!selectedEmployee} onOpenChange={handleCloseModal}>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-4">
                    <div className="h-16 w-16 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold text-xl">
                      {selectedEmployee.name.split(' ').map(n => n[0]).join('').toUpperCase()}
                    </div>
                    <div>
                      <DialogTitle className="text-2xl">{selectedEmployee.name}</DialogTitle>
                      <p className="text-muted-foreground">@{selectedEmployee.username}</p>
                    </div>
                  </div>
                  
                  <div className="flex space-x-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(true)}
                      disabled={editing}
                    >
                      <Edit className="h-4 w-4 mr-2" />
                      {editing ? 'Editing...' : 'Edit'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDeleteEmployee(selectedEmployee.id)}
                      disabled={deleting}
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      {deleting ? 'Deleting...' : 'Delete'}
                    </Button>
                  </div>
                </div>
              </DialogHeader>

              {editing ? (
                <div className="mt-6">
                  <EmployeeForm
                    employee={selectedEmployee}
                    onSuccess={handleUpdateSuccess}
                  />
                  <div className="mt-4">
                    <Button 
                      variant="outline" 
                      onClick={() => setEditing(false)}
                      className="w-full"
                    >
                      Cancel Edit
                    </Button>
                  </div>
                </div>
              ) : (
                <Tabs defaultValue="overview" className="mt-6">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="tasks">
                      Tasks ({selectedEmployee.role === 'Technician' ? activeTasks.length : 'N/A'})
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="overview" className="space-y-6">
                    {/* Basic Information */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center">
                          <User className="h-5 w-5 mr-2" />
                          Basic Information
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">Role</p>
                            <Badge className={getRoleColor(selectedEmployee.role)}>
                              {selectedEmployee.role}
                            </Badge>
                          </div>
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">Availability</p>
                            <Badge className={getAvailabilityColor(selectedEmployee.availability)}>
                              {selectedEmployee.availability}
                            </Badge>
                          </div>
                        </div>

                        {selectedEmployee.email && (
                          <div className="flex items-center">
                            <Mail className="h-4 w-4 mr-3 text-muted-foreground" />
                            <span>{selectedEmployee.email}</span>
                          </div>
                        )}

                        {selectedEmployee.phone && (
                          <div className="flex items-center">
                            <Phone className="h-4 w-4 mr-3 text-muted-foreground" />
                            <span>{selectedEmployee.phone}</span>
                          </div>
                        )}

                        {selectedEmployee.createdAt && (
                          <div className="flex items-center">
                            <Calendar className="h-4 w-4 mr-3 text-muted-foreground" />
                            <span>Joined {format(new Date(selectedEmployee.createdAt), 'MMM dd, yyyy')}</span>
                          </div>
                        )}

                        <div>
                          <p className="text-sm font-medium text-muted-foreground mb-2">Skill Level</p>
                          <div className="flex items-center space-x-2">
                            {renderSkillStars(selectedEmployee.skillLevel)}
                            <span className="text-sm text-muted-foreground">Level {selectedEmployee.skillLevel}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Expertise */}
                    {selectedEmployee.expertise.length > 0 && (
                      <Card>
                        <CardHeader>
                          <CardTitle className="flex items-center">
                            <Briefcase className="h-5 w-5 mr-2" />
                            Expertise
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="flex flex-wrap gap-2">
                            {selectedEmployee.expertise.map((skill, index) => (
                              <Badge key={index} variant="outline">
                                {skill}
                              </Badge>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}

                    {/* Quick Task Overview */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center">
                          <Activity className="h-5 w-5 mr-2" />
                          Task Overview
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-3 gap-4">
                          <div className="text-center">
                            <p className="text-2xl font-bold text-blue-600">{activeTasks.length}</p>
                            <p className="text-sm text-muted-foreground">Active Tasks</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-green-600">{completedTasks.length}</p>
                            <p className="text-sm text-muted-foreground">Completed</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-gray-600">{employeeTasks.length}</p>
                            <p className="text-sm text-muted-foreground">Total Tasks</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>

                  <TabsContent value="tasks" className="space-y-4">
                    {selectedEmployee.role !== 'Technician' ? (
                      <Card>
                        <CardContent className="flex flex-col items-center justify-center py-12">
                          <User className="h-12 w-12 text-muted-foreground mb-4" />
                          <h3 className="text-lg font-semibold mb-2">Not a Technician</h3>
                          <p className="text-muted-foreground text-center">
                            Task information is only available for technicians.
                          </p>
                        </CardContent>
                      </Card>
                    ) : tasksLoading ? (
                      <div className="space-y-3">
                        {[...Array(3)].map((_, i) => (
                          <Card key={i} className="animate-pulse">
                            <CardContent className="p-4">
                              <div className="space-y-2">
                                <div className="h-4 bg-muted rounded w-3/4"></div>
                                <div className="h-3 bg-muted rounded w-1/2"></div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    ) : activeTasks.length === 0 ? (
                      <Card>
                        <CardContent className="flex flex-col items-center justify-center py-12">
                          <CheckCircle2 className="h-12 w-12 text-muted-foreground mb-4" />
                          <h3 className="text-lg font-semibold mb-2">No Active Tasks</h3>
                          <p className="text-muted-foreground text-center">
                            This technician currently has no active tasks assigned.
                          </p>
                        </CardContent>
                      </Card>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-lg font-semibold">Active Tasks</h3>
                          <Badge variant="outline">{activeTasks.length} tasks</Badge>
                        </div>
                        
                        {activeTasks.map((task, index) => (
                          <Card key={task.id}>
                            <CardContent className="p-4">
                              <div className="flex items-start justify-between">
                                <div className="flex-1">
                                  <div className="flex items-center space-x-2 mb-2">
                                    <h4 className="font-medium">{task.name}</h4>
                                    <Badge variant="outline" className="text-xs">
                                      #{index + 1}
                                    </Badge>
                                  </div>
                                  <p className="text-sm text-muted-foreground mb-3">
                                    {task.description}
                                  </p>
                                  <div className="space-y-2">
                                    <div className="flex items-center text-sm">
                                      <User className="h-4 w-4 mr-2 text-muted-foreground" />
                                      {task.jobCard.customerName} - {task.jobCard.carDetails}
                                    </div>
                                    <div className="flex items-center text-sm text-muted-foreground">
                                      <Calendar className="h-4 w-4 mr-2" />
                                      Car: {task.jobCard.carNumber}
                                    </div>
                                    {task.startTime && (
                                      <div className="flex items-center text-sm text-muted-foreground">
                                        <Clock className="h-4 w-4 mr-2" />
                                        Start: {format(new Date(task.startTime), 'MMM dd, yyyy HH:mm')}
                                      </div>
                                    )}
                                    {task.endTime && (
                                      <div className="flex items-center text-sm text-muted-foreground">
                                        <Clock className="h-4 w-4 mr-2" />
                                        End: {format(new Date(task.endTime), 'MMM dd, yyyy HH:mm')}
                                      </div>
                                    )}
                                    {task.duration && (
                                      <div className="flex items-center text-sm text-muted-foreground">
                                        <Clock className="h-4 w-4 mr-2" />
                                        Duration: {task.duration} minutes
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <Badge className={task.jobCard.status === 'InProgress' ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'}>
                                  {task.jobCard.status}
                                </Badge>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              )}
            </DialogContent>
          </Dialog>
        )}
      </MainLayout>
    </AuthGuard>
  )
}