// What the settings page shows: which emulators this machine has, and what each
// platform would launch with and why.
//
// The answer is read off the resolver rather than worked out beside it. A page
// that re-derived "what would run" would drift from the launch the first time
// resolveLaunch changed, and the user would be told one thing and shown
// another. So each platform is resolved with the same call a launch makes,
// treating a core that can be downloaded as present, and the option that came
// out is what gets reported.
//
// Free of Electron imports so it can be tested. The IO (reading the config,
// listing the cores directory, the dialogs) lives in settings.ts.

import {
  type DesktopConfig,
  type EmulatorAvailability,
  type EmulatorOption,
  type EmulatorOverview,
  type EmulatorStatus,
  type PlatformEmulatorOverview,
  type PlatformSupportQuery,
} from "../../shared/types.ts";
import { isWithin } from "../safety.ts";
import { resolveSavePaths } from "../saves/paths.ts";
import {
  applyCorePreference,
  choiceFor,
  isSafeCoreName,
  resolveLaunch,
} from "./resolve.ts";
import {
  type DetectedEmulator,
  STANDALONE_EMULATORS,
  emulatorForPlatform,
  standaloneLabel,
} from "./standalone.ts";

/** What the caller has already read off this machine. Everything that touches
 *  the disk is passed in, so a test decides what is installed. */
export interface OverviewFacts {
  config: DesktopConfig;
  /** The standalone emulators this machine has, from detectStandalone. */
  detected: DetectedEmulator[];
  /** Whether the libretro core of this name is in the cores directory. */
  coreInstalled: (core: string) => boolean;
  /** Whether the RetroArch executable named by the config is on disk. */
  retroarchPresent: boolean;
  /** How many cores the cores directory holds, or null when it cannot be read. */
  coreCount: number | null;
  /** Whether choosing an emulator folder does anything on this system. */
  canChooseFolder: boolean;
}

export function retroarchOptionId(core: string): string {
  return `retroarch:${core}`;
}

export function standaloneOptionId(emulatorId: string): string {
  return `standalone:${emulatorId}`;
}

function coreAvailability(
  facts: OverviewFacts,
  core: string,
): EmulatorAvailability {
  if (!facts.retroarchPresent) return "missing";
  if (facts.coreInstalled(core)) return "installed";
  // The same condition under which a launch fetches it: see ensureCore.
  return facts.config.autoInstallCores && facts.config.retroarchCoresPath
    ? "downloadable"
    : "missing";
}

function coreOption(facts: OverviewFacts, core: string): EmulatorOption {
  return {
    id: retroarchOptionId(core),
    kind: "retroarch",
    label: "RetroArch",
    core,
    availability: coreAvailability(facts, core),
  };
}

function standaloneOption(
  facts: OverviewFacts,
  emulatorId: string,
): EmulatorOption {
  const installed = facts.detected.some(
    ({ emulator }) => emulator.id === emulatorId,
  );
  return {
    id: standaloneOptionId(emulatorId),
    kind: "standalone",
    label: standaloneLabel(emulatorId) ?? emulatorId,
    emulatorId,
    availability: installed ? "installed" : "missing",
  };
}

/** Every option a platform offers: the standalone emulator that serves it, if
 *  there is one, then each core the frontend named, in its order. */
function optionsFor(
  facts: OverviewFacts,
  query: PlatformSupportQuery,
): EmulatorOption[] {
  const options: EmulatorOption[] = [];
  const standalone = emulatorForPlatform(query.platformSlug);
  if (standalone) options.push(standaloneOption(facts, standalone));

  const cores = new Set(query.cores.filter(isSafeCoreName));
  // A core the user already picked stays listed even when RomM's map no longer
  // names it, or the radio would have nothing to show as selected.
  const choice = choiceFor(facts.config, query.platformSlug);
  if (choice?.kind === "retroarch") cores.add(choice.core);
  for (const core of cores) options.push(coreOption(facts, core));
  return options;
}

function overviewFor(
  facts: OverviewFacts,
  query: PlatformSupportQuery,
): PlatformEmulatorOverview {
  const { config } = facts;
  const slug = query.platformSlug.toLowerCase();

  // A hand-written row outranks everything, so the page reports it and offers
  // no choice that could not take effect.
  const row = config.emulators.find(
    (entry) => entry.platformSlug.toLowerCase() === slug,
  );
  if (row) {
    const rowLabel = row.label ?? row.command;
    return {
      source: "config-row",
      selected: null,
      rowLabel,
      chosen: null,
      options: [],
      why: `A row in the config file runs ${rowLabel} for this platform, and it overrides anything chosen here.`,
    };
  }

  const options = optionsFor(facts, query);
  const choice = choiceFor(config, query.platformSlug);
  const chosen =
    choice === null
      ? null
      : choice.kind === "retroarch"
        ? retroarchOptionId(choice.core)
        : standaloneOptionId(choice.emulatorId);

  let selected: EmulatorOption | null = null;
  let launchError: string | null = null;
  try {
    const launch = resolveLaunch({
      config,
      platformSlug: query.platformSlug,
      cores: applyCorePreference(config, query.platformSlug, query.cores),
      romPath: "",
      savePaths: resolveSavePaths(config.saveDataPath, 0, "probe"),
      assumeMissingCoreInstalled: true,
    });
    if (launch.builtIn) {
      selected = coreOption(facts, launch.core ?? "");
    } else if (
      launch.emulatorId &&
      facts.detected.some(({ emulator }) => emulator.id === launch.emulatorId)
    ) {
      selected = standaloneOption(facts, launch.emulatorId);
    } else {
      // A catch-all `*` row. It is the user's own, so say so instead of
      // pretending it is an option they can pick between.
      return {
        source: "config-row",
        selected: null,
        rowLabel: launch.label,
        chosen,
        options,
        why: `A catch-all row in the config file runs ${launch.label} for platforms without a row of their own. Pick something here to use it for this platform instead.`,
      };
    }
  } catch (error) {
    launchError = error instanceof Error ? error.message : String(error);
  }

  if (!selected) {
    return {
      source: "none",
      selected: null,
      chosen,
      options,
      why: launchError ?? "Nothing is installed that can launch this platform.",
    };
  }

  // The pick is honoured when it is what resolved. When it is not, the launch is
  // running something else for now, and the user should be told why instead of
  // seeing a selection that does nothing.
  if (chosen !== null && selected.id !== chosen) {
    const wanted = options.find((option) => option.id === chosen);
    return {
      source: "chosen",
      selected,
      chosen,
      options,
      why: `${wanted?.label ?? "The emulator you chose"} is not installed, so ${selected.label} runs until it is.`,
    };
  }
  if (chosen !== null) {
    return {
      source: "chosen",
      selected,
      chosen,
      options,
      why: `You chose ${describe(selected)}.${availabilityNote(selected)}`,
    };
  }
  return {
    source: "auto",
    selected,
    chosen: null,
    options,
    why: autoReason(selected),
  };
}

function describe(option: EmulatorOption): string {
  return option.core ? `${option.label} with the ${option.core} core` : option.label;
}

function availabilityNote(option: EmulatorOption): string {
  return option.availability === "downloadable"
    ? " RomM Desktop downloads the core the first time you play."
    : "";
}

function autoReason(option: EmulatorOption): string {
  if (option.kind === "standalone") {
    return `Auto picked ${option.label} because it is installed.`;
  }
  if (option.availability === "downloadable") {
    return `Auto picked ${describe(option)}, the first of RomM's suggestions for this platform. It is downloaded the first time you play.`;
  }
  return `Auto picked ${describe(option)}, the first of RomM's suggestions that is installed.`;
}

function statusOf(
  facts: OverviewFacts,
  id: string,
  label: string,
  path: string | null,
  platforms: string[],
): EmulatorStatus {
  const found = path !== null;
  const base = facts.config.emulatorsBasePath;
  return {
    id,
    label,
    found,
    path,
    how: !found ? null : base && isWithin(base, path) ? "folder" : "standard",
    platforms,
  };
}

/** The whole answer for the settings page. */
export function buildEmulatorOverview(
  facts: OverviewFacts,
  queries: PlatformSupportQuery[],
): EmulatorOverview {
  const { config } = facts;
  const retroarch = statusOf(
    facts,
    "retroarch",
    "RetroArch",
    facts.retroarchPresent ? config.retroarchPath : null,
    [],
  );
  if (facts.coreCount !== null) retroarch.coreCount = facts.coreCount;

  const emulators = [
    retroarch,
    ...STANDALONE_EMULATORS.map((emulator) =>
      statusOf(
        facts,
        emulator.id,
        emulator.label,
        facts.detected.find((entry) => entry.emulator.id === emulator.id)
          ?.command ?? null,
        emulator.platformSlugs,
      ),
    ),
  ];

  // Null prototype for the reason the support probe uses one: a slug of
  // "constructor" must not find an inherited property.
  const platforms: Record<string, PlatformEmulatorOverview> = Object.create(
    null,
  ) as Record<string, PlatformEmulatorOverview>;
  for (const query of queries) {
    platforms[query.platformSlug] ??= overviewFor(facts, query);
  }
  return { emulators, platforms, canChooseFolder: facts.canChooseFolder };
}
