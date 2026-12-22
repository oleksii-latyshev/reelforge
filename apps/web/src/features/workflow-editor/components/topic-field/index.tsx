import { useEffect, useRef } from 'react';
import { TOPIC_MAX_LENGTH } from '@/core/current-job';
import { ErrorText } from '@/shared/ui/error-text';
import { TextArea } from '@/shared/ui/text-area';

type Props = {
  topic: string;
  isMissing: boolean;
  isLocked: boolean;
  takeFocus: boolean;
  onTopic: (topic: string) => void;
};

export function TopicField({ topic, isMissing, isLocked, takeFocus, onTopic }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (takeFocus) field.current?.focus();
  }, [takeFocus]);
  return (
    <div className="grid gap-2">
      <label className="text-footnote font-semibold" htmlFor="step-topic">
        What the video explains
      </label>
      <TextArea
        id="step-topic"
        ref={field}
        size="sm"
        rows={3}
        maxLength={TOPIC_MAX_LENGTH}
        value={topic}
        readOnly={isLocked}
        placeholder="Why octopuses have three hearts"
        aria-invalid={isMissing}
        aria-describedby={isMissing ? 'step-topic-empty' : undefined}
        onChange={(event) => onTopic(event.target.value)}
      />
      {isMissing && <ErrorText id="step-topic-empty">Enter a topic, then press Run.</ErrorText>}
    </div>
  );
}
