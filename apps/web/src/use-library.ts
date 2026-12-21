import { useEffect, useState } from 'react';
import {
  addSaved,
  deleteSaved,
  getSaved,
  getTemplates,
  listSaved,
  readWorkflowFile,
  replaceSaved,
  type SavedSummary,
  type Template,
  type Workflow,
} from './api.js';
import { messageOf } from './message-of.js';
import { portable, sameFile } from './share.js';
import type { WorkflowState } from './use-edits.js';
import type { Source } from './use-workflow.js';

export type Library = {
  /** The saved workflows; null until the first list. */
  list: SavedSummary[] | null;
  /** The built-in workflows after the default one, such as Explainer with critic. */
  templates: Template[];
  /** The saved workflow on the canvas, or null. */
  openId: string | null;
  /** The workflow on the canvas is not kept under its name. */
  dirty: boolean;
  /** The built-in workflow, untouched. */
  builtIn: boolean;
  /** A step that would lose unsaved changes, waiting for the user's answer. */
  leaving: { go: () => void } | null;
  refresh: () => Promise<void>;
  /** Keeps the canvas: over the saved one or, with a name, as a new one. */
  save: (newName?: string) => Promise<void>;
  /** Opens a saved workflow, or with null the built-in one. */
  open: (id: string | null) => Promise<void>;
  /** Puts another built-in workflow on the canvas, to run or save. */
  openTemplate: (template: Template) => void;
  importFile: (file: Blob) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  duplicate: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Goes on at once, or asks first when changes would be lost. */
  leave: (go: () => void) => void;
  stay: () => void;
};

/**
 * The user's saved workflows and the one on the canvas. Every method rejects with an error whose
 * message says what to do. `onNewVideo` leaves the job on screen.
 */
export function useLibrary(source: Source, edits: WorkflowState, onNewVideo: () => void): Library {
  const { saved, builtIn, setSaved } = source;
  const [list, setList] = useState<SavedSummary[] | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [leaving, setLeaving] = useState<Library['leaving']>(null);
  const workflow = edits.loaded?.workflow ?? null;
  const kept = saved?.workflow ?? builtIn;
  const dirty = workflow !== null && kept !== null && !sameFile(workflow, kept);
  // A job keeps its own workflow, so only changes made here are lost with the page.
  useWarning(dirty && edits.edited);

  async function refresh(): Promise<void> {
    const [saved, built] = await Promise.all([listSaved(), getTemplates()]);
    setList(saved);
    setTemplates(built.slice(1));
  }

  function show(next: Source['saved'], changed: Workflow | null): void {
    setSaved(next);
    edits.restart(changed);
    onNewVideo();
  }

  function leave(go: () => void): void {
    if (dirty) setLeaving({ go });
    else go();
  }

  async function save(newName?: string): Promise<void> {
    if (!workflow) return;
    const copy = { ...portable(workflow), ...(newName === undefined ? {} : { name: newName }) };
    const result =
      saved && newName === undefined ? await replaceSaved(saved.id, copy) : await addSaved(copy);
    edits.settle(result.name);
    setSaved(result);
    await refresh();
  }

  async function rename(id: string, name: string): Promise<void> {
    const { workflow: stored } = await getSaved(id);
    const result = await replaceSaved(id, { ...stored, name });
    if (id === saved?.id) {
      edits.settle(result.name);
      setSaved(result);
    }
    await refresh();
  }

  async function remove(id: string): Promise<void> {
    await deleteSaved(id);
    if (id === saved?.id && workflow) {
      // The canvas keeps it, now as a workflow that is not saved.
      edits.settle(workflow.name);
      setSaved(null);
    }
    await refresh();
  }

  return {
    list,
    templates,
    openId: saved?.id ?? null,
    dirty,
    builtIn: saved === null && !dirty,
    leaving,
    refresh,
    save,
    open: async (id) => {
      const next = id === null ? null : await getSaved(id);
      leave(() => show(next, null));
    },
    openTemplate: (template) => leave(() => show(null, template.workflow)),
    importFile: async (file) => {
      const imported = portable(await readWorkflowFile(file));
      leave(() => show(null, imported));
    },
    rename,
    duplicate: async (id) => {
      await addSaved((await getSaved(id)).workflow);
      await refresh();
    },
    remove,
    leave,
    stay: () => setLeaving(null),
  };
}

/** The browser asks before the page with unsaved changes is closed or reloaded. */
function useWarning(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [on]);
}

/** Runs one action of the library at a time and keeps the line to show when it fails. */
export function useAction(): {
  busy: boolean;
  error: string | null;
  run: (action: () => Promise<void>) => Promise<boolean>;
} {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
