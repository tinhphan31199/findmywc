// Local config plugin: Xcode 27 chỉ hỗ trợ deployment target 15.0–27.x,
// nhưng vài Pod còn khai thấp (ReachabilitySwift 12.0, privacy bundles
// 11/14) làm `expo run:ios` BUILD FAILED. Nâng mọi pod target lên tối
// thiểu bằng app target sau `pod install`. Sống qua `expo prebuild`.
const { withPodfile } = require("@expo/config-plugins");

function anchor() {
  return "# This is necessary for Xcode 14, because it signs resource bundles by default";
}

module.exports = function withIosMinDeploymentTarget(config) {
  return withPodfile(config, (config) => {
    const snippet = `
    # Xcode 27: deployment target tối thiểu iOS 15 — nâng pod còn để thấp hơn.
    min_target = podfile_properties['ios.deploymentTarget'] || '15.1'
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        if current && Gem::Version.new(current.to_s) < Gem::Version.new(min_target)
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = min_target
        end
      end
    end`;
    if (
      typeof config.modResults.contents === "string" &&
      !config.modResults.contents.includes("min_target = podfile_properties") &&
      config.modResults.contents.includes(anchor())
    ) {
      config.modResults.contents = config.modResults.contents.replace(
        anchor(),
        `${snippet}\n${anchor()}`,
      );
    }
    return config;
  });
};
