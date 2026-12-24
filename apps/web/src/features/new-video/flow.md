# New video

The topic form. It starts a job, or queues a batch of jobs, with the draft workflow that the screen
passes in. The chosen mode and the typed topics are feature atoms, so they survive a visit to the
Workflow tab.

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

## Several topics

```mermaid
sequenceDiagram
  actor User
  participant Form as BatchForm
  participant Atoms as core/current-job atoms
  participant Jobs as JobsService
  participant Api
  participant Route as POST /api/jobs/batch
  participant Service as JobService (Python)

  User->>Form: Several topics, one per line, Queue videos
  alt no topic, more than 20 or a line over 200 characters
    Form-->>User: the message names what is wrong, focus stays in the field
  else
    Form->>Atoms: createBatchAtom(topics, workflow)
    Atoms->>Jobs: createBatch
    Jobs->>Api: request
    Api->>Route: topics, and the workflow unless it is the built-in one
    Route->>Service: create_batch, all or none
    alt queued
      Route-->>Atoms: 201 job summaries, checked by JobSummarySchema
      Atoms-->>Form: onQueued, the text is cleared and a status line says how many
      Note over Atoms: the recent videos list loads again
    else ApiError, ApiDecodeError or ApiUnreachable
      Atoms-->>Form: typed failure on the current job
      Form-->>User: the message, the topics are kept
    end
  end
```
