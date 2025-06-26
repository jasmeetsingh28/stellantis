import pandas as pd
import numpy as np
from ortools.sat.python import cp_model
import os
import re
from datetime import datetime, timedelta, date, time
import json
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Optional, Any, Dict
from pydantic import BaseModel
import uvicorn


# ==============================================================================
# 2. HELPER FUNCTION FOR JSON SERIALIZATION
# ==============================================================================

def convert_numpy_types(obj):
    """
    Recursively iterates through a dictionary or list to convert NumPy numeric
    types to standard Python types for JSON serialization.
    """
    if isinstance(obj, dict):
        return {k: convert_numpy_types(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [convert_numpy_types(i) for i in obj]
    elif isinstance(obj, (np.int64, np.int32, np.int16)):
        return int(obj)
    elif isinstance(obj, (np.float64, np.float32)):
        return float(obj)
    return obj

class Technician(BaseModel):
    """
    Represents the technician assigned to a specific task.
    """
    id: int
    name: str
    username: str

class Task(BaseModel):
    """
    Represents a single task within a job card.
    """
    id: int
    taskId: str
    name: str
    description: str
    isCompleted: bool
    startTime: datetime
    endTime: datetime
    duration: int
    technician: Technician

class JobCard(BaseModel):
    """
    Represents a single job card containing customer and car details,
    along with a list of tasks.
    """
    id: int
    customerName: str
    customerPhone: str
    carDetails: str
    carNumber: str
    status: str
    createdAt: datetime
    tasks: List[Task]

class User(BaseModel):
    """
    Represents a user (e.g., a technician) in the system.
    """
    id: int
    name: str
    username: str
    role: str
    skillLevel: int
    availability: str
    expertise: List[str]
    # Assuming 'assignedTasks' will be a list of task IDs.
    # If the structure is different, you can change the type hint accordingly.
    assignedTasks: List[Task]

class JobPayload(BaseModel):
    """
    The main model for the entire JSON payload.
    """
    scheduledTime: time
    jobCards: List[JobCard]
    users: Dict[str, User]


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
        self.task_scheduled = {} # Track if task is scheduled
        self.technician_work_time = {} # Track total work time per technician
        self.technician_pre_existing_work = {} # Track pre-existing work per technician

    def create_availability_matrix_from_json(self, json_payload):
        """
        Create availability matrix from JSON payload with T001-T020 format
        
        Args:
            json_payload: Dictionary containing jobCards and users data
        
        Returns:
            pd.DataFrame: Availability matrix with technician IDs as rows and time slots as columns
                         0 = not available (assigned work), 1 = available
        """
        
        # Extract technician IDs from users data with T001 format
        technician_ids = []
        for user_key, user_data in json_payload['users'].items():
            if user_data['role'] == 'Technician':
                # Format as T001, T002, etc. (3-digit zero-padded)
                tech_id = f"T{user_data['id']:03d}"
                technician_ids.append(tech_id)
        
        # Sort technician IDs for consistent ordering
        technician_ids.sort(key=lambda x: int(x[1:]))
        
        # Create time slot columns (hourly format)
        time_columns = []
        for hour in range(self.start_hour, self.end_hour + 1):  # Include end_hour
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
        
        # Process assigned tasks to mark unavailable slots
        assigned_count = 0
        
        for job_card in json_payload['jobCards']:
            for task in job_card['tasks']:
                # Check if task has assigned technician and time
                if (task.get('technician') is not None and 
                    task.get('startTime') is not None and 
                    task.get('endTime') is not None):
                    
                    # Format technician ID as T001, T002, etc.
                    technician_id = f"T{task['technician']['id']:03d}"
                    start_time_str = task['startTime']
                    end_time_str = task['endTime']
                    
                    try:
                        # Parse ISO datetime strings
                        start_time = datetime.fromisoformat(start_time_str.replace('Z', '+00:00'))
                        end_time = datetime.fromisoformat(end_time_str.replace('Z', '+00:00'))
                        
                        # Extract hour from start and end times
                        start_hour_slot = start_time.hour
                        end_hour_slot = end_time.hour
                        
                        # If task duration is less than 1 hour, still mark the hour as busy
                        if end_hour_slot == start_hour_slot:
                            end_hour_slot = start_hour_slot + 1
                        
                        # Mark all hours between start and end as unavailable (0)
                        current_hour = start_hour_slot
                        while current_hour < end_hour_slot:
                            time_slot = f"{current_hour}:00"
                            
                            # Check if technician and time slot exist in matrix
                            tech_row = availability_df[availability_df['Technician ID'] == technician_id]
                            if not tech_row.empty and time_slot in availability_df.columns:
                                row_idx = tech_row.index[0]
                                availability_df.loc[row_idx, time_slot] = 0
                                assigned_count += 1
                                print(f"🔒 Marked {technician_id} unavailable at {time_slot} (Task: {task['taskId']})")
                            
                            current_hour += 1
                            
                            # Break if we go beyond working hours
                            if current_hour > self.end_hour:
                                break
                                
                    except Exception as e:
                        print(f"⚠️ Error processing task {task.get('id', 'unknown')}: {e}")
                        continue
        
        print(f"✅ Processed {assigned_count} time slot assignments")
        print(f"📋 Final availability matrix shape: {availability_df.shape}")
        
        return availability_df

    def load_data(self, json_payload):
        """Load all required datasets including JSON-based availability"""
        print("📂 Loading datasets...")

        print("Payload Data:")
        print("============+=============+============+=============+============+=============+")
        print(json_payload)

        print("============+=============+============+=============+============+=============+")

        try:
            job_tasks_df = pd.read_csv('./data/Stellantis - Job Task Mapping (1).csv')
            print(f"✅ Loaded {len(job_tasks_df)} task definitions")

            records = []

            for job_card in json_payload.get('jobCards', []):
                job_card_id = job_card.get('id')
                created_at = job_card.get('createdAt')
                for task in job_card.get('tasks', []):
                    task_id = task.get('taskId')
                    uid = task.get('id')
                    records.append({
                        'Job Card Id': job_card_id,
                        'uid': uid,
                        'Task_Id': task_id,
                        'registered_time': created_at,
                    })

            job_cart_df = pd.DataFrame(records)

            # job_cart_df = pd.read_csv('./data/Stellantis - Job Card (4).csv')
            print(f"✅ Loaded {len(job_cart_df)} tasks to schedule")

            tech_attr_df = pd.read_csv('./data/Stellantis - Technician_Attributes_2 (3).csv')
            print(f"✅ Loaded {len(tech_attr_df)} technician records")

            score_df = pd.read_csv('./data/Stellantis - Skill Matrix (2).csv', index_col=0)
            print(f"✅ Loaded score matrix: {score_df.shape}")

            # Create availability matrix from JSON payload
            print("🔄 Creating availability matrix from JSON payload...")
            availability_df = self.create_availability_matrix_from_json(json_payload)
            print(f"✅ Created availability matrix from JSON: {availability_df.shape}")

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
            
            print(f"⚠️ Could not parse registered time: {registered_time_str}, using default")
            return self.start_hour * 60
        
        except Exception as e:
            print(f"⚠️ Error parsing registered time {registered_time_str}: {e}")
            return self.start_hour * 60

    def preprocess_data(self, job_tasks_df, job_cart_df, tech_attr_df, score_df, availability_df):
        """Clean and preprocess all data"""
        print("🔧 Preprocessing data...")

        self.availability_df = availability_df.copy()

        # Get present technicians
        present_techs = tech_attr_df[
            tech_attr_df['Present/Absent Today'].str.lower().str.contains('present', na=False)
        ]

        score_columns = [str(col).strip() for col in score_df.columns]
        self.technicians = score_columns[:len(present_techs)]

        # Create technician name mapping
        for i, tech_id in enumerate(self.technicians):
            if i < len(present_techs):
                tech_name = str(present_techs.iloc[i]['Mechanic Name']).strip()
                self.technician_names[tech_id] = tech_name
                self.technician_ids[tech_name] = tech_id
            else:
                self.technician_names[tech_id] = tech_id

        print(f"👥 Present technicians: {len(self.technicians)} - {self.technicians[:5]}...")

        # Extract registered times for each job card
        print("⏰ Processing registered times...")
        for _, row in job_cart_df.iterrows():
            job_card_id = row['Job Card Id']
            registered_time = row.get('registered_time', None)
            
            if job_card_id not in self.job_card_registered_times:
                registered_minutes = self._parse_registered_time_to_minutes(registered_time)
                self.job_card_registered_times[job_card_id] = registered_minutes
                print(f"📋 Job Card {job_card_id}: Registered at {registered_minutes//60:02d}:{registered_minutes%60:02d}")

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

        print(f"📋 ALL Task instances to schedule: {len(self.tasks)}")
        print(f"Sample task instances: {self.tasks[:5]}")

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

        print(f"🏢 Unique jobs identified: {len(self.jobs)}")
        for job_id, tasks in list(self.jobs.items())[:5]:
            task_list = [self.task_info[t]['original_task_id'] for t in tasks]
            print(f"  {job_id}: {task_list}")

        # Process score matrix
        print("📊 Processing score matrix...")
        self.score_matrix = score_df.apply(pd.to_numeric, errors='coerce')
        print(f"📊 Score matrix shape: {self.score_matrix.shape}")

        # Process availability matrix
        print("📅 Processing availability matrix...")
        self.availability_matrix = pd.DataFrame()

        for i, tech_id in enumerate(self.technicians):
            if i < len(availability_df):
                avail_data = availability_df.iloc[i, 1:].to_dict()
                for time_slot, availability in avail_data.items():
                    self.availability_matrix.loc[tech_id, time_slot] = availability

        self.availability_matrix = self.availability_matrix.fillna(1)
        print(f"📅 Availability matrix shape: {self.availability_matrix.shape}")

        # NEW: Calculate pre-existing workload for each technician
        print("⚖️ Calculating pre-existing workload...")
        for tech_id in self.technicians:
            pre_existing_minutes = 0
            if tech_id in self.availability_matrix.index:
                for time_slot in self.availability_matrix.columns:
                    availability = self.availability_matrix.loc[tech_id, time_slot]
                    if availability == 0:  # 0 means already allocated/not available
                        pre_existing_minutes += 60  # Each slot is 1 hour
            
            self.technician_pre_existing_work[tech_id] = pre_existing_minutes
            print(f"  {tech_id}: {pre_existing_minutes} minutes ({pre_existing_minutes/60:.1f} hours) pre-existing work")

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

        print(f"⏰ Created {len(self.time_slots)} time slots from {self.start_hour}:00 to {self.end_hour}:00")

    def create_variables(self):
        """Create decision variables for the optimization"""
        print("🔧 Creating decision variables...")

        variable_count = 0

        # Create assignment variables for all possible combinations
        for unique_task_id in self.tasks:
            task_duration = self.task_info[unique_task_id]['duration']
            registered_time = self.task_info[unique_task_id]['registered_time_minutes']

            for tech in self.technicians:
                for start_time in self.time_slots:
                    # Check registered time constraint
                    if start_time < registered_time:
                        continue
                    
                    # Check if task can fit within working hours
                    if start_time + task_duration <= self.end_hour * 60:
                        # Check if technician is available for the entire duration
                        if self._is_technician_available_for_duration(tech, start_time, task_duration):
                            var_name = f"assign_{unique_task_id}_{tech}_{start_time}"
                            self.assignments[(unique_task_id, tech, start_time)] = self.model.NewBoolVar(var_name)
                            variable_count += 1

        # Create binary variables to track if each task is scheduled
        for unique_task_id in self.tasks:
            self.task_scheduled[unique_task_id] = self.model.NewBoolVar(f"scheduled_{unique_task_id}")

        # NEW: Create variables to track NEW work time per technician (not including pre-existing)
        for tech in self.technicians:
            self.technician_work_time[tech] = self.model.NewIntVar(0, (self.end_hour - self.start_hour) * 60, f"new_work_time_{tech}")

        print(f"✅ Created {variable_count} assignment variables")
        print(f"✅ Created {len(self.tasks)} task scheduling variables")
        print(f"✅ Created {len(self.technicians)} work time tracking variables")

        if variable_count == 0:
            print("❌ No valid assignments possible!")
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
            return availability != 0  # Available when value is NOT 0

        return True

    def add_constraints(self):
        """Add optimization constraints"""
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

        # NEW: Constraint 5 - Relative Gap Workload Balancing (CORRECTED to include pre-existing work)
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
        """Set the optimization objective"""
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
        """Get suitability score from the score matrix using original task ID"""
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
        self.solver.parameters.log_search_progress = True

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
        """Extract and format the solution"""
        print("📊 Extracting solution...")

        schedule = []
        scheduled_task_ids = []

        for unique_task_id in self.tasks:
            # Check if task is scheduled
            if self.solver.BooleanValue(self.task_scheduled[unique_task_id]):
                scheduled_task_ids.append(unique_task_id)
                
                # Find the assignment for this scheduled task
                for tech in self.technicians:
                    for start_time in self.time_slots:
                        if ((unique_task_id, tech, start_time) in self.assignments and
                            self.solver.BooleanValue(self.assignments[(unique_task_id, tech, start_time)])):

                            task_info = self.task_info[unique_task_id]
                            duration = task_info['duration']
                            end_time = start_time + duration

                            tech_name = self.technician_names.get(tech, tech)
                            formatted_tech_name = self._format_technician_name(tech_name)

                            schedule.append({
                                'Job_Card_ID': task_info['job_card_id'],
                                'Job_ID': task_info['original_job_id'],
                                'Task_ID': task_info['original_task_id'],
                                'Task_Name': task_info['task_name'],
                                'Car_Owner': task_info['car_owner'],
                                'Vehicle_Number': task_info['vehicle_number'],
                                'Car_Make': task_info['carmake'],
                                'Technician_ID': tech,
                                'Technician_Name': formatted_tech_name,
                                'Start_Time': f"{start_time//60:02d}:{start_time%60:02d}",
                                'End_Time': f"{end_time//60:02d}:{end_time%60:02d}",
                                'Duration_mins': duration,
                                'Start_Time_mins': start_time,
                                'Sequence': task_info['sequence'],
                                'Suitability_Score': self._get_suitability_score(task_info['original_task_id'], tech),
                                'Registered_Time': f"{task_info['registered_time_minutes']//60:02d}:{task_info['registered_time_minutes']%60:02d}"
                            })
                            break

        return pd.DataFrame(schedule).sort_values(['Job_Card_ID', 'Job_ID', 'Sequence', 'Start_Time_mins']), scheduled_task_ids

    def create_backlog_csv(self, scheduled_task_ids):
        """Create backlog CSV for unscheduled tasks"""
        print("📝 Creating backlog for unscheduled tasks...")
        
        scheduled_task_set = set(scheduled_task_ids)
        unscheduled_tasks = [task for task in self.tasks if task not in scheduled_task_set]
        
        backlog_data = []
        for unique_task_id in unscheduled_tasks:
            info = self.task_info[unique_task_id]
            
            reason = "Resource constraints, registered time conflict, workload balancing (2-hour total gap limit), or Job Card overlap prevention"
            
            backlog_data.append({
                'Job_Card_ID': info['job_card_id'],
                'Job_ID': info['original_job_id'],
                'Task_ID': info['original_task_id'],
                'Task_Name': info['task_name'],
                'Car_Owner': info['car_owner'],
                'Vehicle_Number': info['vehicle_number'],
                'Car_Make': info['carmake'],
                'Duration_mins': info['duration'],
                'Sequence': info['sequence'],
                'Registered_Time': f"{info['registered_time_minutes']//60:02d}:{info['registered_time_minutes']%60:02d}",
                'Reason_Unscheduled': reason
            })
        
        backlog_df = pd.DataFrame(backlog_data).sort_values(['Job_Card_ID', 'Job_ID', 'Sequence'])
        
        # Save backlog to CSV
        backlog_df.to_csv('backlog.csv', index=False)
        print(f"✅ Saved {len(backlog_df)} unscheduled tasks to 'backlog.csv'")
        
        return backlog_df

    def _format_technician_name(self, name):
        """Format technician name to add space between name and surname"""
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

    def create_task_hour_matrix(self, schedule_df):
        """Create the requested task vs hour matrix with technician assignments"""
        print("📋 Creating task vs hour assignment matrix...")

        hours = []
        for h in range(self.start_hour, self.end_hour):
            hours.extend([f"{h:02d}:00", f"{h:02d}:30"])

        matrix = pd.DataFrame(index=self.tasks, columns=hours, dtype=str)
        matrix = matrix.fillna('')

        for _, row in schedule_df.iterrows():
            unique_task_id = f"{row['Job_Card_ID']}_{row['Task_ID']}"
            technician = row['Technician_Name']
            start_time = row['Start_Time_mins']
            duration = row['Duration_mins']

            end_time = start_time + duration

            for slot_time in self.time_slots:
                if start_time <= slot_time < end_time:
                    slot_hour = slot_time // 60
                    slot_min = slot_time % 60
                    time_str = f"{slot_hour:02d}:{slot_min:02d}"

                    if time_str in matrix.columns and unique_task_id in matrix.index:
                        matrix.loc[unique_task_id, time_str] = technician

        return matrix

    def update_availability_after_scheduling(self, schedule_df):
        """Update availability matrix to lock assigned technicians and return updated CSV"""
        print("🔒 Updating technician availability after scheduling...")

        updated_availability_df = self.availability_df.copy()

        for _, row in schedule_df.iterrows():
            tech_id = row['Technician_ID']
            start_time = row['Start_Time_mins']
            duration = row['Duration_mins']
            end_time = start_time + duration

            tech_row = updated_availability_df[updated_availability_df['Technician ID'] == tech_id]
            if not tech_row.empty:
                tech_row_idx = tech_row.index[0]
                
                current_time = start_time
                while current_time < end_time:
                    hour = current_time // 60
                    time_key = f"{hour}:00"

                    if time_key in updated_availability_df.columns:
                        updated_availability_df.loc[tech_row_idx, time_key] = 0
                        print(f"🔒 Locked {tech_id} at {time_key}")

                    current_time += self.slot_duration

        updated_availability_df.to_csv('./Updated_Tech_Availability.csv', index=False)
        print("✅ Updated availability matrix saved to 'Updated_Tech_Availability.csv'")

        return updated_availability_df

    def save_results(self, schedule_df, matrix_df, scheduled_task_ids):
        """Save results to CSV files"""
        print("💾 Saving results...")

        # Save detailed schedule
        schedule_df.to_csv('optimized_schedule.csv', index=False)
        print("✅ Saved detailed schedule to 'optimized_schedule.csv'")

        # Save task-hour matrix
        matrix_df.to_csv('task_hour_assignment_matrix.csv')
        print("✅ Saved task-hour matrix to 'task_hour_assignment_matrix.csv'")

        # Update availability matrix
        updated_availability_df = self.update_availability_after_scheduling(schedule_df)

        # Create and save backlog
        backlog_df = self.create_backlog_csv(scheduled_task_ids)

        # Print CORRECTED workload distribution summary
        print(f"\n⚖️ Workload Distribution Summary (Pre-existing + New):")
        if len(schedule_df) > 0:
            # Calculate new work per technician
            new_workload_summary = schedule_df.groupby('Technician_Name')['Duration_mins'].sum()
            
            # Get all technicians (including those with no new assignments)
            all_techs = set(self.technician_names.values())
            
            total_workloads = []
            for tech_name in all_techs:
                # Find tech_id for this name
                tech_id = None
                for tid, tname in self.technician_names.items():
                    if tname == tech_name:
                        tech_id = tid
                        break
                
                if tech_id:
                    pre_existing = self.technician_pre_existing_work.get(tech_id, 0)
                    new_work = new_workload_summary.get(tech_name, 0)
                    total_work = pre_existing + new_work
                    total_workloads.append(total_work)
                    
                    print(f"  {tech_name}:")
                    print(f"    Pre-existing: {pre_existing} minutes ({pre_existing/60:.1f} hours)")
                    print(f"    New assigned: {new_work} minutes ({new_work/60:.1f} hours)")
                    print(f"    Total: {total_work} minutes ({total_work/60:.1f} hours)")
            
            if total_workloads:
                min_total = min(total_workloads)
                max_total = max(total_workloads)
                gap = max_total - min_total
                
                print(f"\n  📊 Total Workload Statistics:")
                print(f"    Minimum total work: {min_total} minutes ({min_total/60:.1f} hours)")
                print(f"    Maximum total work: {max_total} minutes ({max_total/60:.1f} hours)")
                print(f"    Workload gap: {gap} minutes ({gap/60:.1f} hours)")
                print(f"    Gap constraint satisfied: {'✅ YES' if gap <= 120 else '❌ NO'}")

        # Print summary
        print(f"\n📈 Optimization Summary:")
        print(f"Total task instances to schedule: {len(self.tasks)}")
        print(f"Task instances successfully scheduled: {len(schedule_df)}")
        print(f"Task instances moved to backlog: {len(backlog_df)}")
        print(f"Success rate: {len(schedule_df)/len(self.tasks)*100:.1f}%")
        print(f"Total job cards involved: {schedule_df['Job_Card_ID'].nunique() if len(schedule_df) > 0 else 0}")
        print(f"Total technicians used: {schedule_df['Technician_Name'].nunique() if len(schedule_df) > 0 else 0}")
        if len(schedule_df) > 0:
            print(f"Average suitability score: {schedule_df['Suitability_Score'].mean():.2f}")

        return updated_availability_df, backlog_df
    

app = FastAPI(
    title="Task Scheduling Optimizer API",
    description="An API to schedule tasks for technicians based on availability and workload balancing.",
    version="1.0.0",
)

origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- 4. FastAPI Application Setup ---
@app.post("/schedule-jobs/", status_code=200)
async def schedule_jobs(payload: JobPayload):
    """
    Accepts a JSON payload to run the task scheduling optimizer.

    - **Receives**: A structured JSON payload with job cards, tasks, and users.
    - **Processes**: Runs the optimization logic to assign tasks to technicians.
    - **Returns**: A JSON object containing the detailed schedule, a task-hour matrix,
      the backlog of unscheduled tasks, and the updated technician availability.
    """
    print("=" * 80)
    print("🚀 Received request for /schedule-jobs/")
    print("=" * 80)

    optimizer = TaskSchedulingOptimizer()

    try:
        # The `payload` object is an instance of JobPayload.
        # Convert it to a dictionary if your optimizer expects that format.
        json_payload_dict = payload.model_dump()

        # --- Optimization Logic (from your main function) ---
        data = optimizer.load_data(json_payload_dict)
        
        optimizer.preprocess_data(*data)
        optimizer.setup_time_slots()
        optimizer.create_variables()
        optimizer.add_constraints()
        optimizer.set_objective()

        # Solve
        if optimizer.solve():
            # Extract and save results
            schedule_df, scheduled_task_ids = optimizer.extract_solution()

            if len(schedule_df) > 0:
                matrix_df = optimizer.create_task_hour_matrix(schedule_df)

                # Display results
                print("\n📋 DETAILED SCHEDULE:")
                print(schedule_df[['Job_Card_ID', 'Job_ID', 'Task_ID', 'Task_Name', 'Car_Owner', 'Vehicle_Number', 'Technician_ID', 'Technician_Name', 'Start_Time', 'End_Time', 'Registered_Time', 'Suitability_Score']])

                print("\n🕐 TASK vs HOUR ASSIGNMENT MATRIX:")
                print("(Task instances as rows, Hours as columns, Technician assignments in cells)")
                print(matrix_df)

                # Save results and get updated availability + backlog
                # updated_availability_df, backlog_df = optimizer.save_results(schedule_df, matrix_df, scheduled_task_ids)

                # print("\n📋 BACKLOG TASKS:")
                # print(backlog_df[['Job_Card_ID', 'Job_ID', 'Task_ID', 'Task_Name', 'Car_Owner', 'Vehicle_Number', 'Registered_Time', 'Reason_Unscheduled']])

                print("\n🎉 Optimization completed successfully!")
                print("🔒 Technician availability has been updated to lock assigned time slots")
                print("📄 Updated availability matrix and backlog returned as CSV files")

                return JSONResponse(content = convert_numpy_types(schedule_df.to_dict("records")))
            else:
                print("⚠️ No tasks could be scheduled, but optimization succeeded!")
                # Still create backlog for all tasks
                backlog_df = optimizer.create_backlog_csv([])
                print("\n📋 ALL TASKS MOVED TO BACKLOG:")
                print(backlog_df[['Job_Card_ID', 'Job_ID', 'Task_ID', 'Task_Name', 'Car_Owner', 'Vehicle_Number', 'Registered_Time', 'Reason_Unscheduled']])
                return None

        else:
            print("❌ Optimization failed completely.")
            return None

        # if not optimizer.solve():
        #     # Handle the case where the optimization solver itself fails
        #     raise HTTPException(status_code=500, detail="Optimization failed to find a solution.")

        # schedule_df, scheduled_task_ids = optimizer.extract_solution()
        # response_data = {}

        # if not schedule_df.empty:
        #     matrix_df = optimizer.create_task_hour_matrix(schedule_df)
        #     updated_availability_df, backlog_df = optimizer.save_results(schedule_df, matrix_df, scheduled_task_ids)

        #     response_data = {
        #         "status": "success",
        #         "message": "Optimization completed successfully.",
        #         "detailed_schedule": schedule_df.to_dict('records'),
        #         "task_hour_matrix": matrix_df.to_dict('index'),
        #         "updated_availability": updated_availability_df.to_dict('records'),
        #         "backlog_tasks": backlog_df.to_dict('records')
        #     }
        # else:
        #     # Handle the case where optimization succeeded but no tasks could be scheduled
        #     backlog_df = optimizer.create_backlog_csv(scheduled_task_ids)
        #     response_data = {
        #         "status": "warning",
        #         "message": "Optimization succeeded, but no tasks could be scheduled. All tasks are in the backlog.",
        #         "detailed_schedule": [],
        #         "task_hour_matrix": {},
        #         "updated_availability": optimizer.availability_df.to_dict('records'), # Return original availability
        #         "backlog_tasks": backlog_df.to_dict('records')
        #     }
        
        # return response_data

    except Exception as e:
        # Catch any other exceptions and return a generic server error.
        print(f"❌ An error occurred during optimization: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500, 
            detail=f"An internal server error occurred: {str(e)}"
        )

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)