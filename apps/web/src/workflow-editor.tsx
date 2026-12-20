import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { isFinal, type Job, type NodeType } from './api.js';
import {
  type Arrow,
  addStep,
  connect,
  deleteArrow,
  deleteStep,
  disconnect,
  join,
  library,
  moveStep,
  setParam,
} from './graph-edits.js';
import { StepLibrary } from './step-library.js';
import { StepPanel } from './step-panel.js';
import { tidyUp } from './tidy-up.js';
import type { LoadedWorkflow } from './use-workflow.js';
import { type CanvasEdits, WorkflowCanvas } from './workflow-canvas.js';
import { connections, stepName } from './workflow-graph.js';
import type { ViewProps } from './workflow-view.js';

const ARROW_KEYS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -20, y: 0 },
  ArrowRight: { x: 20, y: 0 },
  ArrowUp: { x: 0, y: -20 },
  ArrowDown: { x: 0, y: 20 },
};

export function WorkflowEditor(props: ViewProps & { loaded: LoadedWorkflow }) {
  const { job, loaded } = props;
  const {
    topic,
    changed,
    problem,
    unready,
    unused,
    change: onChange,
    undo: onUndo,
    redo: onRedo,
  } = props.edits;
  const { workflow, types } = loaded;
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ arrow: Arrow | null } | null>(null);
  const [takeFocus, setTakeFocus] = useState(false);
  const [topicMissing, setTopicMissing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [fitted, setFitted] = useState(0);
  const [said, setSaid] = useState('');
  const canvas = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  // Times measured with other models would be wrong on a changed workflow.
  const steps = job && !changed ? job.steps : [];
  const node = workflow.nodes.find((candidate) => candidate.id === selected);
  const running = job !== null && !isFinal(job.status);

  async function run(): Promise<void> {
    if (starting) return;
    if (unready) return open(unready);
    if (workflow.nodes.length === 0) return openLibrary(null);
    const topicNode = workflow.nodes.find(({ type }) => type === 'topic');
    if (!topic.trim() && topicNode) {
      setTopicMissing(true);
      return open(topicNode.id);
    }
    setStarting(true);
    try {
      await props.onRun();
    } finally {
      setStarting(false);
    }
  }

  /** Opens a step's panel and moves the focus there. */
  function open(id: string): void {
    setAdding(null);
    setTakeFocus(true);
    setSelected(id);
  }

  function select(id: string | null): void {
    setSelected(id);
    if (id === null) setTakeFocus(false);
    else setAdding(null);
  }

  function close(): void {
    const opened = selected;
    select(null);
    if (takeFocus && opened) {
      canvas.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${opened}"]`)?.focus();
    }
  }

  function openLibrary(arrow: Arrow | null): void {
    opener.current = document.activeElement;
    select(null);
    setAdding({ arrow });
  }

  function closeLibrary(): void {
    setAdding(null);
    if (opener.current instanceof HTMLElement) opener.current.focus();
  }

  function nameOf(id: string): string {
    const step = workflow.nodes.find((candidate) => candidate.id === id);
    return step ? stepName(step, types) : id;
  }

  function add(type: NodeType, arrow: Arrow | null): void {
    const added = addStep(workflow, types, type, arrow);
    onChange(added.workflow);
    setSaid(`${type.title} added.`);
    open(added.id);
  }

  function removeStep(id: string): void {
    onChange(deleteStep(workflow, id));
    setSaid(`${nameOf(id)} deleted. Undo brings it back.`);
    select(null);
    canvas.current?.focus();
  }

  const edits: CanvasEdits = {
    onAdd: openLibrary,
    onUndo,
    onRedo,
    onTidyUp: () => {
      onChange(tidyUp(workflow));
      setFitted((count) => count + 1);
    },
    onMove: (id, position) => onChange(moveStep(workflow, id, position)),
    onConnect: (arrow) => {
      const ports = join(workflow, types, arrow);
      if (!ports) return;
      const next = connect(workflow, ports);
      onChange(next);
      // An arrow that a longer way implies is drawn only at the selected step.
      const drawn = connections(next, null).some(
        ({ source, target }) => source === arrow.source && target === arrow.target,
      );
      if (!drawn) select(arrow.target);
    },
    onDeleteArrow: (arrow) => {
      onChange(deleteArrow(workflow, arrow));
      setSaid('Connection deleted. Undo brings it back.');
    },
  };

  function onStepKey(event: KeyboardEvent<HTMLDivElement>): void {
    const { target, key } = event;
    if (!(target instanceof HTMLElement) || !target.matches('.react-flow__node')) return;
    if (key === 'Enter' || key === ' ') setTakeFocus(true);
    const step = workflow.nodes.find(({ id }) => id === target.dataset.id);
    const by = ARROW_KEYS[key];
    if (running || !step || event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === 'Delete' || key === 'Backspace') removeStep(step.id);
    else if (by) {
      const position = { x: step.position.x + by.x, y: step.position.y + by.y };
      onChange(moveStep(workflow, step.id, position), `move ${step.id}`);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  useUndoKeys(running ? null : onUndo, running ? null : onRedo);

  return (
    <>
      {!running && (changed || problem || job?.status !== 'failed') && (
        <div className="actions">
          <button
            type="button"
            className="button-primary"
            aria-disabled={starting}
            onClick={() => void run()}
          >
            {starting ? 'Starting…' : runLabel(job, changed)}
          </button>
          {changed && (
            <button type="button" className="button-secondary" onClick={props.edits.discard}>
              Discard changes
            </button>
          )}
        </div>
      )}
      <div
        ref={canvas}
        className="canvas"
        tabIndex={-1}
        onKeyDownCapture={onStepKey}
        onPointerDownCapture={() => setTakeFocus(false)}
      >
        <WorkflowCanvas
          workflow={workflow}
          types={types}
          steps={steps}
          unused={unused}
          selected={selected}
          fitted={fitted}
          onSelect={select}
          edits={running ? null : edits}
        />
        <p className="canvas-said" role="status">
          {said}
        </p>
        {adding && !running && (
          <StepLibrary
            types={library(workflow, types, adding.arrow)}
            between={
              adding.arrow && `${nameOf(adding.arrow.source)} and ${nameOf(adding.arrow.target)}`
            }
            onAdd={(type) => add(type, adding.arrow)}
            onClose={closeLibrary}
          />
        )}
        {node && (
          <StepPanel
            workflow={workflow}
            types={types}
            node={node}
            step={steps.find((step) => step.name === node.id)}
            locked={running ? 'Wait until this video is finished to change the steps.' : null}
            topic={topic}
            topicMissing={topicMissing && !topic.trim()}
            takeFocus={takeFocus}
            onTopic={props.edits.setTopic}
            onParam={(name, value, key) =>
              onChange(setParam(workflow, node.id, name, value), key && `${key} ${node.id}`)
            }
            onConnect={(to, from) =>
              onChange(from ? connect(workflow, { from, to }) : disconnect(workflow, to))
            }
            onDelete={() => removeStep(node.id)}
            onClose={close}
          />
        )}
      </div>
    </>
  );
}

/** Command-Z or Control-Z, with Shift to redo; a text field keeps its own undo. */
function useUndoKeys(onUndo: (() => void) | null, onRedo: (() => void) | null): void {
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent): void {
      const inText =
        event.target instanceof Element && event.target.matches('textarea, input[type="search"]');
      if (inText || event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (event.shiftKey) onRedo?.();
      else onUndo?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onUndo, onRedo]);
}

function runLabel(job: Job | null, changed: boolean): string {
  return job && !changed ? 'Run again' : 'Run';
}
