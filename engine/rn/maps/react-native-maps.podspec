require 'json'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
Pod::Spec.new do |s|
  s.name = 'react-native-maps'
  s.version = package['version']
  s.summary = package['description']
  s.authors = package['author']
  s.homepage = package['homepage']
  s.license = package['license']
  s.platform = :ios, '15.1'
  s.source = { :git => 'https://github.com/react-native-maps/react-native-maps.git', :tag => "v#{s.version}" }
  s.source_files = 'ios/NMMap.m'
  s.frameworks = 'CoreLocation', 'QuartzCore', 'UIKit'
  respond_to?(:install_modules_dependencies, true) ? install_modules_dependencies(s) : s.dependency('React-Core')
  # quem usa o Google pede react-native-maps/Google; aqui o mapa é o mesmo
  s.subspec('Maps') { |x| x.source_files = 'ios/NMMap.m' }
  s.subspec('Google') { |x| x.source_files = 'ios/NMMap.m' }
  s.subspec('Generated') { |x| x.source_files = 'ios/NMMap.m' }
end
