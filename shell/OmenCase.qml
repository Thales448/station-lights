pragma ComponentBehavior: Bound
import QtQuick
import qs.Commons

// A drawing of the OMEN 40L lit with the live frame: the side window (radiator, CPU cooler, RAM, GPU,
// PSU shroud) on the left and the front panel's three fans on the right. Each light carries its own
// label: the live value big, what it means small.
Item {
  id: rig

  property var frame: null      // /frame from the engine
  property var readout: ({})    // theme readouts, by part
  property var legend: ({})     // theme meanings, by part
  property bool spinning: false

  implicitHeight: width * 0.9

  readonly property bool live: !!(frame && frame.ok)
  function hex(h) { return /^[0-9a-f]{6}$/.test(String(h)) ? "#" + h : "#202228" }
  function txt(s, n) { s = String(s === undefined || s === null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s }

  component Caption: Text {
    textFormat: Text.PlainText
    font.family: Style.font.family
    color: "#eceef2"
    horizontalAlignment: Text.AlignHCenter
    elide: Text.ElideRight
  }

  // A case fan or pump: glow, lit ring, spinning blades, and a dark hub holding the label.
  component Fan: Item {
    id: fan
    property color led: "#202228"
    property string value: ""
    property string meaning: ""
    property int bladeCount: 7
    property real hub: 0.64
    width: 100; height: width

    Rectangle { anchors.centerIn: parent; width: parent.width * 1.16; height: width; radius: width / 2; color: fan.led; opacity: rig.live ? 0.16 : 0 }
    Rectangle { anchors.centerIn: parent; width: parent.width * 1.06; height: width; radius: width / 2; color: fan.led; opacity: rig.live ? 0.22 : 0 }
    Rectangle {
      anchors.fill: parent
      radius: width / 2
      color: "#0b0c0f"
      border.width: Math.max(3, Math.round(width * 0.075))
      border.color: fan.led
    }
    Item {
      id: blades
      anchors.centerIn: parent
      width: parent.width * 0.84; height: width
      Repeater {
        model: fan.bladeCount
        delegate: Rectangle {
          id: blade
          required property int index
          x: blades.width / 2
          y: blades.height / 2 - height / 2
          width: blades.width * 0.5
          height: blades.width * 0.2
          radius: height / 2
          color: Qt.darker(fan.led, 2.6)
          transform: Rotation { origin.x: 0; origin.y: blades.width * 0.1; angle: blade.index * 360 / fan.bladeCount }
        }
      }
      RotationAnimator on rotation {
        from: 0; to: 360; duration: 1400; loops: Animation.Infinite
        running: rig.spinning && Style.duration(100) > 0
      }
    }
    Rectangle {
      anchors.centerIn: parent
      width: parent.width * fan.hub; height: width; radius: width / 2
      color: "#0d0e11"; opacity: 0.94
      border.width: 1; border.color: "#14ffffff"
    }
    Column {
      anchors.centerIn: parent
      width: parent.width * fan.hub * 0.9
      spacing: 1
      Caption {
        width: parent.width; text: fan.value; font.bold: true
        fontSizeMode: Text.HorizontalFit; minimumPixelSize: 9
        font.pixelSize: Math.max(10, Math.round(fan.width * 0.12))
      }
      Caption {
        width: parent.width
        text: fan.meaning
        opacity: 0.75
        wrapMode: Text.Wrap
        maximumLineCount: 3
        font.pixelSize: Math.max(9, Math.round(fan.width * 0.075))
      }
    }
  }

  // ---------- chassis ----------
  Rectangle {
    id: chassis
    anchors.fill: parent
    radius: 14
    gradient: Gradient {
      GradientStop { position: 0; color: "#24262c" }
      GradientStop { position: 1; color: "#0f1013" }
    }
    border.color: "#34363e"
  }
  // feet
  Repeater {
    model: 2
    delegate: Rectangle {
      required property int index
      x: index === 0 ? rig.width * 0.08 : rig.width * 0.82
      y: rig.height - 3; width: rig.width * 0.1; height: 5; radius: 2; color: "#08090b"
    }
  }

  // ---------- side window ----------
  Rectangle {
    id: glass
    x: 10; y: 10
    width: rig.width * 0.6; height: rig.height - 20
    radius: 9
    color: "#0a0b0e"
    border.color: "#18ffffff"
    clip: true

    // motherboard with a few traces
    Rectangle {
      id: board
      x: 8; y: 8; width: parent.width - 16; height: parent.height * 0.66
      radius: 4; color: "#131418"; border.color: "#1d1f25"
      Repeater {
        model: 6
        delegate: Rectangle {
          required property int index
          x: board.width * (0.06 + index * 0.15); y: board.height * 0.55
          width: 1; height: board.height * 0.4; color: "#1c1e24"
        }
      }
    }

    // radiator along the top
    Rectangle {
      id: radiator
      x: 14; y: 12; width: parent.width - 28; height: parent.height * 0.07
      radius: 3; color: "#191a1f"; border.color: "#25272e"
      Repeater {
        model: 22
        delegate: Rectangle {
          required property int index
          x: 4 + index * (radiator.width - 8) / 22; y: 3; width: 1; height: radiator.height - 6; color: "#2a2c33"
        }
      }
    }

    // pump tubes from the cooler up to the radiator
    Repeater {
      model: 2
      delegate: Rectangle {
        required property int index
        x: cooler.x + cooler.width * (0.32 + index * 0.3)
        y: radiator.y + radiator.height
        width: Math.max(4, cooler.width * 0.07); radius: width / 2
        height: cooler.y - y + cooler.height * 0.2
        color: "#1a1b20"; border.color: "#2a2c33"
      }
    }

    Fan {
      id: cooler
      x: parent.width * 0.07
      y: parent.height * 0.2
      width: parent.width * 0.5
      bladeCount: 0
      hub: 0.78
      led: rig.live ? rig.hex(rig.frame.cpu) : "#202228"
      value: rig.txt(rig.readout.cpu, 16)
      meaning: rig.txt(rig.legend.cpu, 40)
    }

    // RAM sticks, right beside the cooler
    Row {
      id: ram
      x: cooler.x + cooler.width + parent.width * 0.08
      y: cooler.y - parent.height * 0.02
      spacing: Math.max(4, parent.width * 0.025)
      Repeater {
        model: 2
        delegate: Rectangle {
          id: stick
          required property int index
          width: Math.max(14, glass.width * 0.075)
          height: cooler.height * 1.08
          radius: 3
          color: "#1c1d22"; border.color: "#32343c"
          Column {
            anchors.fill: parent; anchors.margins: 3
            spacing: 1
            Repeater {
              model: 12
              delegate: Rectangle {
                required property int index
                width: parent.width
                height: (stick.height - 6 - 11) / 12
                radius: 1
                // Frames list LEDs bottom to top; a Column draws top to bottom.
                color: rig.live && rig.frame.ram ? rig.hex(rig.frame.ram[stick.index][11 - index]) : "#202228"
              }
            }
          }
        }
      }
    }
    Column {
      x: ram.x - 6; y: ram.y + ram.height + 4
      width: glass.width - x - 6
      Caption { width: parent.width; horizontalAlignment: Text.AlignLeft; text: rig.txt(rig.readout.ram, 22); font.bold: true; font.pixelSize: 12 }
      Caption {
        width: parent.width; horizontalAlignment: Text.AlignLeft
        text: rig.txt(rig.legend.ram, 60); opacity: 0.7; wrapMode: Text.Wrap; maximumLineCount: 2; font.pixelSize: 10
      }
    }

    // GPU
    Rectangle {
      id: gpu
      x: 12; y: parent.height * 0.7
      width: parent.width - 24; height: parent.height * 0.12
      radius: 5
      gradient: Gradient {
        GradientStop { position: 0; color: "#2a2c33" }
        GradientStop { position: 1; color: "#16171b" }
      }
      border.color: "#3a3c44"
      Repeater {
        model: 2
        delegate: Rectangle {
          required property int index
          width: gpu.height * 0.78; height: width; radius: width / 2
          x: gpu.width * (0.2 + index * 0.32); anchors.verticalCenter: parent.verticalCenter
          color: "#101114"; border.color: "#2f3138"
        }
      }
      Caption { anchors.right: parent.right; anchors.rightMargin: 8; anchors.verticalCenter: parent.verticalCenter; text: "GPU"; opacity: 0.45; font.pixelSize: 10 }
    }

    // PSU shroud with the OMEN wordmark
    Rectangle {
      x: 0; y: parent.height * 0.86; width: parent.width; height: parent.height * 0.14
      color: "#17181c"; border.color: "#24262c"
      Caption { anchors.centerIn: parent; text: "O M E N"; opacity: 0.4; font.pixelSize: 11; font.bold: true }
    }

    // glass reflection
    Rectangle {
      x: -parent.width * 0.2; y: -parent.height * 0.3
      width: parent.width * 0.35; height: parent.height * 1.8
      rotation: 24
      gradient: Gradient {
        orientation: Gradient.Horizontal
        GradientStop { position: 0; color: "#00ffffff" }
        GradientStop { position: 0.5; color: "#0dffffff" }
        GradientStop { position: 1; color: "#00ffffff" }
      }
    }
  }

  // ---------- front panel ----------
  Rectangle {
    id: front
    x: glass.x + glass.width + 10
    y: 10
    width: rig.width - x - 10
    height: rig.height - 20
    radius: 9
    color: "#111216"
    border.color: "#2c2e36"
    clip: true

    // mesh texture
    Repeater {
      model: 40
      delegate: Rectangle {
        required property int index
        x: 0; y: index * front.height / 40; width: front.width; height: 1; color: "#09ffffff"
      }
    }

    // light bar down the panel edge
    Rectangle {
      x: 5; y: parent.height * 0.08; width: 3; height: parent.height * 0.84; radius: 2
      color: rig.live ? rig.hex(rig.frame.logo) : "#202228"
    }

    Column {
      id: fans
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.horizontalCenterOffset: 3
      y: parent.height * 0.035
      spacing: (front.height * 0.86 - 3 * fanSize) / 2
      readonly property real fanSize: Math.min(front.width * 0.84, front.height * 0.28)
      Fan {
        width: fans.fanSize
        led: rig.live ? rig.hex(rig.frame.fans[0]) : "#202228"
        value: rig.txt(rig.readout.top, 16); meaning: rig.txt(rig.legend.top, 48)
      }
      Fan {
        width: fans.fanSize
        led: rig.live ? rig.hex(rig.frame.fans[1]) : "#202228"
        value: rig.txt(rig.readout.middle, 16); meaning: rig.txt(rig.legend.middle, 48)
      }
      Fan {
        width: fans.fanSize
        led: rig.live ? rig.hex(rig.frame.fans[2]) : "#202228"
        value: rig.txt(rig.readout.bottom, 16); meaning: rig.txt(rig.legend.bottom, 48)
      }
    }

    // OMEN diamond
    Rectangle {
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.horizontalCenterOffset: 3
      y: parent.height * 0.92
      width: Math.max(12, front.width * 0.1); height: width
      rotation: 45; color: "transparent"
      border.width: 2; border.color: rig.live ? rig.hex(rig.frame.logo) : "#333"
    }
  }
}
