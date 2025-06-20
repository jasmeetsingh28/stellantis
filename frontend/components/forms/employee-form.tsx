"use client"

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { X } from 'lucide-react'
import { toast } from 'sonner'

const employeeSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().optional(),
  role: z.enum(['Manager', 'Technician']),
  skillLevel: z.number().min(1).max(5), // Changed to number
  availability: z.string(),
})

type EmployeeFormData = z.infer<typeof employeeSchema>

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
}

interface EmployeeFormProps {
  employee?: Employee
  onSuccess: () => void
}

const availabilityOptions = ['Available', 'Busy', 'Unavailable']
const expertiseOptions = [
  'Engine Repair',
  'Oil Change',
  'Brake Service',
  'Tyre Service',
  'Car Wash',
  'Interior Cleaning',
  'Diagnostics',
  'Electrical',
  'Air Conditioning',
  'Transmission',
  'Suspension',
  'Body Work'
]

export function EmployeeForm({ employee, onSuccess }: EmployeeFormProps) {
  const [loading, setLoading] = useState(false)
  const [expertise, setExpertise] = useState<string[]>(employee?.expertise || [])
  const [newExpertise, setNewExpertise] = useState('')

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
    reset,
  } = useForm<EmployeeFormData>({
    resolver: zodResolver(employeeSchema),
    defaultValues: employee ? {
      name: employee.name,
      username: employee.username,
      password: '', // Don't pre-fill password for security
      email: employee.email || '',
      phone: employee.phone || '',
      role: employee.role,
      skillLevel: employee.skillLevel, // Keep as number
      availability: employee.availability,
    } : {
      role: 'Technician',
      skillLevel: 1, // Default as number
      availability: 'Available',
      name: '',
      username: '',
      password: '',
      email: '',
      phone: '',
    }
  })

  const addExpertise = (skill: string) => {
    if (skill && !expertise.includes(skill)) {
      setExpertise([...expertise, skill])
    }
    setNewExpertise('')
  }

  const removeExpertise = (skillToRemove: string) => {
    setExpertise(expertise.filter(skill => skill !== skillToRemove))
  }

  const onSubmit = async (data: EmployeeFormData) => {
    setLoading(true)

    try {
      const url = employee ? `/api/employees/${employee.id}` : '/api/employees'
      const method = employee ? 'PUT' : 'POST'

      const requestData = {
        ...data,
        expertise,
        // Only include password for new employees or if it's been changed
        ...(employee && !data.password ? {} : { password: data.password })
      }

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestData),
      })

      if (response.ok) {
        toast.success(`Employee ${employee ? 'updated' : 'created'} successfully`)
        reset()
        setExpertise([])
        onSuccess()
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || `Failed to ${employee ? 'update' : 'create'} employee`)
      }
    } catch (error) {
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Get current values
  const currentSkillLevel = watch('skillLevel')
  const currentRole = watch('role')
  const currentAvailability = watch('availability')

  return (
    <div className="flex flex-col h-full max-h-[80vh]">
      {/* Scrollable Form Content */}
      <ScrollArea className="flex-1 pr-4">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Basic Information */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Basic Information</CardTitle>
              <CardDescription className="text-sm">Enter the employee's personal details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="name" className="text-sm font-medium">Full Name</Label>
                  <Input
                    id="name"
                    {...register('name')}
                    placeholder="Enter full name"
                    className="mt-1"
                  />
                  {errors.name && (
                    <p className="text-xs text-destructive mt-1">{errors.name.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="username" className="text-sm font-medium">Username</Label>
                  <Input
                    id="username"
                    {...register('username')}
                    placeholder="Enter username"
                    disabled={!!employee} // Don't allow username changes for existing employees
                    className="mt-1"
                  />
                  {errors.username && (
                    <p className="text-xs text-destructive mt-1">{errors.username.message}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="email" className="text-sm font-medium">Email (Optional)</Label>
                  <Input
                    id="email"
                    type="email"
                    {...register('email')}
                    placeholder="Enter email address"
                    className="mt-1"
                  />
                  {errors.email && (
                    <p className="text-xs text-destructive mt-1">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="phone" className="text-sm font-medium">Phone (Optional)</Label>
                  <Input
                    id="phone"
                    {...register('phone')}
                    placeholder="Enter phone number"
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="password" className="text-sm font-medium">
                  {employee ? 'New Password (leave blank to keep current)' : 'Password'}
                </Label>
                <Input
                  id="password"
                  type="password"
                  {...register('password')}
                  placeholder={employee ? 'Enter new password' : 'Enter password'}
                  className="mt-1"
                />
                {errors.password && (
                  <p className="text-xs text-destructive mt-1">{errors.password.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Work Information */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Work Information</CardTitle>
              <CardDescription className="text-sm">Set role, skill level, and availability</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="role" className="text-sm font-medium">Role</Label>
                  <Select
                    value={currentRole}
                    onValueChange={(value) => setValue('role', value as 'Manager' | 'Technician')}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Manager">Manager</SelectItem>
                      <SelectItem value="Technician">Technician</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="skillLevel" className="text-sm font-medium">Skill Level</Label>
                  <Select
                    value={currentSkillLevel?.toString()}
                    onValueChange={(value) => setValue('skillLevel', parseInt(value))}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select level" />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5].map(level => (
                        <SelectItem key={level} value={level.toString()}>
                          Level {level}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.skillLevel && (
                    <p className="text-xs text-destructive mt-1">{errors.skillLevel.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="availability" className="text-sm font-medium">Availability</Label>
                  <Select
                    value={currentAvailability}
                    onValueChange={(value) => setValue('availability', value)}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select availability" />
                    </SelectTrigger>
                    <SelectContent>
                      {availabilityOptions.map(option => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Expertise */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Expertise</CardTitle>
              <CardDescription className="text-sm">Add skills and specializations</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1">
                  <Select value={newExpertise} onValueChange={setNewExpertise}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select expertise" />
                    </SelectTrigger>
                    <SelectContent>
                      {expertiseOptions
                        .filter(option => !expertise.includes(option))
                        .map(option => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  onClick={() => addExpertise(newExpertise)}
                  disabled={!newExpertise || expertise.includes(newExpertise)}
                  className="w-full sm:w-auto"
                >
                  Add
                </Button>
              </div>

              {expertise.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Selected Skills:</Label>
                  <div className="flex flex-wrap gap-2">
                    {expertise.map((skill) => (
                      <Badge key={skill} variant="secondary" className="flex items-center gap-1">
                        <span className="text-xs">{skill}</span>
                        <X
                          className="h-3 w-3 cursor-pointer"
                          onClick={() => removeExpertise(skill)}
                        />
                      </Badge>
                    ))}
                  </div>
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
              setExpertise(employee?.expertise || [])
            }}
            className="w-full sm:w-auto"
          >
            Reset
          </Button>
          <Button 
            onClick={handleSubmit(onSubmit)}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            {loading ? (employee ? 'Updating...' : 'Creating...') : (employee ? 'Update Employee' : 'Create Employee')}
          </Button>
        </div>
      </div>
    </div>
  )
}