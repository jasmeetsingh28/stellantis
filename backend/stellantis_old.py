# stellantis.py
import pandas as pd
import numpy as np
from ortools.sat.python import cp_model
import io
from datetime import datetime, timedelta, date
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from typing import List, Optional
from pydantic import BaseModel
import uvicorn

# --- 1. Static Data ---
TECHNICIAN_ATTRIBUTES_DATA = """
Technician Name,Technician ID,Present_Absent_Today,Current_Tasks,Years_of_Experience,Carmake,Customer_Rating,Minor_Service_Skill,Denting_Painting_Skill,Wheel_Alignment_Skill,Vehicles_Serviced,Success_Percent,Avg_safety_accident,Avg_tasks_comp_day,shift_preference,Task_Engine_Oil_Filter_Change,Task_Fluid_Level_Check,Task_Tire_Pressure_Rotation,Task_General_Vehicle_Inspection,Task_Air_Filter_Inspection,Task_Dent_Assessment,Task_Dent_Removal,Task_Surface_Preparation,Task_Painting_Clear_Coat,Task_Polishing_Finishing,Task_Pre_Alignment_Inspection,Task_Vehicle_Setup_on_Rack,Task_Alignment_Measurement,Task_Adjust_Camber_Caster_Toe,Task_Road_Test
Alice Johnson,T001,Present,2,7,Toyota,4.8,Expert,Intermediate,Advanced,850,95,0,5,Day,Intermediate,Advanced,Intermediate,Basic,Basic,Basic,Advanced,Basic,Advanced,Basic,Intermediate,Basic,Expert,Expert,Advanced
Bob Williams,T002,Present,1,12,Ford,4.9,Expert,Advanced,Expert,1500,98,0,7,Day,Basic,Intermediate,Intermediate,Expert,Expert,Basic,Intermediate,Expert,Basic,Advanced,Basic,Basic,Advanced,Advanced,Expert
Charlie Brown,T003,Present,3,3,Honda,4.2,Intermediate,Basic,Intermediate,250,88,0,3,Day,Basic,Advanced,Expert,Expert,Expert,Expert,Expert,Basic,Expert,Basic,Basic,Intermediate,Intermediate,Intermediate,Intermediate
Diana Miller,T004,Present,2,9,BMW,4.7,Advanced,Intermediate,Expert,1100,94,0,6,Night,Basic,Expert,Advanced,Advanced,Intermediate,Basic,Basic,Basic,Basic,Expert,Intermediate,Intermediate,Intermediate,Expert,Basic
Eve Davis,T005,Absent,0,5,Mercedes,4.5,Intermediate,Advanced,Intermediate,500,91,0,4,Day,Intermediate,Advanced,Intermediate,Advanced,Advanced,Intermediate,Expert,Expert,Expert,Expert,Advanced,Intermediate,Expert,Intermediate,Expert
Frank White,T006,Present,1,15,All Makes,5.0,Expert,Expert,Expert,2000,99,0,8,Flexible,Advanced,Intermediate,Expert,Basic,Intermediate,Expert,Basic,Advanced,Advanced,Intermediate,Expert,Basic,Basic,Advanced,Intermediate
Grace Taylor,T007,Present,4,2,Nissan,3.9,Basic,Basic,Basic,150,82,1,2,Night,Intermediate,Intermediate,Advanced,Advanced,Intermediate,Advanced,Basic,Advanced,Advanced,Expert,Basic,Expert,Intermediate,Expert,Expert
Harry Wilson,T008,Present,1,10,Audi,4.8,Advanced,Advanced,Expert,1200,96,0,6,Day,Expert,Intermediate,Advanced,Expert,Advanced,Intermediate,Intermediate,Basic,Intermediate,Expert,Expert,Advanced,Advanced,Expert,Intermediate
Ivy Moore,T009,Present,2,6,Subaru,4.6,Intermediate,Intermediate,Advanced,700,93,0,4,Day,Intermediate,Expert,Advanced,Basic,Intermediate,Intermediate,Basic,Intermediate,Intermediate,Basic,Intermediate,Basic,Basic,Basic,Basic
Jack Green,T010,Present,0,18,All Makes,5.0,Expert,Expert,Expert,2500,100,0,9,Flexible,Advanced,Intermediate,Basic,Expert,Intermediate,Basic,Expert,Expert,Basic,Advanced,Advanced,Intermediate,Expert,Intermediate,Expert
Karen Hall,T011,Present,3,4,Hyundai,4.3,Intermediate,Basic,Intermediate,350,89,0,3,Day,Intermediate,Advanced,Intermediate,Advanced,Advanced,Intermediate,Advanced,Intermediate,Expert,Expert,Basic,Basic,Basic,Intermediate,Intermediate
Liam King,T012,Present,2,8,Kia,4.6,Advanced,Intermediate,Advanced,950,93,0,5,Night,Basic,Basic,Advanced,Expert,Advanced,Basic,Basic,Advanced,Basic,Basic,Advanced,Intermediate,Advanced,Intermediate,Expert
Mia Wright,T013,Present,1,11,Volkswagen,4.9,Expert,Advanced,Expert,1400,97,0,7,Day,Advanced,Expert,Basic,Intermediate,Expert,Intermediate,Advanced,Basic,Basic,Basic,Basic,Basic,Intermediate,Advanced,Expert
Noah Scott,T014,Absent,0,1,Mazda,3.7,Basic,Basic,Basic,80,80,1,1,Day,Advanced,Basic,Advanced,Basic,Basic,Expert,Advanced,Expert,Intermediate,Advanced,Intermediate,Advanced,Expert,Intermediate,Basic
Olivia Adams,T015,Present,1,14,Tesla,4.9,Expert,Advanced,Expert,1800,98,0,8,Flexible,Basic,Intermediate,Intermediate,Expert,Intermediate,Expert,Advanced,Basic,Basic,Basic,Expert,Expert,Advanced,Expert,Advanced
Peter Baker,T016,Present,2,7,Ford,4.5,Advanced,Intermediate,Advanced,800,92,0,5,Night,Intermediate,Basic,Advanced,Basic,Basic,Expert,Intermediate,Expert,Basic,Basic,Intermediate,Expert,Advanced,Basic,Intermediate
Quinn Lewis,T017,Present,3,3,Toyota,4.1,Intermediate,Basic,Intermediate,280,87,0,3,Day,Expert,Intermediate,Intermediate,Expert,Basic,Basic,Basic,Basic,Intermediate,Basic,Expert,Advanced,Advanced,Advanced,Expert
Rachel Young,T018,Present,1,9,Honda,4.8,Expert,Advanced,Expert,1150,95,0,6,Day,Intermediate,Expert,Advanced,Expert,Basic,Intermediate,Intermediate,Basic,Advanced,Basic,Expert,Intermediate,Advanced,Advanced,Intermediate
Sam Harris,T019,Present,2,6,BMW,4.4,Advanced,Intermediate,Advanced,650,90,0,4,Night,Expert,Advanced,Intermediate,Intermediate,Intermediate,Expert,Basic,Expert,Intermediate,Advanced,Basic,Intermediate,Advanced,Intermediate,Expert
Tina Clark,T020,Present,0,16,Mercedes,5.0,Expert,Expert,Expert,2200,99,0,8,Flexible,Advanced,Intermediate,Advanced,Basic,Expert,Expert,Advanced,Intermediate,Basic,Expert,Intermediate,Advanced,Expert,Basic,Basic
"""

JOB_TASK_MAPPING_DATA = """
Job_Name,Task,Sequence,Duration_mins,Complexity,Task_Id
Minor Service,Engine Oil & Filter Change,1,30,2,J1T1
Minor Service,Fluid Level Check & Top-up,2,15,1,J1T2
Minor Service,Tire Pressure Check & Rotation,3,20,2,J1T3
Minor Service,General Vehicle Inspection,4,25,3,J1T4
Minor Service,Air Filter & Cabin Filter Inspection/Cleaning,5,15,2,J1T5
Denting & Painting,Dent Assessment & Preparation,1,45,3,J2T1
Denting & Painting,Dent Removal,2,120,4,J2T2
Denting & Painting,Surface Preparation for Paint,3,90,3,J2T3
Denting & Painting,Painting & Clear Coat Application,4,150,5,J2T4
Denting & Painting,Polishing & Finishing,5,60,3,J2T5
Wheel Alignment,Pre-Alignment Inspection,1,20,3,J3T1
Wheel Alignment,Vehicle Setup on Alignment Rack,2,15,2,J3T2
Wheel Alignment,Alignment Measurement,3,10,3,J3T3
Wheel Alignment,"Adjust Camber, Caster, and Toe",4,40,4,J3T4
Wheel Alignment,Road Test & Final Check,5,15,2,J3T5
"""

SKILL_MATRIX_DATA = """
Task_Id,T001,T002,T003,T004,T005,T006,T007,T008,T009,T010,T011,T012,T013,T014,T015,T016,T017,T018,T019,T020
J1T1,0.6171,0.5314,0.3532,0.4703,0,0.8009,0.3798,0.7582,0.5422,0.855,0.4875,0.4494,0.6951,0,0.5596,0.5541,0.6598,0.6078,0.6722,0.7758
J1T2,0.6721,0.6214,0.5282,0.7303,0,0.7159,0.3498,0.5882,0.6822,0.77,0.5425,0.4694,0.7801,0,0.6496,0.4541,0.4898,0.7478,0.5872,0.6908
J1T3,0.6171,0.6514,0.6132,0.6453,0,0.8859,0.4348,0.6732,0.5972,0.68,0.4875,0.6244,0.5201,0,0.6796,0.6091,0.5198,0.6628,0.5322,0.7758
J1T4,0.4971,0.7914,0.6132,0.6453,0,0.6259,0.4348,0.7582,0.4222,0.94,0.5425,0.7094,0.6401,0,0.8196,0.4341,0.6598,0.7478,0.5322,0.6008
J1T5,0.4971,0.7914,0.6132,0.5903,0,0.7459,0.3798,0.6732,0.5422,0.8,0.5425,0.6244,0.7801,0,0.6796,0.4341,0.3998,0.4878,0.5322,0.8608
J2T1,0.4971,0.5314,0.6132,0.4703,0,0.8859,0.4348,0.6182,0.5422,0.68,0.4875,0.4494,0.6401,0,0.8196,0.6941,0.3998,0.6078,0.6722,0.8608
J2T2,0.7171,0.6114,0.6132,0.4503,0,0.6059,0.2398,0.5782,0.4022,0.94,0.5875,0.4294,0.7401,0,0.7796,0.5141,0.3798,0.5678,0.3922,0.8208
J2T3,0.4971,0.7914,0.3532,0.4703,0,0.8009,0.4348,0.4982,0.5422,0.94,0.4875,0.6244,0.5201,0,0.5596,0.6941,0.3998,0.4878,0.6722,0.7208
J2T4,0.6571,0.4914,0.6732,0.4303,0,0.7859,0.4198,0.5382,0.4622,0.64,0.6875,0.4094,0.4801,0,0.5196,0.3941,0.4398,0.6478,0.4522,0.5608
J2T5,0.4971,0.7064,0.3532,0.7303,0,0.7459,0.5198,0.7582,0.4222,0.855,0.6275,0.4494,0.5201,0,0.5596,0.4341,0.3998,0.4878,0.5872,0.8608
J3T1,0.6171,0.5314,0.3532,0.5903,0,0.8859,0.2598,0.7582,0.5422,0.855,0.3675,0.6244,0.5201,0,0.8196,0.5541,0.6598,0.7478,0.4122,0.7208
J3T2,0.4971,0.5314,0.4732,0.5903,0,0.6259,0.5198,0.6732,0.4222,0.8,0.3675,0.5694,0.5201,0,0.8196,0.6941,0.5748,0.6078,0.5322,0.7758
J3T3,0.7571,0.7064,0.4732,0.5903,0,0.6259,0.3798,0.6732,0.4222,0.94,0.3675,0.6244,0.6401,0,0.7346,0.6091,0.5748,0.6628,0.5872,0.8608
J3T4,0.7571,0.7514,0.4332,0.7303,0,0.8459,0.5198,0.7582,0.4022,0.76,0.4475,0.5294,0.7401,0,0.8196,0.4141,0.6198,0.7078,0.4922,0.5808
J3T5,0.6721,0.7914,0.4732,0.4703,0,0.7459,0.5198,0.6182,0.4222,0.94,0.4875,0.7094,0.7801,0,0.7346,0.5541,0.6598,0.6078,0.6722,0.6008
"""

# --- 2. Pydantic Models for the NEW JSON Input ---
class TaskInput(BaseModel):
    id: int
    name: str
    isSelected: bool

class JobCardInput(BaseModel):
    id: int
    customerName: str
    carDetails: str
    createdAt: datetime
    tasks: List[TaskInput]


class TaskSchedulingOptimizer:
    def __init__(self):
        self.technician_df = pd.read_csv(io.StringIO(TECHNICIAN_ATTRIBUTES_DATA))
        self.job_task_mapping_df = pd.read_csv(io.StringIO(JOB_TASK_MAPPING_DATA))
        skill_df = pd.read_csv(io.StringIO(SKILL_MATRIX_DATA))
        self.skill_matrix = skill_df.set_index('Task_Id')
        self.technicians = self.technician_df[self.technician_df['Present_Absent_Today'] == 'Present']
        self.technician_ids = self.technicians['Technician ID'].tolist()
        self.technician_names = self.technicians.set_index('Technician ID')['Technician Name'].to_dict()
        self.start_hour, self.end_hour, self.slot_duration = 9, 20, 15
        self.time_slots = self._create_time_slots(date.today())
        self.availability_df = None

    def initialize_availability(self):
        # ... (This function remains the same)
        availability_data = []
        today_slots = self._create_time_slots(date.today())
        for tech_id in self.technician_ids:
            for start_time in today_slots:
                availability_data.append({"Technician ID": tech_id, "Date": start_time.date(), "Start Time": start_time.time(), "Availability": "Y"})
        self.availability_df = pd.DataFrame(availability_data)
        self.time_slots = today_slots
        print(f"Availability initialized for {len(self.technician_ids)} present technicians for {date.today()}.")

    def _create_time_slots(self, a_date: date):
        # ... (This function remains the same)
        slots, current_time = [], datetime.combine(a_date, datetime.min.time()).replace(hour=self.start_hour)
        end_time = datetime.combine(a_date, datetime.min.time()).replace(hour=self.end_hour)
        while current_time < end_time:
            slots.append(current_time)
            current_time += timedelta(minutes=self.slot_duration)
        return slots

    def _prepare_input_tasks(self, job_cards: List[JobCardInput]):
        """
        Processes the new nested JSON input and creates the flat DataFrame needed by the optimizer.
        """
        all_tasks_list = []
        for job_card in job_cards:
            # Filter for tasks where isSelected is true
            selected_tasks = [task.dict() for task in job_card.tasks if task.isSelected]
            if not selected_tasks:
                continue

            # Create a DataFrame for the tasks of the current job card
            tasks_from_input_df = pd.DataFrame(selected_tasks)
            # Rename 'name' to 'Task' to merge with our internal mapping
            tasks_from_input_df = tasks_from_input_df.rename(columns={'name': 'Task'})

            # Merge with internal data to get duration, sequence, etc.
            enriched_tasks_df = pd.merge(
                tasks_from_input_df,
                self.job_task_mapping_df,
                on="Task",
                how="inner" # Only include tasks that exist in our mapping
            )

            # Add the job card-level information to each task row
            enriched_tasks_df['Job_Card_No'] = str(job_card.id)
            enriched_tasks_df['Customer_Name'] = job_card.customerName
            enriched_tasks_df['Model'] = job_card.carDetails
            enriched_tasks_df['Registration_Time'] = job_card.createdAt

            all_tasks_list.append(enriched_tasks_df)
        
        if not all_tasks_list:
            return pd.DataFrame()

        # Combine all tasks from all job cards into one big DataFrame
        final_tasks_df = pd.concat(all_tasks_list, ignore_index=True)
        final_tasks_df['Duration_Slots'] = np.ceil(final_tasks_df['Duration_mins'] / self.slot_duration).astype(int)
        final_tasks_df['Registration_Time'] = final_tasks_df['Registration_Time'].dt.tz_localize(None)
        
        return final_tasks_df

    def _get_score_matrix(self, tasks_df: pd.DataFrame):
        # ... (This function remains the same)
        task_ids = tasks_df['Task_Id'].tolist()
        return self.skill_matrix.loc[task_ids, self.technician_ids]

    def run_optimization(self, job_cards: List[JobCardInput]):
        # This now calls the new _prepare_input_tasks method
        tasks_df = self._prepare_input_tasks(job_cards)
        
        # --- The entire optimization logic below this point remains the same ---
        if tasks_df.empty: return pd.DataFrame(), pd.DataFrame()

        score_matrix = self._get_score_matrix(tasks_df)
        num_tasks, num_techs, num_slots = len(tasks_df), len(self.technician_ids), len(self.time_slots)
        model = cp_model.CpModel()
        x, y = {}, {}
        for i in range(num_tasks):
            for j in range(num_techs):
                for k in range(num_slots):
                    x[i, j, k] = model.NewBoolVar(f'x_{i}_{j}_{k}')
                    y[i, j, k] = model.NewBoolVar(f'y_{i}_{j}_{k}')

        for i in range(num_tasks):
            duration = int(tasks_df.iloc[i]['Duration_Slots'])
            for j in range(num_techs):
                for k in range(num_slots):
                    if k + duration > num_slots:
                        model.Add(y[i, j, k] == 0)
                        continue
                    for offset in range(duration):
                        model.AddImplication(y[i, j, k], x[i, j, k + offset])
        
        for i in range(num_tasks):
            model.Add(sum(y[i, j, k] for j in range(num_techs) for k in range(num_slots)) <= 1)
        
        for j in range(num_techs):
            for k in range(num_slots):
                model.Add(sum(x[i, j, k] for i in range(num_tasks)) <= 1)

        for i in range(num_tasks):
            for j in range(num_techs):
                if score_matrix.iloc[i, j] == 0:
                    for k in range(num_slots):
                        model.Add(y[i, j, k] == 0)
        
        avail_lookup = self.availability_df.set_index(['Technician ID', 'Start Time'])['Availability'].to_dict()
        for j, tech_id in enumerate(self.technician_ids):
            for k, slot_time in enumerate(self.time_slots):
                if avail_lookup.get((tech_id, slot_time.time()), 'Y') == 'N':
                    for i in range(num_tasks):
                        model.Add(x[i, j, k] == 0)

        for i in range(num_tasks):
            reg_time = tasks_df.iloc[i]['Registration_Time']
            for k, slot_time in enumerate(self.time_slots):
                if slot_time < reg_time:
                    for j in range(num_techs):
                        model.Add(y[i, j, k] == 0)
        
        max_duration = int(tasks_df['Duration_Slots'].max()) if not tasks_df.empty else 0
        task_starts = [model.NewIntVar(0, num_slots, f'task_start_{i}') for i in range(num_tasks)]
        task_ends = [model.NewIntVar(0, num_slots + max_duration, f'task_end_{i}') for i in range(num_tasks)]
        is_scheduled = [model.NewBoolVar(f'is_sched_{i}') for i in range(num_tasks)]

        for i in range(num_tasks):
            duration = int(tasks_df.iloc[i]['Duration_Slots'])
            model.Add(is_scheduled[i] == (sum(y[i, j, k] for j in range(num_techs) for k in range(num_slots))))
            start_sum = sum(k * y[i, j, k] for j in range(num_techs) for k in range(num_slots))
            model.Add(task_starts[i] == start_sum)
            model.Add(task_ends[i] == task_starts[i] + duration).OnlyEnforceIf(is_scheduled[i])
            model.Add(task_ends[i] == 0).OnlyEnforceIf(is_scheduled[i].Not())

        for (jc_id, j_name), group in tasks_df.groupby(['Job_Card_No', 'Job_Name']):
            sorted_tasks = group.sort_values('Sequence')
            for k in range(len(sorted_tasks) - 1):
                task1_idx, task2_idx = sorted_tasks.index[k], sorted_tasks.index[k+1]
                model.Add(task_ends[task1_idx] <= task_starts[task2_idx])
                model.AddImplication(is_scheduled[task2_idx], is_scheduled[task1_idx])
        
        objective = sum(int(score_matrix.iloc[i, j] * 10000) * y[i, j, k] 
                        for i in range(num_tasks) for j in range(num_techs) for k in range(num_slots))
        model.Maximize(objective)

        solver = cp_model.CpSolver()
        status = solver.Solve(model)

        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            scheduled_tasks, assigned_indices = [], set()
            for i in range(num_tasks):
                for j in range(num_techs):
                    for k in range(num_slots):
                        if solver.Value(y[i, j, k]) == 1:
                            task_row = tasks_df.iloc[i]
                            tech_id = self.technician_ids[j]
                            start_time = self.time_slots[k]
                            end_time = start_time + timedelta(minutes=int(task_row['Duration_mins']))
                            scheduled_tasks.append({
                                "id": task_row.Job_Card_No, "Job Name": task_row.Job_Name, "Uid": task_row.id, "Task": task_row.Task,
                                "Technician Name": self.technician_names[tech_id], "Technician ID": tech_id,
                                "Start Time": start_time, "End Time": end_time, "Duration (Minutes)": int(task_row.Duration_mins)
                            })
                            assigned_indices.add(i)
                            break
                    else: continue
                    break
            
            scheduled_df = pd.DataFrame(scheduled_tasks)
            backlog_df = tasks_df.iloc[list(set(range(len(tasks_df))) - assigned_indices)].copy()
            return scheduled_df, backlog_df
        else:
            print(f"Solver failed to find a feasible solution. Status: {solver.StatusName(status)}")
            return pd.DataFrame(), tasks_df

    def update_availability(self, scheduled_df: pd.DataFrame):
        # ... (This function remains the same)
        if scheduled_df.empty: return
        for _, row in scheduled_df.iterrows():
            tech_id, start_time, end_time = row['Technician ID'], row['Start Time'], row['End Time']
            current_slot = start_time
            while current_slot < end_time:
                idx = self.availability_df[(self.availability_df['Technician ID'] == tech_id) & (self.availability_df['Start Time'] == current_slot.time())].index
                if not idx.empty: self.availability_df.loc[idx, 'Availability'] = 'N'
                current_slot += timedelta(minutes=self.slot_duration)
        print("Technician availability updated.")

# --- 4. FastAPI Application Setup ---
app = FastAPI(title="Vehicle Task Scheduler API", version="4.0.0")
optimizer = TaskSchedulingOptimizer()

@app.on_event("startup")
async def startup_event(): optimizer.initialize_availability()

# UPDATED: The endpoint now expects the new `JobCardInput` model
@app.post("/schedule-jobs", tags=["Scheduling"])
async def schedule_jobs_endpoint(job_cards: List[JobCardInput]):
    try:
        if optimizer.availability_df is None or optimizer.availability_df['Date'].iloc[0] != date.today():
             optimizer.initialize_availability()
        
        # The new run_optimization call
        scheduled_df, backlog_df = optimizer.run_optimization(job_cards)

        optimizer.update_availability(scheduled_df)
        if not scheduled_df.empty:
            scheduled_df['Start Time'] = scheduled_df['Start Time'].dt.strftime('%Y-%m-%d %H:%M:%S')
            scheduled_df['End Time'] = scheduled_df['End Time'].dt.strftime('%Y-%m-%d %H:%M:%S')
        
        return {
            "summary": {"tasks_scheduled": len(scheduled_df), "tasks_backlogged": len(backlog_df)},
            "optimized_schedule": scheduled_df.to_dict(orient='records'),
            "backlog": backlog_df[['Job_Card_No', 'Job_Name', 'Task']].to_dict(orient='records')
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"An unexpected error occurred: {str(e)}")

@app.get("/availability/{technician_id}", tags=["Availability"])
async def get_availability(technician_id: str):
    # ... (This function remains the same)
    if technician_id not in optimizer.technician_ids:
        raise HTTPException(status_code=404, detail="Technician ID not found or technician is absent.")
    avail = optimizer.availability_df[optimizer.availability_df['Technician ID'] == technician_id].copy()
    avail['Start Time'] = avail['Start Time'].apply(lambda x: x.strftime('%H:%M'))
    return avail[['Start Time', 'Availability']].to_dict(orient='records')

@app.post("/reset-availability", tags=["Availability"])
async def reset_availability():
    # ... (This function remains the same)
    optimizer.initialize_availability()
    return {"message": "Technician availability has been reset."}

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)