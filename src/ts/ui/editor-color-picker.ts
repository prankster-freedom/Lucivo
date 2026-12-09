/* ==========================================================================
   エディタ色ピッカー（FR-WORKSPACE-013, ARC-WORKSPACE-013）
   カーソル位置の既存カラーコード検出・置換、カラーコード挿入、
   および選択テキストへの文字色装飾（<span style="color: ...">）を提供する。
   ========================================================================== */

export type ColorInsertMode = 'hex' | 'span';

export interface HexMatch {
  start: number;
  end: number;
  raw: string;
  normalized: string;
}

export interface ColorEditResult {
  replaceStart: number;
  replaceEnd: number;
  replacement: string;
  caretPos: number;
}

export const EDITOR_COLOR_PRESETS = [
  '#2563EB', '#059669', '#D97706', '#DC2626',
  '#7C3AED', '#0891B2', '#DB2777', '#4F46E5',
  '#0F172A', '#475569', '#94A3B8', '#FFFFFF'
] as const;

export function normalizeHexColor(input: string): string | null {
  const trimmed = input.trim();
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(trimmed);
  if (!m) return null;
  const digits = m[1].toUpperCase();
  if (digits.length === 3 || digits.length === 4) {
    return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
  }
  if (digits.length === 8) {
    return `#${digits.slice(0, 6)}`;
  }
  return `#${digits}`;
}

export function isValidHexInput(input: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(input.trim());
}

export function findHexColorAtCursor(
  text: string,
  selStart: number,
  selEnd: number
): HexMatch | null {
  if (selStart !== selEnd) {
    const selected = text.slice(selStart, selEnd);
    const normalized = normalizeHexColor(selected);
    if (normalized) {
      return { start: selStart, end: selEnd, raw: selected, normalized };
    }
    return null;
  }

  const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const nextNl = text.indexOf('\n', selStart);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  const line = text.slice(lineStart, lineEnd);
  const offsetInLine = selStart - lineStart;

  const re = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    const mStart = match.index;
    const mEnd = mStart + match[0].length;
    if (offsetInLine >= mStart && offsetInLine <= mEnd) {
      const normalized = normalizeHexColor(match[0]);
      if (normalized) {
        return {
          start: lineStart + mStart,
          end: lineStart + mEnd,
          raw: match[0],
          normalized
        };
      }
    }
  }
  return null;
}

export function computeColorEdit(
  text: string,
  selStart: number,
  selEnd: number,
  colorHex: string,
  mode: ColorInsertMode
): ColorEditResult {
  const safeHex = isValidHexInput(colorHex) ? colorHex.trim().toUpperCase() : '#2563EB';
  const existing = findHexColorAtCursor(text, selStart, selEnd);
  if (existing) {
    return {
      replaceStart: existing.start,
      replaceEnd: existing.end,
      replacement: safeHex,
      caretPos: existing.start + safeHex.length
    };
  }

  if (mode === 'span') {
    const selected = text.slice(selStart, selEnd);
    const prefix = `<span style="color: ${safeHex}">`;
    const suffix = '</span>';
    const replacement = `${prefix}${selected}${suffix}`;
    const caretPos = selected.length > 0
      ? selStart + replacement.length
      : selStart + prefix.length;
    return {
      replaceStart: selStart,
      replaceEnd: selEnd,
      replacement,
      caretPos
    };
  }

  return {
    replaceStart: selStart,
    replaceEnd: selEnd,
    replacement: safeHex,
    caretPos: selStart + safeHex.length
  };
}

let currentColor = '#2563EB';
let preferredMode: ColorInsertMode = 'hex';
let activeEditMode: ColorInsertMode = 'hex';

function syncModeButtons(): void {
  document.querySelectorAll('.editor-color-mode-btn').forEach((el) => {
    const btn = el as HTMLButtonElement;
    const mode = btn.getAttribute('data-color-mode');
    const active = mode === activeEditMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function setPickerColor(hex: string): void {
  const normalized = normalizeHexColor(hex);
  const displayHex = isValidHexInput(hex) ? hex.trim().toUpperCase() : (normalized || '#2563EB');
  currentColor = displayHex;

  const swatch = document.getElementById('editor-color-swatch');
  if (swatch) swatch.style.background = displayHex;

  const nativeInput = document.getElementById('editor-color-native') as HTMLInputElement | null;
  if (nativeInput && normalized) nativeInput.value = normalized.toLowerCase();

  const hexInput = document.getElementById('editor-color-hex') as HTMLInputElement | null;
  if (hexInput && document.activeElement !== hexInput) {
    hexInput.value = displayHex;
  }
}

export function setEditorColorPickerDisabled(disabled: boolean): void {
  const btn = document.getElementById('btn-editor-color-picker') as HTMLButtonElement | null;
  if (btn) btn.disabled = disabled;
  if (disabled) closeColorPopover();
}

export function closeColorPopover(): void {
  const popover = document.getElementById('editor-color-popover');
  const btn = document.getElementById('btn-editor-color-picker');
  if (popover) popover.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function openColorPopover(): void {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  const popover = document.getElementById('editor-color-popover');
  const btn = document.getElementById('btn-editor-color-picker');
  if (!editor || !popover || !btn || editor.readOnly) return;

  const selStart = editor.selectionStart ?? 0;
  const selEnd = editor.selectionEnd ?? 0;
  const existing = findHexColorAtCursor(editor.value, selStart, selEnd);
  if (existing) {
    setPickerColor(existing.raw);
    activeEditMode = 'hex';
  } else if (selStart !== selEnd) {
    activeEditMode = 'span';
  } else {
    activeEditMode = preferredMode;
  }

  const hexInput = document.getElementById('editor-color-hex') as HTMLInputElement | null;
  if (hexInput) hexInput.value = currentColor;

  syncModeButtons();
  popover.classList.remove('hidden');
  btn.setAttribute('aria-expanded', 'true');
}

function applyColorToEditor(colorHex: string): void {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  if (!editor || editor.readOnly) return;

  const selStart = editor.selectionStart ?? 0;
  const selEnd = editor.selectionEnd ?? 0;
  const edit = computeColorEdit(editor.value, selStart, selEnd, colorHex, activeEditMode);

  editor.focus({ preventScroll: true });
  editor.setRangeText(edit.replacement, edit.replaceStart, edit.replaceEnd, 'end');
  editor.setSelectionRange(edit.caretPos, edit.caretPos);
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  closeColorPopover();
}

export function setupEditorColorPicker(): void {
  const btn = document.getElementById('btn-editor-color-picker') as HTMLButtonElement | null;
  const popover = document.getElementById('editor-color-popover');
  const presetsWrap = document.getElementById('editor-color-presets');
  const nativeInput = document.getElementById('editor-color-native') as HTMLInputElement | null;
  const hexInput = document.getElementById('editor-color-hex') as HTMLInputElement | null;
  const applyBtn = document.getElementById('btn-color-apply') as HTMLButtonElement | null;
  const closeBtn = document.getElementById('btn-color-close') as HTMLButtonElement | null;
  if (!btn || !popover || !presetsWrap) return;

  presetsWrap.innerHTML = EDITOR_COLOR_PRESETS.map(
    hex => `<button type="button" class="editor-color-preset" data-preset-color="${hex}" style="background:${hex}" title="${hex}" aria-label="${hex}"></button>`
  ).join('');

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (popover.classList.contains('hidden')) {
      openColorPopover();
    } else {
      closeColorPopover();
    }
  });

  popover.addEventListener('click', (e) => {
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    const presetBtn = target?.closest('.editor-color-preset') as HTMLElement | null;
    if (presetBtn) {
      const hex = presetBtn.getAttribute('data-preset-color');
      if (hex) {
        setPickerColor(hex);
        applyColorToEditor(hex);
      }
      return;
    }
    const modeBtn = target?.closest('.editor-color-mode-btn') as HTMLElement | null;
    if (modeBtn) {
      const mode = modeBtn.getAttribute('data-color-mode') as ColorInsertMode | null;
      if (mode === 'hex' || mode === 'span') {
        activeEditMode = mode;
        preferredMode = mode;
        syncModeButtons();
      }
    }
  });

  if (nativeInput) {
    nativeInput.addEventListener('input', () => {
      setPickerColor(nativeInput.value);
      if (hexInput) hexInput.value = currentColor;
    });
  }

  if (hexInput) {
    hexInput.addEventListener('input', () => {
      if (isValidHexInput(hexInput.value)) {
        setPickerColor(hexInput.value);
      }
    });
    hexInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && isValidHexInput(hexInput.value)) {
        e.preventDefault();
        setPickerColor(hexInput.value);
        applyColorToEditor(hexInput.value);
      }
    });
  }

  if (applyBtn) {
    applyBtn.addEventListener('click', () => {
      const val = hexInput && isValidHexInput(hexInput.value) ? hexInput.value : currentColor;
      setPickerColor(val);
      applyColorToEditor(val);
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeColorPopover());
  }

  document.addEventListener('click', (e) => {
    if (popover.classList.contains('hidden')) return;
    if (!popover.contains(e.target as Node) && e.target !== btn) {
      closeColorPopover();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.classList.contains('hidden')) {
      closeColorPopover();
      btn.focus();
    }
  });
}
