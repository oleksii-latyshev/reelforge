# Sharing a workflow

A workflow leaves the page as a file or as copied JSON, and comes back from a file.

```mermaid
sequenceDiagram
    actor User
    participant Section as SharingSection
    participant Atoms as model/atoms
    participant Draft as core/workflow-draft
    participant Files as core/browser-files
    participant API

    User->>Section: Export a file / Copy as JSON
    Section->>Atoms: exportAtom / copyAtom
    Atoms->>Draft: read the workflow on the canvas
    Atoms->>Files: download / copyText
    Files-->>Atoms: done, or ClipboardRefused
    Atoms-->>Section: actionAtom('dialog'): said or failure

    User->>Section: Import a file
    Section->>Atoms: importAtom(file)
    Atoms->>Draft: replacingCanvas(request)
    Draft->>API: POST /api/workflows/import
    API-->>Draft: the workflow, or an ApiError
    alt the user asked for another workflow meanwhile
        Draft-->>Atoms: the answer is dropped
    else the canvas has unsaved changes
        Draft-->>User: the leave question (features/saved-workflows)
    else
        Draft-->>Draft: put it on the canvas
    end
    Atoms-->>Section: close the dialog
```
