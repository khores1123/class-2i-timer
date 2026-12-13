// === 3. USB SERIAL RELAY (PLUG-AND-PLAY ON ANY PC) ===
var usbPort = null, usbWriter = null, manualDisconnected = false;

function setUSBUI(isConnected, tooltipText) {
  var dot = $("usb-dot");
  if (isConnected) {
    dot.classList.add("connected");
    dot.title = tooltipText || "USB灯控器：已连接（点击断开连接）";
  } else {
    dot.classList.remove("connected");
    dot.title = tooltipText || "USB灯控器：未连接（点击连接）";
  }
}

async function setupPort(port, isAuto) {
  try {
    if (!port.readable && !port.writable) await port.open({ baudRate: 9600 });
    usbPort = port;
    usbWriter = port.writable.getWriter();
    manualDisconnected = false;
    setUSBUI(true, isAuto ? "USB灯控器：已自动连接（点击断开连接）" : "USB灯控器：已连接（点击断开连接）");
    await controlLight("left", !!state.left.on);
    await controlLight("right", !!state.right.on);
  } catch (err) {
    setUSBUI(false, "USB灯控器：连接失败或被占用（点击重试）");
  }
}

async function toggleUSBConnection() {
  if (!("serial" in navigator)) return alert("请使用 Chrome 或 Edge 浏览器以支持 USB 灯控功能！");
  if (usbPort || usbWriter) {
    try {
      await controlLight("left", false);
      await controlLight("right", false);
      if (usbWriter) { await usbWriter.close(); usbWriter.releaseLock(); }
      if (usbPort) { await usbPort.close(); }
    } catch (err) {} finally {
      usbWriter = null; usbPort = null; manualDisconnected = true;
      setUSBUI(false, "USB灯控器：已手动断开（点击重新连接）");
    }
    return;
  }
  try {
    var port = await navigator.serial.requestPort();
    await setupPort(port, false);
  } catch (err) {}
}

async function autoConnectUSBLights() {
  if (!("serial" in navigator) || manualDisconnected) return;
  try {
    var ports = await navigator.serial.getPorts();
    if (ports.length > 0) await setupPort(ports[0], true);
  } catch (err) {}
}

if ("serial" in navigator) {
  navigator.serial.addEventListener("connect", async function(e) {
    if (!usbWriter && !manualDisconnected) await setupPort(e.target, true);
  });
  navigator.serial.addEventListener("disconnect", function(e) {
    if (usbPort === e.target) {
      usbPort = null; usbWriter = null;
      setUSBUI(false, "USB灯控器：已拔出（点击重新连接）");
    }
  });
}
window.addEventListener("DOMContentLoaded", autoConnectUSBLights);

async function controlLight(side, turnOn) {
  if (!usbWriter) return;
  var cmd = (side === "left")
    ? (turnOn ? new Uint8Array([0xA0, 0x01, 0x01, 0xA2]) : new Uint8Array([0xA0, 0x01, 0x00, 0xA1]))
    : (turnOn ? new Uint8Array([0xA0, 0x02, 0x01, 0xA3]) : new Uint8Array([0xA0, 0x02, 0x00, 0xA2]));
  try { await usbWriter.write(cmd); } catch (err) {}
}
