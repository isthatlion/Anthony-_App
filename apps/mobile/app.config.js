// app.json holds the app's settings; this only adds the web sub-folder for GitHub Pages.
// EXPO_BASE_URL is set by scripts/pages/build.sh (e.g. /Anthony-_App); unset everywhere else.
module.exports = ({ config }) =>
  process.env.EXPO_BASE_URL
    ? { ...config, experiments: { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL } }
    : config;
