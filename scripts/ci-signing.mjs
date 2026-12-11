// Used by .github/workflows/android-apk.yml after `expo prebuild`.
// If the keystore secrets are present, writes the keystore and points the release build at it.
// Otherwise leaves Expo's default (debug-signed release) and prints a warning.
import fs from 'node:fs';

const { KEYSTORE_B64, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD } = process.env;
const gradle = 'android/app/build.gradle';
if (!KEYSTORE_B64 || !KEYSTORE_PASSWORD || !KEY_ALIAS || !KEY_PASSWORD) {
  console.log('::warning::No signing secrets set: this APK uses the public debug key. It installs, but a later version will not install over it. See SHIPPING.md.');
  process.exit(0);
}
fs.writeFileSync('android/app/release.keystore', Buffer.from(KEYSTORE_B64, 'base64'));
let g = fs.readFileSync(gradle, 'utf8');
const release = `
        release {
            storeFile file('release.keystore')
            storePassword System.getenv('KEYSTORE_PASSWORD')
            keyAlias System.getenv('KEY_ALIAS')
            keyPassword System.getenv('KEY_PASSWORD')
        }`;
if (!/signingConfigs\s*\{/.test(g)) throw new Error('signingConfigs block not found in app/build.gradle');
g = g.replace(/signingConfigs\s*\{/, (m) => m + release);
// In the release buildType, swap the debug signing config for ours.
g = g.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
if (!g.includes('signingConfig signingConfigs.release')) throw new Error('could not switch the release build to the release key');
fs.writeFileSync(gradle, g);
console.log('Release build will be signed with your keystore.');
