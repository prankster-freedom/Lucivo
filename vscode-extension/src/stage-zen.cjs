// VS Code 拡張版のステージ発表モードと Zen モード（全画面）の連動制御（#586）。
// Webview は sandbox iframe 内のため requestFullscreen() が通らない。発表モードの開始・終了を
// Webview から受け取り、VS Code の workbench.action.toggleZenMode を過不足なく呼び出す。
// vscode モジュールに依存しない純粋なコントローラとし、単体テストで直接検証する。

function createStageZenController(executeCommand) {
  const activePanels = new Set();
  let zenEntered = false;

  async function setActive(panelId, active) {
    if (active) {
      activePanels.add(panelId);
      if (!zenEntered) {
        zenEntered = true;
        await executeCommand('workbench.action.toggleZenMode');
      }
      return;
    }
    activePanels.delete(panelId);
    if (zenEntered && activePanels.size === 0) {
      zenEntered = false;
      await executeCommand('workbench.action.toggleZenMode');
    }
  }

  async function release(panelId) {
    await setActive(panelId, false);
  }

  return {
    setActive,
    release,
    isZenEntered: () => zenEntered,
    activeCount: () => activePanels.size
  };
}

module.exports = { createStageZenController };
