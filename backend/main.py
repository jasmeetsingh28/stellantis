
import pandas as pd
import numpy as np
from ortools.sat.python import cp_model
from datetime import datetime, timedelta, date
from fastapi import FastAPI, HTTPException, Depends
from typing import List, Dict
from pydantic import BaseModel
import uvicorn
from sqlalchemy.orm import Session
from backend.database import SessionLocal, engine
from backend import models

# Create all tables in the database
models.Base.metadata.create_all(bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Pydantic models for request bodies
class JobCardCreate(BaseModel):
    customerName: str
    customerPhone: str
    carDetails: str
    carNumber: str
    tasks: List[Dict]

class TaskSchedulingOptimizer:
    def __init__(self, db: Session):
        self.db = db
        self._load_data_from_db()
        self.start_hour, self.end_hour, self.slot_duration = 9, 20, 15
        self.time_slots = self._create_time_slots(date.today())
        self.availability_df = None
        self.initialize_availability()

    def _load_data_from_db(self):
        # Load technicians from the database
        technicians_query = self.db.query(models.User).filter(models.User.role == 'Technician').all()
        technicians_data = [
            {
                "Technician ID": tech.userId,
                "Technician Name": tech.name,
                "Availability": tech.availability,
                "Expertise": tech.expertise,
            }
            for tech in technicians_query
        ]
        self.technicians_df = pd.DataFrame(technicians_data)
        self.technicians = self.technicians_df[self.technicians_df['Availability'] == 'Available']
        self.technician_ids = self.technicians['Technician ID'].tolist()
        self.technician_names = self.technicians.set_index('Technician ID')['Technician Name'].to_dict()

        # Load job-task mappings and skill matrix from CSV for now
        # In a future iteration, this could be moved to the database as well
        self.job_task_mapping_df = pd.read_csv("backend/Stellantis - Job Task Mapping (1).csv")
        skill_df = pd.read_csv("backend/Stellantis - Skill Matrix (2).csv")
        self.skill_matrix = skill_df.set_index('Task_Id')


    def initialize_availability(self):
        availability_data = []
        today_slots = self._create_time_slots(date.today())
        for tech_id in self.technician_ids:
            for start_time in today_slots:
                availability_data.append({"Technician ID": tech_id, "Date": start_time.date(), "Start Time": start_time.time(), "Availability": "Y"})
        self.availability_df = pd.DataFrame(availability_data)
        self.time_slots = today_slots
        print(f"Availability initialized for {len(self.technician_ids)} present technicians for {date.today()}.")

    def _create_time_slots(self, a_date: date):
        slots, current_time = [], datetime.combine(a_date, datetime.min.time()).replace(hour=self.start_hour)
        end_time = datetime.combine(a_date, datetime.min.time()).replace(hour=self.end_hour)
        while current_time < end_time:
            slots.append(current_time)
            current_time += timedelta(minutes=self.slot_duration)
        return slots

    def _prepare_input_tasks(self, job_cards: List[JobCardCreate]):
        all_tasks = []
        for jc in job_cards:
            job_card_tasks = self.db.query(models.Task).filter(models.Task.jobCard.has(carNumber=jc.carNumber)).all()
            for task in job_card_tasks:
                 all_tasks.append({
                     "Job_Card_No": task.jobCard.id,
                     "Job_Name": task.jobCard.carDetails,
                     "Task": task.name,
                     "Task_Id": task.taskId,
                     "Duration_mins": task.duration,
                     "Registration_Time": task.jobCard.createdAt,
                     "Sequence": 0 # The concept of sequence needs to be mapped from the new schema
                 })

        tasks_df = pd.DataFrame(all_tasks)
        if tasks_df.empty: return pd.DataFrame()
        tasks_df['Duration_Slots'] = np.ceil(tasks_df['Duration_mins'] / self.slot_duration).astype(int)
        tasks_df['Registration_Time'] = pd.to_datetime(tasks_df['Registration_Time']).dt.tz_localize(None)
        return tasks_df

    def _get_score_matrix(self, tasks_df: pd.DataFrame):
        task_ids = tasks_df['Task_Id'].tolist()
        # Filter skill matrix for relevant tasks and techs
        relevant_skills = self.skill_matrix.loc[task_ids, self.technician_ids]
        return relevant_skills

    def run_optimization(self, job_cards: List[JobCardCreate]):
        tasks_df = self._prepare_input_tasks(job_cards)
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
                                "Job Card No": task_row.Job_Card_No, "Job Name": task_row.Job_Name, "Task": task_row.Task,
                                "Technician Name": self.technician_names[tech_id], "Technician ID": tech_id,
                                "Start Time": start_time, "End Time": end_time, "Duration (Minutes)": int(task_row.Duration_mins)
                            })
                            # Update task in DB
                            db_task = self.db.query(models.Task).filter(models.Task.taskId == task_row.Task_Id).first()
                            if db_task:
                                db_task.startTime = start_time
                                db_task.endTime = end_time
                                tech_user = self.db.query(models.User).filter(models.User.userId == tech_id).first()
                                if tech_user:
                                    db_task.technicianId = tech_user.id
                                self.db.commit()

                            assigned_indices.add(i)
                            break
                    else: continue
                    break

            scheduled_df = pd.DataFrame(scheduled_tasks)
            backlog_df = tasks_df.iloc[list(set(range(len(tasks_df))) - assigned_indices)].copy()
            return scheduled_df, backlog_df
        else:
            return pd.DataFrame(), tasks_df

    def update_availability(self, scheduled_df: pd.DataFrame):
        if scheduled_df.empty: return
        for _, row in scheduled_df.iterrows():
            tech_id, start_time, end_time = row['Technician ID'], row['Start Time'], row['End Time']
            current_slot = start_time
            while current_slot < end_time:
                idx = self.availability_df[(self.availability_df['Technician ID'] == tech_id) & (self.availability_df['Start Time'] == current_slot.time())].index
                if not idx.empty: self.availability_df.loc[idx, 'Availability'] = 'N'
                current_slot += timedelta(minutes=self.slot_duration)
        print("Technician availability updated.")


app = FastAPI(title="Vehicle Task Scheduler API", version="4.0.0")

@app.post("/schedule-jobs", tags=["Scheduling"])
async def schedule_jobs_endpoint(job_cards: List[JobCardCreate], db: Session = Depends(get_db)):
    try:
        optimizer = TaskSchedulingOptimizer(db)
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
async def get_availability(technician_id: str, db: Session = Depends(get_db)):
    optimizer = TaskSchedulingOptimizer(db)
    if technician_id not in optimizer.technician_ids:
        raise HTTPException(status_code=404, detail="Technician ID not found or technician is absent.")

    avail = optimizer.availability_df[optimizer.availability_df['Technician ID'] == technician_id].copy()
    avail['Start Time'] = avail['Start Time'].apply(lambda x: x.strftime('%H:%M'))
    return avail[['Start Time', 'Availability']].to_dict(orient='records')

@app.post("/reset-availability", tags=["Availability"])
async def reset_availability(db: Session = Depends(get_db)):
    optimizer = TaskSchedulingOptimizer(db)
    optimizer.initialize_availability()
    return {"message": "Technician availability has been reset."}

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
