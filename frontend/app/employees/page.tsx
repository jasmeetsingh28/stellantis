"use client"

import { useEffect, useState } from 'react'
import { AuthGuard } from '@/components/auth/auth-guard'
import MainLayout from '@/components/MainLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { EmployeeForm } from '@/components/forms/employee-form'
import { 
  Plus, 
  Users, 
  Phone, 
  Mail, 
  Star,
  CheckCircle2,
  AlertCircle,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'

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
  _count: {
    tasks: number
  }
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([])
  const [loading, setLoading] = useState(true)
  const [showNewEmployee, setShowNewEmployee] = useState(false)
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null)

  const fetchEmployees = async () => {
    try {
      const response = await fetch('/api/employees')
      if (response.ok) {
        const data = await response.json()
        setEmployees(data.employees)
      }
    } catch (error) {
      toast.error('Failed to fetch employees')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEmployees()
  }, [])

  const handleDeleteEmployee = async (employeeId: number) => {
    if (!confirm('Are you sure you want to delete this employee?')) {
      return
    }

    try {
      const response = await fetch(`/api/employees/${employeeId}`, {
        method: 'DELETE'
      })

      if (response.ok) {
        toast.success('Employee deleted successfully')
        fetchEmployees()
      }
    } catch (error) {
      toast.error('Failed to delete employee')
    }
  }

  const getAvailabilityColor = (availability: string) => {
    switch (availability.toLowerCase()) {
      case 'available':
        return 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400'
      case 'busy':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-400'
      case 'unavailable':
        return 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-400'
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-400'
    }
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

  return (
    <AuthGuard requiredRole="Manager">
      <MainLayout>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold">Employees</h1>
              <p className="text-muted-foreground">
                Manage your dealership team and technicians
              </p>
            </div>
            
{/* Add Employee Modal */}
<Dialog open={showNewEmployee} onOpenChange={setShowNewEmployee}>
  <DialogTrigger asChild>
    <Button>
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
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[...Array(6)].map((_, i) => (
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
          ) : employees.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Users className="h-12 w-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold mb-2">No employees found</h3>
                <p className="text-muted-foreground text-center mb-4">
                  Start building your team by adding your first employee
                </p>
                <Button onClick={() => setShowNewEmployee(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Employee
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {employees.map((employee) => (
                <Card key={employee.id} className="hover:shadow-md transition-shadow">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-lg">{employee.name}</CardTitle>
                        <CardDescription>@{employee.username}</CardDescription>
                      </div>
                      <div className="flex space-x-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingEmployee(employee)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteEmployee(employee.id)}
                          className="text-red-600 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <Badge className={employee.role === 'Manager' ? 'role-manager' : 'role-technician'}>
                        {employee.role}
                      </Badge>
                      <Badge className={getAvailabilityColor(employee.availability)}>
                        {employee.availability}
                      </Badge>
                    </div>

                    {employee.email && (
                      <div className="flex items-center text-sm text-muted-foreground">
                        <Mail className="h-4 w-4 mr-2" />
                        {employee.email}
                      </div>
                    )}

                    {employee.phone && (
                      <div className="flex items-center text-sm text-muted-foreground">
                        <Phone className="h-4 w-4 mr-2" />
                        {employee.phone}
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-1">
                        {renderSkillStars(employee.skillLevel)}
                      </div>
                      <span className="text-sm text-muted-foregoing">
                        Level {employee.skillLevel}
                      </span>
                    </div>

                    {employee._count.tasks > 0 && (
                      <div className="flex items-center text-sm">
                        <CheckCircle2 className="h-4 w-4 mr-2 text-blue-600" />
                        {employee._count.tasks} active tasks
                      </div>
                    )}

                    {employee.expertise.length > 0 && (
                      <div>
                        <p className="text-sm font-medium mb-2">Expertise:</p>
                        <div className="flex flex-wrap gap-1">
                          {employee.expertise.slice(0, 3).map((skill, index) => (
                            <Badge key={index} variant="secondary" className="text-xs">
                              {skill}
                            </Badge>
                          ))}
                          {employee.expertise.length > 3 && (
                            <Badge variant="secondary" className="text-xs">
                              +{employee.expertise.length - 3}
                            </Badge>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

{/* Edit Employee Modal */}
<Dialog open={!!editingEmployee} onOpenChange={() => setEditingEmployee(null)}>
  <DialogContent className="max-w-4xl w-[95vw] max-h-[90vh] p-0">
    <DialogHeader className="p-6 pb-0">
      <DialogTitle>Edit Employee</DialogTitle>
    </DialogHeader>
    <div className="px-6 pb-6 h-full">
      {editingEmployee && (
        <EmployeeForm
          employee={editingEmployee}
          onSuccess={() => {
            setEditingEmployee(null)
            fetchEmployees()
          }}
        />
      )}
    </div>
  </DialogContent>
</Dialog>
      </MainLayout>
    </AuthGuard>
  )
}