# New video

The topic form. It starts a job with the draft workflow that the screen passes in.

```mermaid
sequenceDiagram
  actor User
  participant Form as TopicForm
  participant Atoms as core/current-job atoms
  participant Jobs as JobsService
  participant Api
  participant Route as POST /api/jobs
  participant Service as JobService (Python)

  User->>Form: types a topic, presses Enter or Generate video
  alt the topic is empty
    Form-->>User: field message, focus stays in the field
  else
    Form->>Atoms: createJobAtom(topic, workflow)
    Atoms->>Jobs: create
    Jobs->>Api: request
    Api->>Route: topic, and the workflow unless it is the built-in one
    Route->>Service: create
    Service-->>Route: job
    alt created
      Route-->>Atoms: 201 job, checked by JobSchema
      Atoms->>Form: onCreated (the screen drops the draft changes)
      Atoms-->>User: the job screen
    else refused (ApiError), unreadable (ApiDecodeError) or no answer (ApiUnreachable)
      Atoms-->>Form: typed failure on the current job
      Form-->>User: the message for that failure, the topic is kept
    end
  end
```
