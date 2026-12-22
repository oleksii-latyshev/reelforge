import { keyframeUrl, type Scene } from '@/core/api';
import { thumbnail } from './styles';

type Props = { jobId: string; scene: Scene; isEditing: boolean };

export function SceneThumbnail({ jobId, scene, isEditing }: Props) {
  const url = keyframeUrl(jobId, scene);
  if (url) {
    return (
      <img
        className={thumbnail({ isEditing })}
        src={url}
        alt={`Keyframe of scene ${scene.number}`}
        width={576}
        height={1024}
        loading="lazy"
      />
    );
  }
  return (
    <div className={thumbnail({ isEditing, className: 'grid place-items-center text-center' })}>
      <span className="text-footnote text-secondary">Not drawn yet</span>
    </div>
  );
}
