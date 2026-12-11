/**
 * Windows limits paths to 260 characters and the React Native C++ build (CMake/ninja) produces very
 * long ones, which fails with "ninja: error: mkdir(...): No such file or directory".
 * On Windows only, this moves CMake's build folder to a short path. Other platforms are untouched.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// cookalong: short native build path (Windows)';

module.exports = function withShortNativeBuildPath(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += `
${MARKER}
if (System.getProperty("os.name").toLowerCase().contains("windows")) {
    android {
        externalNativeBuild {
            cmake {
                buildStagingDirectory = file("C:/cx/ck")
            }
        }
    }
}
`;
    }
    return cfg;
  });
};
