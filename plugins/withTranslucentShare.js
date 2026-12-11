// Lets the activation sheet float over the app that shared the link (Figma 02: "YouTube stays visible
// behind"). It makes the main Android window translucent; Cooking Assist then paints its own opaque
// background everywhere except the share sheet.
//
// OFF by default. Turn it on in app.json → expo.extra.translucentShare = true AND add
// "./plugins/withTranslucentShare" to expo.plugins, then rebuild. Test on a real phone first:
//  - YouTube is only paused (not stopped) behind a translucent window, so check its audio stops
//    when you start cooking;
//  - check the splash screen and rotation still behave.
// The cleaner long-term version is a separate translucent Activity that only handles the share intent.
const { withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

module.exports = function withTranslucentShare(config) {
  return withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults;
    const set = (name, value) => {
      styles.resources.style = AndroidConfig.Styles.assignStylesValue(styles, {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        name,
        value,
      }).resources.style;
    };
    set('android:windowIsTranslucent', 'true');
    set('android:windowBackground', '@android:color/transparent');
    return cfg;
  });
};
