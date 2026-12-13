import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Shows the active station-lights theme and what each light means.
// Reads the engine's state file (no polling timers); every action goes through the `station` CLI.
BarWidget {
  id: root
  moduleName: "ro.station-lights"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  readonly property string stateFile: Quickshell.env("HOME") + "/.local/state/station-lights/state.json"
  readonly property string station: Quickshell.env("HOME") + "/.local/bin/station"
  property var info: ({ running: false })
  property bool popupOpen: false
  function close() { popupOpen = false }

  readonly property bool running: info && info.running === true
  readonly property bool lightsOn: running && info.on !== false
  readonly property var legendKeys: ["top", "middle", "bottom", "cpu", "ram", "keyboard"]

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  // Names come from a file, so only plain slugs ever reach a shell command.
  function safe(name) { return /^[a-z0-9-]{1,40}$/.test(String(name)) ? String(name) : "" }
  function run(args) { if (root.bar) root.bar.run(root.station + " " + args) }
  function clip(s, n) { s = String(s === undefined || s === null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s }

  FileView {
    path: root.stateFile
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: {
      try { root.info = JSON.parse(text()) } catch (e) { root.info = { running: false } }
    }
    onLoadFailed: root.info = { running: false }
  }

  function legendText() {
    if (!running) return strings.t("tooltip.down")
    if (!lightsOn) return strings.t("tooltip.off")
    const lg = info.legend || {}
    const lines = [clip(info.theme, 40)]
    const ro = info.readout || {}
    for (const k of legendKeys) if (lg[k]) lines.push(strings.t("legend." + k) + ": " + clip(lg[k], 90) + (ro[k] ? "  ·  " + clip(ro[k], 30) : ""))
    return lines.join("\n")
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: !root.running ? "\u{F146C}" : root.lightsOn ? "\u{F1051} " + root.clip(root.info.theme, 14) : "\u{F1A4B}"
    active: root.running && (!!root.info.error || root.info.connected === false)
    tooltipText: root.legendText()
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.RightButton) root.run("toggle")
      else root.popupOpen = !root.popupOpen
    }
  }

  component Label: Text {
    textFormat: Text.PlainText
    color: Commons.Color.popups.text
    font.family: Style.font.family
    font.pixelSize: Style.font.body
    wrapMode: Text.Wrap
    width: parent ? parent.width : 0
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(340))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    Column {
      id: column
      width: parent.width
      spacing: Style.space(6)

      Label { text: strings.t("title"); font.pixelSize: Style.font.subtitle; font.bold: true }

      Label { visible: !root.running; text: strings.t("notRunning"); opacity: 0.8 }
      PopupMenuRow {
        visible: !root.running
        text: strings.t("start")
        onTriggered: { if (root.bar) root.bar.run("systemctl --user start station-lights") }
      }
      Label { visible: root.running && root.info.connected === false; text: strings.t("disconnected"); color: Commons.Color.urgent }

      // What each light means right now.
      Repeater {
        model: root.running ? root.legendKeys.filter(k => root.info.legend && root.info.legend[k]) : []
        delegate: Label {
          required property string modelData
          text: strings.t("legend." + modelData) + ": " + root.clip(root.info.legend[modelData], 120)
          opacity: 0.85
          font.pixelSize: Style.font.bodySmall
        }
      }

      PanelSeparator { visible: root.running; width: parent.width }
      Label { visible: root.running; text: strings.t("themes"); font.bold: true }
      Repeater {
        model: root.running ? (root.info.themes || []).slice(0, 30) : []
        delegate: PopupMenuRow {
          required property var modelData
          visible: root.safe(modelData.name) !== ""
          text: root.clip(modelData.name, 20) + "  ·  " + root.clip(modelData.description, 60)
          checked: modelData.name === root.info.theme
          onTriggered: root.run("use " + root.safe(modelData.name))
        }
      }

      PanelSeparator { visible: root.running; width: parent.width }
      Label { visible: root.running; text: strings.t("animations"); font.bold: true }
      Flow {
        visible: root.running
        width: parent.width
        spacing: Style.space(4)
        Repeater {
          model: root.running ? (root.info.animations || []).slice(0, 30) : []
          delegate: Button {
            required property var modelData
            visible: root.safe(modelData.name) !== ""
            text: root.clip(modelData.name, 16)
            onClicked: root.run("fire " + root.safe(modelData.name))
          }
        }
      }

      PanelSeparator { visible: root.running; width: parent.width }
      Label { visible: root.running; text: strings.t("brightness") + "  " + Commons.I18n.formatNumber(Math.round((root.info.brightness || 0) * 100)) + "%" }
      PanelSlider {
        visible: root.running
        width: parent.width
        bar: root.bar
        minimum: 0.05
        maximum: 1
        step: 0.05
        value: root.info.brightness || 1
        onReleased: function(v) { root.run("brightness " + Math.round(v * 100)) }
      }

      PopupMenuRow {
        visible: root.running
        text: root.lightsOn ? strings.t("turnOff") : strings.t("turnOn")
        onTriggered: root.run(root.lightsOn ? "off" : "on")
      }
      PopupMenuRow {
        visible: root.running
        text: strings.t("guide")
        onTriggered: {
          root.close()
          if (root.bar) root.bar.run("xdg-open http://127.0.0.1:6743/#" + root.safe(root.info.theme))
        }
      }
      PopupMenuRow {
        text: strings.t("newTheme")
        onTriggered: {
          root.close()
          if (root.bar) root.bar.run("xdg-terminal-exec --dir=" + Quickshell.env("HOME") + "/Projects/station-lights")
        }
      }
    }
  }
}
