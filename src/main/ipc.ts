import { BrowserWindow, ipcMain, shell } from "electron";
import { replyWith } from "../shared/ipc.ts";
import { ensureConfigFile } from "./config.ts";
import { type Launcher } from "./launcher.ts";
import {
  chooseFolder,
  getEmulatorOverview,
  locateRetroArch,
  rescanEmulators,
  setPlatformEmulator,
} from "./emulator/settings.ts";
import {
  validateLaunchRequest,
  validatePlatformEmulatorChange,
  validatePlatformQueries,
  validatePlatformQuery,
} from "./safety.ts";

const LAUNCH_STATE_CHANNEL = "romm:launch-state";

// Every handler answers through replyWith, so a failure reaches the page as the
// message the launcher wrote rather than as Electron's "Error invoking remote
// method" around a stringified error. See shared/ipc.ts.
export function registerIpc(launcher: Launcher): void {
  ipcMain.handle("romm:launch", (event, raw: unknown) =>
    replyWith(() => {
      const request = validateLaunchRequest(raw);
      // The session comes from the calling window, never from the request, so a
      // launcher can select its pairing against that window's account. The window
      // comes along too, so an emulator offer is a sheet on the page that asked
      // rather than a dialog from nowhere.
      return launcher.launch(
        request,
        event.sender.session,
        BrowserWindow.fromWebContents(event.sender),
      );
    }),
  );

  ipcMain.handle("romm:cancel", (_event, romId: unknown) =>
    replyWith(() => {
      if (typeof romId === "number" && Number.isInteger(romId)) {
        launcher.cancel(romId);
      }
    }),
  );

  ipcMain.handle("romm:platform-support", (_event, raw: unknown) =>
    replyWith(() => launcher.getPlatformSupport(validatePlatformQuery(raw))),
  );

  ipcMain.handle("romm:platform-support-all", (_event, raw: unknown) =>
    replyWith(() =>
      launcher.getPlatformSupportAll(validatePlatformQueries(raw)),
    ),
  );

  ipcMain.handle("romm:emulator-overview", (_event, raw: unknown) =>
    replyWith(() => getEmulatorOverview(validatePlatformQueries(raw))),
  );

  // The slug and the choice arrive as two arguments on the bridge and are
  // checked as one shape here.
  ipcMain.handle(
    "romm:set-platform-emulator",
    (_event, platformSlug: unknown, choice: unknown) =>
      replyWith(() =>
        setPlatformEmulator(
          validatePlatformEmulatorChange({ platformSlug, choice }),
        ),
      ),
  );

  ipcMain.handle("romm:rescan-emulators", () =>
    replyWith(() => rescanEmulators()),
  );

  ipcMain.handle("romm:locate-retroarch", (event) =>
    replyWith(() =>
      locateRetroArch(BrowserWindow.fromWebContents(event.sender)),
    ),
  );

  ipcMain.handle("romm:choose-emulator-folder", (event) =>
    replyWith(() => chooseFolder(BrowserWindow.fromWebContents(event.sender))),
  );

  ipcMain.handle("romm:open-settings", () =>
    replyWith(async () => {
      const target = await ensureConfigFile();
      // openPath does nothing when the OS has no handler for .json, which is
      // common on Windows, so fall back to revealing it in the file manager.
      const failure = await shell.openPath(target);
      if (failure) shell.showItemInFolder(target);
    }),
  );
}

/** Push launch progress to every open window. */
export function broadcastLaunchState(state: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue;
    window.webContents.send(LAUNCH_STATE_CHANNEL, state);
  }
}
