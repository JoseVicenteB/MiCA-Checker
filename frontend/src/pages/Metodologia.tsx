// Página estática con la explicación de cómo se calcula el score.

export default function Metodologia() {
  return (
    <article className="metodologia">
      <h2>Metodología</h2>

      <p>
        MiCA-Checker analiza un token Solana en varias capas y combina los resultados en una
        puntuación de 0 a 100 con tres bandas (baja, media, alta fiabilidad). El score parte de
        30 y cada evidencia suma o resta puntos hasta el límite [0, 100].
      </p>
      <p>
        Las dos evidencias con más peso son la <strong>presencia de un whitepaper</strong> y la
        <strong> coincidencia con el registro ESMA</strong>: ambas son requisitos directos del
        Reglamento MiCA (Art. 6 y Art. 109), por lo que su ausencia se penaliza explícitamente
        en lugar de tratarse como "desconocido".
      </p>

      <h3>1. Lectura on-chain</h3>
      <p>
        Se consulta el RPC de Solana para obtener decimales, supply, programa propietario
        (SPL Token o Token-2022), autoridad de acuñación y autoridad de congelación. Las
        autoridades activas suponen riesgo: el emisor podría emitir más tokens o congelar cuentas.
      </p>

      <h3>2. Metadata Metaplex</h3>
      <p>
        Se deriva la PDA de Metaplex y se decodifica la cuenta para leer nombre, símbolo y URI.
        Si el JSON off-chain está accesible, se extraen <code>website</code> y <code>whitepaper</code>.
        Una regex sencilla (<code>usd</code>, <code>eur</code>, <code>asset</code>...) sugiere
        si el token aparenta ser EMT, ART u otro.
      </p>

      <h3>3. Concentración de holders</h3>
      <p>
        Con <code>getTokenLargestAccounts</code> se calcula el porcentaje del mayor holder.
        Más del 80% del supply en una sola cuenta penaliza fuertemente el score.
      </p>

      <h3>4. Whitepaper</h3>
      <p>
        Si la metadata enlaza un whitepaper, se descarga (PDF o HTML) con un límite de 10 MB y
        15 segundos. Sobre el texto se buscan keywords ES/EN para las 7 secciones del Art. 6(1)
        de MiCA: emisor, descripción del proyecto, derechos, tecnología, riesgos, impacto
        medioambiental y mecanismo de estabilidad.
      </p>
      <p>
        <strong>Subida manual.</strong> Si la metadata no enlaza un whitepaper y tampoco se
        encuentra en ESMA, la aplicación ofrece al usuario subir el PDF directamente. Se verifica
        que el documento corresponde al token (heurística sobre nombre/símbolo/mint y, si la
        heurística es ambigua, desempate con IA) y, si pasa la verificación, se le aplican las
        mismas evidencias que a un whitepaper normal. Sin embargo, <strong>se mantiene la
        penalización por no haber sido notificado oficialmente</strong> (MiCA Art. 6 y Art. 109
        exigen su publicación en los canales oficiales): el contenido puede sumar puntos, pero la
        ausencia de notificación sigue restando.
      </p>

      <h3>5. Registro ESMA</h3>
      <p>
        Se descargan los CSV oficiales de ESMA (whitepapers notificados, ART, EMT, CASP y la
        lista de entidades no autorizadas) y se guarda un caché de 24h. La similitud se calcula
        por coincidencia de URL del whitepaper, dominio web, nombre del emisor, nombre comercial
        y símbolo. Una coincidencia con la lista no autorizada penaliza el score.
      </p>
      <p>
        <strong>Sobre la CNMV.</strong> La Comisión Nacional del Mercado de Valores española no
        mantiene un registro MiCA propio: las autorizaciones y los whitepapers notificados se
        publican en los registros de ESMA, que es la autoridad europea de referencia bajo el
        Reglamento (UE) 2023/1114. Por eso MiCA-Checker consulta directamente ESMA y no analiza
        la lista de advertencias de la CNMV — habría una duplicación con menor calidad de datos
        (scraping de HTML frente a CSV oficiales).
      </p>

      <h3>6. Análisis IA (opcional)</h3>
      <p>
        Si hay <code>ANTHROPIC_API_KEY</code>, los primeros 10.000 caracteres del whitepaper se
        envían a Claude para clasificar el token (utility, EMT, ART, otro), detectar secciones
        MiCA y enumerar señales de riesgo.
      </p>

      <h3>Tabla de puntos</h3>
      <p className="puntos-nota">Base inicial: 30 puntos. El resultado final se acota a [0, 100].</p>
      <table className="puntos">
        <thead>
          <tr><th>Evidencia</th><th>Si se cumple</th><th>Si no se cumple</th></tr>
        </thead>
        <tbody>
          <tr><td colSpan={3}><strong>On-chain</strong></td></tr>
          <tr><td>Mint legible en la red</td><td>+2</td><td>—</td></tr>
          <tr><td>Programa conocido (SPL Token / Token-2022)</td><td>+1</td><td>0 (desconocido)</td></tr>
          <tr><td>Mint authority revocada</td><td>+8</td><td>−15</td></tr>
          <tr><td>Freeze authority revocada</td><td>+7</td><td>−12</td></tr>
          <tr><td>Supply leído correctamente</td><td>+1</td><td>—</td></tr>
          <tr><td>Metadata Metaplex presente</td><td>+1</td><td>−5</td></tr>
          <tr><td>Concentración mayor holder &lt; 50% / 50–80% / &gt; 80%</td><td>+5 / −8 / −15</td><td>—</td></tr>

          <tr><td colSpan={3}><strong>Whitepaper</strong></td></tr>
          <tr><td>Whitepaper accesible desde metadata Metaplex</td><td>+15</td><td>−15 (sin enlace) / −20 (URL inalcanzable)</td></tr>
          <tr><td>Whitepaper recuperado del registro ESMA y verificado</td><td>+5</td><td>—</td></tr>
          <tr><td>Whitepaper aportado manualmente</td><td>+15 (accesible) y −15 (no notificado, se mantiene)</td><td>—</td></tr>
          <tr><td>Menciona riesgos</td><td>+12</td><td>−2</td></tr>
          <tr><td>Menciona derechos del tenedor</td><td>+12</td><td>−2</td></tr>
          <tr><td>Identifica al emisor</td><td>+10</td><td>−2</td></tr>
          <tr><td>Describe el proyecto</td><td>—</td><td>−2</td></tr>
          <tr><td>Describe la tecnología subyacente</td><td>—</td><td>−2</td></tr>
          <tr><td>Aborda impacto medioambiental</td><td>—</td><td>−2</td></tr>
          <tr><td>Habla de estabilidad sin declararse EMT/ART</td><td>—</td><td>−5</td></tr>
          <tr><td>Falta mecanismo de estabilidad siendo EMT/ART</td><td>—</td><td>−2</td></tr>

          <tr><td colSpan={3}><strong>Registro ESMA</strong></td></tr>
          <tr><td>Coincidencia por whitepaper notificado (Art. 8)</td><td>+30</td><td>—</td></tr>
          <tr><td>Coincidencia por emisor / dominio</td><td>+20</td><td>—</td></tr>
          <tr><td>Índice de similitud ESMA (escalado por similarityIndex)</td><td>+3..+20</td><td>−15 (sin coincidencia)</td></tr>
          <tr><td>Coincidencia con lista de entidades no autorizadas (NCASP)</td><td>−35</td><td>—</td></tr>

          <tr><td colSpan={3}><strong>IA (opcional)</strong></td></tr>
          <tr><td>Análisis IA completado (Claude)</td><td>+3</td><td>—</td></tr>
        </tbody>
      </table>

      <h3>Limitaciones</h3>
      <ul>
        <li>El matching con ESMA es por substring; pueden producirse falsos positivos
          o falsos negativos con nombres genéricos o muy abreviados.</li>
        <li>El análisis del whitepaper es por keywords y no entiende el contexto completo.</li>
        <li>El RPC público tiene límites; en mainnet conviene usar un RPC propio.</li>
        <li>El score es orientativo. <strong>No</strong> sustituye una verificación legal MiCA.</li>
      </ul>
    </article>
  );
}
