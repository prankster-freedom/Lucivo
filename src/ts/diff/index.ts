// 遅延バンドル js/diff.js のエントリーポイント（ARC-DIFF-001）。
import type { DiffHost, DiffInput, LucivoDiffApi } from './contract';
import { DiffViewController } from './view';

const controller = new DiffViewController();

const api: LucivoDiffApi = {
  configure(host: DiffHost) {
    controller.configure(host);
  },
  open(input: DiffInput) {
    return controller.open(input);
  },
  update(input: DiffInput, opts?: { preserveScroll?: boolean }) {
    return controller.update(input, opts);
  },
  close() {
    controller.close();
  },
  isOpen() {
    return controller.isOpen();
  },
  refreshTheme() {
    controller.refreshTheme();
  },
  refreshLang() {
    controller.refreshLang();
  }
};

window.LucivoDiff = api;
