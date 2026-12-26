import encodeQR from "qr";
import { el } from "./ui.js";

/** A picture to scan. */
export function qr(text) {
  const svg = new Blob([encodeQR(text, "svg", { border: 2 })], { type: "image/svg+xml" }), url = URL.createObjectURL(svg);
  return el("img", { src: url, alt: "QR code", onload: () => URL.revokeObjectURL(url) });
}
