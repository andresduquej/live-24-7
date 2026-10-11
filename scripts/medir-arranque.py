# Medición de laboratorio del arranque de video. Ejecutar con browser_exec (helpers pre-importados).
# Mide: tiempo hasta que el video avanza, TTFB, FCP, JS transferido y nivel HLS inicial.
import time, json
ensure_real_tab()
cdp('Network.enable')
cdp('Emulation.setDeviceMetricsOverride', width=390, height=844, deviceScaleFactor=2, mobile=True)
URL = globals().get("URL", "http://127.0.0.1:3247/v/demo-bebes")
out = []
for name, (down, up, lat) in [("4G", (9e6/8, 1.5e6/8, 60)), ("3G rápido", (1.6e6/8, 0.75e6/8, 150))]:
    for run in (1, 2):
        cdp('Network.clearBrowserCache')
        cdp('Network.emulateNetworkConditions', offline=False, latency=lat, downloadThroughput=down, uploadThroughput=up)
        t0 = time.time(); goto_url(URL); first = None
        for _ in range(250):
            try:
                if (js("(()=>{const p=document.querySelector('mux-player,mux-video,video');return p?p.currentTime:0})()") or 0) > 0.05:
                    first = round(time.time() - t0, 2); break
            except Exception:
                time.sleep(0.3)
            time.sleep(0.1)
        m = js("""(()=>{const n=performance.getEntriesByType('navigation')[0];const f=performance.getEntriesByName('first-contentful-paint')[0];
          const r=performance.getEntriesByType('resource');
          const seg=r.filter(x=>/\\.ts|\\.m4s|chunk/.test(x.name)&&/mux/.test(x.name))[0];
          return {ttfb:Math.round(n.responseStart),fcp:f?Math.round(f.startTime):null,
            js_kb:Math.round(r.filter(x=>/\\.js/.test(x.name)).reduce((a,x)=>a+(x.transferSize||0),0)/1024),
            primer_segmento:seg?seg.name.split('/').slice(-2).join('/').slice(0,50):null}})()""")
        out.append({"red": name, "corrida": run, "video_s": first, **m})
cdp('Network.emulateNetworkConditions', offline=False, latency=0, downloadThroughput=-1, uploadThroughput=-1)
for o in out: print(json.dumps(o, ensure_ascii=False))
