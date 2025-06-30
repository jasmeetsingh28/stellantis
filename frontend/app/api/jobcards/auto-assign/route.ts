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
        tasks: true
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

    // 2. Format data for external API call - NEW SIMPLIFIED FORMAT
    console.log("4. Formatting payload for external API...")
    
    // Create a flat array of job card entries for each task
    const jobCardEntries: any[] = []
    
    jobCards.forEach(jobCard => {
      jobCard.tasks.forEach(task => {
        jobCardEntries.push({
          id: jobCard.id.toString(),
          status: jobCard.status,
          createdAt: jobCard.createdAt.toISOString(),
          tasks: {
            id: task.id.toString(),
            taskId: task.taskId || `J${jobCard.id}T${task.id}`
          }
        })
      })
    })

    payloadForExternalAPI = {
      scheduledTime,
      jobCards: jobCardEntries
    }

    console.log("✅ Payload formatted successfully")
    console.log("📊 PAYLOAD SUMMARY:")
    console.log("- Scheduled Time:", payloadForExternalAPI.scheduledTime)
    console.log("- Job Card Entries Count:", payloadForExternalAPI.jobCards.length)
    console.log("Full Payload:", JSON.stringify(payloadForExternalAPI, null, 2))

    console.log("5. Calling external scheduling API...")

    const externalResponse = await fetch('https://scheduler-service-442655136575.asia-south1.run.app/schedule-jobs/', {
    // const externalResponse = await fetch('http://127.0.0.1:8000/schedule-jobs/', {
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
    console.log('✅ External API response received:', JSON.stringify(scheduleResult, null, 2))

    // 6. Process the NEW response format
    if (scheduleResult && scheduleResult.status === 'success') {
      console.log("7. Processing scheduled tasks...")
      
      let updatedTasksCount = 0
      const updateErrors: string[] = []
      let backlogCount = 0

      // Process optimized_schedule array
      if (scheduleResult.optimized_schedule && Array.isArray(scheduleResult.optimized_schedule)) {
        for (const scheduledTask of scheduleResult.optimized_schedule) {
          try {
            console.log("📋 Processing scheduled task:", {
              jobCardId: scheduledTask.Job_Card_ID,
              taskId: scheduledTask.Task_ID,
              technicianId: scheduledTask.Technician_ID,
              startTime: scheduledTask.Start_Time,
              endTime: scheduledTask.End_Time,
              suitabilityScore: scheduledTask.Suitability_Score
            })

            // Find the task in database using jobCardId and taskId
            const task = await db.task.findFirst({
              where: {
                jobCardId: parseInt(scheduledTask.Job_Card_ID),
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
            const today = new Date()
            const [startHour, startMinute] = scheduledTask.Start_Time.split(':').map(Number)
            const [endHour, endMinute] = scheduledTask.End_Time.split(':').map(Number)
            
            const startTime = new Date(today.getFullYear(), today.getMonth(), today.getDate(), startHour, startMinute)
            const endTime = new Date(today.getFullYear(), today.getMonth(), today.getDate(), endHour, endMinute)

            // Calculate duration in minutes
            const durationMinutes = (endTime.getTime() - startTime.getTime()) / (1000 * 60)

            // Update task with timing and assignment
            await db.task.update({
              where: { id: task.id },
              data: {
                technicianId: technicianId,
                startTime: startTime,
                endTime: endTime,
                duration: Math.round(durationMinutes),
                suitability: parseFloat(scheduledTask.Suitability_Score.toString())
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
      }

      // Count backlog tasks
      if (scheduleResult.backlog && Array.isArray(scheduleResult.backlog)) {
        backlogCount = scheduleResult.backlog.length
        console.log(`📋 Backlog tasks: ${backlogCount}`)
        
        // Log backlog tasks for visibility
        scheduleResult.backlog.forEach((backlogTask: any) => {
          console.log(`⏳ Backlog task: JobCard ${backlogTask.Job_Card_ID}, TaskId ${backlogTask.Task_ID}`)
        })
      }

      // 7. Update job card statuses to InProgress (only if tasks were scheduled)
      if (updatedTasksCount > 0) {
        console.log("8. Updating job card statuses to InProgress...")
        await db.jobCard.updateMany({
          where: {
            id: { in: jobCardIds }
          },
          data: {
            status: 'InProgress'
          }
        })
        console.log(`✅ Updated ${jobCardIds.length} job card statuses to InProgress`)
      }

      // 8. Return success response
      console.log(`✅ Auto-assignment completed: ${updatedTasksCount} tasks scheduled, ${backlogCount} tasks in backlog, ${updateErrors.length} errors`)
      
      return NextResponse.json({
        message: 'Auto-assignment completed successfully',
        summary: {
          tasks_scheduled: updatedTasksCount,
          tasks_backlogged: backlogCount,
          tasks_failed: updateErrors.length,
          total_tasks: (scheduleResult.optimized_schedule?.length || 0) + backlogCount
        },
        optimized_schedule: scheduleResult.optimized_schedule || [],
        backlog: scheduleResult.backlog || [],
        updateErrors: updateErrors.length > 0 ? updateErrors : undefined,
        payload: payloadForExternalAPI
      })

    } else {
      console.log("⚠️ No valid response or unsuccessful status from external API")
      return NextResponse.json({
        message: 'Auto-assignment completed but no tasks were scheduled',
        summary: { 
          tasks_scheduled: 0, 
          tasks_backlogged: 0,
          tasks_failed: 0,
          total_tasks: 0
        },
        optimized_schedule: [],
        backlog: [],
        scheduleResult: scheduleResult,
        payload: payloadForExternalAPI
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