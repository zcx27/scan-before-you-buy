// Make the debug APK standalone: bundle JS into the APK (no Metro / dev
// launcher needed) so the installed app opens straight into the UI.
// CI builds assembleDebug (workflow file cannot be changed via the GitHub
// App), and expo-dev-client has been removed, so debuggableVariants=[] is
// what turns the debug build into a self-contained, installable app.
const { withAppBuildGradle } = require('@expo/config-plugins')

module.exports = function withStandalone(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents
    if (!contents.includes('debuggableVariants = []')) {
      contents = contents.replace(
        'autolinkLibrariesWithApp()',
        'debuggableVariants = []\n    autolinkLibrariesWithApp()',
      )
    }
    cfg.modResults.contents = contents
    return cfg
  })
}
