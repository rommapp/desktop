// The IO behind the settings page: it reads this machine, writes the user's
// picks to the config, and asks the system's own pickers for a path.
//
// The decisions are in overview.ts and resolve.ts, which never reach Electron
// and so can be tested. This is the outer layer that does.
//
// Nothing here takes a path or an argument from the renderer. A pick names an
// emulator, and a path comes only from a picker the main process opens.

import { BrowserWindow, dialog } from "electron";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { loadConfig, updateConfig } from "../config.ts";
import {
  type EmulatorOverview,
  LaunchError,
  type PlatformEmulatorChoice,
  type PlatformSupportQuery,
} from "../../shared/types.ts";
import { type PlatformEmulatorChange } from "../safety.ts";
import { canChooseEmulatorFolder, chooseEmulatorFolder } from "./folder-picker.ts";
import { buildEmulatorOverview } from "./overview.ts";
import {
  coreFileExtension,
  coreFileName,
  isSafeCoreName,
} from "./resolve.ts";
import {
  detectStandalone,
  emulatorForPlatform,
  resetStandaloneDetection,
} from "./standalone.ts";

/** A slug becomes a key in the config file, so it is held to what RomM's own
 *  slugs look like rather than whatever the page sent. */
const SAFE_SLUG = /^[a-z0-9][a-z0-9_.-]{0,63}$/;

function countCores(directory: string | null): number | null {
  if (!directory) return null;
  const suffix = `_libretro.${coreFileExtension()}`;
  try {
    return readdirSync(directory).filter((name) => name.endsWith(suffix))
      .length;
  } catch {
    return null;
  }
}

export async function getEmulatorOverview(
  queries: PlatformSupportQuery[],
): Promise<EmulatorOverview> {
  const config = await loadConfig();
  const coresPath = config.retroarchCoresPath;
  return buildEmulatorOverview(
    {
      config,
      // Read afresh: this is the page that answers "did it notice my install".
      detected: detectStandalone(
        process.platform,
        homedir(),
        process.env,
        existsSync,
        undefined,
        undefined,
        config.emulatorsBasePath,
      ),
      coreInstalled: (core) =>
        coresPath !== null && existsSync(join(coresPath, coreFileName(core))),
      retroarchPresent: Boolean(
        config.retroarchPath && existsSync(config.retroarchPath),
      ),
      coreCount: countCores(coresPath),
      canChooseFolder: canChooseEmulatorFolder(),
    },
    queries,
  );
}

/** The gate for a pick, where it turns into something the launch acts on.
 *  safety.ts has already checked its shape. */
function assertUsableChoice(
  platformSlug: string,
  choice: PlatformEmulatorChoice,
): void {
  if (choice.kind === "retroarch" && !isSafeCoreName(choice.core)) {
    throw new LaunchError("invalid-request", "That is not a libretro core name.");
  }
  if (
    choice.kind === "standalone" &&
    emulatorForPlatform(platformSlug) !== choice.emulatorId
  ) {
    throw new LaunchError(
      "invalid-request",
      "That emulator does not run this platform.",
    );
  }
}

export async function setPlatformEmulator(
  change: PlatformEmulatorChange,
): Promise<void> {
  const slug = change.platformSlug.toLowerCase();
  if (!SAFE_SLUG.test(slug)) {
    throw new LaunchError("invalid-request", "That is not a platform slug.");
  }
  if (change.choice) assertUsableChoice(slug, change.choice);

  // Read-modify-write, because updateConfig merges one level deep and would
  // replace every other platform's pick with this one. The table is also hand
  // editable, so a value that is not a plain object is started over.
  const current: unknown = (await loadConfig()).platformEmulators;
  const next: Record<string, PlatformEmulatorChoice> =
    typeof current === "object" && current !== null && !Array.isArray(current)
      ? { ...(current as Record<string, PlatformEmulatorChoice>) }
      : {};
  // Drop whichever casing was there before, so one platform never has two keys.
  for (const key of Object.keys(next)) {
    if (key.toLowerCase() === slug) delete next[key];
  }
  if (change.choice) next[slug] = change.choice;
  await updateConfig({ platformEmulators: next });
}

export function rescanEmulators(): void {
  resetStandaloneDetection();
}

/**
 * Ask for RetroArch's executable and save it as `retroarchPath`.
 *
 * True only when one was saved. The name is checked as a sanity gate against
 * picking the wrong file, not as security: the path came from the user's own
 * picker, and it is only ever run as the RetroArch the user said it was.
 */
export async function locateRetroArch(
  parent: BrowserWindow | null,
): Promise<boolean> {
  const options: Electron.OpenDialogOptions = {
    title: "Choose the RetroArch executable",
    buttonLabel: "Use this RetroArch",
    properties: ["openFile"],
  };
  const { canceled, filePaths } = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  const file = filePaths[0];
  if (canceled || !file) return false;

  let isFile: boolean;
  try {
    isFile = statSync(file).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile || !basename(file).toLowerCase().includes("retroarch")) {
    const message = {
      type: "warning" as const,
      title: "That does not look like RetroArch",
      message: `${basename(file)} is not a RetroArch executable.`,
      detail:
        "Choose retroarch.exe on Windows, the RetroArch app's binary on macOS, or the retroarch file on Linux.",
    };
    if (parent) await dialog.showMessageBox(parent, message);
    else await dialog.showMessageBox(message);
    return false;
  }
  await updateConfig({ retroarchPath: file });
  return true;
}

export function chooseFolder(parent: BrowserWindow | null): Promise<boolean> {
  return chooseEmulatorFolder(parent, null);
}
