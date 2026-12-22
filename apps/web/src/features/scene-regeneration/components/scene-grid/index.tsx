import { useState } from 'react';
import type { Job } from '@/core/api';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardTitle } from '@/shared/ui/card-title';
import { SceneEditor } from '../scene-editor';
import { SceneThumbnail } from '../scene-thumbnail';

const EDITOR_ID = 'scene-editor';

export function SceneGrid({ job }: { job: Job }) {
  const [editing, setEditing] = useState<number | null>(null);
  const canRegenerate = job.status === 'done' || job.status === 'failed';
  if (!canRegenerate && editing !== null) setEditing(null);
  const editingScene = job.scenes.find((scene) => scene.number === editing);

  return (
    <Card aria-labelledby="scenes-title">
      <CardTitle id="scenes-title">Scenes</CardTitle>
      <ol className="grid-scenes m-0 grid list-none items-start gap-x-4 gap-y-5 p-0">
        {job.scenes.map((scene) => (
          <li key={scene.number} className="grid content-start gap-2">
            <SceneThumbnail jobId={job.id} scene={scene} isEditing={editing === scene.number} />
            <p className="text-footnote text-secondary m-0 wrap-anywhere">
              <span className="text-caption font-semibold">Scene {scene.number}</span>{' '}
              {scene.narration}
            </p>
            {canRegenerate && (
              <Button
                shape="pill"
                aria-expanded={editing === scene.number}
                aria-controls={editing === scene.number ? EDITOR_ID : undefined}
                onClick={() => setEditing(editing === scene.number ? null : scene.number)}
              >
                Regenerate
                <span className="sr-only"> scene {scene.number}</span>
              </Button>
            )}
          </li>
        ))}
      </ol>
      {editingScene && (
        <SceneEditor
          key={editingScene.number}
          id={EDITOR_ID}
          jobId={job.id}
          scene={editingScene}
          onCancel={() => setEditing(null)}
        />
      )}
    </Card>
  );
}
