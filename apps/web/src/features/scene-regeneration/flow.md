# Scene regeneration

The scene grid and the editor that draws one scene again. The editor closes when the job can no
longer be regenerated.

```mermaid
sequenceDiagram
  actor User
  participant Grid as SceneGrid / SceneEditor
  participant Atoms as core/current-job atoms
  participant Api
  participant Route as POST /api/jobs/{id}/scenes/{n}/regenerate
  participant Service as JobService (Python)

  User->>Grid: Regenerate, edits the prompt, submits
  Grid->>Atoms: regenerateSceneAtom(jobId, scene, imagePrompt)
  Atoms->>Api: request through JobsService
  Api->>Route: image_prompt
  Route->>Service: regenerate
  alt accepted
    Route-->>Atoms: 202 the queued job
    Atoms-->>Grid: job is queued, the editor closes and following starts
  else refused (ApiError), unreadable (ApiDecodeError) or no answer (ApiUnreachable)
    Atoms-->>Grid: notice on the job, the editor and the prompt stay
  end
```
