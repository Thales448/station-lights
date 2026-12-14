pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons

// Full-width strip behind a clear bar: a mirrored spectrum analyzer in neon pixels.
//
// Each bar is one part of the song (bass in the middle slot, higher parts
// alternating outward) and grows out from the center both ways as that part gets
// louder, with a bright pixel cap at its tip that hangs, then falls. The center
// itself stays dark: each bar starts black and brightens as it travels out, so
// the light seems to come out of nothing. All bars show one shared color field
// that leans with the song's pitch, so the rows read as one picture.
//
// Every design choice comes from the active station-lights theme (its `strip`
// block, served at /strip, re-read every 2 s), so saving the theme restyles
// this live. Redrawn on every screen refresh and eased between readings.
// No white, no yellow.
//
// The strip only exists while the station-lights engine answers on 127.0.0.1:6743
// and the active theme leaves `strip.enabled` on; otherwise the bar is left as it was.
Item {
  id: root
  property var shell: null

  // The engine answered /strip recently, and the theme wants the strip.
  property bool engineUp: false
  property int misses: 0
  readonly property bool show: engineUp && cfg.enabled && !barHidden

  // Design settings. These are the fallbacks; the theme's values replace them.
  property var cfg: ({
    enabled: true, bars: 4, gap: 1, cell: 2, centerFade: 0.3, attack: 28, release: 7,
    capHold: 0.35, capGravity: 1.6, capWidth: 3, kickPush: 0.25,
    hueSpread: 0.6, pitchLean: 0.55, lightness: 0.42, capLightness: 0.5,
    glassMiddle: 0.5, glassRight: 0.45
  })
  readonly property int bars: cfg.bars

  property var bands: []
  property bool silent: true
  property int beats: 0
  property real pitch: 0.4
  property real phase: 0

  // Shown state, eased every frame: bar lengths and caps (0..1 of the half width).
  property var shown: []
  property var caps: []
  property var capHold: []
  property var capFall: []
  property int lastBeats: -1
  property real kick: 0
  property int frame: 0
  property bool moving: false

  readonly property string edge: shell && shell.bar && shell.bar.position ? shell.bar.position : "top"
  readonly property bool vertical: edge === "left" || edge === "right"
  readonly property bool barHidden: !!(shell && shell.bar && shell.bar.barHidden)
  readonly property bool animate: Style.duration(100) > 0

  // Cyan, sky, blue, indigo, violet, magenta, then green. The last step falls
  // through blue, not through yellow.
  function hueAt(t) {
    var hues = [168, 196, 228, 262, 292, 322, 148]
    var x = (((t % 1) + 1) % 1) * (hues.length - 1)
    var i = Math.floor(x)
    var f = x - i
    var b = hues[Math.min(hues.length - 1, i + 1)]
    return hues[i] + (b - hues[i]) * f
  }

  function num(v, lo, hi, fallback) {
    v = Number(v)
    return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback
  }

  // Band edges per bar over the 32 bands, roughly log spaced so bass gets its own bars.
  function edges(n) {
    var e = [0]
    for (var i = 1; i < n; i++) e.push(Math.max(e[i - 1] + 1, Math.min(32 - (n - i), Math.round(Math.pow(32, i / n)))))
    e.push(32)
    return e
  }
  readonly property var bandEdges: edges(bars)

  // Slot (top to bottom) for each bar: bass in the middle, then below, above, below...
  function slots(n) {
    var mid = Math.floor(n / 2), order = [], pos = [mid]
    for (var d = 1; pos.length < n; d++) {
      if (mid + d < n) pos.push(mid + d)
      if (mid - d >= 0 && pos.length < n) pos.push(mid - d)
    }
    for (var s = 0; s < n; s++) order.push(0)
    for (var g = 0; g < n; g++) order[pos[g]] = g
    return order
  }
  readonly property var order: slots(bars)

  onBarsChanged: {
    var z = []
    for (var i = 0; i < bars; i++) z.push(0)
    shown = z.slice(); caps = z.slice(); capHold = z.slice(); capFall = z.slice()
  }
  Component.onCompleted: barsChanged()

  function level(g) {
    var n = bands.length
    if (n === 0) return 0
    var e = root.bandEdges
    var a = Math.min(n - 1, Math.floor(e[g] * n / 32)), b = Math.max(a + 1, Math.min(n, Math.floor(e[g + 1] * n / 32)))
    var s = 0
    for (var i = a; i < b; i++) s += bands[i]
    return s / (b - a)
  }

  function takeAudio(body) {
    if (!body || !Array.isArray(body.bands) || body.bands.length > 64) return
    var next = []
    var loud = 0
    for (var i = 0; i < body.bands.length; i++) {
      var v = num(body.bands[i], 0, 1, 0)
      next.push(v)
      if (v > loud) loud = v
    }
    root.bands = next
    root.silent = body.silent === true || loud < 0.02
    root.beats = Math.floor(num(body.beats, 0, 1e9, 0))
    root.pitch = num(body.pitch, 0, 1, 0.4)
  }

  // Theme settings, each clamped to a safe range so a typo can't break the bar or turn it white.
  function takeSettings(b) {
    if (!b || typeof b !== "object") return
    var c = root.cfg
    var next = {
      enabled: b.enabled !== false,
      bars: Math.round(num(b.bars, 2, 8, c.bars)),
      gap: Math.round(num(b.gap, 0, 4, c.gap)),
      cell: Math.round(num(b.cell, 1, 8, c.cell)),
      centerFade: num(b.centerFade, 0, 0.9, c.centerFade),
      attack: num(b.attack, 1, 80, c.attack),
      release: num(b.release, 0.5, 40, c.release),
      capHold: num(b.capHold, 0, 3, c.capHold),
      capGravity: num(b.capGravity, 0.1, 10, c.capGravity),
      capWidth: Math.round(num(b.capWidth, 0, 10, c.capWidth)),
      kickPush: num(b.kickPush, 0, 1, c.kickPush),
      hueSpread: num(b.hueSpread, 0, 1, c.hueSpread),
      pitchLean: num(b.pitchLean, 0, 1, c.pitchLean),
      lightness: num(b.lightness, 0.05, 0.5, c.lightness),
      capLightness: num(b.capLightness, 0.05, 0.5, c.capLightness),
      glassMiddle: num(b.glassMiddle, 0, 1, c.glassMiddle),
      glassRight: num(b.glassRight, 0, 1, c.glassRight)
    }
    if (JSON.stringify(next) !== JSON.stringify(c)) root.cfg = next
  }

  function get(path, done, failed) {
    var x = new XMLHttpRequest()
    x.onreadystatechange = function() {
      if (x.readyState !== XMLHttpRequest.DONE) return
      if (x.status !== 200 || x.responseText.length > 8000) { if (failed) failed(); return }
      try { done(JSON.parse(x.responseText)) } catch (e) { if (failed) failed() }
    }
    x.open("GET", "http://127.0.0.1:6743" + path)
    x.send()
  }

  // Ease bars toward the music and move the caps. dt in seconds.
  function step(dt) {
    dt = Math.max(0.001, Math.min(0.1, dt))
    var c = root.cfg
    if (root.beats !== root.lastBeats) {
      if (root.lastBeats >= 0) root.kick = 1
      root.lastBeats = root.beats
    }
    root.kick *= Math.exp(-dt * 9)
    var up = 1 - Math.exp(-dt * c.attack)
    var down = 1 - Math.exp(-dt * c.release)
    var s = root.shown.slice(), cp = root.caps.slice(), h = root.capHold.slice(), f = root.capFall.slice()
    var moving = false
    for (var g = 0; g < s.length; g++) {
      var target = root.silent ? 0 : Math.pow(root.level(g), 0.85)
      if (g < 2) target = Math.min(1, target + c.kickPush * root.kick)
      s[g] += (target - s[g]) * (target > s[g] ? up : down)
      if (s[g] >= cp[g]) { cp[g] = s[g]; h[g] = c.capHold; f[g] = 0 }
      else if (h[g] > 0) h[g] -= dt
      else { f[g] += dt * c.capGravity; cp[g] = Math.max(s[g], cp[g] - f[g] * dt) }
      if (s[g] > 0.002 || cp[g] > 0.002) moving = true
    }
    root.shown = s; root.caps = cp; root.capHold = h; root.capFall = f
    root.phase += dt * (root.silent ? 0.01 : 0.03)
    root.frame++
    return moving
  }

  // Music levels, 30 a second, only while the strip is showing.
  Timer {
    interval: 33
    repeat: true
    running: root.show
    triggeredOnStart: true
    onTriggered: root.get("/audio", root.takeAudio)
  }

  // Settings, and whether the engine is there at all. Two misses in a row hide the strip.
  Timer {
    interval: 2000
    repeat: true
    running: !root.barHidden
    triggeredOnStart: true
    onTriggered: root.get("/strip", function(b) {
      root.misses = 0
      root.engineUp = true
      root.takeSettings(b)
    }, function() {
      root.misses++
      if (root.misses >= 2) { root.engineUp = false; root.silent = true }
    })
  }

  // Every screen refresh while there is something to move; idle when silent and settled.
  FrameAnimation {
    running: root.show && root.animate && (!root.silent || root.moving)
    onTriggered: root.moving = root.step(frameTime)
  }

  Variants {
    model: Quickshell.screens

    delegate: Component {
      PanelWindow {
        id: strip
        required property var modelData

        screen: modelData
        visible: root.show
        color: "#000000"
        surfaceFormat.opaque: true
        exclusionMode: ExclusionMode.Ignore
        WlrLayershell.namespace: "station-lights-strip"
        WlrLayershell.layer: WlrLayer.Bottom
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
        mask: Region {}

        readonly property int depth: {
          var bar = root.shell && root.shell.bar
          if (!bar) return 32
          var n = bar.barSizeFor(modelData.name)
          return n > 0 ? n : 32
        }

        anchors {
          top: root.edge === "top" || root.vertical
          bottom: root.edge === "bottom" || root.vertical
          left: root.edge === "left" || !root.vertical
          right: root.edge === "right" || !root.vertical
        }

        implicitWidth: root.vertical ? depth : 0
        implicitHeight: root.vertical ? 0 : depth

        readonly property real along: root.vertical ? height : width
        readonly property int cols: Math.max(4, Math.ceil(along / root.cfg.cell))
        readonly property int across: Math.max(4, Math.round(root.vertical ? width : height))

        // One pixel per cell along the bars (screen pixels across them), then
        // stretched along the bars without smoothing for the pixel look.
        Canvas {
          id: paint
          width: root.vertical ? strip.across : strip.cols
          height: root.vertical ? strip.cols : strip.across
          smooth: false
          antialiasing: false
          transform: Scale {
            xScale: root.vertical ? 1 : root.cfg.cell
            yScale: root.vertical ? root.cfg.cell : 1
          }

          property int frame: root.frame
          property var cfg: root.cfg
          onFrameChanged: requestPaint()
          onCfgChanged: requestPaint()
          onWidthChanged: requestPaint()
          onHeightChanged: requestPaint()

          onPaint: {
            var ctx = getContext("2d")
            if (!ctx) return
            var c = root.cfg
            var n = strip.cols
            var A = strip.across
            ctx.fillStyle = "#000000"
            ctx.fillRect(0, 0, width, height)
            var count = root.shown.length
            if (count === 0) return
            var mid = Math.floor(n / 2)
            var half = mid - 1
            var base = root.pitch * c.pitchLean + root.phase
            var fade = c.centerFade
            // One color field for every bar. It starts black at the center and
            // comes up to full color by `fade` of the way out.
            function field(x1) {
              var gr = root.vertical ? ctx.createLinearGradient(0, mid, 0, x1) : ctx.createLinearGradient(mid, 0, x1, 0)
              var l = c.lightness
              gr.addColorStop(0, Qt.hsla(root.hueAt(base) / 360, 1, l, 0))
              if (fade > 0) {
                gr.addColorStop(fade * 0.5, Qt.hsla(root.hueAt(base + c.hueSpread * fade * 0.5) / 360, 1, l, 0.2))
                gr.addColorStop(fade, Qt.hsla(root.hueAt(base + c.hueSpread * fade) / 360, 1, l, 1))
              }
              gr.addColorStop(Math.max(fade, 0.5), Qt.hsla(root.hueAt(base + c.hueSpread * Math.max(fade, 0.5)) / 360, 1, l, 1))
              gr.addColorStop(1, Qt.hsla(root.hueAt(base + c.hueSpread) / 360, 1, l, 1))
              return gr
            }
            var leftField = field(mid - half)
            var rightField = field(mid + half)
            var gap = c.gap
            var thick = Math.max(1, Math.floor((A - gap * (count + 1)) / count))
            var top0 = Math.floor((A - count * thick - (count - 1) * gap) / 2)
            function block(a, b, la, lb) {
              if (root.vertical) ctx.fillRect(b, a, lb, la); else ctx.fillRect(a, b, la, lb)
            }
            for (var s = 0; s < count; s++) {
              var g = root.order[s]
              if (g === undefined || g >= count) continue
              var y = top0 + s * (thick + gap)
              var len = Math.round(root.shown[g] * half)
              var cap = Math.round(root.caps[g] * half)
              if (len > 0) {
                ctx.fillStyle = leftField
                block(mid - len, y, len, thick)
                ctx.fillStyle = rightField
                block(mid, y, len, thick)
              }
              if (cap > 1 && c.capWidth > 0) {
                // The cap: the purest pixel of its color, past the bar's tip, faded near the center too.
                var t = cap / half
                var u = fade > 0 ? Math.min(1, t / fade) : 1
                var hc = root.hueAt(base + c.hueSpread * t) / 360
                ctx.fillStyle = Qt.hsla(hc, 1, c.capLightness, u * u)
                block(mid - cap - 1 - c.capWidth, y, c.capWidth, thick)
                block(mid + cap + 1, y, c.capWidth, thick)
              }
            }
          }
        }

        // Dim glass over the clock and weather (middle) and the status icons (right),
        // eased in over a short ramp so it has no hard edge.
        Rectangle {
          anchors.fill: parent
          gradient: Gradient {
            orientation: root.vertical ? Gradient.Vertical : Gradient.Horizontal
            GradientStop { position: 0.26; color: Qt.rgba(0, 0, 0, 0) }
            GradientStop { position: 0.33; color: Qt.rgba(0, 0, 0, root.cfg.glassMiddle) }
            GradientStop { position: 0.68; color: Qt.rgba(0, 0, 0, root.cfg.glassMiddle) }
            GradientStop { position: 0.72; color: Qt.rgba(0, 0, 0, root.cfg.glassRight) }
            GradientStop { position: 1.0; color: Qt.rgba(0, 0, 0, root.cfg.glassRight) }
          }
        }
      }
    }
  }
}
