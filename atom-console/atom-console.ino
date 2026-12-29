// Atom S3 Lite -> Pod UART console bridge (UART over Wi-Fi)
//
// Wiring (HY2.0-4P Grove -> Pod J7):
//   Black  (GND)  -> Pod Pin #1 (GND)
//   White  (G1 = GPIO1, UART TX) -> Pod Pin #6 (board RX)
//   Yellow (G2 = GPIO2, UART RX) -> Pod Pin #8 (board TX)
//   Red    (5V)   -> DO NOT CONNECT
//
// Access (all three, simultaneously):
//   1. Web console: http://<atom-ip>/  (WebSocket terminal, port 80)
//   2. Raw TCP:     <atom-ip>:2323
//   3. OTA updates: ArduinoOTA, port 3232, password in ota_config.h
//
// Modes:
//   STA (default, if sta_config.h exists): joins STA_SSID. If STA fails
//   within 15 s, falls back to AP mode (SSID atom-console, password
//   podconsole, IP 192.168.4.1).
//   Console is 921600 baud, 8N1. The ESP32-S3 is 3.3V only.
//
// LEDs (4x WS2812 on GPIO35):
//   Green solid  = STA connected, server up
//   Blue pulse   = AP fallback mode
//   White blink  = console traffic while a client is connected
//   Red          = both Wi-Fi modes failed
//
// Flash with USB-C (native USB-Serial-JTAG). Keep this off the Pod's
// production network: a raw console exposes a root shell.

#include <WiFi.h>
#include <HardwareSerial.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoOTA.h>
#include <WebServer.h>
#include <WebSocketsServer.h>
#include <HTTPClient.h>

#if __has_include("sta_config.h")
#include "sta_config.h"
#define HAS_STA 1
#else
#define HAS_STA 0
#endif
#if __has_include("ota_config.h")
#include "ota_config.h"
#else
#define OTA_PASS "podconsole"
#endif

const char *AP_SSID = "atom-console";
const char *AP_PASS = "podconsole";  // change me; AP mode needs >=8 chars
const uint16_t TCP_PORT = 2323;
const uint32_t UART_BAUD = 921600;
const uint32_t STA_TIMEOUT_MS = 15000;
const char *POD_HTTP = "http://192.168.2.229:3000";

HardwareSerial PodSerial(2);  // UART2
WiFiServer tcpServer(TCP_PORT);
WebServer webServer(80);
WebSocketsServer ws(81);
Adafruit_NeoPixel leds(4, 35, NEO_GRB + NEO_KHZ800);  // GPIO35 per docs

bool staMode = false;
bool ledOn = false;
uint32_t lastLedMs = 0;
bool anyClient = false;

void setLeds(uint32_t color) {
    for (int i = 0; i < 4; i++) leds.setPixelColor(i, color);
    leds.show();
}

void onWsEvent(uint8_t num, WStype_t type, uint8_t *payload, size_t len) {
    (void)num;
    if (type == WStype_CONNECTED) {
        anyClient = true;
        setLeds(0x00FF00);
    } else if (type == WStype_DISCONNECTED) {
        anyClient = false;
    } else if ((type == WStype_TEXT || type == WStype_BIN) && len > 0) {
        PodSerial.write(payload, len);
    }
}

const char INDEX_HTML[] PROGMEM = R"HTML(<!doctype html><html><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>Atom Console — Pod J7</title><style>
*{box-sizing:border-box}html,body{height:100%}
body{margin:0;display:flex;align-items:center;justify-content:center;
background:radial-gradient(1200px 600px at 50% -10%,#16283a,#07090c 60%);
font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#c8f0c8}
.card{width:min(920px,94vw);height:min(720px,92vh);display:flex;flex-direction:column;
background:#0b0e11;border:1px solid #233242;border-radius:14px;overflow:hidden;
box-shadow:0 24px 60px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.04)}
.bar{display:flex;align-items:center;gap:10px;padding:10px 14px;background:#11161c;
border-bottom:1px solid #233242;flex:0 0 auto}
.dot{width:11px;height:11px;border-radius:50%}.r{background:#ff5f57}.y{background:#febc2e}.g{background:#28c840}
.title{font-size:13px;letter-spacing:.04em;color:#9fb3c8}.title b{color:#e6f2ff}
.status{margin-left:auto;font-size:12px;color:#7d93a8}.status .on{color:#28c840}
#out{flex:1 1 auto;min-height:0;margin:0;padding:14px;overflow-y:auto;white-space:pre-wrap;
word-break:break-all;font-size:13.5px;line-height:1.45;color:#c8f0c8;
background:repeating-linear-gradient(0deg,rgba(255,255,255,.012) 0 1px,transparent 1px 3px)}
#out::-webkit-scrollbar{width:10px}#out::-webkit-scrollbar-thumb{background:#233242;border-radius:5px}
.inputrow{display:flex;gap:8px;padding:10px;border-top:1px solid #233242;background:#11161c;flex:0 0 auto}
#in{flex:1;background:#0b0e11;border:1px solid #233242;border-radius:8px;color:#e6f2ff;
padding:10px 12px;font:inherit;outline:none}#in:focus{border-color:#2e86de}
button{background:#16283a;color:#9fd0ff;border:1px solid #233242;border-radius:8px;padding:0 14px;font:inherit;cursor:pointer}
button:hover{background:#1d3550}</style></head><body>
<div class=card>
<div class=bar><span class=dot r></span><span class=dot y></span><span class=dot g></span>
<span class=title><b>Atom Console</b> &middot; Pod J7 &middot; 921600 baud</span>
<span class=status id=st>connecting&hellip;</span></div>
<pre id=out></pre>
<div class=inputrow><input id=in autocomplete=off spellcheck=false placeholder="type a command, Enter to send"><button id=db>Debug</button><button id=cc>Ctrl-C</button></div>
<pre id=dbg style="display:none;flex:0 0 auto;max-height:180px;overflow:auto;margin:0;padding:10px;border-top:1px solid #233242;background:#0e1319;color:#9fd0ff;font-size:12px"></pre>
</div><script>
const out=document.getElementById('out'), inp=document.getElementById('in'), st=document.getElementById('st');
let ws;
function connect(){
  ws=new WebSocket('ws://'+location.host+':81/');
  ws.binaryType='arraybuffer';
  ws.onopen=()=>{st.innerHTML='<span class=on>● connected</span>'; inp.focus();};
  ws.onclose=()=>{st.textContent='disconnected — retrying'; setTimeout(connect,2000);};
  ws.onerror=()=>ws.close();
  ws.onmessage=e=>{
    out.textContent+=typeof e.data==='string'?e.data:new TextDecoder().decode(new Uint8Array(e.data));
    if(out.textContent.length>60000) out.textContent=out.textContent.slice(-40000);
    out.scrollTop=out.scrollHeight;
  };
}
connect();
out.addEventListener('click',()=>inp.focus());
inp.addEventListener('keydown',e=>{
  if(e.key==='Enter' && ws.readyState===1){
    out.textContent+='\n'+inp.value+'\n'; ws.send(inp.value+'\r\n'); inp.value='';
  }
});
document.getElementById('cc').addEventListener('click',()=>{if(ws.readyState===1) ws.send('\x03');});
let dbgOn=false, dbgTimer=null;
const dbg=document.getElementById('dbg');
async function pollDebug(){
  try{ const r=await fetch('/debug'); const t=await r.text(); dbg.textContent=r.ok?JSON.stringify(JSON.parse(t),null,1):('HTTP '+r.status+': '+t); }
  catch(e){ dbg.textContent='debug fetch failed: '+e; }
}
document.getElementById('db').addEventListener('click',e=>{
  dbgOn=!dbgOn; e.target.textContent=dbgOn?'Debug ●':'Debug';
  dbg.style.display=dbgOn?'block':'none';
  if(dbgOn){ pollDebug(); dbgTimer=setInterval(pollDebug,5000); }
  else clearInterval(dbgTimer);
});
</script></body></html>)HTML";

void setup() {
    PodSerial.begin(UART_BAUD, SERIAL_8N1, 2, 1);
    leds.begin();
    leds.setBrightness(40);
    setLeds(0xFF0000);  // red while booting
    Serial.begin(115200);

#if HAS_STA
    WiFi.mode(WIFI_STA);
    WiFi.begin(STA_SSID, STA_PASS);
    uint32_t start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < STA_TIMEOUT_MS) {
        delay(250);
    }
    if (WiFi.status() == WL_CONNECTED) {
        staMode = true;
        Serial.printf("STA connected: %s\n", WiFi.localIP().toString().c_str());
    } else {
        Serial.println("STA failed, falling back to AP");
    }
#endif
    if (!staMode) {
        WiFi.mode(WIFI_AP);
        if (!WiFi.softAP(AP_SSID, AP_PASS)) {
            setLeds(0xFF0000);  // red: both modes failed
            while (true) delay(1000);
        }
        Serial.printf("AP mode: %s  IP %s\n", AP_SSID,
                      WiFi.softAPIP().toString().c_str());
    }

    // OTA
    ArduinoOTA.setHostname("atom-console");
    ArduinoOTA.setPassword(OTA_PASS);
    ArduinoOTA.onStart([]() { setLeds(0xFFFF00); });
    ArduinoOTA.onEnd([]() { setLeds(staMode ? 0x00FF00 : 0x0000FF); });
    ArduinoOTA.begin();

    // Web console
    ws.begin();
    ws.onEvent(onWsEvent);
    webServer.on("/", HTTP_GET, []() { webServer.send_P(200, "text/html", INDEX_HTML); });
    webServer.on("/debug", HTTP_GET, []() {
        HTTPClient http;
        if (http.begin(String(POD_HTTP) + "/api/serverStatus")) {
            int code = http.GET();
            if (code == 200) {
                webServer.send(200, "application/json", http.getString());
            } else {
                webServer.send(502, "application/json", "{\"error\":\"pod unreachable\",\"code\":" + String(code) + "}");
            }
            http.end();
        } else {
            webServer.send(502, "application/json", "{\"error\":\"http client failed\"}");
        }
    });
    webServer.on("/status", HTTP_GET, []() {
        String ip = staMode ? WiFi.localIP().toString()
                            : WiFi.softAPIP().toString();
        webServer.send(200, "application/json",
                  "{\"mode\":\"" + String(staMode ? "sta" : "ap") +
                  "\",\"ip\":\"" + ip + "\",\"uptime_s\":" +
                  String(millis() / 1000) + "}");
    });
    webServer.begin();
    tcpServer.begin();
    setLeds(staMode ? 0x00FF00 : 0x0000FF);
}

void loop() {
    ArduinoOTA.handle();
    webServer.handleClient();
    ws.loop();

    // Raw TCP client (single, as before).
    WiFiClient tcpClient = tcpServer.available();
    if (tcpClient) {
        anyClient = true;
        setLeds(0x00FF00);
        while (tcpClient.connected()) {
            bool traffic = false;
            while (tcpClient.available()) {
                uint8_t buf[256]; size_t n = tcpClient.read(buf, sizeof(buf));
                PodSerial.write(buf, n); traffic = true;
            }
            while (PodSerial.available()) {
                uint8_t buf[256]; size_t n = PodSerial.read(buf, sizeof(buf));
                tcpClient.write(buf, n); traffic = true;
            }
            if (traffic && millis() - lastLedMs > 120) {
                setLeds(ledOn ? 0xFFFFFF : 0x00FF00);
                ledOn = !ledOn;
                lastLedMs = millis();
            }
        }
        tcpClient.stop();
        anyClient = false;
        setLeds(staMode ? 0x00FF00 : 0x0000FF);
    }

    // WebSocket clients: forward UART -> browser.
    if (ws.connectedClients() > 0) {
        anyClient = true;
        while (PodSerial.available()) {
            uint8_t buf[128]; size_t n = PodSerial.read(buf, sizeof(buf));
            ws.broadcastBIN(buf, n);
        }
    } else if (!tcpClient || !tcpClient.connected()) {
        // No client: drain the console so the Pod's buffers don't back up.
        while (PodSerial.available()) PodSerial.read();
    }

    // AP mode: slow blue pulse when idle.
    if (!staMode && !anyClient && millis() - lastLedMs > 600) {
        setLeds(ledOn ? 0x0000FF : 0x000000);
        ledOn = !ledOn;
        lastLedMs = millis();
    }
}
