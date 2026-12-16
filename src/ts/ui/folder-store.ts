import { DROPPABLE_FILE_PATTERN, runtime } from './state';
import { t } from '../i18n';

export const FOLDER_FILE_LIMIT = 2000;
export const FOLDER_DEPTH_LIMIT = 12;

// 同梱サンプルのフォルダ（index.html からの相対パス）と、サンプルのファイル名（DD-FILEIO-053）
export const SAMPLES_DIR = 'samples';
export const BUNDLED_SAMPLES = [
  'visual-sample.md',
  'notation_sample.md',
  'notation_sample_extra1.md',
  'notation-extra-01-headings.md',
  'notation-extra-02-links.md',
  'notation-extra-03-emphasis-code.md',
  'notation-extra-04-lists.md',
  'notation-extra-05-blockquotes.md',
  'notation-extra-06-code-blocks.md',
  'notation-extra-07-escapes-entities.md',
  'notation-extra-08-tables.md',
  'notation-extra-09-html-semantics.md',
  'notation-extra-10-inline-styles.md',
  'notation-extra-11-footnotes.md',
  'notation-extra-12-emoji.md',
  'notation-extra-13-github-alerts.md',
  'notation-extra-14-images-links.md',
  'notation-extra-15-directory-tree.md',
  'notation-extra-16-math-plots.md',
  'notation-extra-17-git-graph.md',
  'museum-walk-sample.md',
  'color-museum-sample.md',
  'print-sample.md',
  'sample-Structurizr.md',
  'visual-sample.en.md',
  'notation_sample.en.md',
  'notation_sample_extra1.en.md',
  'notation-extra-01-headings.en.md',
  'notation-extra-02-links.en.md',
  'notation-extra-03-emphasis-code.en.md',
  'notation-extra-04-lists.en.md',
  'notation-extra-05-blockquotes.en.md',
  'notation-extra-06-code-blocks.en.md',
  'notation-extra-07-escapes-entities.en.md',
  'notation-extra-08-tables.en.md',
  'notation-extra-09-html-semantics.en.md',
  'notation-extra-10-inline-styles.en.md',
  'notation-extra-11-footnotes.en.md',
  'notation-extra-12-emoji.en.md',
  'notation-extra-13-github-alerts.en.md',
  'notation-extra-14-images-links.en.md',
  'notation-extra-15-directory-tree.en.md',
  'notation-extra-16-math-plots.en.md',
  'notation-extra-17-git-graph.en.md',
  'museum-walk-sample.en.md',
  'color-museum-sample.en.md',
  'print-sample.en.md',
  'sample-Structurizr.en.md'
];

export interface FolderFileEntry {
  path: string;
  name: string;
  dir: string;
}

export interface OpenedFolder {
  name: string;
  files: FolderFileEntry[];
  truncated: boolean;
  hasLiveHandle?: boolean;
  isRemote?: boolean;
  remoteTreeUrl?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getFile: (path: string) => Promise<any>;
  listDir?: (dirPath: string) => Promise<string[]>;
  getImageUrl?: (path: string) => string;
}

// フォルダの画像のパス → blob URL（読み込み中は Promise）（DD-FILEIO-050）
export const folderImageUrls = new Map<string, string | null | Promise<string | null>>();

// 隠しフォルダ（. で始まる）と、依存パッケージの置き場は、たどらない
export function isSkippedFolderName(name: string): boolean {
  return name.startsWith('.') || name === 'node_modules';
}

export function folderDirOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

// base（フォルダの中のフォルダのパス）から見た相対パスを、フォルダの中のパスにする。フォルダの外へ出るときは null（DD-FILEIO-050）
export function resolveFolderPath(base: string, src: string): string | null {
  let rel = String(src).split(/[?#]/)[0].replace(/\\/g, '/');
  try {
    rel = decodeURIComponent(rel);
  } catch (_) {
    // % の並びが壊れているときは、書いたままのパスで探す
  }
  const parts = base ? base.split('/') : [];
  for (const seg of rel.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.length ? parts.join('/') : null;
}

export function sortFolderFiles<T extends FolderFileEntry>(files: T[]): T[] {
  const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
  // フォルダの直下のファイルを先に、その後はサブフォルダのパスの順、同じフォルダの中は名前の順
  return files.sort((a, b) => (a.dir === '' ? 0 : 1) - (b.dir === '' ? 0 : 1)
    || collator.compare(a.dir, b.dir) || collator.compare(a.name, b.name));
}

// File System Access API のハンドルから、Markdown ファイルを集める（DD-FILEIO-042）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function scanDirectoryHandle(root: any): Promise<{ files: FolderFileEntry[]; truncated: boolean }> {
  const files: FolderFileEntry[] = [];
  let truncated = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = async (dir: any, prefix: string, depth: number) => {
    for await (const [name, handle] of dir.entries()) {
      if (files.length >= FOLDER_FILE_LIMIT) {
        truncated = true;
        return;
      }
      const path = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        if (!isSkippedFolderName(name) && depth < FOLDER_DEPTH_LIMIT) await walk(handle, path, depth + 1);
      } else if (DROPPABLE_FILE_PATTERN.test(name)) {
        files.push({ path, name, dir: prefix });
      }
    }
  };
  await walk(root, '', 0);
  return { files: sortFolderFiles(files), truncated };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function makeHandleFolder(root: any, scan: { files: FolderFileEntry[]; truncated: boolean }): OpenedFolder {
  return {
    name: root.name,
    hasLiveHandle: true,
    files: scan.files,
    truncated: scan.truncated,
    async getFile(path: string) {
      try {
        const segs = path.split('/');
        let dir = root;
        for (const seg of segs.slice(0, -1)) dir = await dir.getDirectoryHandle(seg);
        return await (await dir.getFileHandle(segs[segs.length - 1])).getFile();
      } catch (_) {
        return null;
      }
    },
    async listDir(dirPath: string) {
      try {
        const segs = dirPath ? dirPath.split('/').filter(Boolean) : [];
        let dir = root;
        for (const seg of segs) {
          if (isSkippedFolderName(seg)) return [];
          dir = await dir.getDirectoryHandle(seg);
        }
        const entries: string[] = [];
        for await (const [name, handle] of dir.entries()) {
          if (handle.kind === 'file' && !isSkippedFolderName(name)) {
            entries.push(name);
          }
        }
        return entries.sort();
      } catch (_) {
        return [];
      }
    }
  };
}

// <input webkitdirectory> で選んだファイルの一覧から作る。webkitRelativePath の先頭はフォルダの名前（DD-FILEIO-041）
export function makeInputFolder(fileList: Iterable<File>): OpenedFolder {
  const all = new Map<string, File>();
  let name = '';
  for (const file of fileList) {
    const segs = (file.webkitRelativePath || file.name).split('/');
    if (!name) name = segs.length > 1 ? segs[0] : '';
    const inner = segs.length > 1 ? segs.slice(1) : segs;
    if (inner.slice(0, -1).some(isSkippedFolderName)) continue;
    all.set(inner.join('/'), file);
  }
  const files: FolderFileEntry[] = [];
  for (const [path, file] of all) {
    if (DROPPABLE_FILE_PATTERN.test(file.name)) files.push({ path, name: file.name, dir: folderDirOf(path) });
  }
  const truncated = files.length > FOLDER_FILE_LIMIT;
  return {
    name: name || t('folder.defaultName'),
    files: sortFolderFiles(files).slice(0, FOLDER_FILE_LIMIT),
    truncated,
    async getFile(path: string) {
      return all.get(path) || null;
    },
    async listDir(dirPath: string) {
      const prefix = dirPath ? `${dirPath}/` : '';
      const entries: string[] = [];
      for (const path of all.keys()) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length);
        if (rest && !rest.includes('/')) entries.push(rest);
      }
      return entries.sort();
    }
  };
}

// webkitGetAsEntry() のエントリ（フォルダ）からファイルを再帰的に集める（DD-FILEIO-030）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function scanEntryDirectory(rootEntry: any): Promise<File[]> {
  const files: File[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = async (dirEntry: any, prefix: string, depth: number) => {
    const reader = dirEntry.createReader();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const readBatch = () => new Promise<any[]>((resolve, reject) => reader.readEntries(resolve, reject));
    while (true) {
      if (files.length >= FOLDER_FILE_LIMIT) break;
      const entries = await readBatch();
      if (!entries || !entries.length) break;
      for (const ent of entries) {
        if (files.length >= FOLDER_FILE_LIMIT) break;
        const path = prefix ? `${prefix}/${ent.name}` : ent.name;
        if (ent.isDirectory) {
          if (!isSkippedFolderName(ent.name) && depth < FOLDER_DEPTH_LIMIT) {
            await walk(ent, path, depth + 1);
          }
        } else if (ent.isFile) {
          const file = await new Promise<File>((resolve, reject) => ent.file(resolve, reject));
          try {
            Object.defineProperty(file, 'webkitRelativePath', {
              value: `${rootEntry.name}/${path}`,
              configurable: true
            });
          } catch (_) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (file as any).webkitRelativePath = `${rootEntry.name}/${path}`;
          }
          files.push(file);
        }
      }
    }
  };
  await walk(rootEntry, '', 0);
  return files;
}

export function getFolderImageUrl(folder: OpenedFolder, path: string): Promise<string | null> {
  if (!folderImageUrls.has(path)) {
    if (typeof folder.getImageUrl === 'function') {
      const url = folder.getImageUrl(path);
      folderImageUrls.set(path, url);
      return Promise.resolve(url);
    }
    folderImageUrls.set(path, folder.getFile(path).then((file: Blob | null) => {
      const url = file ? URL.createObjectURL(file) : null;
      // 読み込み中に別のフォルダに替わったら、作った URL を捨てる
      if (folder !== runtime.openedFolder) {
        if (url) URL.revokeObjectURL(url);
        return null;
      }
      folderImageUrls.set(path, url);
      return url;
    }));
  }
  return Promise.resolve(folderImageUrls.get(path) ?? null);
}

export function clearFolderImageUrls(): void {
  folderImageUrls.forEach(url => {
    if (typeof url === 'string') URL.revokeObjectURL(url);
  });
  folderImageUrls.clear();
}

/**
 * フォルダ開時に現在の文書からの相対テキストファイル（外部レイアウト JSON 等）を安全に読み込む（DD-MERMAID-104）。
 * パストラバーサル（フォルダ外脱出）は resolveFolderPath で拒否する。
 */
export async function loadFolderTextFile(relTarget: string): Promise<string | undefined> {
  const folder = runtime.openedFolder;
  const currentPath = runtime.currentFolderPath;
  if (!folder || currentPath === null || typeof folder.getFile !== 'function') {
    return undefined;
  }
  const trimmed = String(relTarget || '').trim();
  if (!trimmed) return undefined;
  const baseDir = folderDirOf(currentPath);
  const resolved = resolveFolderPath(baseDir, trimmed);
  if (!resolved) {
    return undefined;
  }
  try {
    const file = await folder.getFile(resolved);
    if (!file) return undefined;
    if (typeof file.arrayBuffer === 'function') {
      const buf = await file.arrayBuffer();
      return new TextDecoder('utf-8').decode(buf);
    }
    if (typeof file.text === 'function') {
      return await file.text();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * フォルダ開時に Structurizr 手動配置用の workspace.json（または layout= 指定パス）を読み込む（DD-STRUCTURIZR-022）。
 * リモート GitHub フォルダでは不要な 404 通信を避けるため layoutPath が明示された場合のみ取得する。
 */
export async function loadFolderWorkspaceJson(layoutPath?: string): Promise<string | undefined> {
  const folder = runtime.openedFolder;
  if (!folder) return undefined;
  const explicit = typeof layoutPath === 'string' && layoutPath.trim().length > 0;
  if (folder.isRemote && !explicit) {
    return undefined;
  }
  return loadFolderTextFile(explicit ? layoutPath!.trim() : 'workspace.json');
}

/**
 * フォルダ開時に Mermaid 手動配置用の `<base>.lucivo-layout.json`（または明示 `layout=` パス）を読み込む（DD-MERMAID-104）。
 * リモート GitHub フォルダでは不要な 404 通信を避けるため layoutPath が明示された場合のみ取得する。
 */
export async function loadFolderMermaidLayoutJson(
  layoutPath: string | undefined,
  defaultFileName: string
): Promise<string | undefined> {
  const folder = runtime.openedFolder;
  if (!folder) return undefined;
  const explicit = typeof layoutPath === 'string' && layoutPath.trim().length > 0;
  if (folder.isRemote && !explicit) {
    return undefined;
  }
  return loadFolderTextFile(explicit ? layoutPath!.trim() : defaultFileName);
}

/**
 * フォルダ開時に Structurizr ローカル !include / !docs / !adrs 用のファイル解決器を生成する（DD-STRUCTURIZR-024）。
 * 単一ファイル閲覧時およびリモート GitHub フォルダではオフライン完結原則（NFR-001）により undefined を返す。
 */
export function createFolderStructurizrFileResolver(): {
  baseDir: string;
  readFile: (resolvedPath: string) => Promise<string | null>;
  listDir: (resolvedDir: string) => Promise<string[]>;
} | undefined {
  const folder = runtime.openedFolder;
  const currentPath = runtime.currentFolderPath;
  if (!folder || folder.isRemote || currentPath === null || typeof folder.getFile !== 'function') {
    return undefined;
  }
  const baseDir = folderDirOf(currentPath);
  return {
    baseDir,
    async readFile(resolvedPath: string): Promise<string | null> {
      try {
        const file = await folder.getFile(resolvedPath);
        if (!file) return null;
        if (typeof file.arrayBuffer === 'function') {
          const buf = await file.arrayBuffer();
          return new TextDecoder('utf-8').decode(buf);
        }
        if (typeof file.text === 'function') {
          return await file.text();
        }
        return null;
      } catch {
        return null;
      }
    },
    async listDir(resolvedDir: string): Promise<string[]> {
      if (typeof folder.listDir !== 'function') return [];
      try {
        return await folder.listDir(resolvedDir);
      } catch {
        return [];
      }
    }
  };
}


