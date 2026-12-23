# Traspaso: VOhome Valoración

Documento para revisar la app con Claude Code. Léelo antes de tocar nada.

## Qué es
PWA de valoración para agentes de VOhome (Madrid). Se usa en el móvil y en el ordenador. Genera un informe imprimible (`inf-*`) con datos del inmueble, distribución, valoración y anexos.

- Repo: https://github.com/txominsaenzo/vohome-valoracion (rama `main`)
- Web: https://vovaloraciones.netlify.app (Netlify, despliega solo desde `main`)
- Idioma: español. Escribir las respuestas y textos de interfaz en español.

## Archivos
- `index.html`: toda la app (HTML, CSS y JS en un único archivo). Estado en el objeto `S`, guardado en localStorage (`voh_current`) mediante `buildSnapshot()` / `applySnapshot()`.
- `municipios.js`: provincias (`window.PROVINCIAS`) y municipios (`window.MUNICIPIOS`) con códigos del INE (CPRO, CMUN), a 1 de enero de 2026. Se generó a partir de la relación oficial del INE en Excel.
- `netlify/functions/catastro.js`: función serverless que consulta la Sede Electrónica del Catastro.
- `netlify.toml`: publica el sitio desde `.` y registra la carpeta de funciones.
- `sw.js`: service worker. Red primero para el mismo origen.
- `manifest.json`, `icon-192.png`, `icon-512.png`: PWA.

## Flujo de la app
1. **Paso 1, Referencia catastral.** Provincia y municipio (desplegables desde `municipios.js`) y la referencia de 20 caracteres. Al completarla se llama a `buscarCatastro()`, que rellena vía, número, planta, puerta, municipio, año y superficie, y guarda el plano (`S.plano`), la foto de fachada si la hay (`S.fotoFachada`) y todos los datos devueltos (`S.catastroDatos`).
2. Medidas, distribución, estado, adicionales y gastos.
3. Foto de la fachada (manual, con arrastrar y soltar).
4. Ficha de Catastro y nota simple (adjuntos con arrastrar y soltar). La nota simple en PDF se lee con PDF.js (`leerNotaSimple`, `extraerDatosNota`) y se convierte en imágenes por página (`renderPdfPaginas`, `S.notaSimplePaginas`).
5. Informe (`generarInforme()` escribe en `#informe-body`). Los anexos van al final, en una página nueva: datos de la ficha (`S.catastroDatos.lineas`), ficha adjunta, plano y páginas de la nota simple.

## La función de Catastro (`catastro.js`)
- Consulta `https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCConCiud.aspx?UrbRus=U&pest=rc&from=OVCBusqueda&RefC=...&RCCompleta=...&del=PP&mun=MMM`.
- Devuelve JSON: `via`, `tipovia`, `numero`, `planta`, `puerta`, `municipio`, `anio`, `superficie`, `uso`, `refcat`, `lineas` (texto de la ficha), `plano` (PNG en base64), `fachada`.
- **Los códigos de municipio del INE no siempre coinciden con los de Catastro.** Ejemplo: Madrid capital es 079 en el INE y 900 en Catastro. Por eso, si el código elegido falla, la función prueba el 900. La referencia identifica el inmueble, así que no se devuelven datos de otro sitio.
- Usa la Sede y no el servicio OVC (`ovc.catastro.minhap.es`), que Netlify no puede alcanzar.
- Probado contra la ficha guardada de Puentelarra 12 (Madrid, 8407903VK4780E0056RZ): los datos y las líneas se extraen bien. El plano sí se obtiene con la URL `GeneraGraficoParcela.aspx?del=..&mun=..&refcat=..&AnchoPixels=..&AltoPixels=..` (la URL relativa de la ficha es `../Cartografia/...`; ya está corregida).
- La foto de fachada no se obtiene automáticamente: el `img` `ctl00_Contenido_ImgFachada` llega vacío. Hoy se sube a mano.

## Pendiente de verificar
- [ ] Que Netlify haya desplegado el último commit y que `municipios.js` se sirva.
- [ ] Búsqueda completa en la web para una referencia real: rellenar datos, plano y líneas de la ficha.
- [ ] Anexos en la impresión: ficha, plano y todas las páginas de la nota simple a ancho completo, enmarcadas y sin nada de la app (se ocultó el aviso de instalación).
- [ ] Generación de PDF con jsPDF y html2canvas. No se ha podido probar en el entorno de trabajo porque los CDN están bloqueados.
- [ ] Estilo del informe frente al PDF de referencia `informe-Reina-de-Africa-10.pdf`. Se han revisado las páginas 1 a 10; la 11 a 15 no.

## Limitaciones conocidas
- La nota simple escaneada no se puede leer: no hay OCR. Las páginas sí se muestran como imagen.
- Los PDF adjuntos no se guardan al recargar; las páginas de la nota simple sí se guardan en `S.notaSimplePaginas`, en localStorage. Son imágenes grandes: si el navegador se queda sin espacio, el guardado automático puede fallar. Revisar esto con cuidado.
- Los campos de la nota simple (titulares, finca, registro, superficie y cargas) son editables a mano, porque la extracción puede fallar.

## Errores ya resueltos (no volver a introducirlos)
- Netlify Drop (arrastrar y soltar) no despliega las funciones. Desplegar siempre desde Git.
- Logo: usar siempre el logo transparente de VOhome, no uno dibujado con texto. El de la app no es el de VOhome.
- Las fotos y documentos se guardan ahora con `scheduleSave()` al terminar de procesarlos; antes se perdían al recargar.
- El aviso de instalación de la app no debe aparecer en la impresión (`.install-banner` oculto en `@media print`).

## Preferencias del usuario
- Informe sobrio, sin elementos de la app dentro del documento impreso.
- Respuestas concisas y directas, en español.
- Quiere poder corregir a mano cualquier dato extraído automáticamente.
