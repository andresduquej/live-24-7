"use client";
// Carga los píxeles de la campaña en páginas de servidor (tienda, gracias).
import { useEffect } from "react";
import { initPixels } from "@/lib/pixels";
import type { Pixels } from "@/lib/experience";

export default function PixelsInit({ pixels }: { pixels: Pixels }) {
  useEffect(() => initPixels(pixels), [pixels]);
  return null;
}
