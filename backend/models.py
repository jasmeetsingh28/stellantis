from sqlalchemy import create_engine, Column, Integer, String, DateTime, Enum, Boolean, ARRAY, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

Base = declarative_base()

class Role(enum.Enum):
    Manager = "Manager"
    Technician = "Technician"

class JobStatus(enum.Enum):
    Created = "Created"
    InProgress = "InProgress"
    Completed = "Completed"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    userId = Column(String, nullable=True)
    name = Column(String, nullable=False)
    username = Column(String, unique=True, nullable=False)
    password = Column(String, nullable=False)
    email = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    role = Column(Enum(Role), nullable=False)
    skillLevel = Column(Integer, default=1)
    availability = Column(String, default="Available")
    expertise = Column(ARRAY(String))
    createdAt = Column(DateTime, default=func.now())
    updatedAt = Column(DateTime, onupdate=func.now())
    tasks = relationship("Task", back_populates="technician")

class JobCard(Base):
    __tablename__ = "job_cards"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    customerName = Column(String, nullable=False)
    customerPhone = Column(String, nullable=False)
    carDetails = Column(String, nullable=False)
    carNumber = Column(String, nullable=False)
    status = Column(Enum(JobStatus), default=JobStatus.Created)
    createdAt = Column(DateTime, default=func.now())
    updatedAt = Column(DateTime, onupdate=func.now())
    tasks = relationship("Task", back_populates="jobCard")

class Task(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    taskId = Column(String, nullable=True)
    name = Column(String, nullable=False)
    description = Column(String, nullable=True)
    isSelected = Column(Boolean, default=True)
    isCompleted = Column(Boolean, default=False)
    startTime = Column(DateTime, nullable=True)
    endTime = Column(DateTime, nullable=True)
    duration = Column(Integer, nullable=True)
    jobCardId = Column(Integer, ForeignKey("job_cards.id", ondelete="CASCADE"), nullable=False)
    jobCard = relationship("JobCard", back_populates="tasks")
    technicianId = Column(Integer, ForeignKey("users.id"), nullable=True)
    technician = relationship("User", back_populates="tasks")
    createdAt = Column(DateTime, default=func.now())
    updatedAt = Column(DateTime, onupdate=func.now())
