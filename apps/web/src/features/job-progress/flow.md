# Job progress

The progress card, the problem block (also shown over the workflow canvas) and the result.

```mermaid
sequenceDiagram
  actor User
  participant View as ProgressCard / JobProblem / JobResult
  participant Atoms as core/current-job atoms
  participant Events as core/job-events
  participant Api
  participant Route as /api/jobs
  participant Service as JobService (Python)

  Atoms->>Events: follow(jobId) while the job is not final
  Events->>Route: GET /{id}/events (EventSource)
  loop step, scene and job events
    Route-->>Events: event
    Events-->>Atoms: typed JobEvent
    Atoms-->>View: new job, notice cleared
  end
  alt the final job event
    Events->>Route: closes the source
  else the browser gives up (JobStreamLost)
    Atoms-->>View: "Lost the connection" notice
  else an event cannot be read (ApiDecodeError)
    Atoms-->>View: "does not understand" notice
  end
  User->>View: New video, while the job is queued or running
  View-->>User: the form, the job goes on and stays in the recent videos
  User->>View: Retry or Approve script
  View->>Atoms: retryJobAtom / approveScriptAtom
  Atoms->>Api: request
  Api->>Route: POST /{id}/retry or /{id}/review
  Route->>Service: retry or approve
  alt accepted
    Route-->>Atoms: the queued job
    Atoms-->>View: the job, and following starts again
  else refused or unreachable (ApiError, ApiUnreachable, ApiDecodeError)
    Atoms-->>View: notice, the job stays
  end
  View-->>User: video player and Download MP4 once the job is done
```
