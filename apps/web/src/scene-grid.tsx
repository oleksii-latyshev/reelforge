import { type FormEvent, useEffect, useRef, useState } from 'react';
import './scene-grid.css';
import { type Job, keyframeUrl, type Scene } from './api.js';

const EDITOR_ID = 'scene-editor';

type Props = {
  job: Job;
  /** Resolves when the request was answered; the caller shows an error as its notice. */
  onRegenerate: (number: number, imagePrompt: string) => Promise<void>;
};

export function SceneGrid({ job, onRegenerate }: Props) {
  const [editing, setEditing] = useState<number | null>(null);
  const canRegenerate = job.status === 'done' || job.status === 'failed';

  // A regenerated job is queued again, which ends editing.
  useEffect(() => {
    if (!canRegenerate) setEditing(null);
  }, [canRegenerate]);
  const open = editing;
  const editingScene = job.scenes.find((scene) => scene.number === open);

  return (
    <section className="card" aria-labelledby="scenes-title">
      <h2 id="scenes-title" className="title">
        Scenes
      </h2>
      <ol className="scenes">
        {job.scenes.map((scene) => (
          <li key={scene.number} className="scene" data-editing={open === scene.number}>
            <SceneThumbnail jobId={job.id} scene={scene} />
            <p className="footnote scene-text">
              <span className="caption">Scene {scene.number}</span> {scene.narration}
            </p>
            {canRegenerate && (
              <button
                className="button-secondary"
                type="button"
                aria-expanded={open === scene.number}
                aria-controls={open === scene.number ? EDITOR_ID : undefined}
                onClick={() => setEditing(open === scene.number ? null : scene.number)}
              >
                Regenerate
                <span className="visually-hidden"> scene {scene.number}</span>
              </button>
            )}
          </li>
        ))}
      </ol>
      {/* Below the grid, not inside a cell: a full-width cell would leave the scenes before it
          alone on their row. The key gives each scene a fresh form with its own prompt. */}
      {editingScene && (
        <SceneEditor
          key={editingScene.number}
          scene={editingScene}
          onCancel={() => setEditing(null)}
          onSubmit={(prompt) => onRegenerate(editingScene.number, prompt)}
        />
      )}
    </section>
  );
}

function SceneThumbnail({ jobId, scene }: { jobId: string; scene: Scene }) {
  const url = keyframeUrl(jobId, scene);
  return url ? (
    <img
      className="thumbnail"
      src={url}
      alt={`Keyframe of scene ${scene.number}`}
      width={576}
      height={1024}
      loading="lazy"
    />
  ) : (
    <div className="thumbnail placeholder">
      <span className="footnote">Not drawn yet</span>
    </div>
  );
}

function SceneEditor({
  scene,
  onCancel,
  onSubmit,
}: {
  scene: Scene;
  onCancel: () => void;
  onSubmit: (imagePrompt: string) => Promise<void>;
}) {
  const [prompt, setPrompt] = useState(scene.image_prompt);
  const [submitting, setSubmitting] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => field.current?.focus(), []);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit(prompt);
    } finally {
      setSubmitting(false);
    }
  }

  const id = `scene-${scene.number}-prompt`;
  return (
    <form id={EDITOR_ID} className="scene-editor" onSubmit={(event) => void submit(event)}>
      <label className="subhead" htmlFor={id}>
        Image prompt for scene {scene.number}
      </label>
      <textarea
        ref={field}
        id={id}
        className="field"
        rows={5}
        maxLength={1000}
        required
        disabled={submitting}
        aria-describedby={`${id}-hint`}
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
      />
      <p className="footnote" id={`${id}-hint`}>
        Keep the prompt as it is to draw a new variant of this scene.
      </p>
      <div className="actions">
        <button className="button-primary" type="submit" disabled={submitting}>
          Regenerate scene
        </button>
        <button className="button-secondary" type="button" disabled={submitting} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
