import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth'
import { db } from '@/lib/db'

export async function POST(request: NextRequest) {
  let payloadForExternalAPI: any = null;

  try {
    console.log("=== AUTO ASSIGN API CALLED ===")
    
    // Check authentication
    console.log("1. Checking authentication...")
    const user = await getAuthUser(request)
    if (!user || user.role !== 'Manager') {
      console.log("❌ Authentication failed")
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      )
    }
    console.log("✅ Authentication passed for user:", user.id)

    console.log("2. Parsing request body...")
    const { jobCardIds, scheduledTime } = await request.json()
    console.log("📝 Request data:", { jobCardIds, scheduledTime })

    if (!jobCardIds || !Array.isArray(jobCardIds) || jobCardIds.length === 0) {
      console.log("❌ Invalid jobCardIds")
      return NextResponse.json(
        { error: 'No job cards provided' },
        { status: 400 }
      )
    }

    // 1. Fetch job cards with their tasks
    console.log("3. Fetching job cards from database...")
    const jobCards = await db.jobCard.findMany({
      where: {
        id: { in: jobCardIds },
        status: 'Created'
      },
      include: {
        tasks: {
          include: {
            technician: {
              select: {
                id: true,
                name: true,
                username: true
              }
            }
          }
        }
      }
    })
    console.log("✅ Found job cards:", jobCards.length)

    if (jobCards.length === 0) {
      console.log("❌ No valid job cards found")
      return NextResponse.json(
        { error: 'No valid job cards found for auto-assignment' },
        { status: 400 }
      )
    }

    // 2. Fetch all technicians with their current task assignments
    console.log("4. Fetching technicians from database...")
    const users = await db.user.findMany({
      where: {
        role: 'Technician'
      },
      include: {
        tasks: {
          where: {
            isCompleted: false
          },
          include: {
            jobCard: {
              select: {
                id: true,
                customerName: true,
                carNumber: true
              }
            }
          }
        }
      }
    })
    console.log("✅ Found technicians:", users.length)

    // 3. Format data for external API call
    console.log("5. Formatting payload for external API...")
    payloadForExternalAPI = {
      scheduledTime,
      jobCards: jobCards.map(jobCard => ({
        id: jobCard.id,
        customerName: jobCard.customerName,
        customerPhone: jobCard.customerPhone,
        carDetails: jobCard.carDetails,
        carNumber: jobCard.carNumber,
        status: jobCard.status,
        createdAt: jobCard.createdAt,
        tasks: jobCard.tasks.map(task => ({
          id: task.id,
          taskId: task.taskId || `T${task.id}`,
          name: task.name || '',
          description: task.description || '',
          isCompleted: task.isCompleted || false,
          startTime: task.startTime || new Date().toISOString(),
          endTime: task.endTime || new Date(Date.now() + 3600000).toISOString(),
          duration: task.duration || 60,
          technician: task.technician ? {
            id: task.technician.id,
            name: task.technician.name,
            username: task.technician.username
          } : {
            id: 0,
            name: 'Unassigned',
            username: 'unassigned'
          }
        }))
      })),
      users: users.reduce((acc, user) => {
        acc[`user${user.id}`] = {
          id: user.id,
          name: user.name || '',
          username: user.username || '',
          role: user.role || 'Technician',
          skillLevel: user.skillLevel || 'Junior',
          availability: user.availability || 'Available',
          expertise: user.expertise || '[]',
          assignedTasks: user.tasks?.map(task => ({
            id: task.id,
            taskId: task.taskId || `T${task.id}`,
            name: task.name || '',
            description: task.description || '',
            isCompleted: task.isCompleted || false,
            startTime: task.startTime?.toISOString() || new Date().toISOString(),
            endTime: task.endTime?.toISOString() || new Date(Date.now() + 3600000).toISOString(),
            duration: task.duration || 60,
            jobCard: task.jobCard,
            technician: {
              id: user.id,
              name: user.name,
              username: user.username
            }
          })) || []
        }
        return acc
      }, {} as Record<string, any>)
    }

    console.log("✅ Payload formatted successfully")
    console.log("📊 PAYLOAD SUMMARY:")
    console.log("- Scheduled Time:", payloadForExternalAPI.scheduledTime)
    console.log("- Job Cards Count:", payloadForExternalAPI.jobCards.length)
    console.log("- Users Count:", Object.keys(payloadForExternalAPI.users).length)

    console.log("6. Calling external scheduling API...")

    const externalResponse = await fetch('https://scheduler-service-442655136575.asia-south1.run.app/schedule-jobs/', {
    // const externalResponse = await fetch('http://localhost:8000/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payloadForExternalAPI)
    })

    if (!externalResponse.ok) {
      const errorText = await externalResponse.text()
      console.error('External API error:', externalResponse.status, errorText)
      return NextResponse.json(
        { 
          error: 'External scheduling service failed',
          payload: payloadForExternalAPI 
        },
        { status: 502 }
      )
    }

    const scheduleResult = await externalResponse.json()
    console.log('✅ External API response received:', scheduleResult.length, 'scheduled tasks')

    // 7. Process the optimized schedule - Updated for new response format
    if (scheduleResult && Array.isArray(scheduleResult) && scheduleResult.length > 0) {
      console.log("8. Processing scheduled tasks...")
      
      let updatedTasksCount = 0
      const updateErrors: string[] = []

      for (const scheduledTask of scheduleResult) {
        try {
          console.log("📋 Processing task:", {
            jobCardId: scheduledTask.Job_Card_ID,
            taskId: scheduledTask.Task_ID,
            technicianId: scheduledTask.Technician_ID,
            startTime: scheduledTask.Start_Time,
            endTime: scheduledTask.End_Time,
            duration: scheduledTask.Duration_mins
          })

          // Find the task in database using jobCardId and taskId
          const task = await db.task.findFirst({
            where: {
              jobCardId: scheduledTask.Job_Card_ID,
              taskId: scheduledTask.Task_ID
            }
          })

          if (!task) {
            console.error(`❌ Task not found: JobCard ${scheduledTask.Job_Card_ID}, TaskId ${scheduledTask.Task_ID}`)
            updateErrors.push(`Task not found: JobCard ${scheduledTask.Job_Card_ID}, TaskId ${scheduledTask.Task_ID}`)
            continue
          }

          // Extract technician ID (remove 'T' prefix)
          let technicianId = null
          if (scheduledTask.Technician_ID && typeof scheduledTask.Technician_ID === 'string' && scheduledTask.Technician_ID.startsWith('T')) {
            const parsedId = parseInt(scheduledTask.Technician_ID.substring(1))
            if (!isNaN(parsedId)) {
              technicianId = parsedId
            }
          } else if (typeof scheduledTask.Technician_ID === 'number') {
            technicianId = scheduledTask.Technician_ID
          }

          if (!technicianId) {
            console.error(`❌ Invalid technician ID: ${scheduledTask.Technician_ID}`)
            updateErrors.push(`Invalid technician ID: ${scheduledTask.Technician_ID}`)
            continue
          }

          // Create proper DateTime objects for IST
          // Assuming the times from external API are in HH:MM format for the scheduled date
          const today = new Date()
          const [startHour, startMinute] = scheduledTask.Start_Time.split(':').map(Number)
          const [endHour, endMinute] = scheduledTask.End_Time.split(':').map(Number)
          
          const startTime = new Date(today.getFullYear(), today.getMonth(), today.getDate(), startHour, startMinute)
          const endTime = new Date(today.getFullYear(), today.getMonth(), today.getDate(), endHour, endMinute)

          // Update task with timing and assignment
          await db.task.update({
            where: { id: task.id },
            data: {
              technicianId: technicianId,
              startTime: startTime,
              endTime: endTime,
              duration: scheduledTask.Duration_mins
            }
          })

          updatedTasksCount++
          console.log(`✅ Updated task ${task.id} (${scheduledTask.Task_ID}) with technician ${technicianId}`)

        } catch (updateError) {
          const errorMsg = `Failed to update task ${scheduledTask.Task_ID}: ${updateError instanceof Error ? updateError.message : 'Unknown error'}`
          console.error(`❌ ${errorMsg}`)
          updateErrors.push(errorMsg)
        }
      }

      // 8. Update job card statuses to InProgress
      console.log("9. Updating job card statuses to InProgress...")
      await db.jobCard.updateMany({
        where: {
          id: { in: jobCardIds }
        },
        data: {
          status: 'InProgress'
        }
      })
      console.log(`✅ Updated ${jobCardIds.length} job card statuses to InProgress`)

      // 9. Return success response
      console.log(`✅ Auto-assignment completed: ${updatedTasksCount} tasks updated, ${updateErrors.length} errors`)
      
      return NextResponse.json({
        message: 'Auto-assignment completed successfully',
        summary: {
          tasks_scheduled: updatedTasksCount,
          tasks_failed: updateErrors.length,
          total_tasks: scheduleResult.length
        },
        optimized_schedule: scheduleResult,
        updateErrors: updateErrors.length > 0 ? updateErrors : undefined,
        payload: payloadForExternalAPI  // Add this line
      })

    } else {
      console.log("⚠️ No scheduled tasks returned from external API")
      return NextResponse.json({
        message: 'Auto-assignment completed but no tasks were scheduled',
        summary: { tasks_scheduled: 0, tasks_backlogged: 0 },
        optimized_schedule: [],
        scheduleResult: scheduleResult,
        payload: payloadForExternalAPI  // Add this line
      })
    }

  } catch (error) {
    console.error('❌ Auto-assign API error:', error)
    return NextResponse.json(
      { 
        error: 'Failed to process auto-assignment',
        payload: payloadForExternalAPI,
        internalError: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}