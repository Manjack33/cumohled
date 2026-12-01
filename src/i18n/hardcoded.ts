/**
 * Words written straight into the code, which a translated file may not have.
 * Used by hardcoded.test.ts only: nothing in the app imports it.
 *
 * A guess by shape, not by meaning: text between tags, the attributes a
 * person reads, and any other string that looks like words. What is not for
 * a person's eyes says so: `// i18n-ignore` on its line, or lines between
 * `i18n-ignore-start` and `i18n-ignore-end`.
 */
import ts from 'typescript';

export interface Hardcoded {
  line: number;
  text: string;
}

/** Attributes whose value is read or heard. */
const READ = new Set([
  'label',
  'title',
  'placeholder',
  'alt',
  'aria-label',
  'note',
  'hint',
  'heading',
  'confirmLabel',
]);

/** Attributes that are for the machine. */
const NOT_READ = new Set(['className', 'id', 'key', 'focusKey', 'role', 'type', 'name', 'rel', 'target']);

const TAKES_SELECTORS = new Set(['querySelector', 'querySelectorAll', 'closest', 'matches']);

const COMPARES = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

const hasLetter = (text: string) => /\p{L}/u.test(text);

/** Two words with a space between, or one word written as a sentence starts. */
const looksLikeWords = (text: string) =>
  /\p{L}{2,}[’'.,:;?!]?\s+[“"(]?\p{L}|\p{L}\s+\p{L}{2,}/u.test(text) ||
  /^\p{Lu}\p{Ll}+[.…?!:]?$/u.test(text.trim());

/** The words of a string or template, a value shown as `…`. */
function wordsOf(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('…');
  }
  return null;
}

/** Whether a string sits where no person reads it. */
function notRead(node: ts.Node): boolean {
  const parent = node.parent;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true;
  if (ts.isLiteralTypeNode(parent)) return true;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
  if (ts.isBinaryExpression(parent) && COMPARES.has(parent.operatorToken.kind)) return true;
  if (ts.isCaseClause(parent) && parent.expression === node) return true;
  for (let up: ts.Node = node; up.parent; up = up.parent) {
    const above = up.parent;
    if (ts.isJsxAttribute(above)) {
      const name = above.name.getText();
      return NOT_READ.has(name) || name.startsWith('data-');
    }
    if (ts.isCallExpression(above) && above.expression !== up) {
      const called = above.expression;
      if (ts.isIdentifier(called) && (called.text === 't' || called.text === 'tParts')) return true;
      if (ts.isPropertyAccessExpression(called)) {
        if (called.expression.getText() === 'console') return true;
        if (TAKES_SELECTORS.has(called.name.text)) return true;
      }
    }
  }
  return false;
}

export function findHardcoded(source: string, fileName: string): Hardcoded[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  const lines = source.split('\n');
  const ignored = new Set<number>();
  let block = false;
  lines.forEach((line, i) => {
    if (line.includes('i18n-ignore-start')) block = true;
    if (block || line.includes('i18n-ignore')) ignored.add(i + 1);
    if (line.includes('i18n-ignore-end')) block = false;
  });

  const found: Hardcoded[] = [];
  const report = (node: ts.Node, text: string) => {
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    if (!ignored.has(line)) found.push({ line, text: text.replace(/\s+/g, ' ').trim() });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      // Entities (`&ldquo;`) are punctuation, whatever their names are made of.
      const text = node.text.replace(/&#?\w+;/g, ' ');
      if (hasLetter(text)) report(node, text);
    } else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      if (READ.has(node.name.getText()) && hasLetter(node.initializer.text)) {
        report(node, node.initializer.text);
      }
      return;
    } else {
      const words = wordsOf(node);
      if (words !== null && looksLikeWords(words) && !notRead(node)) report(node, words);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
