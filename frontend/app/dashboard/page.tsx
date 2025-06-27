"use client"

import { useEffect, useState } from 'react'
import { AuthGuard } from '@/components/auth/auth-guard'
import { Navbar } from '@/components/layout/navbar'
import { Sidebar } from '@/components/layout/sidebar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { JobCardForm } from '@/components/forms/job-card-form'
import { JobCardDetails } from '@/components/job-card/job-card-details'
import { JobCard } from '@/lib/types'
import {
  Plus,
  Search,
  Calendar,
  Car,
  User,
  Phone,
  CheckCircle2,
  Shuffle
} from 'lucide-react'
import { toast } from 'sonner'  
import { format } from 'date-fns'
import MainLayout from '@/components/MainLayout'

export default function DashboardPage() {
  const [jobCards, setJobCards] = useState<JobCard[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [loading, setLoading] = useState(true)
  const [selectedJobCard, setSelectedJobCard] = useState<JobCard | null>(null)
  const [showNewJobCard, setShowNewJobCard] = useState(false)
  const [autoAssignTime, setAutoAssignTime] = useState('')
  const [autoAssigning, setAutoAssigning] = useState(false)

  const fetchJobCards = async () => {
    try {
      setLoading(true)
      const url = searchTerm
        ? `/api/jobcards?search=${encodeURIComponent(searchTerm)}`
        : '/api/jobcards'
      console.log('Fetching from:', url)
      const response = await fetch(url)

      if (response.ok) {
        const data = await response.json()
        console.log('API Response:', data)

        if (Array.isArray(data)) {
          setJobCards(data)
        } else {
          console.error('Expected array but got:', typeof data, data)
          setJobCards([])
          toast.error('Invalid response format from server')
        }
      } else {
        console.error('API Error:', response.status, await response.text())
        toast.error('Failed to fetch job cards')
        setJobCards([])
      }
    } catch (error) {
      console.error('Fetch error:', error)
      toast.error('Failed to fetch job cards')
      setJobCards([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      fetchJobCards()
    }, 300)

    return () => clearTimeout(debounceTimer)
  }, [searchTerm])

  useEffect(() => {
    fetchJobCards()
  }, [])

  const handleCompleteJobCard = async (jobCardId: number) => {
    try {
      const response = await fetch(`/api/jobcards/${jobCardId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: 'Completed' })
      })

      if (response.ok) {
        toast.success('Job card completed successfully')
        fetchJobCards()
        setSelectedJobCard(null)
      } else {
        toast.error('Failed to complete job card')
      }
    } catch (error) {
      console.error('Complete job card error:', error)
      toast.error('Failed to complete job card')
    }
  }

  const handleAutoAssign = async () => {
    setAutoAssigning(true)
    try {
      const createdJobCards = jobCards.filter(
        jobCard => jobCard.status === 'Created'
      )

      if (createdJobCards.length === 0) {
        toast.info('No job cards available for auto-assignment')
        return
      }

      if (!autoAssignTime) {
        toast.warning('Please select a time for auto-assignment.')
        return
      }

      // Call our own API instead of external service directly
      const response = await fetch('/api/jobcards/auto-assign', {
        method: 'POST',
        headers: {  
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          jobCardIds: createdJobCards.map(jc => jc.id),
          scheduledTime: autoAssignTime
        })
      })

      const responseData = await response.json()

      console.log('External API Payload:', responseData.payload)

      if (response.ok) {
        const result = await response.json()
        
        toast.success(
          `${result.summary.tasks_scheduled} tasks scheduled successfully!`
        )
        fetchJobCards()
        setAutoAssignTime('')
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || 'Failed to auto-assign job cards')
      }
    } catch (error) {
      console.error('Auto assign error:', error)
      toast.error('Failed to auto-assign job cards')
    } finally {
      setAutoAssigning(false)
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Created':
        return 'bg-blue-100 text-blue-800 hover:bg-blue-200'
      case 'InProgress':
        return 'bg-yellow-100 text-yellow-800 hover:bg-yellow-200'
      case 'Completed':
        return 'bg-green-100 text-green-800 hover:bg-green-200'
      default:
        return 'bg-gray-100 text-gray-800 hover:bg-gray-200'
    }
  }

  const completedTasks = (tasks: JobCard['tasks']) => {
    return tasks?.filter(task => task.isCompleted)?.length || 0
  }

  const totalTasks = (tasks: JobCard['tasks']) => {
    return tasks?.length || 0
  }

  return (
    <AuthGuard requiredRole="Manager">
      <MainLayout>
        <div className="min-h-screen bg-background">
          <div className="flex">
            <main className="flex-1 p-6">
              <div className="space-y-6">
                {/* Header */}
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-3xl font-bold">Dashboard</h1>
                    <p className="text-muted-foreground">
                      Manage job cards and track service progress
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    {/* Auto-assign group with outline */}
                    <div className="flex items-center gap-2 p-2 border rounded-lg">
                      <Input
                        type="time"
                        value={autoAssignTime}
                        onChange={e => setAutoAssignTime(e.target.value)}
                        className="w-auto"
                      />
                      <Button 
                        onClick={handleAutoAssign} 
                        disabled={!autoAssignTime || autoAssigning}
                      >
                        <Shuffle className="h-4 w-4 mr-2" />
                        {autoAssigning ? 'Assigning...' : 'Auto Assign'}
                      </Button>
                    </div>

                    {/* Job Card Form Dialog */}
                    <Dialog open={showNewJobCard} onOpenChange={setShowNewJobCard}>
                      <DialogTrigger asChild>
                        <Button>
                          <Plus className="h-4 w-4 mr-2" />
                          New Job Card
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-4xl w-[95vw] max-h-[90vh] p-0">
                        <DialogHeader className="p-6 pb-0">
                          <DialogTitle>Create New Job Card</DialogTitle>
                        </DialogHeader>
                        <div className="px-6 pb-6 h-full">
                          <JobCardForm
                            onSuccess={() => {
                              setShowNewJobCard(false)
                              fetchJobCards()
                            }}
                          />
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>

                {/* Search */}
                <div className="relative max-w-md">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by customer name, car number..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>

                {/* Job Cards Grid */}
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
                ) : !Array.isArray(jobCards) || jobCards.length === 0 ? (
                  <Card>
                    <CardContent className="flex flex-col items-center justify-center py-12">
                      <Car className="h-12 w-12 text-muted-foreground mb-4" />
                      <h3 className="text-lg font-semibold mb-2">No job cards found</h3>
                      <p className="text-muted-foreground text-center mb-4">
                        {searchTerm
                          ? `No job cards match "${searchTerm}"`
                          : 'Get started by creating your first service job card'}
                      </p>
                      <Button onClick={() => setShowNewJobCard(true)}>
                        <Plus className="h-4 w-4 mr-2" />
                        Create Job Card
                      </Button>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {jobCards.map(jobCard => (
                      <Card
                        key={jobCard.id}
                        className="cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => setSelectedJobCard(jobCard)}
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-center justify-between">
                            <CardTitle className="text-lg">
                              {jobCard.customerName}
                            </CardTitle>
                            <Badge className={getStatusColor(jobCard.status)}>
                              {jobCard.status}
                            </Badge>
                          </div>
                          <CardDescription>
                            {jobCard.carDetails} • {jobCard.carNumber}
                          </CardDescription>
                        </CardHeader>

                        <CardContent className="space-y-3">
                          <div className="flex items-center text-sm text-muted-foreground">
                            <Phone className="h-4 w-4 mr-2" />
                            {jobCard.customerPhone}
                          </div>

                          <div className="flex items-center text-sm text-muted-foreground">
                            <Calendar className="h-4 w-4 mr-2" />
                            {format(new Date(jobCard.createdAt), 'MMM dd, yyyy')}
                          </div>

                          <div className="flex items-center justify-between">
                            <div className="flex items-center text-sm">
                              <CheckCircle2 className="h-4 w-4 mr-2 text-green-600" />
                              {completedTasks(jobCard.tasks)}/
                              {totalTasks(jobCard.tasks)} Tasks
                            </div>

                            <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                              <div
                                className="h-full bg-primary transition-all duration-300"
                                style={{
                                  width: `${
                                    totalTasks(jobCard.tasks) > 0
                                      ? (completedTasks(jobCard.tasks) /
                                          totalTasks(jobCard.tasks)) *
                                        100
                                      : 0
                                  }%`
                                }}
                              />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </main>
          </div>

          {/* Job Card Details Modal */}
          <Dialog
            open={!!selectedJobCard}
            onOpenChange={() => setSelectedJobCard(null)}
          >
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Job Card Details</DialogTitle>
              </DialogHeader>
              {selectedJobCard && (
                <JobCardDetails
                  jobCard={selectedJobCard}
                  onUpdate={fetchJobCards}
                  onComplete={() => handleCompleteJobCard(selectedJobCard.id)}
                />
              )}
            </DialogContent>
          </Dialog>
        </div>
      </MainLayout>
    </AuthGuard>
  )
}