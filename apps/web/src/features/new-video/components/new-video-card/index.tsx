import { useAtom } from '@effect/atom-react';
import { Card } from '@/shared/ui/card';
import { SegmentedControl } from '@/shared/ui/segmented-control';
import { modeAtom } from '../../model/atoms';
import { BatchForm } from '../batch-form';
import { TopicForm, type TopicFormProps } from '../topic-form';

const MODES = [
  { value: 'one', label: 'One topic' },
  { value: 'several', label: 'Several topics' },
] as const;

export function NewVideoCard(props: TopicFormProps) {
  const [mode, setMode] = useAtom(modeAtom);
  return (
    <Card>
      <div className="justify-self-start">
        <SegmentedControl
          label="Number of topics"
          value={mode}
          options={MODES}
          onChange={setMode}
        />
      </div>
      {mode === 'one' ? (
        <TopicForm {...props} />
      ) : (
        <BatchForm
          workflowName={props.workflowName}
          cloudNote={props.cloudNote}
          problem={props.problem}
          workflow={props.workflow}
        />
      )}
    </Card>
  );
}
