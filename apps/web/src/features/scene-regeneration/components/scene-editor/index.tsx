import { useAtom } from '@effect/atom-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Scene } from '@/core/api';
import { regenerateSceneAtom } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { TextArea } from '@/shared/ui/text-area';

type Props = { id: string; jobId: string; scene: Scene; onCancel: () => void };

export function SceneEditor({ id, jobId, scene, onCancel }: Props) {
  const [prompt, setPrompt] = useState(scene.image_prompt);
  const [regeneration, regenerate] = useAtom(regenerateSceneAtom);
  const field = useRef<HTMLTextAreaElement>(null);
  const submitting = regeneration.waiting;

  useEffect(() => field.current?.focus(), []);

  function submit(event: FormEvent): void {
    event.preventDefault();
    regenerate({ jobId, scene: scene.number, imagePrompt: prompt });
  }

  const fieldId = `scene-${scene.number}-prompt`;
  return (
    <form
      id={id}
      className="border-separator mt-5 grid content-start gap-3 border-t pt-5"
      onSubmit={submit}
    >
      <label className="text-footnote font-semibold" htmlFor={fieldId}>
        Image prompt for scene {scene.number}
      </label>
      <TextArea
        ref={field}
        id={fieldId}
        rows={5}
        maxLength={1000}
        required
        disabled={submitting}
        aria-describedby={`${fieldId}-hint`}
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
      />
      <p className="text-footnote text-secondary m-0" id={`${fieldId}-hint`}>
        Keep the prompt as it is to draw a new variant of this scene.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" tone="primary" shape="pill" size="lg" disabled={submitting}>
          Regenerate scene
        </Button>
        <Button shape="pill" disabled={submitting} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
