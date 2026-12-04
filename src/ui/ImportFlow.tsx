/**
 * Export, Import and Reimport as the Universes pages offer them: the questions
 * on the way (importRun.ts decides what they lead to) and the lines afterwards
 * saying what was saved, taken in or left out.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import EditDialog from './EditDialog';
import ExportDialog from './ExportDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { focusTo } from './focus';
import { useZipPick } from './ZipPicker';
import { userError } from './errors';
import { runImport, runReimport, type Answer, type Question, type Report } from '../universes/importRun';
import { universeEntries } from '../universes/store';
import { appText, useUniverses } from '../universes/text';
import { archivesFor, exportUniverses, readZip, shownName } from '../universes/transfer';
import { t, useAppLanguage } from '../i18n';

const SKIP_KEY = 'transfer-skip';
const CANCEL_KEY = 'transfer-cancel';
const pickKey = (n: number) => `transfer-pick:${n}`;

/** Where the ring lands: on the answer that writes nothing, or the first universe. */
const safeKey = (question: Question) =>
  question.kind === 'exists' ? SKIP_KEY : question.kind === 'reimport' ? CANCEL_KEY : pickKey(0);

export function QuestionDialog({ question, onAnswer }: { question: Question; onAnswer: (answer: Answer) => void }) {
  // One question may follow another in the same dialog: never leave the ring
  // on the answer just given.
  useLayoutEffect(() => focusTo(safeKey(question)), [question]);
  const cancel = () => onAnswer('cancel');
  const title =
    question.kind === 'exists'
      ? t('universes.transfer.exists.title')
      : question.kind === 'reimport'
        ? t('universes.transfer.reimport')
        : t('universes.transfer.which.title');

  return (
    <EditDialog title={title} current={safeKey(question)} onClose={cancel}>
      {question.kind === 'pick' && (
        <>
          <FocusGroup key="pick" kind="panel" className="shortcuts-list edit-list">
            {question.names.map((name, n) => (
              <FocusButton key={n} focusKey={pickKey(n)} className="edit-row" onSelect={() => onAnswer(n)}>
                {name}
              </FocusButton>
            ))}
          </FocusGroup>
          <FocusButton focusKey={CANCEL_KEY} className="btn-secondary" onSelect={cancel}>
            {t('common.cancel')}
          </FocusButton>
        </>
      )}
      {question.kind === 'exists' && (
        <>
          <p>{t('universes.transfer.exists.text', { name: question.name })}</p>
          {question.unsaved && <p>{t('universes.transfer.unsaved', { name: question.name })}</p>}
          <FocusGroup key="exists" kind="row" className="edit-dialog-foot" current={SKIP_KEY}>
            <FocusButton focusKey="transfer-replace" className="btn-secondary" onSelect={() => onAnswer('replace')}>
              {t('universes.transfer.exists.replace')}
            </FocusButton>
            <FocusButton focusKey="transfer-copy" className="btn-secondary" onSelect={() => onAnswer('copy')}>
              {t('universes.transfer.exists.copy')}
            </FocusButton>
            <FocusButton focusKey={SKIP_KEY} className="btn-primary" onSelect={() => onAnswer('skip')}>
              {t('universes.transfer.exists.skip')}
            </FocusButton>
          </FocusGroup>
        </>
      )}
      {question.kind === 'reimport' && (
        <>
          <p>
            {question.other
              ? t('universes.transfer.over.other', { open: question.open, incoming: question.incoming })
              : t('universes.transfer.over.same', { name: question.open })}
          </p>
          {question.unsaved && <p>{t('universes.transfer.unsaved', { name: question.open })}</p>}
          <FocusGroup key="reimport" kind="row" className="edit-dialog-foot" current={CANCEL_KEY}>
            <FocusButton focusKey="transfer-overwrite" className="btn-secondary" onSelect={() => onAnswer('replace')}>
              {t('universes.transfer.over.overwrite')}
            </FocusButton>
            <FocusButton focusKey="transfer-new" className="btn-secondary" onSelect={() => onAnswer('copy')}>
              {t('universes.transfer.over.new')}
            </FocusButton>
            <FocusButton focusKey={CANCEL_KEY} className="btn-primary" onSelect={cancel}>
              {t('common.cancel')}
            </FocusButton>
          </FocusGroup>
        </>
      )}
    </EditDialog>
  );
}

type Lines = { notes: string[]; errors: string[] };
const NOTHING: Lines = { notes: [], errors: [] };

/** What came of an import or a reimport, in lines. */
function reportLines(report: Report, reimport: boolean): Lines {
  const notes: string[] = [];
  const errors: string[] = [];
  const done = report.imported.length + report.replaced.length;
  if (reimport) {
    notes.push(...report.replaced.map((name) => t('universes.transfer.replaced', { name })));
    notes.push(...report.imported.map((name) => t('universes.transfer.added', { name })));
  } else if (done > 0 || report.skipped > 0) {
    notes.push(t('universes.transfer.imported', { count: done }));
    if (report.skipped > 0) notes.push(t('universes.transfer.skipped', { count: report.skipped }));
  }
  if (report.bad.length > 0) errors.push(t('universes.transfer.bad', { names: report.bad.join(', ') }));
  errors.push(
    ...report.failed.map(({ name, error }) => t('universes.transfer.error.save', { name, error: userError(error) }))
  );
  return { notes, errors };
}

const today = () => {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

/** For a page with those buttons: it draws `dialogs`, and `messages` where its notes go. */
export function useUniverseTransfer() {
  useAppLanguage();
  const universes = useUniverses();
  const picker = useZipPick();
  const [choosing, setChoosing] = useState(false);
  const [asked, setAsked] = useState<{ question: Question; resolve: (answer: Answer) => void } | null>(null);
  const [lines, setLines] = useState<Lines>(NOTHING);
  /** One at a time; the buttons stay enabled, so the ring is not stranded. */
  const busy = useRef(false);

  const run = (work: () => Promise<Lines>, failed: (error: string) => string) => {
    if (busy.current) return;
    busy.current = true;
    setLines(NOTHING);
    work()
      .then(setLines)
      .catch((e: unknown) => setLines({ notes: [], errors: [failed(userError(e))] }))
      .finally(() => {
        busy.current = false;
      });
  };

  const ask = (question: Question) => new Promise<Answer>((resolve) => setAsked({ question, resolve }));

  const takeIn = (openId?: string) =>
    run(
      async () => {
        const path = await picker.pick();
        if (!path) return NOTHING;
        const packed = await readZip(path);
        const report = openId === undefined ? await runImport(packed, ask) : await runReimport(packed, openId, ask);
        return reportLines(report, openId !== undefined);
      },
      (error) => t('universes.transfer.error.import', { error })
    );

  const exportThese = (ids: string[], bundle: boolean) =>
    run(
      async () => {
        const entries = ids.flatMap((id) => universeEntries().filter((e) => e.def.id === id));
        const names = entries.map((e) => shownName(e.def, appText));
        const { saved, failed } = await exportUniverses(archivesFor(entries, names, bundle, today()));
        const together = bundle && entries.length > 1;
        return {
          notes: saved.map((path) => t('universes.transfer.saved', { path })),
          errors: failed.map(({ fileName, error }) =>
            together
              ? t('universes.transfer.error.bundle', { error: userError(error) })
              : t('universes.transfer.error.exportOne', { name: fileName, error: userError(error) })
          ),
        };
      },
      (error) => t('universes.transfer.error.export', { error })
    );

  const dialogs: ReactNode = (
    <>
      {choosing && (
        <ExportDialog
          universes={universes}
          onDone={(ids, bundle) => {
            setChoosing(false);
            exportThese(ids, bundle);
          }}
          onCancel={() => setChoosing(false)}
        />
      )}
      {picker.dialog}
      {asked && (
        <QuestionDialog
          question={asked.question}
          onAnswer={(answer) => {
            setAsked(null);
            asked.resolve(answer);
          }}
        />
      )}
    </>
  );

  const messages: ReactNode = (
    <>
      {lines.notes.map((line, n) => (
        <div key={`note:${n}`} className="detail-note universe-transfer-note">
          {line}
        </div>
      ))}
      {lines.errors.map((line, n) => (
        <div key={`error:${n}`} className="detail-error universe-transfer-note">
          {line}
        </div>
      ))}
    </>
  );

  return {
    /** "Export" over several: asks which first. */
    chooseExport: () => setChoosing(true),
    exportOne: (id: string) => exportThese([id], false),
    importZip: () => takeIn(),
    reimport: (id: string) => takeIn(id),
    dialogs,
    messages,
  };
}
