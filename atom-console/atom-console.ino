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
<title>OpenSleep Atom Console — Pod J7</title><style>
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
#out{flex:1 1 auto;min-height:0;margin:0;padding:14px;overflow-y:auto;overflow-x:hidden;white-space:pre;
font-size:13.5px;line-height:1.45;color:#c8f0c8;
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
<div id=curwrap style="position:relative;flex:1 1 auto;min-height:0;display:flex"><pre id=out></pre><div id=cur style="position:absolute;width:9px;height:19px;background:rgba(200,240,200,.75);pointer-events:none;z-index:3"></div></div><div class=inputrow><input id=in autocomplete=off spellcheck=false autocapitalize=off autocorrect=off placeholder="tap here to type — Enter sends" style="flex:1;background:#0b0e11;border:1px solid #233242;border-radius:8px;color:#e6f2ff;padding:10px 12px;font:inherit;outline:none" aria-label="terminal input"><button id=db>Debug</button><button id=clr>Clear</button></div>
<pre id=dbg style="display:none;flex:0 0 auto;max-height:180px;overflow:auto;margin:0;padding:10px;border-top:1px solid #233242;background:#0e1319;color:#9fd0ff;font-size:12px"></pre>
</div><script>
// Minimal terminal emulator: screen buffer + cursor, ANSI CSI handling.
// The Pod echoes input itself — we never echo locally (no double echo).
const out=document.getElementById('out'), inp=document.getElementById('in'), st=document.getElementById('st');
let COLS=100; const ROWS=40, MAX_SCROLL=800;
let screen=Array.from({length:ROWS},()=>' '.repeat(COLS)), scroll=[], r=0, c=0, wrapPending=false, dirty=true, escState='', escParams='', lastRenderedRow=ROWS-1;
function setCols(n){
  if(n===COLS || n<20) return;
  COLS=n;
  const fit=(s)=>s.length>n?s.slice(0,n):s+' '.repeat(n-s.length);
  screen=screen.map(fit); scroll=scroll.map(fit);
  c=Math.min(c,COLS-1); dirty=true;
}
function scrollUp(){
  scroll.push(screen.shift());
  screen.push(' '.repeat(COLS));
  if(scroll.length>MAX_SCROLL) scroll.shift();
}
function nl(){ if(r>=ROWS-1) scrollUp(); else r++; }
function put(ch){
  if(wrapPending){ c=0; nl(); wrapPending=false; }
  if(c>=COLS){ c=0; nl(); }
  const row=screen[r]; screen[r]=row.slice(0,c)+ch+row.slice(c+1); c++;
  if(c>=COLS) wrapPending=true;
  dirty=true;
}
function eraseLine(mode){ const row=screen[r]; if(mode===2) screen[r]=' '.repeat(COLS); else if(mode===1) screen[r]=' '.repeat(c+1)+row.slice(c+1); else screen[r]=row.slice(0,c)+' '.repeat(COLS-c); dirty=true; }
function eraseDisplay(mode){ if(mode===2||mode===3){ scroll=[]; screen=Array.from({length:ROWS},()=>' '.repeat(COLS)); r=0; c=0; } else if(mode===1){ for(let i=0;i<r;i++) screen[i]=' '.repeat(COLS); screen[r]=' '.repeat(c+1)+screen[r].slice(c+1); } else { for(let i=r+1;i<ROWS;i++) screen[i]=' '.repeat(COLS); screen[r]=screen[r].slice(0,c)+' '.repeat(COLS-c); } dirty=true; }
function csi(seq){
  const cmd=seq[seq.length-1], nums=seq.slice(0,-1).split(';').map(n=>parseInt(n,10)||0);
  const n=nums[0]||1;
  switch(cmd){
    case 'A': r=Math.max(0,r-n); break;
    case 'B': r=Math.min(ROWS-1,r+n); break;
    case 'C': c=Math.min(COLS-1,c+n); break;
    case 'D': c=Math.max(0,c-n); break;
    case 'G': c=Math.max(0,Math.min(COLS-1,(nums[0]||1)-1)); break;
    case 'd': r=Math.max(0,Math.min(ROWS-1,(nums[0]||1)-1)); break;
    case 'H': case 'f': r=Math.max(0,Math.min(ROWS-1,(nums[0]||1)-1)); c=Math.max(0,Math.min(COLS-1,(nums[1]||1)-1)); break;
    case 'J': eraseDisplay(nums[0]||0); break;
    case 'K': eraseLine(nums[0]||0); break;
    case 'L': for(let i=0;i<n;i++){ if(r>=ROWS-1) scrollUp(); else screen.splice(r,0,' '.repeat(COLS)), screen.pop(); } break;
    case 'M': for(let i=0;i<n;i++){ if(r<=0) scrollUp(); else screen.splice(r+1,0,' '.repeat(COLS)), screen.shift(), scroll.push(screen.shift()); } break;
  }
  wrapPending=false; dirty=true;
}
function feed(text){
  for(const ch of text){
    if(escState==='esc'){
      if(ch==='['){ escState='csi'; escParams=''; }
      else if(ch==='('||ch===')'){ escState='escChar'; }
      else escState='';
      continue;
    }
    if(escState==='escChar'){ escState=''; continue; }
    if(escState==='csi'){
      if(/[@-~]/.test(ch)){ csi(escParams+ch); escState=''; }
      else escParams+=ch;
      continue;
    }
    const code=ch.charCodeAt(0);
    if(code===27) escState='esc';
    else if(code===13) c=0;
    else if(code===10) nl();
    else if(code===8) c=Math.max(0,c-1);
    else if(code===9) c=Math.min(COLS-1, c + (8 - (c % 8)));
    else if(code===7) { /* BEL */ }
    else if(code>=32) put(ch);
  }
}
const curEl=document.getElementById('cur');
let charW=8.1, lineH=19.5;
function measureChars(){
  const cv=document.createElement('canvas').getContext('2d');
  cv.font=getComputedStyle(out).font;
  charW=cv.measureText('M').width; lineH=parseFloat(getComputedStyle(out).lineHeight)||19.5;
  setCols(Math.floor((out.clientWidth-28)/charW));
}
function render(){
  const painted = dirty && !window.getSelection().toString();
  if(painted){
    const nearBottom = out.scrollTop + out.clientHeight >= out.scrollHeight - 40;
    // Trim trailing blank screen rows so the cursor stays in view.
    lastRenderedRow=ROWS-1;
    while(lastRenderedRow>0 && !screen[lastRenderedRow].trim()) lastRenderedRow--;
    const rendered=[...scroll, ...screen.slice(0, lastRenderedRow+1)];
    out.textContent=rendered.map(s=>s.replace(/\s+$/,'')).join('\n');
    if(nearBottom) out.scrollTop=out.scrollHeight;
    dirty=false;
  }
  requestAnimationFrame(render); // always reschedule (loop died after first paint)
  if(!painted) return;
  // Cursor row maps into the trimmed render buffer.
  const pad=14, totalRows=scroll.length+lastRenderedRow+1;
  const visibleRows=Math.floor((out.clientHeight-pad*2)/lineH);
  const firstVisible=Math.max(0, totalRows-visibleRows);
  const visRow=scroll.length+r-firstVisible;
  if(visRow>=0 && visRow<visibleRows){
    curEl.style.display='block';
    curEl.style.left=(pad+c*charW)+'px';
    curEl.style.top=(pad+visRow*lineH)+'px';
    curEl.style.width=Math.max(7,charW)+'px';
    curEl.style.height=Math.min(lineH-1,18)+'px';
  } else curEl.style.display='none';
  // (rescheduled above)
}
measureChars(); window.addEventListener('resize',measureChars);
requestAnimationFrame(render);
let ws, history=JSON.parse(localStorage.getItem('atom-hist')||'[]'), histIdx=-1, savedLine='';
function send(data){ if(ws && ws.readyState===1) ws.send(data); }
function connect(){
  ws=new WebSocket('ws://'+location.host+':81/');
  ws.binaryType='arraybuffer';
  ws.onopen=()=>{st.innerHTML='<span class=on>● connected</span>'; inp.focus(); setTimeout(()=>send('\r'),300);}; // fresh prompt line
  ws.onclose=()=>{st.textContent='disconnected — retrying'; setTimeout(connect,2000);};
  ws.onerror=()=>ws.close();
  ws.onmessage=e=>{ feed(typeof e.data==='string'?e.data:new TextDecoder().decode(new Uint8Array(e.data))); dirty=true; };
}
connect();
document.getElementById('curwrap').addEventListener('pointerdown',e=>{ if(e.button===0) inp.focus(); }); // left-click only: right-click must keep the selection for the context menu
// Document-level keys: Ctrl combos must land even when the hidden input
// is not focused. We forward raw bytes (no local echo).
document.addEventListener('keydown',e=>{
  const k=e.key;
  if(e.ctrlKey && !e.altKey && !e.metaKey){
    const sel=window.getSelection();
    const hasSelection=!!sel.toString();
    // Copy explicitly: browser-native copy is unreliable when the hidden
    // input holds focus. Ctrl-C with a selection copies, not interrupts.
    if(k.toLowerCase()==='c' && hasSelection){
      e.preventDefault();
      copySelection(sel.toString());
      sel.removeAllRanges();
      return;
    }
    if(k.toLowerCase()==='x' && hasSelection){ e.preventDefault(); return; }
    if(k.toLowerCase()==='v') return;
    const map={c:'\x03',x:'\x18',u:'\x15',l:'\x0c',a:'\x01',e:'\x05',d:'\x04',z:'\x1a'};
    if(map[k.toLowerCase()]){ e.preventDefault(); if(k.toLowerCase()==='u') inp.value=''; send(map[k.toLowerCase()]); return; }
  }
  switch(k){
    case 'Enter': if(inp.value){ history.push(inp.value); localStorage.setItem('atom-hist',JSON.stringify(history.slice(-200))); } histIdx=-1; savedLine=''; inp.value=''; send('\r'); break;
    case 'Backspace': e.preventDefault(); send('\x7f'); break;
    case 'Tab': e.preventDefault(); send('\t'); break;
    case 'ArrowUp': e.preventDefault(); if(histIdx<0){ savedLine=inp.value; histIdx=history.length-1; } else if(histIdx>0) histIdx--; inp.value=history[histIdx]||''; break;
    case 'ArrowDown': e.preventDefault(); if(histIdx>=0){ histIdx++; inp.value=histIdx>=history.length?(savedLine=''):history[histIdx]||''; if(histIdx>=history.length) histIdx=-1; } break;
    case 'ArrowLeft': e.preventDefault(); send('\x1b[D'); break;
    case 'ArrowRight': e.preventDefault(); send('\x1b[C'); break;
    case 'Home': e.preventDefault(); send('\x01'); break;
    case 'End': e.preventDefault(); send('\x05'); break;
    default: if(k.length===1){ send(k); inp.value=''; }
  }
  e.preventDefault();
});
document.getElementById('clr').addEventListener('click',()=>{ scroll=[]; screen=Array.from({length:ROWS},()=>' '.repeat(COLS)); r=0; c=0; dirty=true; });
// Paste full blocks: send clipboard text verbatim, line breaks as Enter.
// (No local echo — the Pod echoes each line back as it parses it.)
function copySelection(text){
  if(navigator.clipboard?.writeText){ navigator.clipboard.writeText(text).catch(()=>legacyCopy(text)); }
  else legacyCopy(text);
}
function legacyCopy(text){
  const ta=document.createElement('textarea'); ta.value=text;
  ta.style.cssText='position:fixed;opacity:0'; document.body.appendChild(ta);
  ta.select(); try{ document.execCommand('copy'); }catch(e){} ta.remove();
}
// Custom menu only when a selection exists (native menus drop Copy
// unpredictably); otherwise the browser's native menu shows.
const ctxMenu=document.createElement('div');
ctxMenu.style.cssText='position:fixed;z-index:50;display:none;background:#16283a;border:1px solid #233242;border-radius:8px;padding:6px;min-width:150px';
ctxMenu.innerHTML='<button data-act="copy" style="display:block;width:100%;text-align:left">Copy selection</button><button data-act="all" style="display:block;width:100%;text-align:left">Select all</button>';
document.body.appendChild(ctxMenu);
ctxMenu.addEventListener('click',e=>{
  const act=e.target.dataset.act; ctxMenu.style.display='none';
  if(act==='copy'){ const t=capturedSelection || window.getSelection().toString(); if(t) copySelection(t); }
  if(act==='all'){ const range=document.createRange(); range.selectNodeContents(out); const s=window.getSelection(); s.removeAllRanges(); s.addRange(range); }
});
let capturedSelection='';
// Snapshot the selection on right-button down: browsers collapse it
// before the contextmenu event fires.
document.addEventListener('pointerdown',e=>{
  if(e.button===2) capturedSelection=window.getSelection().toString();
  if(!ctxMenu.contains(e.target)) ctxMenu.style.display='none';
},true);
document.addEventListener('contextmenu',e=>{
  if(!out.contains(e.target) || !capturedSelection) return;
  e.preventDefault();
  ctxMenu.style.left=Math.min(e.clientX, innerWidth-170)+'px';
  ctxMenu.style.top=Math.min(e.clientY, innerHeight-90)+'px';
  ctxMenu.style.display='block';
});
document.addEventListener('paste',e=>{
  e.preventDefault();
  const text=(e.clipboardData||window.clipboardData).getData('text');
  if(!text) return;
  inp.value='';
  const normalized=text.replace(/\r\n?/g,'\r');
  // Small chunks so the tty echo keeps up on big pastes.
  let i=0;
  const step=()=>{ const chunk=normalized.slice(i,i+16); i+=chunk.length; send(chunk); if(i<normalized.length) setTimeout(step,10); };
  step();
});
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
