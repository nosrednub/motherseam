// In-page dialogs, in place of the browser's alert / confirm / prompt (which embedded pages, like a
// shared artifact, usually block) and file downloads/uploads (likewise). Each one is a small panel
// over the game; the game hears no keys or clicks while it's open.

import type { Input } from '@games/engine';

let input: Input | null = null;
/** The artifact viewer blocks every download, so there it's Copy only. */
const CAN_DOWNLOAD = import.meta.env.MODE !== 'artifact';
let open = 0;

/** Hook the dialogs up to the game's input so it pauses while one is showing. */
export function bindDialogs(i: Input) {
  input = i;
}

export function dialogOpen(): boolean {
  return open > 0;
}

const CSS = `
.lr-dialog-back { position: fixed; inset: 0; background: rgba(4,4,12,0.72); display: flex; align-items: center; justify-content: center; z-index: 10; padding: 16px; box-sizing: border-box; }
.lr-dialog { background: var(--lr-panel, #14142a); color: var(--lr-text, #fff4c0); border: 2px solid var(--lr-edge, #d8b040); box-shadow: 0 0 0 2px #000, 0 8px 32px rgba(0,0,0,0.6);
  font: 14px/1.45 ui-monospace, Menlo, Consolas, monospace; padding: 16px; width: min(520px, 100%); box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; }
.lr-dialog h2 { margin: 0; font-size: 15px; color: var(--lr-title, #ffe080); letter-spacing: 0.05em; text-transform: uppercase; }
.lr-dialog p { margin: 0; white-space: pre-wrap; }
.lr-dialog input, .lr-dialog textarea { font: 13px/1.4 ui-monospace, Menlo, Consolas, monospace; background: #07070f; color: #e8e8f8; border: 1px solid #50507a; padding: 6px 8px; box-sizing: border-box; width: 100%; }
.lr-dialog textarea { height: min(260px, 40vh); resize: vertical; }
.lr-dialog .row { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; align-items: center; }
.lr-dialog .note { margin-right: auto; color: #80ffb0; font-size: 12px; }
.lr-dialog button { font: inherit; font-size: 13px; background: #2a2a48; color: #fff4c0; border: 1px solid #6a6a9a; padding: 5px 14px; cursor: pointer; }
.lr-dialog button:hover, .lr-dialog button:focus-visible { background: #3a3a64; outline: none; border-color: #d8b040; }
.lr-dialog button.main { background: #5a4a14; border-color: #d8b040; }
`;

interface Button {
  label: string;
  main?: boolean;
  /** Return false to keep the dialog open. */
  act: () => boolean | void;
}

/** Build and show a dialog; `close` takes it down again. */
function show(title: string, build: (box: HTMLDivElement, close: () => void) => Button[], onEscape: () => void): void {
  if (!document.getElementById('lr-dialog-css')) {
    const style = document.createElement('style');
    style.id = 'lr-dialog-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  open++;
  if (input) input.suspended = true;
  const back = document.createElement('div');
  back.className = 'lr-dialog-back';
  const box = document.createElement('div');
  box.className = 'lr-dialog';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const h = document.createElement('h2');
  h.textContent = title;
  box.appendChild(h);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    open--;
    // let the key that closed it finish before the game listens again
    setTimeout(() => {
      if (input && !open) input.suspended = false;
    }, 0);
  };
  const buttons = build(box, close);
  const row = document.createElement('div');
  row.className = 'row';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.textContent = b.label;
    if (b.main) el.className = 'main';
    el.onclick = () => {
      if (b.act() !== false) close();
    };
    row.appendChild(el);
  }
  box.appendChild(row);
  back.appendChild(box);
  back.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onEscape();
      close();
    } else if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLButtonElement)) {
      const main = buttons.find((b) => b.main);
      if (main) {
        e.preventDefault();
        if (main.act() !== false) close();
      }
    }
  });
  back.addEventListener('mousedown', (e) => e.stopPropagation());
  document.body.appendChild(back);
  (box.querySelector('input, textarea') as HTMLElement | null ?? row.querySelector('button.main') as HTMLElement | null ?? row.querySelector('button'))?.focus();
}

function text(box: HTMLElement, message: string) {
  const p = document.createElement('p');
  p.textContent = message;
  box.appendChild(p);
}

/** A message with an OK button. */
export function tell(title: string, message: string): Promise<void> {
  return new Promise((done) =>
    show(title, (box) => {
      text(box, message);
      return [{ label: 'OK', main: true, act: () => done() }];
    }, () => done()),
  );
}

/** Yes or no. Resolves true for yes. */
export function ask(title: string, message: string, yes = 'OK', no = 'Cancel'): Promise<boolean> {
  return new Promise((done) =>
    show(title, (box) => {
      text(box, message);
      return [
        { label: no, act: () => done(false) },
        { label: yes, main: true, act: () => done(true) },
      ];
    }, () => done(false)),
  );
}

/** A line of text. Resolves null if cancelled. */
export function askText(title: string, message: string, initial = '', maxLength = 60): Promise<string | null> {
  return new Promise((done) =>
    show(title, (box) => {
      if (message) text(box, message);
      const field = document.createElement('input');
      field.value = initial;
      field.maxLength = maxLength;
      box.appendChild(field);
      setTimeout(() => field.select(), 0);
      return [
        { label: 'Cancel', act: () => done(null) },
        { label: 'OK', main: true, act: () => done(field.value) },
      ];
    }, () => done(null)),
  );
}

/**
 * Hand some text (a level, a set of fixes) to the player: download it as a file where the page
 * allows that, or copy it - the text is shown too, so it can always be selected by hand.
 */
export function giveText(title: string, message: string, filename: string, content: string): Promise<void> {
  return new Promise((done) =>
    show(title, (box) => {
      text(box, `${message} ${CAN_DOWNLOAD ? 'Copy the text, or download it as a file.' : 'Copy the text and keep it somewhere safe.'}`);
      const area = document.createElement('textarea');
      area.value = content;
      area.readOnly = true;
      box.appendChild(area);
      const note = document.createElement('span');
      note.className = 'note';
      const say = (s: string) => (note.textContent = s);
      setTimeout(() => {
        area.focus();
        area.select();
      }, 0);
      const buttons: Button[] = [
        {
          label: 'Copy',
          act: () => {
            area.select();
            const fallback = () => say(document.execCommand?.('copy') ? 'Copied.' : 'Select the text and copy it.');
            if (navigator.clipboard?.writeText) navigator.clipboard.writeText(content).then(() => say('Copied.'), fallback);
            else fallback();
            return false;
          },
        },
        ...(CAN_DOWNLOAD ? [{
          label: 'Download',
          act: () => {
            try {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
              a.download = filename;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              say(`Saving ${filename}... (if nothing appears, use Copy)`);
            } catch {
              say('Downloads are blocked here - use Copy.');
            }
            return false;
          },
        }] : []),
        { label: 'Done', main: true, act: () => done() },
      ];
      // the note sits at the left of the button row
      setTimeout(() => box.querySelector('.row')?.prepend(note), 0);
      return buttons;
    }, () => done()),
  );
}

/** Get some text from the player: pasted in, or read from a file they pick. Resolves null if cancelled. */
export function takeText(title: string, message: string): Promise<string | null> {
  return new Promise((done) =>
    show(title, (box) => {
      text(box, message);
      const area = document.createElement('textarea');
      area.placeholder = 'Paste here';
      box.appendChild(area);
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = '.json,application/json,text/plain';
      file.style.display = 'none';
      file.onchange = async () => {
        const f = file.files?.[0];
        if (f) area.value = await f.text();
      };
      box.appendChild(file);
      return [
        { label: 'Choose file...', act: () => (file.click(), false) },
        { label: 'Cancel', act: () => done(null) },
        { label: 'Load', main: true, act: () => done(area.value.trim() || null) },
      ];
    }, () => done(null)),
  );
}
