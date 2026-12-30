const brands = require('../../packages/shared/brands.json');
const { releaseApiUrl } = require('../../packages/shared/release-api.cjs');

module.exports = ({ config }) => {
  const id = process.env.EXPO_PUBLIC_CLUB || 'nacional';
  const club = brands[id];
  if (!Object.hasOwn(brands, id)) throw new Error(`Clube não configurado: ${id}`);
  if (process.env.NACIONAL_RELEASE === '1' || process.env.EAS_BUILD_PROFILE === 'production') {
    releaseApiUrl(process.env.EXPO_PUBLIC_API_URL);
    if (id !== 'nacional') throw new Error('Use EXPO_PUBLIC_CLUB=nacional para distribuir o Sócio Canário.');
  }
  const icon = `./assets/launcher/${id}.png`;
  return {
    ...config,
    // EAS and Expo prebuild must derive the same Xcode target from this name.
    name: process.env.IOS_XCODE_PROJECT_NAME || club.appName,
    version: process.env.IOS_RELEASE_VERSION || config.version,
    icon,
    web: { ...config.web, favicon: icon },
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        CFBundleDisplayName: club.appName,
      },
    },
    android: {
      ...config.android,
      adaptiveIcon: {
        foregroundImage: `./assets/launcher/${id}-foreground.png`,
        backgroundColor: id === 'nacional' ? '#05110b' : '#ffffff',
      },
    },
    plugins: config.plugins.map((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-camera'
      ? [plugin[0], { ...plugin[1], cameraPermission: `Permitir que o app do ${club.name} leia QRs de ingressos e vendas.` }]
      : plugin),
    extra: { ...config.extra, clubId: id },
  };
};
