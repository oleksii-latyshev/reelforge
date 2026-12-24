# Workflow editor

The canvas of the workflow, the step and note panels, the step library and Run. The workflow and its
edits are `core/workflow-draft` state; what belongs to the canvas alone (the selected step, the open
library, what was said) is one value in `editorAtom`, kept per canvas (a job or a new video) and
dropped when the canvas closes, with its changes as pure functions in `helpers/editor-state`. The
job on screen is `core/current-job`. React Flow stays inside this feature.

## Edit

```mermaid
sequenceDiagram
  actor User
  participant Canvas as EditorArea, Canvas and panels
  participant Atoms as editorAtom, commands, draft atoms
  participant Service as WorkflowService
  participant Api
  participant Route as POST /api/workflows/check
  participant Python as check use case

  User->>Canvas: selects a step or note, or presses Enter on it
  Canvas->>Atoms: select or takeFocus
  Atoms-->>Canvas: the panel of the step, its settings, connections and loop
  User->>Canvas: Add, or + on an arrow
  Canvas->>Atoms: openLibrary with the arrow and the button to give the focus back to
  User->>Canvas: picks a step or a note
  Canvas->>Atoms: addStepAtom or addNoteAtom, which opens its panel and says it was added
  User->>Canvas: types, chooses a model, connects, deletes, moves, Tidy up, Undo
  Canvas->>Atoms: changeWorkflowAtom, undoAtom or redoAtom, texts typed in one field are one step
  Atoms->>Service: check, when the meaning of the workflow changed
  Service->>Api: request POST
  Api->>Route: fetch
  Route->>Python: check the draft
  alt checked
    Python-->>Atoms: problems, peak memory, unused steps
    Atoms-->>Canvas: the problem above the canvas, unused steps on it
  else ApiError, ApiDecodeError or ApiUnreachable
    Atoms-->>Canvas: no problem from the API, local problems still show
  end
```

## Full screen

```mermaid
sequenceDiagram
  actor User
  participant Bar as ZoomBar
  participant Atoms as toggleFullScreenAtom, fullScreenAtom
  participant Service as FullScreen
  participant Browser

  User->>Bar: Full screen or Exit full screen
  Bar->>Atoms: the canvas element
  Atoms->>Service: toggle
  Service->>Browser: requestFullscreen or exitFullscreen
  alt allowed
    Browser-->>Service: fullscreenchange, also after Escape
    Service-->>Atoms: on or off
    Atoms-->>Bar: the other button, and the graph fits the new size
  else FullScreenRefused
    Atoms-->>User: says that the browser did not allow it
  end
```

## Run

```mermaid
sequenceDiagram
  actor User
  participant Button as RunActions
  participant Atoms as runAtom, editorAtom, createJobAtom
  participant Service as JobsService
  participant Api
  participant Route as POST /api/jobs
  participant Python as job service

  User->>Button: Run or Run again
  Button->>Atoms: runAtom
  alt a job is being created
    Atoms-->>Button: the click does nothing
  else a step cannot run
    Atoms-->>Button: its panel opens with the focus
  else the canvas is empty
    Atoms-->>Button: the step library opens
  else the topic is missing
    Atoms-->>Button: the topic step opens and asks for it
  else the workflow has a problem
    Atoms-->>Button: nothing, the problem is above the canvas
  else ready
    Atoms->>Service: create with the topic and the workflow
    Service->>Api: request POST
    Api->>Route: fetch
    Route->>Python: queue the job
    alt created
      Python-->>Atoms: the job
      Atoms-->>Button: the edits are cleared and the canvas follows the job
    else ApiError, ApiDecodeError or ApiUnreachable
      Atoms-->>Button: the reason above the canvas
    end
  end
```

## Run again from a step

```mermaid
sequenceDiagram
  actor User
  participant Panel as RerunStep in the step panel
  participant Atoms as rerunStepAtom
  participant Service as JobsService
  participant Api
  participant Route as POST /api/jobs/{id}/steps/{name}/rerun
  participant Python as job service

  Note over Panel: shown for a done or failed job with its workflow unchanged
  User->>Panel: Run again from here
  alt a rerun is being sent
    Panel-->>User: the click does nothing
  else
    Panel->>Atoms: jobId and step
    Atoms->>Service: rerun
    Service->>Api: request POST
    Api->>Route: fetch
    Route->>Python: reset the step and everything after it, a loop as a whole
    alt accepted
      Python-->>Atoms: the queued job
      Atoms-->>Panel: the canvas follows the job again
    else ApiError (step_not_found, job_still_running), ApiDecodeError or ApiUnreachable
      Atoms-->>Panel: the reason above the canvas, the job stays
    end
  end
```

## Critiques

```mermaid
sequenceDiagram
  actor User
  participant Canvas as Canvas and CriticResult
  participant Atoms as critiquesAtom
  participant Service as CritiqueService
  participant Api
  participant Route as GET /api/jobs/{id}/files/{critic}/answer.json
  participant Store as job folder

  User->>Canvas: watches or opens a job
  Canvas->>Atoms: useAtomValue
  alt the workflow is changed or there is no job
    Atoms-->>Canvas: no times and no scores
  else a critic is done
    Atoms->>Service: read, once per critic and measured time
    Service->>Api: request GET answer.json, and loop.json for a looping script critic
    Api->>Route: fetch
    Route->>Store: read
    alt read
      Store-->>Atoms: score, notes and rounds, or a verdict per frame
      Atoms-->>Canvas: the score on the step, the answer in its panel
    else ApiError, ApiDecodeError or ApiUnreachable
      Atoms-->>Canvas: no score, nothing is blocked
    end
  else the critic runs again
    Atoms-->>Canvas: its score goes away until it is done and read again
  end
```
