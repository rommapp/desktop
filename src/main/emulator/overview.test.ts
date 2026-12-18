import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { testConfig } from "../../test/config.ts";
import { type DesktopConfig, type EmulatorOverview } from "../../shared/types.ts";
import { buildEmulatorOverview, type OverviewFacts } from "./overview.ts";
import { coreFileName } from "./resolve.ts";
import { STANDALONE_EMULATORS } from "./standalone.ts";

/** A throwaway RetroArch with the named cores installed. */
function install(cores: string[]) {
  const root = mkdtempSync(join(tmpdir(), "romm-overview-"));
  const binary = join(root, "retroarch");
  writeFileSync(binary, "");
  for (const core of cores) writeFileSync(join(root, coreFileName(core)), "");
  return { root, binary };
}

function facts(
  patch: Partial<DesktopConfig>,
  cores: string[],
  over: Partial<OverviewFacts> = {},
): OverviewFacts {
  const { root, binary } = install(cores);
  const config = testConfig({
    retroarchPath: binary,
    retroarchCoresPath: root,
    ...patch,
  });
  return {
    config,
    detected: [],
    coreInstalled: (core) => cores.includes(core),
    retroarchPresent: true,
    coreCount: cores.length,
    canChooseFolder: false,
    ...over,
  };
}

/** One platform's answer, which a test asked for and so expects to exist. */
function platform(overview: EmulatorOverview, slug: string) {
  const answer = overview.platforms[slug];
  assert.ok(answer, `no answer for ${slug}`);
  return answer;
}

const SNES = { platformSlug: "snes", cores: ["snes9x", "bsnes"] };

test("Auto reports the first installed core and says why", () => {
  const overview = buildEmulatorOverview(facts({}, ["bsnes"]), [SNES]);
  const snes = platform(overview, "snes");
  assert.equal(snes.source, "auto");
  assert.equal(snes.selected?.id, "retroarch:bsnes");
  assert.equal(snes.selected?.availability, "installed");
  assert.equal(snes.chosen, null);
  assert.match(snes.why, /first of RomM's suggestions that is installed/);
});

test("Auto settles on a core to download when none is installed", () => {
  const snes = platform(buildEmulatorOverview(facts({}, []), [SNES]), "snes");
  assert.equal(snes.selected?.id, "retroarch:snes9x");
  assert.equal(snes.selected?.availability, "downloadable");
  assert.match(snes.why, /downloaded the first time you play/);
});

test("a core is missing, not downloadable, when downloads are off", () => {
  const snes = platform(buildEmulatorOverview(
    facts({ autoInstallCores: false }, []),
    [SNES],
  ), "snes");
  assert.equal(snes.selected?.availability, "missing");
});

test("a pick is reported as chosen, and its option stays listed", () => {
  const snes = platform(buildEmulatorOverview(
    facts(
      { platformEmulators: { snes: { kind: "retroarch", core: "bsnes" } } },
      ["snes9x", "bsnes"],
    ),
    [SNES],
  ), "snes");
  assert.equal(snes.source, "chosen");
  assert.equal(snes.chosen, "retroarch:bsnes");
  assert.equal(snes.selected?.id, "retroarch:bsnes");
  assert.deepEqual(
    snes.options.map((option) => option.id),
    ["retroarch:snes9x", "retroarch:bsnes"],
  );
});

test("a picked core RomM no longer suggests is still listed", () => {
  const snes = platform(buildEmulatorOverview(
    facts(
      { platformEmulators: { snes: { kind: "retroarch", core: "mesen_s" } } },
      ["mesen_s"],
    ),
    [SNES],
  ), "snes");
  assert.ok(snes.options.some((option) => option.id === "retroarch:mesen_s"));
});

test("a standalone pick that is not installed says what runs meanwhile", () => {
  const ps2 = platform(buildEmulatorOverview(
    facts(
      { platformEmulators: { ps2: { kind: "standalone", emulatorId: "pcsx2" } } },
      ["play"],
    ),
    [{ platformSlug: "ps2", cores: ["play"] }],
  ), "ps2");
  assert.equal(ps2.source, "chosen");
  assert.equal(ps2.chosen, "standalone:pcsx2");
  assert.equal(ps2.selected?.id, "retroarch:play");
  assert.match(ps2.why, /PCSX2 is not installed, so RetroArch runs until it is/);
  const standalone = ps2.options.find((option) => option.kind === "standalone");
  assert.equal(standalone?.availability, "missing");
});

test("a platform with a row in the config file is reported as locked", () => {
  const { binary } = install([]);
  const overview = buildEmulatorOverview(
    facts(
      {
        emulators: [
          {
            platformSlug: "dc",
            label: "Flycast",
            command: binary,
            args: ["{rom}"],
          },
        ],
        // A pick for the same platform loses to the row.
        platformEmulators: { dc: { kind: "retroarch", core: "flycast" } },
      },
      ["flycast"],
    ),
    [{ platformSlug: "dc", cores: ["flycast"] }],
  );
  const dc = platform(overview, "dc");
  assert.equal(dc.source, "config-row");
  assert.equal(dc.rowLabel, "Flycast");
  assert.deepEqual(dc.options, []);
  assert.match(dc.why, /overrides anything chosen here/);
});

test("a catch-all row is reported, with the platform's options still pickable", () => {
  const { binary } = install([]);
  const n64 = platform(buildEmulatorOverview(
    facts(
      {
        emulators: [
          { platformSlug: "*", label: "Mine", command: binary, args: ["{rom}"] },
        ],
      },
      [],
    ),
    [{ platformSlug: "n64", cores: ["mupen64plus_next"] }],
  ), "n64");
  assert.equal(n64.source, "config-row");
  assert.equal(n64.rowLabel, "Mine");
  assert.equal(n64.options.length, 1);
});

test("a platform nothing can launch is reported with the reason", () => {
  const ps3 = platform(buildEmulatorOverview(facts({}, []), [
    { platformSlug: "ps3", cores: [] },
  ]), "ps3");
  assert.equal(ps3.source, "none");
  assert.equal(ps3.selected, null);
  assert.match(ps3.why, /No libretro core is known for ps3/);
  const pcsx = ps3.options.find((option) => option.id === "standalone:rpcs3");
  assert.equal(pcsx?.availability, "missing");
});

test("without RetroArch no core is an option that can run", () => {
  const snes = platform(buildEmulatorOverview(
    facts({ retroarchPath: null }, ["snes9x"], { retroarchPresent: false }),
    [SNES],
  ), "snes");
  assert.equal(snes.source, "none");
  assert.ok(snes.options.every((option) => option.availability === "missing"));
});

test("a core name that is not safe is never offered as an option", () => {
  const snes = platform(buildEmulatorOverview(facts({}, []), [
    { platformSlug: "snes", cores: ["../../bin/sh", "snes9x"] },
  ]), "snes");
  assert.deepEqual(
    snes.options.map((option) => option.id),
    ["retroarch:snes9x"],
  );
});

test("the emulator list reports RetroArch and every standalone emulator", () => {
  const pcsx2Entry = STANDALONE_EMULATORS.find((entry) => entry.id === "pcsx2");
  assert.ok(pcsx2Entry);
  const detected = [{ emulator: pcsx2Entry, command: "/apps/pcsx2-qt" }];
  const overview = buildEmulatorOverview(
    facts({ emulatorsBasePath: "/apps" }, ["snes9x", "bsnes"], { detected }),
    [],
  );
  assert.deepEqual(
    overview.emulators.map((entry) => entry.id),
    ["retroarch", ...STANDALONE_EMULATORS.map((entry) => entry.id)],
  );
  const byId = (id: string) => {
    const entry = overview.emulators.find((candidate) => candidate.id === id);
    assert.ok(entry);
    return entry;
  };
  const retroarch = byId("retroarch");
  const pcsx2 = byId("pcsx2");
  const dolphin = byId("dolphin");
  assert.equal(retroarch.found, true);
  assert.equal(retroarch.coreCount, 2);
  assert.equal(pcsx2.found, true);
  assert.equal(pcsx2.how, "folder");
  assert.deepEqual(pcsx2.platforms, ["ps2"]);
  assert.equal(dolphin.found, false);
  assert.equal(dolphin.path, null);
  assert.equal(dolphin.how, null);
});

test("a slug that is a property name still gets its own answer", () => {
  const overview = buildEmulatorOverview(facts({}, []), [
    { platformSlug: "constructor", cores: ["snes9x"] },
  ]);
  assert.equal(
    platform(overview, "constructor").selected?.id,
    "retroarch:snes9x",
  );
});

test("a repeated slug is answered once", () => {
  const overview = buildEmulatorOverview(facts({}, []), [SNES, SNES]);
  assert.equal(Object.keys(overview.platforms).length, 1);
});

test("an option names its core or emulator as data, not as display text", () => {
  const ps2 = platform(
    buildEmulatorOverview(facts({}, ["play"]), [
      { platformSlug: "ps2", cores: ["play"] },
    ]),
    "ps2",
  );
  const core = ps2.options.find((option) => option.kind === "retroarch");
  const standalone = ps2.options.find((option) => option.kind === "standalone");
  assert.equal(core?.core, "play");
  assert.equal(core?.emulatorId, undefined);
  assert.equal(standalone?.emulatorId, "pcsx2");
  assert.equal(standalone?.core, undefined);
});
