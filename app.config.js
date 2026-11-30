const withDevelopmentHttp = require('./plugins/withDevelopmentHttp');

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins || []),
    [
      'expo-dev-client',
      {
        launchMode: 'most-recent',
        android: { defaultLaunchURL: 'http://10.0.2.2:8081' },
      },
    ],
    ...(process.env.EXPO_ALLOW_LOCAL_HTTP === 'true' ? [withDevelopmentHttp] : []),
  ],
});
