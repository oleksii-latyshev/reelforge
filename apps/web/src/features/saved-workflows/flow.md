# Saved workflows

The workflows the user keeps, the name line of the one on the canvas, and the question asked before
unsaved changes are lost. The list is the atom `savedListAtom`; `SavedWorkflowsService`
(`core/workflow-draft`) runs every change as a reactivity mutation of the key `saved-workflows`, so
the list refreshes. The canvas and its edits are `core/workflow-draft` state. A command that is
still running ignores a second click; what it did or why it failed is in `actionAtom`.

## List

```mermaid
sequenceDiagram
    actor User
    participant Component as SavedRows
    participant Atoms as savedListAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as GET /api/workflows
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: opens the Workflows dialog
    Component->>Atoms: useAtomValue
    Atoms->>Service: list
    Service->>Api: request GET
    Api->>Route: fetch
    Route->>Python: list_summaries
    Python->>Store: read
    alt API not running or 502-504
        Api-->>Atoms: ApiUnreachable
        Atoms-->>Component: "The Reelforge API is not running."
    else
        Store-->>Component: summaries, newest first
    end
```

## Rename

```mermaid
sequenceDiagram
    actor User
    participant Component as SavedRow
    participant Atoms as renameSavedAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as PUT /api/workflows/{id}
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: types a name, presses Rename
    Component->>Atoms: set { savedId, name }
    Atoms->>Service: get, then replace with the new name
    Service->>Api: GET, PUT
    Api->>Route: fetch
    Route->>Python: replace
    Python->>Store: write
    alt name taken
        Python-->>Component: ApiError workflow_name_taken, shown in the dialog
    else workflow gone
        Python-->>Component: ApiError saved_workflow_not_found
    else
        Store-->>Atoms: saved workflow
        Atoms-->>Component: the canvas takes the name if it is the open one, list refreshed
    end
```

## Duplicate

```mermaid
sequenceDiagram
    actor User
    participant Component as SavedRow
    participant Atoms as duplicateSavedAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as POST /api/workflows
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: presses Duplicate
    Component->>Atoms: set savedId
    Atoms->>Service: get, then add
    Service->>Api: GET, POST
    Api->>Route: fetch
    Route->>Python: add
    Python->>Store: write under a free name
    alt workflow gone or not keepable
        Python-->>Component: ApiError, shown in the dialog
    else
        Store-->>Atoms: saved copy
        Atoms-->>Component: list refreshed by the reactivity key
    end
```

## Delete

```mermaid
sequenceDiagram
    actor User
    participant Component as SavedRow
    participant Atoms as removeSavedAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as DELETE /api/workflows/{id}
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: presses Delete, then Delete again to confirm
    Component->>Atoms: set savedId
    Atoms->>Service: remove
    Service->>Api: request DELETE
    Api->>Route: fetch
    Route->>Python: delete
    Python->>Store: remove
    alt workflow gone
        Python-->>Component: ApiError saved_workflow_not_found, shown in the dialog
    else
        Store-->>Atoms: done
        Atoms-->>Component: the open one stays on the canvas as not saved, list refreshed
    end
```

## Save the workflow on the canvas

```mermaid
sequenceDiagram
    actor User
    participant Component as WorkflowNameLine / WorkflowsDialog / LeaveQuestion
    participant Atoms as saveAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as POST or PUT /api/workflows
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: presses Save
    Component->>Atoms: set { place, name? }
    Atoms->>Service: add, or replace when it is open
    Service->>Api: request
    Api->>Route: fetch
    Route->>Python: add / replace
    Python->>Store: write
    alt name taken or not keepable
        Python-->>Component: ApiError, shown where Save was pressed; the edits stay
    else another workflow was put on the canvas meanwhile
        Store-->>Atoms: saved workflow
        Atoms-->>Component: list refreshed, the canvas is left alone
    else
        Store-->>Atoms: saved workflow
        Atoms-->>Component: canvas marked saved, list refreshed
    end
```

## Open a workflow

```mermaid
sequenceDiagram
    actor User
    participant Component as OpenList
    participant Atoms as openSavedAtom / openTemplateAtom / openBuiltInAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as GET /api/workflows/{id}
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: presses Open
    Component->>Atoms: set
    Atoms->>Service: get (a saved one only)
    Service->>Api: request GET
    Api->>Route: fetch
    Route->>Python: get
    Python->>Store: read
    alt workflow gone
        Python-->>Component: ApiError saved_workflow_not_found, shown in the dialog
    else another one was asked for meanwhile
        Store-->>Atoms: the answer is dropped
    else the canvas has unsaved changes
        Atoms-->>User: LeaveQuestion: Save, Do not save, Cancel
    else
        Atoms-->>Component: on the canvas, the dialog closes
    end
```

## Leave with unsaved changes

Opening, importing and New video go through one gate in `core/workflow-draft`.

```mermaid
sequenceDiagram
    actor User
    participant Component as LeaveQuestion
    participant Atoms as leavingAtom / saveAtom / proceedAtom / stayAtom
    participant Service as SavedWorkflowsService
    participant Api

    User->>Component: asks for another workflow or a new video
    Component->>Atoms: leavingAtom holds where the user was going
    alt Save
        Atoms->>Service: add or replace
        Service->>Api: request
        alt it fails
            Api-->>Component: ApiError, the question stays
        else
            Atoms-->>Atoms: proceedAtom goes there
        end
    else Do not save
        Component->>Atoms: proceedAtom drops the changes and goes there
    else Cancel
        Component->>Atoms: stayAtom
    end
```
