# MiCA-Checker

Aplicación web que analiza la fiabilidad de un token Solana frente al Reglamento
**MiCA** (UE 2023/1114). El backend descarga datos on-chain (programa, supply,
autoridades, holders), metadata Metaplex, el whitepaper enlazado y los registros
oficiales de ESMA; combina todo en un score 0–100 con evidencias explicables. El
frontend permite analizar un mint manualmente o leerlo desde un wallet conectado
(Phantom / Solflare).

## Requisitos

- **Node.js 20+** y npm.
- (Opcional) Un **RPC propio de Solana** (Helius, QuickNode, etc.) si vas a usar
  `mainnet-beta`: el endpoint público tiene límites estrictos y rompe llamadas como
  `getTokenLargestAccounts`.
- (Opcional) Una **API key de Anthropic** para activar el análisis IA del
  whitepaper. Sin ella, el resto del pipeline sigue funcionando.

## Estructura

```
backend/   API Express + TypeScript (pipeline de análisis)
frontend/  SPA React + Vite (UI en español)
```

## Instalación y arranque

Hay que arrancar **backend** y **frontend** en terminales separadas.

### 1) Backend

```bash
cd backend
npm install
cp .env.example .env   # editar las variables si hace falta
npm run dev            # http://localhost:4000
```

Variables del `.env` (todas opcionales salvo si quieres cambiar la red):

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `SOLANA_NETWORK` | `devnet` | Red de Solana (`devnet`, `testnet` o `mainnet-beta`). |
| `SOLANA_RPC_URL` | (vacío) | RPC propio. Si está vacío, usa el público de la red elegida. |
| `ANTHROPIC_API_KEY` | (vacío) | Activa el análisis IA del whitepaper. |
| `ESMA_*_CSV_URL` | (vacío) | Sobrescribe la URL de cada CSV de ESMA por si cambian las oficiales. |

### 2) Frontend

```bash
cd frontend
npm install
cp .env.example .env   # editar VITE_SOLANA_NETWORK / VITE_SOLANA_RPC_URL si hace falta
npm run dev            # http://localhost:5173
```

> **Importante:** `VITE_SOLANA_NETWORK` del frontend debe coincidir con
> `SOLANA_NETWORK` del backend; si no, el wallet leerá tokens de una red distinta
> a la que analiza el servidor.

### 3) Probar la aplicación

Con ambos servidores arrancados, abre <http://localhost:5173>:

- Pega un mint en el formulario (por ejemplo
  `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` para USDC en devnet) y pulsa
  **Analizar**.
- O conecta un wallet Phantom/Solflare y selecciona un token de la lista.

## Tests

Tests con Vitest, no exhaustivos:

```bash
cd backend && npm test
```

## Resumen del pipeline

1. **On-chain**: lee programa propietario, decimales, supply y autoridades del mint.
2. **Metadata Metaplex**: deriva la PDA, decodifica nombre/símbolo/URI y lee el JSON
   off-chain (web, whitepaper, descripción).
3. **Concentración de holders**: `getTokenLargestAccounts` para detectar tokens
   capturados por una sola cuenta.
4. **Whitepaper**: descarga PDF/HTML y comprueba las 7 secciones del Art. 6(1) MiCA
   por keywords (ES/EN). Si la metadata no enlaza ninguno, se reintenta con el
   notificado en ESMA. Si tampoco, el usuario puede subirlo a mano.
5. **Registro ESMA**: descarga los CSV oficiales (OTHER, ART, EMT, CASP y la lista
   de no autorizados) y busca coincidencias por URL del whitepaper, dominio,
   nombre del emisor, nombre comercial y símbolo.
6. **IA (opcional)**: si hay `ANTHROPIC_API_KEY`, se clasifica el whitepaper y se
   extraen señales de riesgo.
7. **Scoring**: cada evidencia suma o resta puntos sobre una base de 30; resultado
   acotado a [0, 100] con tres bandas (baja / media / alta fiabilidad).

La página **Metodología** de la aplicación detalla los pesos y las fuentes.

## Aviso

> Este resultado es informativo y **no constituye asesoramiento legal ni
> certificación MiCA**.
