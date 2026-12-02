import CoreMIDI
import ExpoModulesCore

internal final class MidiUnavailableException: Exception {
  override var reason: String {
    "CoreMIDI client or input port could not be created"
  }
}

internal final class DeviceNotFoundException: GenericException<String> {
  override var reason: String {
    "MIDI source '\(param)' is not available"
  }
}

internal final class ConnectFailedException: GenericException<OSStatus> {
  override var reason: String {
    "MIDIPortConnectSource failed with status \(param)"
  }
}
