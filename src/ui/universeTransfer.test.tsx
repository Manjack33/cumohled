/**
 * Export, import and reimport: what is asked and what gets written. The dialogs
 * are drawn without a DOM and their buttons' handlers called.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer, Question } from '../universes/importRun';
import type { StoredUniverse } from '../universes/store';
import type { UniverseDef } from '../universes/types';

const calls = vi.hoisted(() => ({ invoke: vi.fn() }));
const buttons = vi.hoisted(() => new Map<string, { onSelect: () => void; disabled: boolean }>());
vi.mock('@tauri-apps/api/core', () => ({ invoke: calls.invoke }));
vi.mock('./FocusButton', () => ({
  default: ({ children, label, onSelect, disabled = false }: { children: ReactNode; label?: string; onSelect: () => void; disabled?: boolean }) => {
    buttons.set(label ?? String(children), { onSelect, disabled });
    return <button>{children}</button>;
  },
}));
vi.mock('./FocusGroup', () => ({
  default: ({ children }: { children: ReactNode }) => children,
  FocusProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./EditDialog', () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h2>{title}</h2>
      {children}
    </div>
  ),
}));

const { default: ExportDialog, ExportBundle } = await import('./ExportDialog');
const { QuestionDialog } = await import('./ImportFlow');
const { runImport, runReimport } = await import('../universes/importRun');

const film = { id: 'movie:1', kind: 'movie' as const, tmdb: { type: 'movie' as const, id: 1 }, title: 'F1', year: 2000 };
const own = (id: string, name: string): UniverseDef => ({ id, name, version: 1, sections: [{ id: 's', items: [film] }] });
const packed = (def: UniverseDef) => ({ json: JSON.stringify(def), poster: null });

let saved: Map<string, StoredUniverse>;
const written = () =>
  calls.invoke.mock.calls.filter(([c]) => c === 'save_universe').map(([, a]) => [a.id, JSON.parse(a.json).name]);

beforeEach(() => {
  buttons.clear();
  saved = new Map([['u-1', { id: 'u-1', json: JSON.stringify(own('u-1', 'Mine')), poster: null }]]);
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string, args: { id: string; json: string }) => {
    if (command === 'list_universes') return [...saved.values()];
    if (command === 'save_universe') saved.set(args.id, { id: args.id, json: args.json, poster: null });
    return null;
  });
});

/** Answers in turn, keeping what was asked. */
function answering(...answers: Answer[]) {
  const asked: Question[] = [];
  return {
    asked,
    ask: async (question: Question) => {
      asked.push(question);
      return answers.shift() ?? 'cancel';
    },
  };
}

describe('the export dialog', () => {
  const universes = [
    { id: 'a', name: 'Alpha' },
    { id: 'b', name: 'Beta' },
  ];
  const draw = (ticked?: string[]) => {
    const onDone = vi.fn();
    renderToStaticMarkup(<ExportDialog universes={universes} initialTicked={ticked} onDone={onDone} onCancel={() => {}} />);
    return onDone;
  };

  it('has nothing ticked, and no OK until something is', () => {
    const onDone = draw();
    expect(buttons.get('OK')?.disabled).toBe(true);
    buttons.get('OK')!.onSelect();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('asks nothing more about a single universe', () => {
    const onDone = draw(['b']);
    expect(buttons.get('OK')?.disabled).toBe(false);
    buttons.get('OK')!.onSelect();
    expect(onDone).toHaveBeenCalledWith(['b'], false);
  });

  it('waits for the kind of ZIP with several', () => {
    const onDone = draw(['a', 'b']);
    buttons.get('OK')!.onSelect();
    expect(onDone).not.toHaveBeenCalled();
  });

  it.each([
    ['One ZIP', true],
    ['Each separately', false],
  ])('then takes “%s”', (words, bundle) => {
    const onBundle = vi.fn();
    renderToStaticMarkup(<ExportBundle onBundle={onBundle} onCancel={() => {}} />);
    buttons.get(words)!.onSelect();
    expect(onBundle).toHaveBeenCalledWith(bundle);
  });
});

describe('import', () => {
  it('adds a new universe without asking', async () => {
    const { ask, asked } = answering();
    const report = await runImport([packed(own('u-2', 'New'))], ask);
    expect(asked).toEqual([]);
    expect(written()).toEqual([['u-2', 'New']]);
    expect(report.imported).toEqual(['New']);
  });

  it('asks about one that is here, and “Skip” writes nothing', async () => {
    const { ask, asked } = answering('skip');
    const report = await runImport([packed(own('u-1', 'Theirs'))], ask);
    expect(asked).toEqual([{ kind: 'exists', name: 'Mine', unsaved: false }]);
    expect(written()).toEqual([]);
    expect(report.skipped).toBe(1);
  });

  it('asks about a shipped one too, and replaces on request', async () => {
    const { ask, asked } = answering('replace');
    await runImport([packed(own('marvel', 'Theirs'))], ask);
    expect(asked).toHaveLength(1);
    expect(written()).toEqual([['marvel', 'Theirs']]);
  });

  it('adds a copy under another id', async () => {
    const { ask } = answering('copy');
    await runImport([packed(own('u-1', 'Mine'))], ask);
    const [[id, name]] = written();
    expect(id).not.toBe('u-1');
    expect(name).toBe('Mine (2)');
  });

  it('stops asking on Back, keeping what needed no answer', async () => {
    const { ask, asked } = answering('cancel');
    const report = await runImport(
      [packed(own('u-1', 'Theirs')), packed(own('marvel', 'Theirs too')), packed(own('u-2', 'New'))],
      ask
    );
    expect(asked).toHaveLength(1);
    expect(written()).toEqual([['u-2', 'New']]);
    expect(report.skipped).toBe(2);
  });

  it('goes on past one that cannot be saved, and names the unusable', async () => {
    const real = calls.invoke.getMockImplementation()!;
    calls.invoke.mockImplementation(async (command: string, args: { id: string; json: string }) => {
      if (command === 'save_universe' && args.id === 'u-2') throw new Error('full');
      return real(command, args);
    });
    const report = await runImport([packed(own('u-2', 'Two')), { json: '{', poster: null }, packed(own('u-3', 'Three'))], answering().ask);
    expect(report.imported).toEqual(['Three']);
    expect(report.failed.map((f) => f.name)).toEqual(['Two']);
    expect(report.bad).toEqual(['#2']);
  });

  it('writes nothing when what is saved cannot be read', async () => {
    calls.invoke.mockImplementation(async (command: string) => {
      if (command === 'list_universes') throw new Error('no');
      return null;
    });
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined);
    await expect(runImport([packed(own('u-1', 'Theirs'))], answering().ask)).rejects.toThrow('no');
    expect(written()).toEqual([]);
  });
});

describe('reimport', () => {
  it('writes nothing on “Cancel”', async () => {
    const { ask } = answering('cancel');
    await runReimport([packed(own('u-1', 'Theirs'))], 'u-1', ask);
    expect(written()).toEqual([]);
  });

  it('names both when the ZIP holds another universe, and overwrites under the open one’s id', async () => {
    const { ask, asked } = answering('replace');
    await runReimport([packed(own('u-7', 'Theirs'))], 'u-1', ask);
    const html = renderToStaticMarkup(<QuestionDialog question={asked[0]} onAnswer={() => {}} />);
    expect(html).toContain('Mine');
    expect(html).toContain('Theirs');
    expect(written()).toEqual([['u-1', 'Theirs']]);
  });

  it('lets one of several be chosen first', async () => {
    const { ask, asked } = answering(1, 'copy');
    await runReimport([packed(own('u-7', 'Seven')), packed(own('u-8', 'Eight'))], 'u-1', ask);
    expect(asked[0]).toEqual({ kind: 'pick', names: ['Seven', 'Eight'] });
    expect(written().map(([, name]) => name)).toEqual(['Eight']);
  });

  it('writes nothing when the choice among several is left', async () => {
    const { ask, asked } = answering('cancel');
    await runReimport([packed(own('u-7', 'Seven')), packed(own('u-8', 'Eight'))], 'u-1', ask);
    expect(asked).toHaveLength(1);
    expect(written()).toEqual([]);
  });
});

describe('the questions', () => {
  const press = (question: Question, words: string) => {
    const onAnswer = vi.fn();
    renderToStaticMarkup(<QuestionDialog question={question} onAnswer={onAnswer} />);
    buttons.get(words)!.onSelect();
    return onAnswer.mock.calls[0][0] as Answer;
  };

  it('of import are Replace, Add as copy and Skip', () => {
    const question: Question = { kind: 'exists', name: 'Mine', unsaved: false };
    expect(['Replace', 'Add as copy', 'Skip'].map((w) => press(question, w))).toEqual(['replace', 'copy', 'skip']);
  });

  it('of reimport are Overwrite, Add as new and Cancel', () => {
    const question: Question = { kind: 'reimport', open: 'Mine', incoming: 'Mine', other: false, unsaved: false };
    expect(['Overwrite', 'Add as new', 'Cancel'].map((w) => press(question, w))).toEqual(['replace', 'copy', 'cancel']);
  });

  it('say that unsaved edits will be lost', () => {
    const html = renderToStaticMarkup(
      <QuestionDialog question={{ kind: 'exists', name: 'Mine', unsaved: true }} onAnswer={() => {}} />
    );
    expect(html).toContain('unsaved');
  });
});
