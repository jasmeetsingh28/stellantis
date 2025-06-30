import pandas as pd
import numpy as np
from ortools.sat.python import cp_model
import os
import re
import uuid
from datetime import datetime, timedelta
import json
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from typing import List, Optional, Any, Dict, Union
from pydantic import BaseModel
import uvicorn
import asyncpg
from dotenv import load_dotenv
import traceback
from google.cloud import tasks_v2
from google.protobuf import timestamp_pb2

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
PROJECT_ID = os.getenv("GOOGLE_CLOUD_PROJECT")
QUEUE_ID = os.getenv("CLOUD_TASKS_QUEUE_ID")
LOCATION_ID = os.getenv("CLOUD_TASKS_LOCATION")
# This should be the full URL of your deployed Cloud Run service
CLOUD_RUN_URL = os.getenv("CLOUD_RUN_URL") 

# Updated Pydantic Models for multiple job cards
class Task(BaseModel):
    id: str  # UID
    taskId: str  # J1T1

class JobCard(BaseModel):
    id: str  # Job card Id
    status: str
    createdAt: str
    tasks: Task  # Single task, not a list

class JobPayload(BaseModel):
    scheduledTime: str
    jobCards: List[JobCard]  # ← CHANGED: Now expects a list of JobCards

class TaskResponse(BaseModel):
    taskId: uuid.UUID

class StatusResponse(BaseModel):
    status: str
    result: Optional[dict]

# COMPLETE TaskSchedulingOptimizer class with ALL constraints and PostgreSQL integration
class TaskSchedulingOptimizer:
    def __init__(self):
        """Initialize the task scheduling optimizer"""
        self.model = cp_model.CpModel()
        self.solver = cp_model.CpSolver()

        # Data containers
        self.technicians = []
        self.technician_names = {}
        self.technician_ids = {}
        self.tasks = []
        self.jobs = {}
        self.task_info = {}
        self.score_matrix = None
        self.availability_matrix = None
        self.availability_df = None
        self.job_card_registered_times = {}

        # Time configuration
        self.start_hour = 9
        self.end_hour = 17
        self.slot_duration = 30
        self.time_slots = []

        # Decision variables
        self.assignments = {}
        self.task_scheduled = {}
        self.technician_work_time = {}
        self.technician_pre_existing_work = {}

    async def fetch_pre_assigned_tasks_from_db(self):
        """CORRECTED: Fetch pre-assigned tasks from tasks table using your working query structure"""
        print("🗄️ Fetching pre-assigned tasks from tasks table...")
        
        try:
            # Connect to PostgreSQL
            conn = await asyncpg.connect(DATABASE_URL)
            
            # Using your successful query structure but with async
            query = """
            SELECT 
                t.id, 
                t."taskId", 
                t."technicianId", 
                t."startTime", 
                t."endTime",
                t."jobCardId",
                u.name as technician_name,
                u.username as technician_username
            FROM 
                tasks t 
            LEFT JOIN users u ON t."technicianId" = u.id
            WHERE 
                t."technicianId" IS NOT NULL
                AND t."startTime"::date = CURRENT_DATE
                AND t."isSelected" = true
            ORDER BY t."technicianId", t."startTime"
            """
            
            rows = await conn.fetch(query)
            await conn.close()
            
            print(f"✅ Fetched {len(rows)} pre-assigned tasks from tasks table")
            
            # Convert to list of dictionaries
            pre_assigned_tasks = []
            for row in rows:
                # Handle the datetime conversion properly
                try:
                    start_time = row['startTime']
                    end_time = row['endTime']
                    
                    # Convert to ISO format if needed
                    if hasattr(start_time, 'isoformat'):
                        start_time_iso = start_time.isoformat() + 'Z'
                        end_time_iso = end_time.isoformat() + 'Z'
                    else:
                        start_time_iso = str(start_time)
                        end_time_iso = str(end_time)
                    
                    pre_assigned_tasks.append({
                        'technician_id': row['technicianId'],
                        'technician_name': row['technician_name'] or f"Technician_{row['technicianId']}",
                        'technician_username': row['technician_username'] or f"tech_{row['technicianId']}",
                        'start_time': start_time_iso,
                        'end_time': end_time_iso,
                        'task_id': row['taskId'],
                        'job_card_id': str(row['jobCardId']) if row['jobCardId'] else 'Unknown',
                        'task_db_id': row['id']
                    })
                except Exception as time_error:
                    print(f"⚠️ Error processing task time for task {row['id']}: {time_error}")
                    continue
            
            return pre_assigned_tasks
            
        except Exception as e:
            print(f"❌ Error fetching from database: {e}")
            # Fallback to empty list if database connection fails
            return []





    async def fetch_technicians_from_db(self):
        """CORRECTED: Fetch technician information from users table with correct column names"""
        print("👥 Fetching technicians from users table...")
        
        try:
            conn = await asyncpg.connect(DATABASE_URL)
            
            query = """
            SELECT 
                id,
                name,
                username,
                role,
                "skillLevel",
                availability,
                expertise
            FROM users
            WHERE role = 'Technician'
            ORDER BY id
            """
            
            rows = await conn.fetch(query)
            await conn.close()
            
            print(f"✅ Fetched {len(rows)} technicians from users table")
            
            # Convert to users format for compatibility
            users = {}
            for row in rows:
                user_key = f"user{row['id']}"
                users[user_key] = {
                    'id': row['id'],
                    'name': row['name'],
                    'username': row['username'],
                    'role': row['role'],
                    'skillLevel': row['skillLevel'] if row['skillLevel'] else 1,
                    'availability': row['availability'] if row['availability'] else 'Available',
                    'expertise': list(row['expertise']) if row['expertise'] else [],
                    'assignedTasks': []  # Will be populated from tasks array
                }
            
            return users
            
        except Exception as e:
            print(f"❌ Error fetching technicians from database: {e}")
            # Fallback to default technicians
            return self._get_default_technicians()





    def _get_default_technicians(self):
        """Fallback method to create default technicians if database fails"""
        users = {}
        for i in range(1, 21):  # T001 to T020
            user_key = f"user{i}"
            users[user_key] = {
                'id': i,
                'name': f't{i}',
                'username': f't{i}',
                'role': 'Technician',
                'skillLevel': 1,
                'availability': 'Available',
                'expertise': [],
                'assignedTasks': []
            }
        return users

    def validate_and_fix_task_times(self, assigned_task):
        """Validate and fix out-of-sequence task times"""
        try:
            start_time_str = assigned_task.get('startTime')
            end_time_str = assigned_task.get('endTime')
            
            if not start_time_str or not end_time_str:
                return None, None
                
            start_time = datetime.fromisoformat(start_time_str.replace('Z', '+00:00'))
            end_time = datetime.fromisoformat(end_time_str.replace('Z', '+00:00'))
            
            # Fix out-of-sequence tasks
            if end_time <= start_time:
                print(f"🔧 Fixing out-of-sequence task {assigned_task['taskId']}")
                duration = assigned_task.get('duration', 60)  # Default 60 minutes
                end_time = start_time + timedelta(minutes=duration)
            
            # Ensure times are within working hours
            working_start = start_time.replace(hour=self.start_hour, minute=0, second=0, microsecond=0)
            working_end = start_time.replace(hour=self.end_hour, minute=0, second=0, microsecond=0)
            
            if start_time < working_start:
                start_time = working_start
            if end_time > working_end:
                end_time = working_end
            if start_time >= working_end:
                return None, None  # Task completely outside working hours
                
            return start_time, end_time
            
        except Exception as e:
            print(f"⚠️ Error validating task times: {e}")
            return None, None

    async def create_availability_matrix_from_db_and_payload(self, json_payload):
        """MODIFIED: Create availability matrix from database pre-assigned tasks"""
        
        # Fetch technicians and pre-assigned tasks from database
        users = await self.fetch_technicians_from_db()
        pre_assigned_tasks = await self.fetch_pre_assigned_tasks_from_db()
        
        # Map pre-assigned tasks to technicians
        for task in pre_assigned_tasks:
            tech_id = task['technician_id']
            user_key = f"user{tech_id}"
            
            if user_key in users:
                # Create assigned task in the format expected by the optimizer
                assigned_task = {
                    'id': f"db_{task['job_card_id']}_{task['task_id']}",
                    'taskId': task['task_id'],
                    'startTime': task['start_time'],
                    'endTime': task['end_time'],
                    'jobCard': {
                        'id': task['job_card_id'],
                        'customerName': 'Database Task'
                    },
                    'technician': {
                        'id': tech_id,
                        'name': task['technician_name'],
                        'username': task['technician_username']
                    }
                }
                users[user_key]['assignedTasks'].append(assigned_task)

        # Extract technician IDs
        technician_ids = []
        for user_key, user_data in users.items():
            if user_data['role'] == 'Technician':
                tech_id = f"T{user_data['id']:03d}"
                technician_ids.append(tech_id)

        technician_ids.sort(key=lambda x: int(x[1:]))

        # Create time slot columns (hourly format)
        time_columns = []
        for hour in range(self.start_hour, self.end_hour + 1):
            time_columns.append(f"{hour}:00")

        # Initialize availability matrix with all 1s (available)
        availability_data = []
        for tech_id in technician_ids:
            row = {'Technician ID': tech_id}
            for time_col in time_columns:
                row[time_col] = 1  # Default: available
            availability_data.append(row)

        availability_df = pd.DataFrame(availability_data)

        print(f"📊 Created initial availability matrix: {len(technician_ids)} technicians x {len(time_columns)} time slots")

        # Process assigned tasks from database to mark unavailable slots
        assigned_count = 0
        out_of_sequence_count = 0
        
        for user_key, user_data in users.items():
            if user_data['role'] == 'Technician' and user_data.get('assignedTasks'):
                technician_id = f"T{user_data['id']:03d}"
                
                print(f"👤 Processing {len(user_data['assignedTasks'])} assigned tasks for {technician_id} ({user_data['name']})")
                
                for assigned_task in user_data['assignedTasks']:
                    # Validate and fix task times
                    start_time, end_time = self.validate_and_fix_task_times(assigned_task)
                    
                    if start_time is None or end_time is None:
                        print(f"⚠️ Skipping invalid task {assigned_task.get('taskId', 'Unknown')} for {technician_id}")
                        continue
                    
                    # Check if this was an out-of-sequence task that got fixed
                    original_start = assigned_task.get('startTime')
                    original_end = assigned_task.get('endTime')
                    if original_start and original_end:
                        orig_start = datetime.fromisoformat(original_start.replace('Z', '+00:00'))
                        orig_end = datetime.fromisoformat(original_end.replace('Z', '+00:00'))
                        if orig_end <= orig_start:
                            out_of_sequence_count += 1

                    start_hour_slot = start_time.hour
                    end_hour_slot = end_time.hour

                    if end_hour_slot == start_hour_slot:
                        end_hour_slot = start_hour_slot + 1

                    current_hour = start_hour_slot
                    while current_hour < end_hour_slot and current_hour < self.end_hour:
                        time_slot = f"{current_hour}:00"

                        tech_row = availability_df[availability_df['Technician ID'] == technician_id]
                        if not tech_row.empty and time_slot in availability_df.columns:
                            row_idx = tech_row.index[0]
                            availability_df.loc[row_idx, time_slot] = 0
                            assigned_count += 1

                        current_hour += 1

                    job_card_info = assigned_task.get('jobCard', {})
                    print(f"   ✅ Task {assigned_task['taskId']} from Job Card {job_card_info.get('id', 'Unknown')}")

        print(f"✅ Processed {assigned_count} time slot assignments from database")
        print(f"🔧 Fixed {out_of_sequence_count} out-of-sequence tasks")
        
        # Store users data for later use
        self.users_data = users
        
        return availability_df

    def extract_job_card_data_from_payload(self, json_payload):
        """MODIFIED: Extract job card data from simplified payload structure with multiple job cards"""
        print("📋 Extracting job card data from simplified payload...")
        
        job_card_data = []
        
        # CHANGED: Handle multiple job cards structure
        for job_card in json_payload['jobCards']:  # ← Now iterates over array
            task = job_card['tasks']
            scheduled_time = json_payload.get('scheduledTime', '09:00')
            
            job_card_data.append({
                'Job Card Id': job_card['id'],
                'Task_Id': task['taskId'],
                'Task Name': task['taskId'],
                'Car owner name': 'Customer',  # Default since not in payload
                'vehicle number': 'Unknown',   # Default since not in payload
                'carmake ': 'Unknown',         # Default since not in payload
                'registered_time': scheduled_time
            })
        
        job_cart_df = pd.DataFrame(job_card_data)
        print(f"✅ Extracted {len(job_cart_df)} tasks from simplified payload")
        
        return job_cart_df

    async def load_data(self, json_payload):
        """MODIFIED: Load datasets with database integration"""
        print("📂 Loading datasets...")

        try:
            job_tasks_df = pd.read_csv('./data/Stellantis - Job Task Mapping (1).csv')
            print(f"✅ Loaded {len(job_tasks_df)} task definitions")

            # Extract job card data from simplified payload
            job_cart_df = self.extract_job_card_data_from_payload(json_payload)

            tech_attr_df = pd.read_csv('./data/Stellantis - Technician_Attributes_2 (3).csv')
            print(f"✅ Loaded {len(tech_attr_df)} technician records")

            score_df = pd.read_csv('./data/Stellantis - Skill Matrix (2).csv', index_col=0)
            print(f"✅ Loaded score matrix: {score_df.shape}")

            # Create availability matrix from database and payload
            availability_df = await self.create_availability_matrix_from_db_and_payload(json_payload)

            return job_tasks_df, job_cart_df, tech_attr_df, score_df, availability_df

        except FileNotFoundError as e:
            print(f"❌ Error loading file: {e}")
            raise

    def _parse_registered_time_to_minutes(self, registered_time_str):
        """Parse registered time string to minutes from start of day"""
        try:
            if pd.isna(registered_time_str) or registered_time_str == '':
                return self.start_hour * 60

            time_str = str(registered_time_str).strip()
            formats = ['%H:%M', '%H:%M:%S', '%I:%M %p', '%I:%M:%S %p']

            for fmt in formats:
                try:
                    time_obj = datetime.strptime(time_str, fmt).time()
                    minutes = time_obj.hour * 60 + time_obj.minute

                    if minutes < self.start_hour * 60:
                        minutes = self.start_hour * 60
                    elif minutes > self.end_hour * 60:
                        minutes = self.end_hour * 60

                    return minutes
                except ValueError:
                    continue

            return self.start_hour * 60

        except Exception as e:
            return self.start_hour * 60

    def preprocess_data(self, job_tasks_df, job_cart_df, tech_attr_df, score_df, availability_df):
        """MODIFIED: Preprocess data with database technician mapping"""
        print("🔧 Preprocessing data...")

        self.availability_df = availability_df.copy()

        # Get present technicians
        present_techs = tech_attr_df[
            tech_attr_df['Present/Absent Today'].str.lower().str.contains('present', na=False)
        ]

        score_columns = [str(col).strip() for col in score_df.columns]
        self.technicians = score_columns[:len(present_techs)]

        # Create technician name mapping using database user data
        print("👥 Creating technician name mapping from database users...")
        
        for user_key, user_data in self.users_data.items():
            if user_data['role'] == 'Technician':
                tech_id = f"T{user_data['id']:03d}"
                tech_name = user_data['name']
                if tech_id in self.technicians:
                    self.technician_names[tech_id] = tech_name
                    self.technician_ids[tech_name] = tech_id

        # Fill in missing mappings
        for tech_id in self.technicians:
            if tech_id not in self.technician_names:
                self.technician_names[tech_id] = tech_id
                self.technician_ids[tech_id] = tech_id

        print(f"👥 Present technicians: {len(self.technicians)}")

        # Extract registered times for each job card
        for _, row in job_cart_df.iterrows():
            job_card_id = row['Job Card Id']
            registered_time = row.get('registered_time', None)
            
            if job_card_id not in self.job_card_registered_times:
                registered_minutes = self._parse_registered_time_to_minutes(registered_time)
                self.job_card_registered_times[job_card_id] = registered_minutes

        # Process task instances
        job_cart_clean = job_cart_df.dropna(subset=['Task_Id'])
        self.tasks = []
        task_instances = []

        for _, row in job_cart_clean.iterrows():
            task_id = row['Task_Id']
            job_card_id = row['Job Card Id']
            unique_task_id = f"{job_card_id}_{task_id}"

            self.tasks.append(unique_task_id)
            task_instances.append({
                'unique_task_id': unique_task_id,
                'original_task_id': task_id,
                'job_card_id': job_card_id,
                'task_name': row.get('Task Name', task_id),
                'car_owner': row.get('Car owner name', ''),
                'vehicle_number': row.get('vehicle number', ''),
                'carmake': row.get('carmake ', '')
            })

        print(f"📋 Task instances to schedule: {len(self.tasks)}")

        # Build task information dictionary
        task_details = job_tasks_df.set_index('Task_Id').to_dict('index')

        for task_instance in task_instances:
            unique_task_id = task_instance['unique_task_id']
            original_task_id = task_instance['original_task_id']
            job_card_id = task_instance['job_card_id']

            if original_task_id in task_details:
                task_detail = task_details[original_task_id]
                duration = int(task_detail.get('Duration (mins)', 60))
                sequence = int(task_detail.get('Sequence', 1))
                complexity = int(task_detail.get('Complexity (1-5)', 3))
            else:
                duration = 60
                sequence = 1
                complexity = 3

            job_id = self._parse_job_id(original_task_id)
            unique_job_id = f"{job_card_id}_{job_id}"

            self.task_info[unique_task_id] = {
                'duration': duration,
                'sequence': sequence,
                'job_id': unique_job_id,
                'original_job_id': job_id,
                'job_card_id': job_card_id,
                'original_task_id': original_task_id,
                'complexity': complexity,
                'task_name': task_instance['task_name'],
                'car_owner': task_instance['car_owner'],
                'vehicle_number': task_instance['vehicle_number'],
                'carmake': task_instance['carmake'],
                'registered_time_minutes': self.job_card_registered_times.get(job_card_id, self.start_hour * 60)
            }

        # Build job sequences
        for unique_task_id, info in self.task_info.items():
            unique_job_id = info['job_id']
            if unique_job_id not in self.jobs:
                self.jobs[unique_job_id] = []
            self.jobs[unique_job_id].append(unique_task_id)

        # Sort tasks within each job by T number
        for job_id in self.jobs:
            self.jobs[job_id].sort(key=lambda t: self._parse_task_number(self.task_info[t]['original_task_id']))

        # Process score matrix
        self.score_matrix = score_df.apply(pd.to_numeric, errors='coerce')

        # Process availability matrix
        self.availability_matrix = pd.DataFrame()

        for i, tech_id in enumerate(self.technicians):
            if i < len(availability_df):
                avail_data = availability_df.iloc[i, 1:].to_dict()
                for time_slot, availability in avail_data.items():
                    self.availability_matrix.loc[tech_id, time_slot] = availability

        self.availability_matrix = self.availability_matrix.fillna(1)

        # Calculate pre-existing workload for each technician
        for tech_id in self.technicians:
            pre_existing_minutes = 0
            if tech_id in self.availability_matrix.index:
                for time_slot in self.availability_matrix.columns:
                    availability = self.availability_matrix.loc[tech_id, time_slot]
                    if availability == 0:
                        pre_existing_minutes += 60

            self.technician_pre_existing_work[tech_id] = pre_existing_minutes

        print("✅ Data preprocessing completed")

    def _parse_job_id(self, task_id):
        """Parse job ID from task ID (e.g., J1T1 -> J1)"""
        match = re.match(r'([A-Z]+\d+)', str(task_id))
        if match:
            return match.group(1)
        return task_id

    def _parse_task_number(self, task_id):
        """Parse task number from task ID (e.g., J1T1 -> 1, J1T2 -> 2)"""
        match = re.search(r'T(\d+)$', str(task_id))
        if match:
            return int(match.group(1))
        return 1

    def setup_time_slots(self):
        """Create time slots for scheduling"""
        start_minutes = self.start_hour * 60
        end_minutes = self.end_hour * 60

        self.time_slots = []
        current = start_minutes

        while current < end_minutes:
            self.time_slots.append(current)
            current += self.slot_duration

        print(f"⏰ Created {len(self.time_slots)} time slots")

    def create_variables(self):
        """Create decision variables for the optimization"""
        print("🔧 Creating decision variables...")

        variable_count = 0

        for unique_task_id in self.tasks:
            task_duration = self.task_info[unique_task_id]['duration']
            registered_time = self.task_info[unique_task_id]['registered_time_minutes']

            for tech in self.technicians:
                for start_time in self.time_slots:
                    if start_time < registered_time:
                        continue

                    if start_time + task_duration <= self.end_hour * 60:
                        if self._is_technician_available_for_duration(tech, start_time, task_duration):
                            var_name = f"assign_{unique_task_id}_{tech}_{start_time}"
                            self.assignments[(unique_task_id, tech, start_time)] = self.model.NewBoolVar(var_name)
                            variable_count += 1

        for unique_task_id in self.tasks:
            self.task_scheduled[unique_task_id] = self.model.NewBoolVar(f"scheduled_{unique_task_id}")

        for tech in self.technicians:
            self.technician_work_time[tech] = self.model.NewIntVar(0, (self.end_hour - self.start_hour) * 60, f"new_work_time_{tech}")

        print(f"✅ Created {variable_count} assignment variables")

        if variable_count == 0:
            raise ValueError("No valid assignments possible. Check your data.")

    def _is_technician_available_for_duration(self, tech, start_time, duration):
        """Check if technician is available for the entire task duration"""
        current_time = start_time
        end_time = start_time + duration

        while current_time < end_time:
            if not self._is_technician_available_at_time(tech, current_time):
                return False
            current_time += self.slot_duration

        return True

    def _is_technician_available_at_time(self, tech, time_minutes):
        """Check if technician is available at a specific time"""
        hour = time_minutes // 60
        time_key = f"{hour}:00"

        if tech in self.availability_matrix.index and time_key in self.availability_matrix.columns:
            availability = self.availability_matrix.loc[tech, time_key]
            return availability != 0

        return True

    def add_constraints(self):
        """Add optimization constraints - COMPLETE VERSION FROM PASTE-2.TXT"""
        print("⚙️ Adding constraints...")

        constraint_count = 0

        # Constraint 1: Link task scheduling variables with assignment variables
        for unique_task_id in self.tasks:
            task_assignments = [
                self.assignments[(unique_task_id, tech, start_time)]
                for tech in self.technicians
                for start_time in self.time_slots
                if (unique_task_id, tech, start_time) in self.assignments
            ]

            if task_assignments:
                # If task is scheduled, exactly one assignment must be chosen
                self.model.Add(sum(task_assignments) == self.task_scheduled[unique_task_id])
                constraint_count += 1

        print(f"✅ Added {constraint_count} task-assignment linking constraints")

        # Constraint 2: Non-overlapping tasks for each technician
        constraint_count = 0
        for tech in self.technicians:
            for time_slot in self.time_slots:
                overlapping_assignments = []

                for unique_task_id in self.tasks:
                    task_duration = self.task_info[unique_task_id]['duration']

                    for start_time in self.time_slots:
                        if (unique_task_id, tech, start_time) in self.assignments:
                            if start_time <= time_slot < start_time + task_duration:
                                overlapping_assignments.append(self.assignments[(unique_task_id, tech, start_time)])

                if len(overlapping_assignments) > 1:
                    self.model.Add(sum(overlapping_assignments) <= 1)
                    constraint_count += 1

        print(f"✅ Added {constraint_count} non-overlapping constraints for technicians")

        # Constraint 3: Non-overlapping tasks for same Job Card ID
        constraint_count = 0

        # Group tasks by Job Card ID
        job_card_tasks = {}
        for unique_task_id in self.tasks:
            job_card_id = self.task_info[unique_task_id]['job_card_id']
            if job_card_id not in job_card_tasks:
                job_card_tasks[job_card_id] = []
            job_card_tasks[job_card_id].append(unique_task_id)

        print(f"🚗 Adding non-overlapping constraints for same Job Card ID...")

        # For each Job Card ID, ensure no two tasks overlap in time
        for job_card_id, tasks_in_job_card in job_card_tasks.items():
            if len(tasks_in_job_card) > 1:
                print(f"  Job Card {job_card_id}: {len(tasks_in_job_card)} tasks")

                # For each pair of tasks in the same job card
                for i in range(len(tasks_in_job_card)):
                    for j in range(i + 1, len(tasks_in_job_card)):
                        task1 = tasks_in_job_card[i]
                        task2 = tasks_in_job_card[j]

                        # For each possible assignment of task1
                        for tech1 in self.technicians:
                            for start_time1 in self.time_slots:
                                if (task1, tech1, start_time1) in self.assignments:
                                    task1_end = start_time1 + self.task_info[task1]['duration']

                                    # For each possible assignment of task2
                                    for tech2 in self.technicians:
                                        for start_time2 in self.time_slots:
                                            if (task2, tech2, start_time2) in self.assignments:
                                                task2_end = start_time2 + self.task_info[task2]['duration']

                                                # Check if they overlap in time
                                                # Tasks overlap if: start1 < end2 AND start2 < end1
                                                if (start_time1 < task2_end and start_time2 < task1_end):
                                                    # Add constraint: both tasks cannot be assigned simultaneously
                                                    self.model.Add(
                                                        self.assignments[(task1, tech1, start_time1)] +
                                                        self.assignments[(task2, tech2, start_time2)] <= 1
                                                    )
                                                    constraint_count += 1

        print(f"✅ Added {constraint_count} non-overlapping constraints for same Job Card ID")

        # Constraint 4: Sequential execution within same Job Card ID and same J number
        constraint_count = 0

        # Group tasks by Job Card ID and J number
        job_sequences = {}
        for unique_task_id in self.tasks:
            info = self.task_info[unique_task_id]
            job_card_id = info['job_card_id']
            original_task_id = info['original_task_id']
            j_number = self._parse_job_id(original_task_id)
            sequence_key = f"{job_card_id}_{j_number}"

            if sequence_key not in job_sequences:
                job_sequences[sequence_key] = []
            job_sequences[sequence_key].append(unique_task_id)

        # Add sequential constraints for each sequence group
        for sequence_key, sequence_tasks in job_sequences.items():
            if len(sequence_tasks) > 1:
                sorted_tasks = sorted(sequence_tasks,
                    key=lambda t: self._parse_task_number(self.task_info[t]['original_task_id']))

                print(f"🔗 Adding sequential constraints for {sequence_key}:")
                task_names = [self.task_info[t]['original_task_id'] for t in sorted_tasks]
                print(f"  Sequence: {' → '.join(task_names)}")

                # Sequential constraints only apply if both tasks are scheduled
                for i in range(len(sorted_tasks) - 1):
                    current_task = sorted_tasks[i]
                    next_task = sorted_tasks[i + 1]

                    # If next task is scheduled, current task must also be scheduled
                    self.model.Add(self.task_scheduled[current_task] >= self.task_scheduled[next_task])

                    # Add precedence constraints for scheduled tasks
                    for tech1 in self.technicians:
                        for start_time1 in self.time_slots:
                            if (current_task, tech1, start_time1) in self.assignments:
                                current_end_time = start_time1 + self.task_info[current_task]['duration']

                                for tech2 in self.technicians:
                                    for start_time2 in self.time_slots:
                                        if (next_task, tech2, start_time2) in self.assignments:
                                            if start_time2 < current_end_time:
                                                self.model.Add(
                                                    self.assignments[(current_task, tech1, start_time1)] +
                                                    self.assignments[(next_task, tech2, start_time2)] <= 1
                                                )
                                                constraint_count += 1

        print(f"✅ Added {constraint_count} sequential job constraints")

        # Constraint 5 - Relative Gap Workload Balancing (CORRECTED to include pre-existing work)
        print("⚖️ Adding relative workload balancing constraints (including pre-existing work)...")

        # Calculate NEW work time for each technician (from optimizer assignments)
        for tech in self.technicians:
            work_time_terms = []

            for unique_task_id in self.tasks:
                task_duration = self.task_info[unique_task_id]['duration']

                for start_time in self.time_slots:
                    if (unique_task_id, tech, start_time) in self.assignments:
                        work_time_terms.append(
                            self.assignments[(unique_task_id, tech, start_time)] * task_duration
                        )

            if work_time_terms:
                self.model.Add(self.technician_work_time[tech] == sum(work_time_terms))
            else:
                self.model.Add(self.technician_work_time[tech] == 0)

        # Create variables for TOTAL workload (pre-existing + new)
        technician_total_workload = {}
        for tech in self.technicians:
            pre_existing = self.technician_pre_existing_work[tech]
            technician_total_workload[tech] = self.model.NewIntVar(
                pre_existing,
                pre_existing + (self.end_hour - self.start_hour) * 60,
                f"total_workload_{tech}"
            )
            # Total workload = pre-existing + new assignments
            self.model.Add(technician_total_workload[tech] == pre_existing + self.technician_work_time[tech])

        # Create minimum TOTAL workload variable
        min_total_workload = self.model.NewIntVar(0, (self.end_hour - self.start_hour) * 60 + max(self.technician_pre_existing_work.values()), "min_total_workload")

        # min_total_workload = minimum of all technician TOTAL work times
        for tech in self.technicians:
            self.model.Add(min_total_workload <= technician_total_workload[tech])

        # Relative gap constraint: no technician's TOTAL work exceeds min TOTAL + 120 minutes (2 hours)
        workload_constraints = 0
        for tech in self.technicians:
            self.model.Add(technician_total_workload[tech] <= min_total_workload + 120)
            workload_constraints += 1

        print(f"✅ Added {workload_constraints} relative workload balancing constraints")
        print("📊 Constraint: No technician's TOTAL work (pre-existing + new) exceeds min TOTAL + 2 hours")

        # Store for reporting
        self.technician_total_workload = technician_total_workload

    def set_objective(self):
        """Set the optimization objective - COMPLETE VERSION FROM PASTE-2.TXT"""
        print("🎯 Setting optimization objective...")

        objective_terms = []

        # Primary objective: Maximize number of scheduled tasks (high weight)
        for unique_task_id in self.tasks:
            objective_terms.append(self.task_scheduled[unique_task_id] * 100000)

        # Secondary objective: Maximize suitability scores for scheduled tasks
        for unique_task_id in self.tasks:
            original_task_id = self.task_info[unique_task_id]['original_task_id']

            for tech in self.technicians:
                score = self._get_suitability_score(original_task_id, tech)

                for start_time in self.time_slots:
                    if (unique_task_id, tech, start_time) in self.assignments:
                        objective_terms.append(
                            self.assignments[(unique_task_id, tech, start_time)] * int(score * 1000)
                        )

        # Tertiary objective: Encourage balanced workload distribution
        for tech in self.technicians:
            # Small bonus for NEW work assignments (encourages utilization)
            objective_terms.append(self.technician_work_time[tech] * 1)

        if objective_terms:
            self.model.Maximize(sum(objective_terms))
            print(f"✅ Objective set with {len(objective_terms)} terms")

    def _get_suitability_score(self, original_task_id, tech):
        """Get suitability score from the score matrix"""
        if original_task_id in self.score_matrix.index and tech in self.score_matrix.columns:
            score = self.score_matrix.loc[original_task_id, tech]
            if not pd.isna(score):
                return float(score)
        return 0.5

    def solve(self):
        """Solve the optimization problem"""
        print("🚀 Solving optimization problem...")

        self.solver.parameters.max_time_in_seconds = 300
        self.solver.parameters.num_search_workers = 4

        status = self.solver.Solve(self.model)

        if status == cp_model.OPTIMAL:
            print("🎉 Optimal solution found!")
            return True
        elif status == cp_model.FEASIBLE:
            print("✅ Feasible solution found!")
            return True
        else:
            print(f"❌ No solution found. Status: {self.solver.StatusName(status)}")
            return False

    def extract_solution(self):
        """Extract and format the solution as JSON with only required fields"""
        print("📊 Extracting solution...")

        schedule = []
        scheduled_task_ids = []

        for unique_task_id in self.tasks:
            if self.solver.BooleanValue(self.task_scheduled[unique_task_id]):
                scheduled_task_ids.append(unique_task_id)
                
                for tech in self.technicians:
                    for start_time in self.time_slots:
                        if ((unique_task_id, tech, start_time) in self.assignments and
                            self.solver.BooleanValue(self.assignments[(unique_task_id, tech, start_time)])):

                            task_info = self.task_info[unique_task_id]
                            duration = task_info['duration']
                            end_time = start_time + duration

                            # MODIFIED: Only include required fields
                            schedule.append({
                                'Job_Card_ID': task_info['job_card_id'],
                                'Task_ID': task_info['original_task_id'],
                                'Technician_ID': tech,
                                'Start_Time': f"{start_time//60:02d}:{start_time%60:02d}",
                                'End_Time': f"{end_time//60:02d}:{end_time%60:02d}",
                                'Suitability_Score': self._get_suitability_score(task_info['original_task_id'], tech),
                                'Registered_Time': f"{task_info['registered_time_minutes']//60:02d}:{task_info['registered_time_minutes']%60:02d}"
                            })
                            break

        schedule_sorted = sorted(schedule, key=lambda x: (x['Job_Card_ID'], x['Task_ID'], x['Start_Time']))
        return schedule_sorted, scheduled_task_ids


    def create_backlog(self, scheduled_task_ids):
        """Create backlog for unscheduled tasks as JSON with only required fields"""
        scheduled_task_set = set(scheduled_task_ids)
        unscheduled_tasks = [task for task in self.tasks if task not in scheduled_task_set]
        
        backlog_data = []
        for unique_task_id in unscheduled_tasks:
            info = self.task_info[unique_task_id]
            
            # MODIFIED: Only include required fields
            backlog_data.append({
                'Job_Card_ID': info['job_card_id'],
                'Task_ID': info['original_task_id'],
                'Registered_Time': f"{info['registered_time_minutes']//60:02d}:{info['registered_time_minutes']%60:02d}"
            })
        
        return backlog_data


    def _format_technician_name(self, name):
        """Format technician name"""
        if not name or name.isspace():
            return name

        if ' ' in name:
            return name

        formatted = ""
        for i, char in enumerate(name):
            if i > 0 and char.isupper() and name[i-1].islower():
                formatted += " " + char
            else:
                formatted += char

        return formatted

# FastAPI app
app = FastAPI(
    title="Task Scheduling Optimizer API with PostgreSQL",
    description="Automotive service task scheduling optimization with PostgreSQL integration and complete constraints",
    version="3.0.0"
)

db_pool = None

# --- Database Connection Pool ---
@app.on_event("startup")
async def startup():
    global db_pool
    try:
        db_pool = await asyncpg.create_pool(DATABASE_URL)
    except Exception as e:
        print(f"❌ Could not connect to the database: {e}")
        # In a real app, you might want to handle this more gracefully
        # For now, we'll let the app start but endpoints will fail.
        db_pool = None

@app.on_event("shutdown")
async def shutdown():
    if db_pool:
        await db_pool.close()


# --- The Core Optimizer Logic (Moved into its own function) ---
async def run_optimization(payload: dict):
    """
    Contains the actual heavy lifting of the optimization.
    This function will be called by our background task handler.
    """
    # This is your existing logic from the original schedule_jobs endpoint
    optimizer = TaskSchedulingOptimizer() # Assuming TaskSchedulingOptimizer is defined elsewhere
    
    data = await optimizer.load_data(payload)
    optimizer.preprocess_data(*data)
    optimizer.setup_time_slots()
    optimizer.create_variables()
    optimizer.add_constraints()
    optimizer.set_objective()

    if not optimizer.solve():
        raise Exception("Optimization failed to find a solution.")

    optimized_schedule_json, scheduled_task_ids = optimizer.extract_solution()

    if len(optimized_schedule_json) > 0:
        backlog = optimizer.create_backlog(scheduled_task_ids)
        response_data = {
            "status": "success",
            "optimized_schedule": optimized_schedule_json,
            "backlog": backlog
        }
    else:
        backlog = optimizer.create_backlog(scheduled_task_ids)
        response_data = {
            "status": "warning",
            "optimized_schedule": [],
            "summary": {
                "total_tasks": len(optimizer.tasks),
                "scheduled_tasks": 0,
                "backlog_tasks": len(backlog),
                "success_rate": "0%",
                "data_source": "PostgreSQL + Multiple Job Cards"
            },
            "backlog": backlog
        }
    return response_data


# --- API Endpoints ---

# ENDPOINT 1: Called by the Frontend to start the process
@app.post("/start-scheduling", response_model=TaskResponse, status_code=202)
async def start_scheduling(payload: JobPayload):
    """
    Instantly accepts the request, creates a DB record, enqueues a Cloud Task,
    and returns a task ID to the client.
    """
    if not db_pool:
        raise HTTPException(status_code=503, detail="Database connection is not available.")
    if not all([PROJECT_ID, QUEUE_ID, LOCATION_ID, CLOUD_RUN_URL]):
        raise HTTPException(status_code=500, detail="Server configuration for Cloud Tasks is incomplete.")

    task_id = uuid.uuid4()
    json_payload_dict = payload.model_dump()

    try:
        # Create a record in the database
        async with db_pool.acquire() as connection:
            await connection.execute(
                "INSERT INTO optimization_tasks (id, status) VALUES ($1, 'PENDING')",
                task_id
            )

        # Create a client for Google Cloud Tasks.
        client = tasks_v2.CloudTasksClient()
        parent = client.queue_path(PROJECT_ID, LOCATION_ID, QUEUE_ID)

        # Construct the task body.
        task = {
            "http_request": {
                "http_method": tasks_v2.HttpMethod.POST,
                "url": f"{CLOUD_RUN_URL}/process-task-handler", # The URL of our internal handler
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "task_id": str(task_id),
                    "payload": json_payload_dict
                }).encode(),
            }
        }
        
        # Use the client to create a task.
        client.create_task(parent=parent, task=task)

    except Exception as e:
        print(f"❌ Error during task creation: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to enqueue optimization task: {str(e)}")

    return {"taskId": task_id}


# ENDPOINT 2: Called by Google Cloud Tasks to run the job
@app.post("/process-task-handler")
async def process_task_handler(request: Request):
    """
    This endpoint is for internal use by Google Cloud Tasks. It runs the
    long optimization process and updates the DB with the result.
    """
    if not db_pool:
        return HTTPException(status_code=503, detail="Database connection is not available.")
        
    body = await request.json()
    task_id_str = body.get("task_id")
    payload = body.get("payload")
    
    if not task_id_str or not payload:
        raise HTTPException(status_code=400, detail="Invalid task payload.")

    task_id = uuid.UUID(task_id_str)
    
    try:
        # Update status to PROCESSING
        async with db_pool.acquire() as connection:
            await connection.execute(
                "UPDATE optimization_tasks SET status = 'PROCESSING', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
                task_id
            )
        
        # Run the actual optimization
        result_data = await run_optimization(payload)
        
        # Store the successful result
        async with db_pool.acquire() as connection:
            await connection.execute(
                "UPDATE optimization_tasks SET status = 'COMPLETED', result = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
                json.dumps(result_data),
                task_id
            )
        print(f"✅ Task {task_id} completed successfully.")
        return {"status": "success"}

    except Exception as e:
        print(f"❌ Task {task_id} failed: {e}")
        traceback.print_exc()
        error_details = {"error": str(e), "traceback": traceback.format_exc()}
        # Store the failure result
        async with db_pool.acquire() as connection:
            await connection.execute(
                "UPDATE optimization_tasks SET status = 'FAILED', result = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
                json.dumps(error_details),
                task_id
            )
        # We still return a 200 OK to Cloud Tasks to prevent it from retrying a failed task.
        # The failure is recorded in our database.
        return {"status": "failure recorded"}


# ENDPOINT 3: Called by the Frontend to poll for status
@app.get("/schedule-status/{task_id}", response_model=StatusResponse)
async def get_schedule_status(task_id: uuid.UUID):
    """
    Allows the frontend to poll for the status and result of a task.
    """
    if not db_pool:
        raise HTTPException(status_code=503, detail="Database connection is not available.")

    async with db_pool.acquire() as connection:
        row = await connection.fetchrow(
            "SELECT status, result FROM optimization_tasks WHERE id = $1",
            task_id
        )

    if not row:
        raise HTTPException(status_code=404, detail="Task not found.")

    return {"status": row["status"], "result": row["result"]}

# @app.get("/")
# async def root():
#     return {"message": "Task Scheduling Optimizer API with PostgreSQL and Complete Constraints", "status": "running"}

# @app.get("/health")
# async def health_check():
#     return {"status": "healthy", "timestamp": datetime.now().isoformat()}

# @app.post("/schedule-jobs/", status_code=200)
# async def schedule_jobs(payload: JobPayload):
#     """
#     Optimize task scheduling with PostgreSQL integration, complete constraints, and multiple job cards support
#     """
#     print("=" * 80)
#     print("🚀 Received request for /schedule-jobs/ with PostgreSQL integration and ALL constraints")
#     print("=" * 80)

#     optimizer = TaskSchedulingOptimizer()

#     try:
#         # Convert payload to dictionary
#         json_payload_dict = payload.model_dump()
        
#         # Load data with PostgreSQL integration
#         data = await optimizer.load_data(json_payload_dict)
        
#         # Preprocess data
#         optimizer.preprocess_data(*data)
#         optimizer.setup_time_slots()
#         optimizer.create_variables()
#         optimizer.add_constraints()
#         optimizer.set_objective()

#         if not optimizer.solve():
#             raise HTTPException(status_code=500, detail="Optimization failed to find a solution.")

#         # Extract solution
#         optimized_schedule_json, scheduled_task_ids = optimizer.extract_solution()

#         if len(optimized_schedule_json) > 0:
#             backlog = optimizer.create_backlog(scheduled_task_ids)
            
#             response_data = {
#                 "status": "success",
#                 "optimized_schedule": optimized_schedule_json,
                
#                 "backlog": backlog
#             }
#         else:
#             backlog = optimizer.create_backlog(scheduled_task_ids)
#             response_data = {
#                 "status": "warning",
#                 "optimized_schedule": [],
#                 "summary": {
#                     "total_tasks": len(optimizer.tasks),
#                     "scheduled_tasks": 0,
#                     "backlog_tasks": len(backlog),
#                     "success_rate": "0%",
#                     "data_source": "PostgreSQL + Multiple Job Cards"
#                 },
#                 "backlog": backlog
#             }
        
#         return response_data

#     except Exception as e:
#         print(f"❌ Error: {e}")
#         import traceback
#         traceback.print_exc()
#         raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")

if __name__ == "__main__":
    print("🚀 Starting FastAPI server with PostgreSQL integration and ALL constraints...")
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
