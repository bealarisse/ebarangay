const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withDevelopmentHttp(config) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) throw new Error('Android manifest is missing its application element.');
    application.$ = application.$ || {};
    application.$['android:usesCleartextTraffic'] = 'true';
    return modConfig;
  });
};
