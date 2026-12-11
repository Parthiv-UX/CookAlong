// Builds a release APK. Usage: npm run build:apk [-- --skip-prebuild]
// Needs JDK 17 and the Android SDK (set JAVA_HOME and ANDROID_HOME; on this dev machine they default to C:\dev\tools).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const isWin = process.platform === 'win32';
const root = path.resolve(import.meta.dirname, '..');
const env = { ...process.env };
env.JAVA_HOME ??= fs.existsSync('C:/dev/tools/jdk17') ? 'C:\\dev\\tools\\jdk17' : undefined;
env.ANDROID_HOME ??= fs.existsSync('C:/dev/tools/android-sdk') ? 'C:\\dev\\tools\\android-sdk' : undefined;
if (!env.JAVA_HOME || !env.ANDROID_HOME) {
  console.error('Set JAVA_HOME (JDK 17) and ANDROID_HOME (Android SDK) first. See README.');
  process.exit(1);
}
env.ANDROID_SDK_ROOT = env.ANDROID_HOME;
env.PATH = `${path.join(env.JAVA_HOME, 'bin')}${path.delimiter}${env.PATH}`;

const run = (cmd, args, cwd = root) => {
  const r = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: isWin });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (!process.argv.includes('--skip-prebuild')) run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install']);

const android = path.join(root, 'android');
fs.writeFileSync(path.join(android, 'local.properties'), `sdk.dir=${env.ANDROID_HOME.replace(/\\/g, '\\\\').replace(':', '\\:')}\n`);
const gp = path.join(android, 'gradle.properties');
let props = fs.readFileSync(gp, 'utf8');
// arm64 covers every phone made in the last ~8 years and halves the C++ build time.
props = props.replace(/^reactNativeArchitectures=.*$/m, 'reactNativeArchitectures=arm64-v8a');
props = props.replace(/^org.gradle.jvmargs=.*$/m, 'org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m');
fs.writeFileSync(gp, props);

run(isWin ? '.\\gradlew.bat' : './gradlew', ['assembleRelease'], android);

const src = path.join(android, 'app/build/outputs/apk/release/app-release.apk');
const version = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.version;
fs.mkdirSync(path.join(root, 'build-output'), { recursive: true });
const out = path.join(root, 'build-output', `cookalong-${version}.apk`);
fs.copyFileSync(src, out);
console.log(`\nAPK ready: ${out}`);
