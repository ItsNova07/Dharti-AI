from datetime import timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from ortools.sat.python import cp_model
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

ID = Annotated[str, Field(min_length=1, max_length=80)]
IST = ZoneInfo("Asia/Kolkata")


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class Window(Input):
    start: AwareDatetime
    end: AwareDatetime

    @model_validator(mode="after")
    def check_window(self):
        if self.end <= self.start or self.end - self.start > timedelta(days=1):
            raise ValueError("Provide a positive window up to 24 hours")
        return self


class Crew(Window):
    machine_id: ID
    operator_id: ID
    attachment_id: ID | None = None
    service: ID
    status: Literal["AVAILABLE", "IN_USE", "MAINTENANCE", "BREAKDOWN"] = "AVAILABLE"

    def resources(self):
        return {self.machine_id, self.operator_id, self.attachment_id} - {None}


class Block(Window):
    resource_id: ID


class Job(Input):
    booking_id: ID
    status: Literal["QUEUED", "RESCHEDULE_REQUIRED"]
    created_at: AwareDatetime
    requested_start: AwareDatetime
    service: ID
    minutes: int = Field(gt=0, le=1440)
    travel_minutes: dict[ID, Annotated[int, Field(ge=0, le=1440)]]
    crop_deadline: AwareDatetime | None = None
    deadline_reason: ID | None = None


class Queue(Input):
    as_of: AwareDatetime
    jobs: list[Job] = Field(max_length=100)
    crews: list[Crew] = Field(max_length=60)
    reservations: list[Block] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def validate_queue(self):
        if len({job.booking_id for job in self.jobs}) != len(self.jobs):
            raise ValueError("Duplicate booking")
        for job in self.jobs:
            if bool(job.crop_deadline) != bool(job.deadline_reason):
                raise ValueError("Document every crop exception")
        for crew in self.crews:
            if crew.service == "TRACTOR_ROTAVATOR" and not crew.attachment_id:
                raise ValueError("Rotavator attachment required")
        return self


def propose(queue: Queue, failed=None):
    # Fix each earlier commitment before evaluating the next request.
    jobs = sorted(queue.jobs, key=lambda j: (j.crop_deadline is None,
                  j.crop_deadline or j.created_at, j.created_at, j.booking_id))
    blocks = list(queue.reservations)
    proposals, deferred = [], []
    for rank, job in enumerate(jobs, 1):
        candidates = []
        for crew in queue.crews:
            travel = job.travel_minutes.get(crew.machine_id)
            if (crew.status != "AVAILABLE" or crew.machine_id == failed
                    or crew.service != job.service or travel is None):
                continue
            drive = timedelta(minutes=travel)
            duration = timedelta(minutes=job.minutes)
            departure = max(queue.as_of, crew.start, job.requested_start - drive)
            resources = crew.resources()
            for block in sorted(blocks, key=lambda b: b.start):
                if block.resource_id in resources and departure < block.end and departure + drive + duration > block.start:
                    departure = block.end
            finish = departure + drive + duration
            if finish <= crew.end and (not job.crop_deadline or finish <= job.crop_deadline):
                candidates.append((departure + drive, travel, crew, departure, finish))
        reason = job.deadline_reason or "Request order"
        if not candidates:
            deferred.append(dict(booking_id=job.booking_id, queue_position=rank,
                                 reason="No compatible free shift with travel and deadline"))
            continue
        model = cp_model.CpModel()
        flags = [model.new_bool_var(str(i)) for i in range(len(candidates))]
        model.add_exactly_one(flags)
        earliest = min(slot[0] for slot in candidates)
        costs = [int((slot[0] - earliest).total_seconds()) * 1441 + slot[1] for slot in candidates]
        model.minimize(sum(flag * cost for flag, cost in zip(flags, costs)))
        solver = cp_model.CpSolver()
        solver.parameters.num_search_workers = 1
        if solver.solve(model) != cp_model.OPTIMAL:
            raise HTTPException(503, "Allocation unavailable")
        start, travel, crew, depart, end = next(slot for slot, flag in zip(candidates, flags)
                                                if solver.value(flag))
        blocks.extend(Block(resource_id=r, start=depart, end=end) for r in crew.resources())
        proposals.append(dict(booking_id=job.booking_id, queue_position=rank, reason=reason,
                              machine_id=crew.machine_id, attachment_id=crew.attachment_id,
                              operator_id=crew.operator_id, travel_minutes=travel,
                              departure=depart.astimezone(IST), start=start.astimezone(IST),
                              end=end.astimezone(IST)))
    return dict(status="PENDING_APPROVAL", proposals=proposals, deferred=deferred)
