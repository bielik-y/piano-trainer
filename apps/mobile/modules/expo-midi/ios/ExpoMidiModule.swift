import CoreMIDI
import ExpoModulesCore

/// Приём MIDI с цифрового пианино через CoreMIDI.
///
/// USB-устройства CoreMIDI находит сам; Bluetooth-устройство появляется здесь же как обычный
/// источник, когда его сопрягли в системном окне Apple. Время каждого сообщения — метка пакета
/// CoreMIDI (host time, `mach_absolute_time`) в миллисекундах, а не момент прихода события в JS.
public final class ExpoMidiModule: Module {
  private var client = MIDIClientRef()
  private var inputPort = MIDIPortRef()
  private var ready = false

  /// Подключённый источник. Меняется из очереди вызовов JS и из потоков CoreMIDI — только под замком.
  private let lock = NSLock()
  private var connectedEndpoint = MIDIEndpointRef()
  private var connectedId: String?

  private let timebase: mach_timebase_info_data_t = {
    var info = mach_timebase_info_data_t()
    mach_timebase_info(&info)
    return info
  }()

  public func definition() -> ModuleDefinition {
    Name("ExpoMidi")

    Events("onMidiMessages", "onDevicesChanged", "onConnectionStateChanged")

    OnCreate {
      self.setUp()
    }

    OnDestroy {
      self.tearDown()
    }

    AsyncFunction("listDevices") { () -> [[String: String]] in
      return self.currentSources().map { $0.info }
    }

    AsyncFunction("connect") { (deviceId: String) throws in
      try self.connect(deviceId: deviceId)
    }

    AsyncFunction("disconnect") {
      self.disconnect()
    }

    /// Текущее время на шкале меток MIDI, мс.
    Function("now") { () -> Double in
      return self.milliseconds(mach_absolute_time())
    }
  }

  // MARK: - Клиент и порт

  private func setUp() {
    let clientStatus = MIDIClientCreateWithBlock("PianoTrainer" as CFString, &client) { [weak self] notification in
      self?.handleNotification(notification.pointee.messageID)
    }
    guard clientStatus == noErr else {
      NSLog("ExpoMidi: MIDIClientCreateWithBlock failed: %d", clientStatus)
      return
    }
    // Протокол MIDI 1.0: CoreMIDI сам разбирает поток байтов (running status, SysEx)
    // и отдаёт каждое сообщение отдельным 32-битным словом UMP.
    let portStatus = MIDIInputPortCreateWithProtocol(
      client, "PianoTrainer Input" as CFString, ._1_0, &inputPort
    ) { [weak self] eventList, _ in
      self?.receive(eventList)
    }
    guard portStatus == noErr else {
      NSLog("ExpoMidi: MIDIInputPortCreateWithProtocol failed: %d", portStatus)
      return
    }
    ready = true
  }

  private func tearDown() {
    disconnect()
    if inputPort != 0 {
      MIDIPortDispose(inputPort)
      inputPort = 0
    }
    if client != 0 {
      MIDIClientDispose(client)
      client = 0
    }
    ready = false
  }

  // MARK: - Устройства

  private struct Source {
    let endpoint: MIDIEndpointRef
    let info: [String: String]
    var id: String { info["id"] ?? "" }
  }

  private func currentSources() -> [Source] {
    var result: [Source] = []
    let count = MIDIGetNumberOfSources()
    for index in 0..<count {
      let endpoint = MIDIGetSource(index)
      if endpoint == 0 { continue }
      if integerProperty(endpoint, kMIDIPropertyOffline) == 1 { continue }
      let transport = transport(of: endpoint)
      // «Network Session» есть на каждом iPhone и инструментом не является.
      if transport == "network" { continue }
      let uniqueId = integerProperty(endpoint, kMIDIPropertyUniqueID) ?? 0
      let name =
        stringProperty(endpoint, kMIDIPropertyDisplayName)
        ?? stringProperty(endpoint, kMIDIPropertyName)
        ?? "MIDI"
      let manufacturer = stringProperty(endpoint, kMIDIPropertyManufacturer) ?? ""
      result.append(
        Source(
          endpoint: endpoint,
          info: [
            "id": String(uniqueId),
            "name": name,
            "manufacturer": manufacturer,
            "transport": transport,
          ]
        ))
    }
    return result
  }

  /// usb | ble | network | virtual — по драйверу устройства, которому принадлежит источник.
  private func transport(of endpoint: MIDIEndpointRef) -> String {
    var entity = MIDIEntityRef()
    guard MIDIEndpointGetEntity(endpoint, &entity) == noErr, entity != 0 else { return "virtual" }
    var device = MIDIDeviceRef()
    guard MIDIEntityGetDevice(entity, &device) == noErr, device != 0 else { return "virtual" }
    let owner = (stringProperty(device, kMIDIPropertyDriverOwner) ?? "").lowercased()
    if owner.contains("bluetooth") { return "ble" }
    if owner.contains("rtp") || owner.contains("network") { return "network" }
    if owner.contains("iac") { return "virtual" }
    return "usb"
  }

  private func handleNotification(_ messageId: MIDINotificationMessageID) {
    switch messageId {
    case .msgSetupChanged, .msgPropertyChanged:
      refresh()
    default:
      break
    }
  }

  /// Новый список устройств в JS; если подключённое устройство пропало — «связь потеряна».
  private func refresh() {
    let sources = currentSources()
    sendEvent("onDevicesChanged", ["devices": sources.map { $0.info }])

    var lostId: String?
    lock.lock()
    if let id = connectedId, !sources.contains(where: { $0.id == id }) {
      if connectedEndpoint != 0 {
        MIDIPortDisconnectSource(inputPort, connectedEndpoint)
      }
      connectedEndpoint = 0
      connectedId = nil
      lostId = id
    }
    lock.unlock()

    if let lostId {
      sendEvent("onConnectionStateChanged", ["state": "lost", "deviceId": lostId])
    }
  }

  // MARK: - Подключение

  private func connect(deviceId: String) throws {
    guard ready else { throw MidiUnavailableException() }
    guard let source = currentSources().first(where: { $0.id == deviceId }) else {
      throw DeviceNotFoundException(deviceId)
    }

    lock.lock()
    if connectedEndpoint != 0 {
      MIDIPortDisconnectSource(inputPort, connectedEndpoint)
    }
    let status = MIDIPortConnectSource(inputPort, source.endpoint, nil)
    if status == noErr {
      connectedEndpoint = source.endpoint
      connectedId = deviceId
    } else {
      connectedEndpoint = 0
      connectedId = nil
    }
    lock.unlock()

    guard status == noErr else { throw ConnectFailedException(status) }
    sendEvent("onConnectionStateChanged", ["state": "connected", "deviceId": deviceId])
  }

  private func disconnect() {
    lock.lock()
    let id = connectedId
    if connectedEndpoint != 0 {
      MIDIPortDisconnectSource(inputPort, connectedEndpoint)
    }
    connectedEndpoint = 0
    connectedId = nil
    lock.unlock()

    if let id {
      sendEvent("onConnectionStateChanged", ["state": "disconnected", "deviceId": id])
    }
  }

  // MARK: - Приём сообщений

  /// Вызывается в потоке CoreMIDI. В JS уходят только нажатия, отпускания и контроллеры
  /// одной пачкой на список пакетов: [status, data1, data2, время в мс].
  private func receive(_ eventList: UnsafePointer<MIDIEventList>) {
    var messages: [[Double]] = []
    for packetPointer in eventList.unsafeSequence() {
      let packet = packetPointer.pointee
      // Нулевая метка у CoreMIDI значит «сейчас».
      let time = milliseconds(packet.timeStamp == 0 ? mach_absolute_time() : packet.timeStamp)
      let wordCount = min(Int(packet.wordCount), 64)
      withUnsafeBytes(of: packet.words) { raw in
        var index = 0
        while index < wordCount {
          let word = raw.load(fromByteOffset: index * 4, as: UInt32.self)
          let messageType = word >> 28
          // 0x2 — канальное сообщение MIDI 1.0 в одном слове.
          if messageType == 0x2 {
            let status = (word >> 16) & 0xFF
            let kind = status & 0xF0
            if kind == 0x80 || kind == 0x90 || kind == 0xB0 {
              messages.append([
                Double(status), Double((word >> 8) & 0x7F), Double(word & 0x7F), time,
              ])
            }
          }
          index += umpWordCount(messageType)
        }
      }
    }
    guard !messages.isEmpty else { return }

    lock.lock()
    let id = connectedId ?? ""
    lock.unlock()
    sendEvent("onMidiMessages", ["deviceId": id, "messages": messages])
  }

  private func milliseconds(_ hostTime: UInt64) -> Double {
    return Double(hostTime) * Double(timebase.numer) / Double(timebase.denom) / 1_000_000
  }
}

// MARK: - Вспомогательное

private func integerProperty(_ object: MIDIObjectRef, _ property: CFString) -> Int32? {
  var value: Int32 = 0
  return MIDIObjectGetIntegerProperty(object, property, &value) == noErr ? value : nil
}

private func stringProperty(_ object: MIDIObjectRef, _ property: CFString) -> String? {
  var value: Unmanaged<CFString>?
  guard MIDIObjectGetStringProperty(object, property, &value) == noErr, let value else {
    return nil
  }
  return value.takeRetainedValue() as String
}

/// Длина сообщения UMP в 32-битных словах по его типу (старшие 4 бита первого слова).
private func umpWordCount(_ messageType: UInt32) -> Int {
  switch messageType {
  case 0x0, 0x1, 0x2, 0x6, 0x7:
    return 1
  case 0x3, 0x4, 0x8, 0x9, 0xA:
    return 2
  case 0xB, 0xC:
    return 3
  default:
    return 4
  }
}
