// Consulta de datos catastrales por referencia (Netlify Function).
// Devuelve datos de la finca y el plano de parcela en base64 (el navegador no puede llamar a Catastro directamente).
// NOTA: campos XML y endpoints pendientes de verificar contra una respuesta real.

const OVC = 'https://ovc.catastro.minhap.es/ovcservweb/OVCCallejero.asmx/Consulta_DNPRC?RC=';
const SEDE_PLANO = 'https://www1.sedecatastro.gob.es/Cartografia/GeneraGraficoParcela.aspx';

const tag = (xml, name) => {
  const m = xml.match(new RegExp('<' + name + '>([^<]*)</' + name + '>'));
  return m ? m[1].trim() : '';
};

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
  const rc = ((event.queryStringParameters && event.queryStringParameters.refcat) || '')
    .replace(/\s/g, '').toUpperCase();
  if (!/^[0-9A-Z]{20}$/.test(rc)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Referencia catastral no válida' }) };
  }
  try {
    const res = await fetch(OVC + encodeURIComponent(rc));
    if (!res.ok) throw new Error('Catastro respondió ' + res.status);
    const xml = await res.text();

    const cpp = tag(xml, 'cpp'); // código de provincia
    const cmc = tag(xml, 'cmc'); // código de municipio
    const data = {
      refcat: rc,
      tipovia: tag(xml, 'tv'),
      via: tag(xml, 'nv'),
      numero: tag(xml, 'pnp'),
      planta: tag(xml, 'pl'),
      puerta: tag(xml, 'pt'),
      municipio: tag(xml, 'nm'),
      anio: tag(xml, 'ant'),
      superficie: tag(xml, 'sfc'),
      plano: null
    };

    if (cpp && cmc) {
      const url = SEDE_PLANO + '?del=' + cpp + '&mun=' + cmc + '&refcat=' + rc.slice(0, 14) +
        '&AnchoPixels=600&AltoPixels=600';
      const img = await fetch(url);
      if (img.ok) {
        const buf = Buffer.from(await img.arrayBuffer());
        data.plano = 'data:' + (img.headers.get('content-type') || 'image/png') + ';base64,' + buf.toString('base64');
      }
    }
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: e.message }) };
  }
};
