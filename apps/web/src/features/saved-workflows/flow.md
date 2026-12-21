# Saved workflows

The workflows the user keeps. The list is the atom `savedListAtom`; every command declares the
reactivity key `saved-workflows`, so a finished command refreshes the list. Opening a workflow and
saving the one on the canvas belong to the canvas coordination in `use-library.ts` (legacy); they use
the public atoms of this feature.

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
        Atoms-->>Component: onRenamed, list refreshed by the reactivity key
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
        Atoms-->>Component: onRemoved, list refreshed by the reactivity key
    end
```

## Save the workflow on the canvas

```mermaid
sequenceDiagram
    actor User
    participant Component as Workflows dialog (legacy)
    participant Atoms as addSavedAtom / replaceSavedAtom
    participant Service as SavedWorkflowsService
    participant Api
    participant Route as POST or PUT /api/workflows
    participant Python as SavedWorkflowService
    participant Store as workflow store

    User->>Component: presses Save
    Component->>Atoms: set the workflow
    Atoms->>Service: add, or replace when it is open
    Service->>Api: request
    Api->>Route: fetch
    Route->>Python: add / replace
    Python->>Store: write
    alt name taken or not keepable
        Python-->>Component: ApiError, shown in the dialog
    else
        Store-->>Atoms: saved workflow
        Atoms-->>Component: canvas marked saved, list refreshed by the reactivity key
    end
```
