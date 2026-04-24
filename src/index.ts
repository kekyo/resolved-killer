#!/usr/bin/env node
// resolved-killer - Removes 'resolved' keys from package-lock.json
// Copyright (c) Kouji Matsui (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/resolved-killer/

import { realpathSync } from 'fs';
import { readFile, writeFile } from 'fs/promises';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import {
  author,
  git_commit_hash,
  license,
  repository_url,
  version,
} from './generated/packageMetadata';

/**
 * Describes the result of removing resolved fields from a parsed package lock.
 */
export interface RemovePackageResolvedFieldsResult {
  /**
   * The number of removed `resolved` fields.
   */
  readonly removedCount: number;

  /**
   * The number of skipped `resolved` fields.
   */
  readonly skippedCount: number;
}

/**
 * Describes options for removing resolved fields from a parsed package lock.
 */
export interface RemovePackageResolvedFieldsOptions {
  /**
   * Whether to remove `resolved` fields even when `integrity` is missing.
   */
  readonly force?: boolean;

  /**
   * Receives warning messages for skipped `resolved` fields.
   */
  readonly warn?: (message: string) => void;
}

/**
 * Describes the result of updating package-lock.json on disk.
 */
export interface UpdatePackageLockResult {
  /**
   * The absolute path to the processed package-lock.json.
   */
  readonly path: string;

  /**
   * The number of removed `resolved` fields.
   */
  readonly removedCount: number;

  /**
   * The number of skipped `resolved` fields.
   */
  readonly skippedCount: number;

  /**
   * Whether package-lock.json content was changed.
   */
  readonly changed: boolean;
}

/**
 * Describes options for updating package-lock.json on disk.
 */
export interface UpdatePackageLockOptions {
  /**
   * Whether to remove `resolved` fields even when `integrity` is missing.
   */
  readonly force?: boolean;

  /**
   * Receives warning messages for skipped `resolved` fields.
   */
  readonly warn?: (message: string) => void;
}

interface ParsedCliArguments {
  readonly force: boolean;
  readonly help: boolean;
  readonly packageLockPath: string;
}

const packageLockFileName = 'package-lock.json';

const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasOwnProperty = (
  value: Record<string, unknown>,
  propertyName: string
): boolean => Object.prototype.hasOwnProperty.call(value, propertyName);

const createMissingIntegrityWarning = (packageName: string): string =>
  `[resolved-killer] Warning: Skipped 'resolved' because 'integrity' is missing: packages[${JSON.stringify(
    packageName
  )}]`;

/**
 * Removes direct `resolved` fields from each entry under the `packages` object.
 *
 * @param packageLock - The parsed package-lock.json value.
 * @returns The number of removed fields.
 *
 * @remarks
 * This mutates the supplied object and only touches direct package entries such
 * as `packages["node_modules/foo"].resolved`.
 */
export const removePackageResolvedFields = (
  packageLock: unknown,
  options: RemovePackageResolvedFieldsOptions = {}
): RemovePackageResolvedFieldsResult => {
  if (!isObjectRecord(packageLock)) {
    return {
      removedCount: 0,
      skippedCount: 0,
    };
  }

  const packages = packageLock.packages;
  if (!isObjectRecord(packages)) {
    return {
      removedCount: 0,
      skippedCount: 0,
    };
  }

  const force = options.force === true;
  const warn = options.warn ?? ((): void => undefined);
  let removedCount = 0;
  let skippedCount = 0;
  for (const [packageName, packageEntry] of Object.entries(packages)) {
    if (
      !isObjectRecord(packageEntry) ||
      !hasOwnProperty(packageEntry, 'resolved')
    ) {
      continue;
    }

    if (!force && !hasOwnProperty(packageEntry, 'integrity')) {
      warn(createMissingIntegrityWarning(packageName));
      skippedCount += 1;
      continue;
    }

    delete packageEntry.resolved;
    removedCount += 1;
  }

  return {
    removedCount,
    skippedCount,
  };
};

const updatePackageLockFile = async (
  packageLockPath: string,
  options: UpdatePackageLockOptions
): Promise<UpdatePackageLockResult> => {
  const packageLockText = await readFile(packageLockPath, 'utf8');
  const packageLock = JSON.parse(packageLockText) as unknown;
  const { removedCount, skippedCount } = removePackageResolvedFields(
    packageLock,
    options
  );

  if (removedCount === 0) {
    return {
      path: packageLockPath,
      removedCount,
      skippedCount,
      changed: false,
    };
  }

  const updatedPackageLockText = `${JSON.stringify(packageLock, null, 2)}\n`;
  if (updatedPackageLockText === packageLockText) {
    return {
      path: packageLockPath,
      removedCount,
      skippedCount,
      changed: false,
    };
  }

  await writeFile(packageLockPath, updatedPackageLockText, 'utf8');

  return {
    path: packageLockPath,
    removedCount,
    skippedCount,
    changed: true,
  };
};

/**
 * Removes package `resolved` fields from package-lock.json in the given directory.
 *
 * @param currentDirectory - The directory that contains package-lock.json.
 * @param options - The update options.
 * @returns The update result.
 *
 * @remarks
 * The file is saved only when removing fields changes its serialized content.
 */
export const updatePackageLock = async (
  currentDirectory: string,
  options: UpdatePackageLockOptions = {}
): Promise<UpdatePackageLockResult> => {
  const packageLockPath = resolve(currentDirectory, packageLockFileName);
  return updatePackageLockFile(packageLockPath, options);
};

const toErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const createUsage = (): string =>
  [
    `resolved-killer [${version}-${git_commit_hash}]`,
    `Copyright (c) ${author}`,
    `${repository_url}`,
    `License: Under ${license}`,
    '',
    'Usage: reskill [options] [package-lock.json]',
    '',
    'Options:',
    '  -f, --force  Remove resolved fields even when integrity is missing.',
    '  -?, --help   Show this usage.',
  ].join('\n');

const parseCliArguments = (
  commandLineArguments: readonly string[],
  currentDirectory: string
): ParsedCliArguments => {
  let force = false;
  let help = false;
  let packageLockPath: string | undefined = undefined;

  for (const argument of commandLineArguments) {
    if (argument === '-f' || argument === '--force') {
      force = true;
      continue;
    }
    if (argument === '-?' || argument === '--help') {
      help = true;
      continue;
    }

    if (argument.startsWith('-')) {
      throw new Error(`Unknown option: ${argument}`);
    }

    if (packageLockPath !== undefined) {
      throw new Error('Multiple package-lock.json paths are specified.');
    }

    packageLockPath = argument;
  }

  return {
    force,
    help,
    packageLockPath: resolve(
      currentDirectory,
      packageLockPath ?? packageLockFileName
    ),
  };
};

/**
 * Runs the resolved-killer CLI.
 *
 * @param commandLineArguments - The command line arguments excluding node and script path.
 * @returns The process exit code.
 */
export const runCli = async (
  commandLineArguments: readonly string[] = process.argv.slice(2)
): Promise<number> => {
  const { force, help, packageLockPath } = parseCliArguments(
    commandLineArguments,
    process.cwd()
  );
  if (help) {
    console.log(createUsage());
    return 0;
  }

  console.log(`[resolved-killer] ${version}-${git_commit_hash}: Started.`);

  const result = await updatePackageLockFile(packageLockPath, {
    force,
    warn: (message): void => console.warn(message),
  });
  if (result.changed) {
    console.log(
      `[resolved-killer] Killed 'resolved' ${result.removedCount} times: ${result.path}`
    );
  } else {
    console.log(`[resolved-killer] Saved package-lock.json: ${result.path}`);
  }
  return 0;
};

const isDirectExecution = (): boolean => {
  const entryPath = process.argv[1];
  if (entryPath === undefined) {
    return false;
  }

  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(resolve(entryPath))
    );
  } catch {
    return false;
  }
};

if (isDirectExecution()) {
  runCli().then(
    (exitCode): void => {
      process.exitCode = exitCode;
    },
    (error: unknown): void => {
      console.error(toErrorMessage(error));
      process.exitCode = 1;
    }
  );
}
