# Recent videos

The 20 newest jobs under the New video form. With no jobs there is no card. The list loads when it
is shown, every 5 seconds while it is shown, and at once after a batch is queued.

```mermaid
sequenceDiagram
  actor User
  participant View as RecentVideos
  participant Atoms as recentVideosAtom
  participant Service as RecentVideosService
  participant Api
  participant Route as GET /api/jobs?limit=20

  View->>Atoms: useAtomValue
  loop on mount, every 5 seconds and after a batch
    Atoms->>Service: list
    Service->>Api: request
    Api->>Route: GET
    alt listed
      Route-->>Atoms: job summaries, newest first
      Atoms-->>View: topic and status of each job
    else ApiError, ApiDecodeError or ApiUnreachable
      alt a list was loaded before
        Atoms-->>View: the last list stays
      else
        Atoms-->>View: the message for that failure
      end
    end
  end
  User->>View: clicks a video
  View->>Atoms: openJobAtom(id)
  Atoms-->>User: the job screen, or the form with the reason
```
