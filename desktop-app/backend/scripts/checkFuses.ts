import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';

const mustBeOff = [
  FuseV1Options.RunAsNode,
  FuseV1Options.EnableNodeOptionsEnvironmentVariable,
  FuseV1Options.EnableNodeCliInspectArguments,
  FuseV1Options.GrantFileProtocolExtraPrivileges,
] as const;
const mustBeOn = [
  FuseV1Options.EnableCookieEncryption,
  FuseV1Options.EnableEmbeddedAsarIntegrityValidation,
  FuseV1Options.OnlyLoadAppFromAsar,
] as const;

/** Reads the switches from the finished program, not from our settings (ELE-14). */
export async function checkFuses(program: string): Promise<void> {
  const wire = await getCurrentFuseWire(program);
  const wrong = [
    ...mustBeOff.filter((fuse) => wire[fuse] !== FuseState.DISABLE),
    ...mustBeOn.filter((fuse) => wire[fuse] !== FuseState.ENABLE),
  ];
  if (wrong.length > 0) throw new Error(`Wrong fuses: ${wrong.map((fuse) => FuseV1Options[fuse]).join(', ')}`);
  process.stdout.write('Fuses: passed\n');
}
