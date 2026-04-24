// resolved-killer - Removes 'resolved' keys from package-lock.json
// Copyright (c) Kouji Matsui (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/resolved-killer/

import { execFile } from 'child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { promisify } from 'util';
import {
  removePackageResolvedFields,
  updatePackageLock,
} from '../src/index.ts';

const execFileAsync = promisify(execFile);

describe('removePackageResolvedFields', () => {
  it('removes only package resolved fields', () => {
    const packageLock = {
      name: 'foobar',
      version: '0.0.1',
      packages: {
        '': {
          name: 'foobar',
        },
        'node_modules/foo': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
          integrity: 'sha512-foo',
          dependencies: {
            bar: '^2.0.0',
          },
        },
        'node_modules/bar': {
          version: '2.0.0',
          integrity: 'sha512-bar',
        },
      },
      dependencies: {
        foo: {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
        },
      },
    };

    const result = removePackageResolvedFields(packageLock);

    expect(result).toEqual({
      removedCount: 1,
      skippedCount: 0,
    });
    expect(packageLock.packages['node_modules/foo']).toEqual({
      version: '1.0.0',
      integrity: 'sha512-foo',
      dependencies: {
        bar: '^2.0.0',
      },
    });
    expect(packageLock.packages['node_modules/bar']).toEqual({
      version: '2.0.0',
      integrity: 'sha512-bar',
    });
    expect(packageLock.dependencies.foo.resolved).toBe(
      'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz'
    );
  });

  it('ignores package-lock values without packages', () => {
    const result = removePackageResolvedFields({
      name: 'foobar',
      version: '0.0.1',
    });

    expect(result).toEqual({
      removedCount: 0,
      skippedCount: 0,
    });
  });

  it('keeps package resolved fields without integrity and warns', () => {
    const warnings: string[] = [];
    const packageLock = {
      name: 'foobar',
      version: '0.0.1',
      packages: {
        'node_modules/foo': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
        },
      },
    };

    const result = removePackageResolvedFields(packageLock, {
      warn: (message): void => {
        warnings.push(message);
      },
    });

    expect(result).toEqual({
      removedCount: 0,
      skippedCount: 1,
    });
    expect(packageLock.packages['node_modules/foo']).toEqual({
      version: '1.0.0',
      resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
    });
    expect(warnings).toEqual([
      `[resolved-killer] Warning: Skipped 'resolved' because 'integrity' is missing: packages["node_modules/foo"]`,
    ]);
  });

  it('removes package resolved fields without integrity when forced', () => {
    const warnings: string[] = [];
    const packageLock = {
      name: 'foobar',
      version: '0.0.1',
      packages: {
        'node_modules/foo': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
        },
      },
    };

    const result = removePackageResolvedFields(packageLock, {
      force: true,
      warn: (message): void => {
        warnings.push(message);
      },
    });

    expect(result).toEqual({
      removedCount: 1,
      skippedCount: 0,
    });
    expect(packageLock.packages['node_modules/foo']).toEqual({
      version: '1.0.0',
    });
    expect(warnings).toEqual([]);
  });
});

describe('CLI', () => {
  it('shows usage with -? without requiring package-lock.json', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [join(process.cwd(), 'dist/index.mjs'), '-?'],
        {
          cwd: workingDirectory,
        }
      );

      expect(stdout).toContain('Usage: reskill [options] [package-lock.json]');
      expect(stdout).toContain('-f, --force');
      expect(stdout).toContain('-?, --help');
      expect(stderr).toBe('');
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('shows usage with --help without requiring package-lock.json', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [join(process.cwd(), 'dist/index.mjs'), '--help'],
        {
          cwd: workingDirectory,
        }
      );

      expect(stdout).toContain('Usage: reskill [options] [package-lock.json]');
      expect(stdout).toContain('-f, --force');
      expect(stdout).toContain('-?, --help');
      expect(stderr).toBe('');
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('shows usage when launched through a package bin symlink', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageBinPath = join(workingDirectory, 'reskill');
      await symlink(join(process.cwd(), 'dist/index.mjs'), packageBinPath);

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [packageBinPath, '--help'],
        {
          cwd: workingDirectory,
        }
      );

      expect(stdout).toContain('Usage: reskill [options] [package-lock.json]');
      expect(stdout).toContain('-f, --force');
      expect(stdout).toContain('-?, --help');
      expect(stderr).toBe('');
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('updates package-lock.json in the current directory', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageLockPath = join(workingDirectory, 'package-lock.json');
      await writeFile(
        packageLockPath,
        `${JSON.stringify({
          name: 'foobar',
          version: '0.0.1',
          packages: {
            'node_modules/foo': {
              version: '1.0.0',
              resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
              integrity: 'sha512-foo',
            },
          },
        })}\n`,
        'utf8'
      );

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [join(process.cwd(), 'dist/index.mjs')],
        {
          cwd: workingDirectory,
        }
      );
      const updatedPackageLockText = await readFile(packageLockPath, 'utf8');
      const updatedPackageLock = JSON.parse(updatedPackageLockText) as {
        packages: Record<string, Record<string, unknown>>;
      };

      expect(stdout).toContain('[resolved-killer]');
      expect(stdout).toContain("Killed 'resolved' 1 times:");
      expect(stderr).toBe('');
      expect(updatedPackageLock.packages['node_modules/foo']).toEqual({
        version: '1.0.0',
        integrity: 'sha512-foo',
      });
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('updates a specified package-lock.json path', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageDirectory = join(workingDirectory, 'package');
      const packageLockPath = join(packageDirectory, 'package-lock.json');
      await mkdir(packageDirectory);
      await writeFile(
        packageLockPath,
        `${JSON.stringify({
          name: 'foobar',
          version: '0.0.1',
          packages: {
            'node_modules/foo': {
              version: '1.0.0',
              resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
              integrity: 'sha512-foo',
            },
          },
        })}\n`,
        'utf8'
      );

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [join(process.cwd(), 'dist/index.mjs'), packageLockPath],
        {
          cwd: workingDirectory,
        }
      );
      const updatedPackageLockText = await readFile(packageLockPath, 'utf8');
      const updatedPackageLock = JSON.parse(updatedPackageLockText) as {
        packages: Record<string, Record<string, unknown>>;
      };

      expect(stdout).toContain(`Killed 'resolved' 1 times: ${packageLockPath}`);
      expect(stderr).toBe('');
      expect(updatedPackageLock.packages['node_modules/foo']).toEqual({
        version: '1.0.0',
        integrity: 'sha512-foo',
      });
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('warns and keeps resolved fields without integrity by default', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageLockPath = join(workingDirectory, 'package-lock.json');
      await writeFile(
        packageLockPath,
        `${JSON.stringify({
          name: 'foobar',
          version: '0.0.1',
          packages: {
            'node_modules/foo': {
              version: '1.0.0',
              resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
            },
          },
        })}\n`,
        'utf8'
      );

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [join(process.cwd(), 'dist/index.mjs')],
        {
          cwd: workingDirectory,
        }
      );
      const updatedPackageLockText = await readFile(packageLockPath, 'utf8');
      const updatedPackageLock = JSON.parse(updatedPackageLockText) as {
        packages: Record<string, Record<string, unknown>>;
      };

      expect(stdout).toContain(`Saved package-lock.json: ${packageLockPath}`);
      expect(stderr).toContain(
        `[resolved-killer] Warning: Skipped 'resolved' because 'integrity' is missing: packages["node_modules/foo"]`
      );
      expect(updatedPackageLock.packages['node_modules/foo']).toEqual({
        version: '1.0.0',
        resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
      });
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('removes resolved fields without integrity when force is specified', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageLockPath = join(workingDirectory, 'package-lock.json');
      await writeFile(
        packageLockPath,
        `${JSON.stringify({
          name: 'foobar',
          version: '0.0.1',
          packages: {
            'node_modules/foo': {
              version: '1.0.0',
              resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
            },
          },
        })}\n`,
        'utf8'
      );

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [join(process.cwd(), 'dist/index.mjs'), '--force', packageLockPath],
        {
          cwd: workingDirectory,
        }
      );
      const updatedPackageLockText = await readFile(packageLockPath, 'utf8');
      const updatedPackageLock = JSON.parse(updatedPackageLockText) as {
        packages: Record<string, Record<string, unknown>>;
      };

      expect(stdout).toContain(`Killed 'resolved' 1 times: ${packageLockPath}`);
      expect(stderr).toBe('');
      expect(updatedPackageLock.packages['node_modules/foo']).toEqual({
        version: '1.0.0',
      });
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });
});

describe('updatePackageLock', () => {
  it('updates package-lock.json content after resolved fields are removed', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageLockPath = join(workingDirectory, 'package-lock.json');
      await writeFile(
        packageLockPath,
        `${JSON.stringify(
          {
            name: 'foobar',
            version: '0.0.1',
            packages: {
              '': {
                name: 'foobar',
              },
              'node_modules/foo': {
                version: '1.0.0',
                resolved: 'https://registry.npmjs.org/foo/-/foo-1.0.0.tgz',
                integrity: 'sha512-foo',
              },
              'node_modules/bar': {
                version: '2.0.0',
                resolved: 'https://registry.npmjs.org/bar/-/bar-2.0.0.tgz',
                integrity: 'sha512-bar',
              },
            },
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      const previousPackageLockStatus = await stat(packageLockPath);
      const result = await updatePackageLock(workingDirectory);
      const currentPackageLockStatus = await stat(packageLockPath);
      const updatedPackageLockText = await readFile(packageLockPath, 'utf8');
      const updatedPackageLock = JSON.parse(updatedPackageLockText) as {
        packages: Record<string, Record<string, unknown>>;
      };

      expect(result).toEqual({
        path: packageLockPath,
        removedCount: 2,
        skippedCount: 0,
        changed: true,
      });
      expect(updatedPackageLock.packages['node_modules/foo']).toEqual({
        version: '1.0.0',
        integrity: 'sha512-foo',
      });
      expect(updatedPackageLock.packages['node_modules/bar']).toEqual({
        version: '2.0.0',
        integrity: 'sha512-bar',
      });
      expect(currentPackageLockStatus.dev).toBe(previousPackageLockStatus.dev);
      expect(currentPackageLockStatus.ino).toBe(previousPackageLockStatus.ino);
      expect(updatedPackageLockText.endsWith('\n')).toBe(true);
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });

  it('leaves package-lock.json unchanged when there are no resolved fields', async () => {
    const workingDirectory = await mkdtemp(join(tmpdir(), 'resolved-killer-'));

    try {
      const packageLockPath = join(workingDirectory, 'package-lock.json');
      const packageLockText = `${JSON.stringify({
        name: 'foobar',
        version: '0.0.1',
        packages: {
          '': {
            name: 'foobar',
          },
        },
      })}\n`;
      const packageLockTime = new Date('2024-01-02T03:04:05.000Z');
      await writeFile(packageLockPath, packageLockText, 'utf8');
      await utimes(packageLockPath, packageLockTime, packageLockTime);
      const previousPackageLockStatus = await stat(packageLockPath);

      const result = await updatePackageLock(workingDirectory);
      const currentPackageLockStatus = await stat(packageLockPath);
      const currentPackageLockText = await readFile(packageLockPath, 'utf8');

      expect(result).toEqual({
        path: packageLockPath,
        removedCount: 0,
        skippedCount: 0,
        changed: false,
      });
      expect(currentPackageLockText).toBe(packageLockText);
      expect(currentPackageLockStatus.mtimeMs).toBe(
        previousPackageLockStatus.mtimeMs
      );
    } finally {
      await rm(workingDirectory, {
        recursive: true,
        force: true,
      });
    }
  });
});
