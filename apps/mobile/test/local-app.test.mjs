import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, rmdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveBuildSettings, buildChildEnv, invalidateAndroidAutolinking, parseRequirements, prepareSigning, verifyAndroidApk } from '../../../scripts/local-app.mjs';

const brands = { esporte: { appName: 'Sócio Esporte' }, nacional: { appName: 'Sócio Canário' } };
const defaults = { EXPO_PUBLIC_API_URL: 'https://api.nacional.test/v1', EXPO_PUBLIC_CLUB: 'nacional', EXPO_PUBLIC_TENANT_SLUG: 'nacional-patos' };
const require = createRequire(import.meta.url);

test('the Expo and EAS configuration release the Nacional identity', () => {
  const config = require('../app.json').expo;
  const resolveExpo = require('../app.config.js');
  const eas = require('../eas.json');
  const result = resolveExpo({ config });
  assert.equal(config.name, 'Nacional de Patos');
  assert.equal(result.ios.infoPlist.CFBundleDisplayName, config.name);
  assert.equal(result.extra.clubId, 'nacional');
  assert.equal(result.icon, './assets/launcher/nacional.png');
  assert.equal(result.web.favicon, result.icon);
  assert.equal(result.android.adaptiveIcon.backgroundColor, '#05110b');
  assert.equal(result.scheme, 'sociocanario');
  assert.equal(result.android.package, 'br.com.nacional.sociocanario');
  assert.equal(result.ios.bundleIdentifier, result.android.package);
  assert.notEqual(result.extra.eas?.projectId, '817898fb-79f0-40a6-bb6f-fdbb0b3e2199');
  assert.notEqual(eas.submit.production.ios?.ascAppId, '6843010288');
  assert.equal(eas.build.production.env.EXPO_PUBLIC_CLUB, 'nacional');
  assert.equal(eas.build.production.environment, 'production');
});

test('package changes invalidate the generated React Native config without removing native files', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'nacional-autolinking-'));
  t.after(async () => {
    const target = resolve(temporary);
    assert.ok(!relative(resolve(tmpdir()), target).startsWith('..') && basename(target).startsWith('nacional-autolinking-'));
    await rm(target, { recursive: true, force: true });
  });
  const workspace = join(temporary, 'workspace');
  const native = join(workspace, 'apps/mobile/android');
  const generated = join(native, 'build/generated');
  const cache = join(generated, 'autolinking/autolinking.json');
  await mkdir(join(generated, 'autolinking'), { recursive: true });
  const gradle = join(native, 'settings.gradle');
  await writeFile(gradle, 'native config');

  const config = packageName => JSON.stringify({ project: { android: { packageName } } });
  assert.equal(await invalidateAndroidAutolinking(workspace, 'vl.esporte'), false);
  await writeFile(cache, config('br.com.nacional.sociocanario'));
  assert.equal(await invalidateAndroidAutolinking(workspace, 'vl.esporte'), true);
  await assert.rejects(readFile(cache), { code: 'ENOENT' });
  assert.equal(await readFile(gradle, 'utf8'), 'native config');

  await writeFile(cache, config('vl.esporte'));
  assert.equal(await invalidateAndroidAutolinking(workspace, 'vl.esporte'), false);
  assert.equal(await readFile(cache, 'utf8'), config('vl.esporte'));
  await writeFile(cache, '{');
  assert.equal(await invalidateAndroidAutolinking(workspace, 'vl.esporte'), true);

  const outside = join(temporary, 'outside');
  await mkdir(outside);
  const foreign = join(outside, 'autolinking.json');
  await writeFile(foreign, config('other.app'));
  await rmdir(join(generated, 'autolinking'));
  await symlink(outside, join(generated, 'autolinking'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(invalidateAndroidAutolinking(workspace, 'vl.esporte'), /outro local/);
  assert.equal(await readFile(foreign, 'utf8'), config('other.app'));
});

test('APK verification passes Windows paths literally to Java and propagates verification failures', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'nacional-apk-verifier-'));
  t.after(async () => { const target = resolve(temporary); assert.ok(!relative(resolve(tmpdir()), target).startsWith('..') && basename(target).startsWith('nacional-apk-verifier-')); await rm(target, { recursive: true, force: true }); });
  const buildTools = join(temporary, 'Android SDK (test) & tools');
  const artifact = join(temporary, 'app (release) & %PATH%.apk');
  const java = join(temporary, 'Java 17', 'bin', 'java.exe');
  let calls = 0;
  const options = { artifact, buildTools, java, env: { JAVA_HOME: 'unchanged' }, execute: (command, args, execution) => {
    calls++;
    assert.equal(command, java);
    assert.deepEqual(args, ['-Xmx1024M', '-Xss1m', '-jar', join(buildTools, 'lib', 'apksigner.jar'), 'verify', '--verbose', '--print-certs', artifact]);
    assert.equal(execution.stage, 'verify');
    assert.equal(execution.cwd, buildTools);
    assert.equal(execution.env.JAVA_HOME, 'unchanged');
  } };
  await assert.rejects(verifyAndroidApk(options), /apksigner.jar/);
  assert.equal(calls, 0);
  await mkdir(join(buildTools, 'lib'), { recursive: true });
  await writeFile(join(buildTools, 'lib', 'apksigner.jar'), 'fixture, never executed');
  await verifyAndroidApk(options);
  assert.equal(calls, 1);
  await assert.rejects(verifyAndroidApk({ ...options, execute: () => { throw new Error('signature verification failed'); } }), /signature verification failed/);
});

test('installed app resolves public build settings with explicit precedence and blocks localhost/credentials', () => {
  const build = resolveBuildSettings([defaults, { EXPO_PUBLIC_API_URL: 'https://api.example.com/v1/' }, { EXPO_PUBLIC_CLUB: 'nacional', DATABASE_URL: 'private-database', EXPO_PUBLIC_DEMO_MODE: 'true' }], brands);
  assert.equal(build.publicEnv.EXPO_PUBLIC_API_URL, 'https://api.example.com/v1');
  assert.equal(build.publicEnv.EXPO_PUBLIC_CLUB, 'nacional');
  assert.equal(build.publicEnv.EXPO_PUBLIC_API_HOST_MODE, 'configured');
  assert.equal(build.publicEnv.EXPO_PUBLIC_DEMO_MODE, 'false');
  assert.equal(build.settings.DATABASE_URL, undefined);
  for (const url of ['http://api.example.com/v1', 'https://localhost/v1', 'https://127.0.0.1/v1', 'https://[::1]/v1', 'https://user:password@example.com/v1', 'https://api.example.com/v1?key=secret', 'https://api.example.com/v1#secret', 'https://api.example.com', 'https://api.nacional.example/v1', 'https://api.esportedepatos.com.br/v1', 'https://api-esporte.testes-techcode.shop/v1']) {
    assert.throws(() => resolveBuildSettings([defaults, { EXPO_PUBLIC_API_URL: url }], brands), /HTTPS/);
  }
  assert.throws(() => resolveBuildSettings([defaults, { EXPO_PUBLIC_CLUB: 'unknown' }], brands), /clube/);
});

test('build environment removes old public flags and prevents automatic development dotenv loading', () => {
  const config = resolveBuildSettings([defaults], brands);
  const result = buildChildEnv({ PATH: 'keep-path', EXPO_PUBLIC_API_URL: 'http://localhost:3333/v1', EXPO_PUBLIC_UNKNOWN: 'do-not-inline', EXPO_PUBLIC_DEMO_MODE: 'true' }, config.publicEnv);
  assert.equal(result.PATH, 'keep-path');
  assert.equal(result.EXPO_PUBLIC_UNKNOWN, undefined);
  assert.equal(result.EXPO_PUBLIC_DEMO_MODE, 'false');
  assert.equal(result.EXPO_NO_DOTENV, '1');
  assert.equal(result.NODE_ENV, 'production');
});

test('custom signing requires the complete existing identity and preserves exact passwords', () => {
  assert.throws(() => resolveBuildSettings([defaults, { ANDROID_KEYSTORE_PATH: 'release.jks' }], brands), /quatro/);
  const build = resolveBuildSettings([defaults, { ANDROID_KEYSTORE_PATH: 'release.jks', ANDROID_KEY_ALIAS: 'original', ANDROID_KEYSTORE_PASSWORD: ' password ', ANDROID_KEY_PASSWORD: ' key password ' }], brands);
  assert.equal(build.settings.ANDROID_KEYSTORE_PASSWORD, ' password ');
  assert.equal(build.settings.ANDROID_KEY_PASSWORD, ' key password ');
  assert.equal(build.publicEnv.ANDROID_KEYSTORE_PASSWORD, undefined);
});

test('Android requirements follow installed React Native rather than global Gradle versions', () => {
  assert.deepEqual(parseRequirements('compileSdk = "37"\nbuildTools = "37.0.0"\nndkVersion = "27.1.12297006"'), { compileSdk: '37', buildTools: '37.0.0', ndk: '27.1.12297006' });
  assert.throws(() => parseRequirements('compileSdk = "37"'), /buildTools/);
});

test('local signing is generated once, survives future builds and refuses partial/mismatched identities', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'nacional-android-signing-'));
  t.after(async () => { const target = resolve(temporary); assert.ok(!relative(resolve(tmpdir()), target).startsWith('..') && basename(target).startsWith('nacional-android-signing-')); await rm(target, { recursive: true, force: true }); });
  let generated = 0;
  const options = { directory: temporary, settings: {}, packageId: 'br.com.nacional.sociocanario', generate: async (key) => { generated++; await writeFile(key.storeFile, 'test-fixture-no-real-certificate'); } };
  const first = await prepareSigning(options);
  const credentials = await readFile(join(temporary, 'credentials.json'), 'utf8');
  const second = await prepareSigning(options);
  assert.deepEqual(second, first); assert.equal(generated, 1);
  assert.equal(await readFile(join(temporary, 'credentials.json'), 'utf8'), credentials);
  await assert.rejects(prepareSigning({ ...options, packageId: 'another.app' }), /outro aplicativo/);
  await rm(first.storeFile);
  await assert.rejects(prepareSigning(options), /incompleta/);
  assert.equal(generated, 1, 'missing old keys must never be replaced silently');
});

test('plan mode performs no key generation, native prebuild or Gradle invocation', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../../../scripts/local-app.mjs', import.meta.url)), '--plan'], { encoding: 'utf8', env: { ...process.env, EXPO_PUBLIC_API_URL: defaults.EXPO_PUBLIC_API_URL, EXPO_PUBLIC_CLUB: 'nacional', EXPO_PUBLIC_TENANT_SLUG: 'nacional-patos', ANDROID_SDK_ROOT: join(tmpdir(), 'missing-local-app-sdk'), ANDROID_JAVA_HOME: join(tmpdir(), 'missing-local-app-jdk') } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /App: Nacional de Patos/);
  assert.match(result.stdout, /dist[\\/]android[\\/]nacional-de-patos-release\.apk/);
  assert.match(result.stdout, /Nenhuma etapa de geração foi executada/);
  assert.match(result.stdout, /:app:assembleRelease/);
  assert.doesNotMatch(result.stdout, /BUILD SUCCESSFUL|Chave Android criada/);
  const bundle = spawnSync(process.execPath, [fileURLToPath(new URL('../../../scripts/local-app.mjs', import.meta.url)), '--aab', '--plan'], { encoding: 'utf8', env: { ...process.env, ...defaults } });
  assert.equal(bundle.status, 0, bundle.stderr);
  assert.match(bundle.stdout, /Pacote Android: br\.com\.nacional\.sociocanario/);
  assert.match(bundle.stdout, /dist[\\/]android[\\/]br\.com\.nacional\.sociocanario\.aab/);
  assert.match(bundle.stdout, /:app:bundleRelease/);
});
