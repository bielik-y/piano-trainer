Pod::Spec.new do |s|
  s.name           = 'ExpoMidi'
  s.version        = '0.1.0'
  s.summary        = 'Приём MIDI с цифрового пианино (USB и Bluetooth) через CoreMIDI'
  s.description    = 'Локальный Expo-модуль Piano Trainer: список источников MIDI, подключение, ноты и педаль с нативной меткой времени.'
  s.license        = 'UNLICENSED'
  s.author         = 'Piano Trainer'
  s.homepage       = 'https://github.com/bielik-y/piano-trainer'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/bielik-y/piano-trainer.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreMIDI'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
