#!/usr/bin/env node
// Sube un video local a Mux y devuelve el playback ID para la campaña.
// Uso: node scripts/subir-video.mjs /ruta/al/live.mp4
// Requiere ~/.config/live247/mux.env con un ACCESS TOKEN válido (Mux Video: Read + Write).
import { readFileSync, statSync, createReadStream } from "node:fs";
import { homedir } from "node:os";
import { Readable } from "node:stream";

const API = "https://api.mux.com/video/v1";

function loadEnv(path) {
  // Se parsea, nunca se ejecuta (no `source`).
  const env = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return env;
}

const file = process.argv[2];
if (!file) {
  console.error("Uso: node scripts/subir-video.mjs /ruta/al/video.mp4");
  process.exit(1);
}
const size = statSync(file).size;
const { MUX_TOKEN_ID: id, MUX_TOKEN_SECRET: secret } = loadEnv(`${homedir()}/.config/live247/mux.env`);
if (!id || !secret) throw new Error("Faltan claves de Mux. Ejecuta: bash scripts/configurar-mux.sh");
const auth = "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");

async function mux(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: auth, "content-type": "application/json", ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`Mux ${init.method ?? "GET"} ${path}: HTTP ${res.status}`);
  return (await res.json()).data;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log(`Archivo: ${file} (${(size / 1e6).toFixed(1)} MB)`);
const upload = await mux("/uploads", {
  method: "POST",
  body: JSON.stringify({
    cors_origin: "*",
    new_asset_settings: {
      playback_policies: ["public"],
      video_quality: "basic", // la más económica; suficiente para lives móviles
      max_resolution_tier: "1080p",
    },
  }),
});

console.log("Subiendo…");
const put = await fetch(upload.url, {
  method: "PUT",
  headers: { "content-length": String(size), "content-type": "application/octet-stream" },
  body: Readable.toWeb(createReadStream(file)),
  duplex: "half",
});
if (!put.ok) throw new Error(`Subida: HTTP ${put.status}`);

let assetId;
for (let i = 0; i < 120 && !assetId; i++) {
  const u = await mux(`/uploads/${upload.id}`);
  if (u.status === "errored") throw new Error("Mux rechazó el archivo");
  assetId = u.asset_id;
  if (!assetId) await sleep(5000);
}
if (!assetId) throw new Error("Mux no creó el video a tiempo");

console.log("Procesando en Mux…");
for (let i = 0; i < 240; i++) {
  const a = await mux(`/assets/${assetId}`);
  if (a.status === "ready") {
    const pid = a.playback_ids?.find((p) => p.policy === "public")?.id;
    console.log(`\nOK. Duración: ${Math.round(a.duration)} s · Relación: ${a.aspect_ratio}`);
    console.log(`asset_id:     ${assetId}`);
    console.log(`playback_id:  ${pid}`);
    console.log(`\nPara la campaña (SQL):\n  update campaigns set mux_playback_id = '${pid}', video_src = null where slug = 'TU-SLUG';`);
    process.exit(0);
  }
  if (a.status === "errored") throw new Error("Mux no pudo procesar el video");
  await sleep(5000);
}
throw new Error("El video sigue procesándose; revisa el panel de Mux");
