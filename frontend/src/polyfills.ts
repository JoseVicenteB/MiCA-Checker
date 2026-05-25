// OJO: este archivo tiene que importarse ANTES que cualquier @solana/*, si no peta.
// Los SDK de Solana esperan Buffer/global/process (cosas de Node) y aquí los inyectamos.

import { Buffer } from "buffer";

const g = globalThis as any;
if (!g.Buffer) g.Buffer = Buffer;
if (!g.global) g.global = globalThis;
if (!g.process) g.process = { env: {} };
