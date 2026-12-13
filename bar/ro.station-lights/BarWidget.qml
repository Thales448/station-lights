import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Station lights in the bar: the active theme, and a menu that mirrors the real lights live
// (case fans, CPU cooler, RAM, keyboard) with what each one means right now.
// The label reads the engine's state file; the live mirror polls the engine only while the menu is open.
BarWidget {
  id: root
  moduleName: "ro.station-lights"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  readonly property string stateFile: Quickshell.env("HOME") + "/.local/state/station-lights/state.json"
  readonly property string station: Quickshell.env("HOME") + "/.local/bin/station"
  readonly property string engine: "http://127.0.0.1:6743"
  property var info: ({ running: false })
  property var frame: null
  property var layout: []
  property bool popupOpen: false
  function close() { popupOpen = false }

  readonly property bool running: info && info.running === true
  readonly property bool lightsOn: running && info.on !== false
  readonly property var parts: ["top", "middle", "bottom", "cpu", "ram", "keyboard"]

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  // Names come from a file, so only plain slugs ever reach a shell command.
  function safe(name) { return /^[a-z0-9-]{1,40}$/.test(String(name)) ? String(name) : "" }
  function run(args) { if (root.bar) root.bar.run(root.station + " " + args) }
  function clip(s, n) { s = String(s === undefined || s === null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s }
  function hex(h) { return /^[0-9a-f]{6}$/.test(String(h)) ? "#" + h : "#202228" }

  // The color a part shows right now, from the live frame.
  function partColor(p) {
    const f = root.frame
    if (!f || !f.ok) return "#202228"
    if (p === "top") return hex(f.fans[0])
    if (p === "middle") return hex(f.fans[1])
    if (p === "bottom") return hex(f.fans[2])
    if (p === "cpu") return hex(f.cpu)
    if (p === "ram") return hex(f.ram && f.ram[0] ? f.ram[0][11] : "")
    return hex(f.keys ? f.keys[0] : "")
  }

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

  function getJson(path, done) {
    const x = new XMLHttpRequest()
    x.onreadystatechange = function() {
      if (x.readyState !== XMLHttpRequest.DONE || x.status !== 200 || x.responseText.length > 200000) return
      try { done(JSON.parse(x.responseText)) } catch (e) {}
    }
    x.open("GET", root.engine + path)
    x.send()
  }

  Timer {
    interval: 80
    repeat: true
    running: root.popupOpen && root.running
    triggeredOnStart: true
    onTriggered: {
      if (!root.layout.length) root.getJson("/layout", function(l) { if (Array.isArray(l)) root.layout = l.slice(0, 200) })
      root.getJson("/frame", function(f) { root.frame = f })
    }
  }

  function tooltip() {
    if (!running) return strings.t("tooltip.down")
    if (!lightsOn) return strings.t("tooltip.off")
    const lg = info.legend || {}, ro = info.readout || {}
    const lines = [clip(info.theme, 40)]
    for (const k of parts) if (lg[k]) lines.push(strings.t("legend." + k) + ": " + clip(lg[k], 90) + (ro[k] ? "  ·  " + clip(ro[k], 30) : ""))
    return lines.join("\n")
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: !root.running ? "\u{F146C}" : root.lightsOn ? "\u{F0210} " + root.clip(root.info.theme, 14) : "\u{F1A4B}"
    active: root.running && (!!root.info.error || root.info.connected === false)
    tooltipText: root.popupOpen ? "" : root.tooltip()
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
    elide: Text.ElideRight
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(560))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    Column {
      id: column
      width: parent.width
      spacing: Style.space(10)

      // Title: theme and state.
      Row {
        spacing: Style.space(8)
        Label { text: strings.t("title"); font.pixelSize: Style.font.subtitle; font.bold: true }
        Label {
          text: !root.running ? strings.t("notRunning") : root.info.connected === false ? strings.t("disconnected")
                : root.clip(root.info.theme, 20) + (root.info.previewing ? " · " + strings.t("preview") : "")
          opacity: 0.7
        }
      }
      PopupMenuRow {
        visible: !root.running
        text: strings.t("start")
        onTriggered: { if (root.bar) root.bar.run("systemctl --user start station-lights") }
      }

      // The OMEN case, lit live, each light labeled with its value and meaning.
      OmenCase {
        visible: root.running
        width: parent.width
        height: implicitHeight
        frame: root.frame
        readout: root.info.readout || {}
        legend: root.info.legend || {}
        spinning: root.popupOpen
      }

      // The keyboard, key by key.
      Item {
        visible: root.running && root.layout.length > 0
        width: parent.width
        height: width * 6.25 / 18.25
        readonly property real u: width / 18.25
        Repeater {
          model: root.layout
          delegate: Rectangle {
            required property var modelData
            x: (modelData[1] - modelData[3] / 2) * parent.u + 1
            y: (modelData[2] - 0.5) * parent.u + 1
            width: modelData[3] * parent.u - 2
            height: parent.u - 2
            radius: 2
            color: root.frame && root.frame.ok && root.frame.keys ? root.hex(root.frame.keys[modelData[0]]) : "#202228"
          }
        }
      }
      Label {
        visible: root.running && !!(root.info.legend && root.info.legend.keyboard)
        width: parent.width
        wrapMode: Text.Wrap; elide: Text.ElideNone
        font.pixelSize: Style.font.bodySmall
        text: root.running && root.info.legend ? root.clip(root.info.legend.keyboard, 140) : ""
      }

      PanelSeparator { visible: root.running; width: parent.width }

      // Themes and animations as chips: a click switches the lights or plays on them.
      Label { visible: root.running; text: strings.t("themes"); font.bold: true }
      Flow {
        visible: root.running
        width: parent.width
        spacing: Style.space(4)
        Repeater {
          model: root.running ? (root.info.themes || []).slice(0, 30) : []
          delegate: Button {
            required property var modelData
            visible: root.safe(modelData.name) !== ""
            text: root.clip(modelData.name, 16)
            selected: modelData.name === root.info.theme
            tooltipText: root.clip(modelData.description, 100)
            onClicked: root.run("use " + root.safe(modelData.name))
          }
        }
      }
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
            tooltipText: root.clip(modelData.description, 100)
            onClicked: root.run("fire " + root.safe(modelData.name))
          }
        }
      }

      Row {
        visible: root.running
        width: parent.width
        spacing: Style.space(10)
        Label { id: bLabel; text: "\u{F00DF} " + Commons.I18n.formatNumber(Math.round((root.info.brightness || 0) * 100)) + "%"; anchors.verticalCenter: parent.verticalCenter }
        PanelSlider {
          width: parent.width - bLabel.width - power.width - Style.space(20)
          anchors.verticalCenter: parent.verticalCenter
          bar: root.bar
          minimum: 0.05; maximum: 1; step: 0.05
          value: root.info.brightness || 1
          onReleased: function(v) { root.run("brightness " + Math.round(v * 100)) }
        }
        Button {
          id: power
          text: root.lightsOn ? strings.t("turnOff") : strings.t("turnOn")
          onClicked: root.run(root.lightsOn ? "off" : "on")
        }
      }

      PanelSeparator { width: parent.width }
      Row {
        spacing: Style.space(6)
        Button {
          text: "\u{F03D8} " + strings.t("create")
          selected: true
          tooltipText: strings.t("createTip")
          onClicked: { root.close(); root.run("create") }
        }
        Button {
          visible: root.running
          text: strings.t("guide")
          onClicked: {
            root.close()
            if (root.bar) root.bar.run("xdg-open " + root.engine + "/#" + root.safe(root.info.theme))
          }
        }
      }
    }
  }
}
