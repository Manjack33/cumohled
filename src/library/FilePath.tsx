/**
 * A file's full path, in a box like the search field's but greyed: it cannot
 * be edited. Shared by "Identify / Edit metadata", Needs attention and "Here
 * more than once".
 *
 * With `opens`, and where the system has a file manager, the box is a button:
 * pressing it shows the file in its folder there.
 */
import { useRef, useState, type ReactNode } from 'react';
import FocusButton from '../ui/FocusButton';
import { useCapabilities } from '../capabilities';
import { canShow, showInFolder } from './reveal';
import { t } from '../i18n';

interface Props {
  path: string;
  children?: ReactNode;
  /** Pressing the path opens its folder in the system's file manager. */
  opens?: boolean;
}

export default function FilePath({ path, children, opens = false }: Props) {
  const can = useCapabilities();
  /** Why the folder was not shown as asked, said in the box that was pressed. */
  const [problem, setProblem] = useState<string | null>(null);
  const asking = useRef(false);
  if (!opens || !can?.opens_folders || !canShow(path)) {
    return (
      <div className="files-path">
        {path}
        {children}
      </div>
    );
  }
  // A second press while a slow drive answers is ignored here, not by
  // `disabled`, which would take the ring off the box.
  const press = async () => {
    if (asking.current) return;
    asking.current = true;
    setProblem(null);
    setProblem(await showInFolder(path));
    asking.current = false;
  };
  return (
    <FocusButton
      className="files-path files-path-open"
      title={t('library.reveal.tip')}
      onSelect={() => void press()}
    >
      {path}
      {children}
      {problem && (
        <span className="files-path-more files-path-problem" role="status">
          {problem}
        </span>
      )}
    </FocusButton>
  );
}
