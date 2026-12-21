class NotificationsError(Exception):
    pass


class JobNotFinishedError(NotificationsError):
    def __init__(self, job_id: str) -> None:
        super().__init__(f"Job {job_id} has not finished or stopped for a review")
