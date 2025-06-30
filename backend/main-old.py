import pandas as pd
import numpy as np
from ortools.sat.python import cp_model
import os
import re
from datetime import datetime, timedelta
import json
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from typing import List, Optional, Any, Dict, Union
from pydantic import BaseModel
import uvicorn

# Pydantic Models for FastAPI

# < Task 1>
# Change the Pydantic Model schema to match the following

# {
#     "scheduledTime": "23:50",
#     "jobCards": [{
#         "id": "Job card Id",
#         "status": "Created",
#         "createdAt": "2025-06-18T22:02:37.485Z",
#         "tasks": {
#             "id": "UID",
#             "taskId": "J1T1",
#         }
#     }]
# }

class Technician(BaseModel):
    id: int
    name: str
    username: str

class Task(BaseModel):
    id: int
    taskId: str
    name: str = ""
    description: str = ""
    isCompleted: bool
    startTime: Optional[str] = None
    endTime: Optional[str] = None
    duration: Optional[int] = None
    technician: Optional[Technician] = None

class JobCard(BaseModel):
    id: int
    customerName: str
    customerPhone: str
    carDetails: str
    carNumber: str
    status: str
    createdAt: str
    tasks: List[Task]

class User(BaseModel):
    id: int
    name: str
    username: str
    role: str
    skillLevel: int
    availability: str
    expertise: List[str] = []
    assignedTasks: List[Any] = []

class JobPayload(BaseModel):
    scheduledTime: str
    jobCards: List[JobCard]
    users: Dict[str, User]

# Your TaskSchedulingOptimizer class (MODIFIED for FastAPI and JSON output)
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

    def create_availability_matrix_from_json(self, json_payload):
        """Create availability matrix from JSON payload with T001-T020 format"""
        
        # Extract technician IDs from users data with T001 format
        technician_ids = []
        for user_key, user_data in json_payload['users'].items():
            if user_data['role'] == 'Technician':
                tech_id = f"T{user_data['id']:03d}"
                technician_ids.append(tech_id)

        # Sort technician IDs for consistent ordering
        technician_ids.sort(key=lambda x: int(x[1:]))

        # Create time slot columns (hourly format)
        time_columns = []
        for hour in range(self.start_hour, self.end_hour + 1):
            time_columns.append(f"{hour}:00")

        # <Task 2 - Create availability matrix directly using postgresdb tables>
        # Code added to test.ipynb - delete this file afterwords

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

        # < Task 3 - Get details of already assigned tasks from postgresdb table "tasks">

        for job_card in json_payload['jobCards']:
            for task in job_card['tasks']:
                # FIXED: Skip tasks with null technician or technician id = 0
                if (task.get('technician') is None or 
                    task.get('startTime') is None or 
                    task.get('endTime') is None or
                    task['technician'] is None or
                    task['technician']['id'] == 0):
                    continue

                try:
                    technician_id = f"T{task['technician']['id']:03d}"
                    start_time_str = task['startTime']
                    end_time_str = task['endTime']

                    start_time = datetime.fromisoformat(start_time_str.replace('Z', '+00:00'))
                    end_time = datetime.fromisoformat(end_time_str.replace('Z', '+00:00'))

                    start_hour_slot = start_time.hour
                    end_hour_slot = end_time.hour

                    if end_hour_slot == start_hour_slot:
                        end_hour_slot = start_hour_slot + 1

                    current_hour = start_hour_slot
                    while current_hour < end_hour_slot:
                        time_slot = f"{current_hour}:00"

                        tech_row = availability_df[availability_df['Technician ID'] == technician_id]
                        if not tech_row.empty and time_slot in availability_df.columns:
                            row_idx = tech_row.index[0]
                            availability_df.loc[row_idx, time_slot] = 0
                            assigned_count += 1
                            print(f"🔒 Marked {technician_id} unavailable at {time_slot}")

                        current_hour += 1
                        if current_hour > self.end_hour:
                            break

                except Exception as e:
                    print(f"⚠️ Error processing task {task.get('id', 'unknown')}: {e}")
                    continue

        print(f"✅ Processed {assigned_count} time slot assignments")
        return availability_df

    def extract_job_card_data_from_json(self, json_payload):
        """FIXED: Extract job card data from JSON payload instead of CSV"""
        print("📋 Extracting job card data from JSON payload...")
        
        job_card_data = []
        
        for job_card in json_payload['jobCards']:
            for task in job_card['tasks']:
                scheduled_time = json_payload.get('scheduledTime', '09:00')
                
                job_card_data.append({
                    'Job Card Id': job_card['id'],
                    'Task_Id': task['taskId'],
                    'Task Name': task['taskId'],
                    'Car owner name': job_card['customerName'],
                    'vehicle number': job_card['carNumber'],
                    'carmake ': job_card['carDetails'],
                    'registered_time': scheduled_time
                })
        
        job_cart_df = pd.DataFrame(job_card_data)
        print(f"✅ Extracted {len(job_cart_df)} tasks from JSON job cards")
        
        return job_cart_df

    def load_data(self, json_payload):
        """FIXED: Load datasets with JSON job card extraction"""
        print("📂 Loading datasets...")

        try:
            job_tasks_df = pd.read_csv('./data/Stellantis - Job Task Mapping (1).csv')
            print(f"✅ Loaded {len(job_tasks_df)} task definitions")

            # Extract job card data from JSON instead of loading CSV
            job_cart_df = self.extract_job_card_data_from_json(json_payload)

            tech_attr_df = pd.read_csv('./data/Stellantis - Technician_Attributes_2 (3).csv')
            print(f"✅ Loaded {len(tech_attr_df)} technician records")

            score_df = pd.read_csv('./data/Stellantis - Skill Matrix (2).csv', index_col=0)
            print(f"✅ Loaded score matrix: {score_df.shape}")

            # Create availability matrix from JSON payload
            availability_df = self.create_availability_matrix_from_json(json_payload)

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

    def preprocess_data(self, job_tasks_df, job_cart_df, tech_attr_df, score_df, availability_df, json_payload):
        """FIXED: Preprocess data with correct technician mapping from JSON"""
        print("🔧 Preprocessing data...")

        self.availability_df = availability_df.copy()

        # Get present technicians
        present_techs = tech_attr_df[
            tech_attr_df['Present/Absent Today'].str.lower().str.contains('present', na=False)
        ]

        score_columns = [str(col).strip() for col in score_df.columns]
        self.technicians = score_columns[:len(present_techs)]

        # FIXED: Create technician name mapping using JSON user data
        print("👥 Creating technician name mapping from JSON users...")
        
        json_tech_mapping = {}
        for user_key, user_data in json_payload['users'].items():
            if user_data['role'] == 'Technician':
                tech_id = f"T{user_data['id']:03d}"
                tech_name = user_data['name']
                json_tech_mapping[tech_id] = tech_name

        # Map technician names correctly
        for tech_id in self.technicians:
            if tech_id in json_tech_mapping:
                self.technician_names[tech_id] = json_tech_mapping[tech_id]
                self.technician_ids[json_tech_mapping[tech_id]] = tech_id
            else:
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
        """MODIFIED: Extract and format the solution as JSON instead of DataFrame"""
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

                            tech_name = self.technician_names.get(tech, tech)
                            formatted_tech_name = self._format_technician_name(tech_name)

                            # < Task 4 - Modify this> 
                            # schedule.append({
                            #     'Job_Card_ID': ,
                            #     'Task_ID': 'j1t1',
                            #     'Technician_ID': ,
                            #     'Start_Time': ,
                            #     'End_time': ,
                            #     'Suitability_Score': ,
                            #     'Registered_Time': ,
                            # })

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

        # CHANGED: Return JSON list instead of DataFrame
        schedule_sorted = sorted(schedule, key=lambda x: (x['Job_Card_ID'], x['Job_ID'], x['Sequence'], x['Start_Time_mins']))
        return schedule_sorted, scheduled_task_ids

    def create_backlog(self, scheduled_task_ids):
        """Create backlog for unscheduled tasks as JSON"""
        scheduled_task_set = set(scheduled_task_ids)
        unscheduled_tasks = [task for task in self.tasks if task not in scheduled_task_set]
        
        backlog_data = []
        for unique_task_id in unscheduled_tasks:
            info = self.task_info[unique_task_id]
            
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
                'Reason_Unscheduled': "Resource constraints, registered time conflict, workload balancing, or Job Card overlap prevention"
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
    title="Task Scheduling Optimizer API",
    description="Automotive service task scheduling optimization with workload balancing",
    version="1.0.0"
)

@app.get("/")
async def root():
    return {"message": "Task Scheduling Optimizer API", "status": "running"}

@app.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.now().isoformat()}

@app.post("/schedule-jobs/", status_code=200)
async def schedule_jobs(payload: JobPayload):
    """
    Optimize task scheduling with JSON payload - Returns JSON optimized schedule
    """
    print("=" * 80)
    print("🚀 Received request for /schedule-jobs/")
    print("=" * 80)

    optimizer = TaskSchedulingOptimizer()

    try:
        # Convert payload to dictionary
        json_payload_dict = payload.model_dump()
        
        # Load data with JSON payload (no CSV job card loading)
        data = optimizer.load_data(json_payload_dict)
        
        # Pass json_payload to preprocess_data for technician mapping
        optimizer.preprocess_data(*data, json_payload_dict)
        optimizer.setup_time_slots()
        optimizer.create_variables()
        optimizer.add_constraints()
        optimizer.set_objective()

        if not optimizer.solve():
            raise HTTPException(status_code=500, detail="Optimization failed to find a solution.")

        # CHANGED: extract_solution now returns JSON list instead of DataFrame
        optimized_schedule_json, scheduled_task_ids = optimizer.extract_solution()

        if len(optimized_schedule_json) > 0:
            backlog = optimizer.create_backlog(scheduled_task_ids)
            
            # Calculate workload summary
            workload_summary = {}
            for task_assignment in optimized_schedule_json:
                tech_name = task_assignment['Technician_Name']
                duration = task_assignment['Duration_mins']
                
                if tech_name not in workload_summary:
                    workload_summary[tech_name] = {
                        'new_assigned': 0,
                        'pre_existing': 0,
                        'total': 0
                    }
                
                workload_summary[tech_name]['new_assigned'] += duration

            # Add pre-existing work to summary
            for tech_id in optimizer.technicians:
                tech_name = optimizer.technician_names.get(tech_id, tech_id)
                pre_existing = optimizer.technician_pre_existing_work.get(tech_id, 0)
                
                if tech_name not in workload_summary:
                    workload_summary[tech_name] = {
                        'new_assigned': 0,
                        'pre_existing': pre_existing,
                        'total': pre_existing
                    }
                else:
                    workload_summary[tech_name]['pre_existing'] = pre_existing
                    workload_summary[tech_name]['total'] = workload_summary[tech_name]['new_assigned'] + pre_existing

            response_data = {
                "status": "success",
                "message": "Optimization completed successfully.",
                "optimized_schedule": optimized_schedule_json,  # JSON format instead of CSV
                "summary": {
                    "total_tasks": len(optimizer.tasks),
                    "scheduled_tasks": len(optimized_schedule_json),
                    "backlog_tasks": len(backlog),
                    "success_rate": f"{len(optimized_schedule_json)/len(optimizer.tasks)*100:.1f}%",
                    "total_job_cards": len(set(task['Job_Card_ID'] for task in optimized_schedule_json)),
                    "technicians_used": len(set(task['Technician_Name'] for task in optimized_schedule_json))
                },
                "backlog": backlog,
                "workload_summary": workload_summary
            }
        else:
            backlog = optimizer.create_backlog(scheduled_task_ids)
            response_data = {
                "status": "warning",
                "message": "No tasks could be scheduled.",
                "optimized_schedule": [],  # Empty JSON array instead of CSV
                "summary": {
                    "total_tasks": len(optimizer.tasks),
                    "scheduled_tasks": 0,
                    "backlog_tasks": len(backlog),
                    "success_rate": "0%",
                    "total_job_cards": 0,
                    "technicians_used": 0
                },
                "backlog": backlog,
                "workload_summary": {}
            }
        
        return response_data

    except Exception as e:
        print(f"❌ Error: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")

if __name__ == "__main__":
    print("🚀 Starting FastAPI server...")
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
