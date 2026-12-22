# Workflow editor

The step library and a step's settings. Both only report what the user chose; the editor around them
owns the workflow on the canvas.

```mermaid
sequenceDiagram
  actor User
  participant Library as StepLibrary
  participant Settings as StepSettings
  participant Editor as workflow editor (legacy)
  participant Api

  User->>Editor: Add, or + on an arrow
  Editor->>Library: the step types that fit, the steps at the ends of the arrow
  Library->>User: the steps by kind, focus in the search
  User->>Library: searches, then picks a step or presses Enter
  Library->>Editor: onAdd(type), or onNote()
  Editor->>Editor: adds it to the workflow and opens its panel
  Editor->>Settings: the step, its type, whether it is locked
  User->>Settings: types a text, picks a style or a pass score
  Settings->>Editor: onParam(name, value, key)
  Editor->>Editor: sets the param, texts typed in one field are one step of Undo
  Editor->>Api: POST /api/workflows/check
  alt checked
    Api-->>Editor: problems and peak memory
  else refused or no answer
    Api-->>Editor: the error shown above the canvas
  end
```
