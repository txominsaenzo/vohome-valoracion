// Consulta de la ficha catastral en la Sede Electrónica (Netlify Function).
// Requiere referencia catastral + código de provincia (del) + código de municipio (mun).
// Devuelve datos de la finca, plano de parcela y foto de fachada (si la sede la publica) en base64.

const SEDE = 'https://www1.sedecatastro.gob.es';
const FICHA = SEDE + '/CYCBienInmueble/OVCConCiud.aspx?UrbRus=U&pest=rc&from=OVCBusqueda&final=';

const TIPOS = { CL: 'Calle', AV: 'Avenida', PZ: 'Plaza', PS: 'Paseo', CT: 'Carretera', CR: 'Carretera', GL: 'Glorieta', RB: 'Rambla', TR: 'Travesía', UR: 'Urbanización', CM: 'Camino' };

const textoDe = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, '\n')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .split('\n').map(l => l.trim()).filter(Boolean).join('\n');

// Extrae los datos de la ficha a partir del HTML de la página de la sede
function parseFicha(html) {
  const t = textoDe(html);
  const out = { via: '', tipovia: '', numero: '', planta: '', puerta: '', municipio: '', anio: '', superficie: '', uso: '' };

  // Dirección: "CL PUENTELARRA 12 Es:D Pl:05 Pt:A" (y línea "28031 Madrid (Madrid)")
  const dir = t.match(/^([A-Z]{2})\s+(.+?)\s+(\d+[A-Z]?)(?:\s+Es:(\S+))?(?:\s+Pl:(\S+))?(?:\s+Pt:(\S+))?\s*$/m);
  if (dir) {
    out.tipovia = TIPOS[dir[1]] || dir[1];
    out.via = dir[2].trim();
    out.numero = dir[3];
    out.planta = dir[5] || '';
    out.puerta = dir[6] || '';
  }
  const mun = t.match(/\n([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ]+?)\s*\(/);
  if (mun) out.municipio = mun[1].trim().toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());

  const anio = t.match(/Año construcción\s*\n?\s*(\d{4})/i);
  if (anio) out.anio = anio[1];

  const sup = t.match(/Superficie construida[\s\S]{0,60}?([\d.,]+)\s*m\b/i);
  if (sup) out.superficie = sup[1].replace(/\./g, '').replace(',', '.');

  const uso = t.match(/Uso principal\s*\n?\s*([^\n]+)/i);
  if (uso) out.uso = uso[1].trim();

  return out;
}

// Convierte una ruta relativa de la sede en URL absoluta
const absoluta = (src) => {
  const s = src.replace(/&amp;/g, '&');
  if (/^https?:/i.test(s)) return s;
  if (s.startsWith('../')) return SEDE + '/' + s.replace(/^(\.\.\/)+/, '');
  return SEDE + '/CYCBienInmueble/' + s.replace(/^\/+/, '');
};

const imagenBase64 = async (url) => {
  const r = await fetch(url);
  if (!r.ok) return null;
  const type = r.headers.get('content-type') || 'image/png';
  if (!type.startsWith('image/')) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return 'data:' + type + ';base64,' + buf.toString('base64');
};

// Líneas de texto de la ficha (datos descriptivos, parcela y construcción), tal como aparecen en la sede.
function parseLineas(html) {
  let t = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  t = t.replace(/<[^>]+>/g, '\n');
  t = t.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í').replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ').replace(/&Ntilde;/g, 'Ñ');
  const l = t.split('\n').map(x => x.trim()).filter(x => x && x !== '×' && x !== '+Info' && x !== 'copiar');
  const ini = l.indexOf('DATOS DESCRIPTIVOS DEL INMUEBLE');
  const fin = l.findIndex((x, i) => i > ini && /^Definición de superficie$/i.test(x));
  if (ini < 0) return [];
  return l.slice(ini, fin > 0 ? fin : ini + 80).filter(x => !/^Certificaciones|^Pulse sobre|^Correo|^No remitir|^Remitir/.test(x));
}
exports.parseFicha = parseFicha;
exports.parseLineas = parseLineas;

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
  const q = event.queryStringParameters || {};
  const rc = (q.refcat || '').replace(/\s/g, '').toUpperCase();
  const del = (q.del || '').replace(/\D/g, '').padStart(2, '0');
  const mun = (q.mun || '').replace(/\D/g, '').padStart(3, '0');
  if (!/^[0-9A-Z]{20}$/.test(rc) || del.length !== 2 || mun.length !== 3) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Faltan referencia, código de provincia (2 cifras) o de municipio (3 cifras)' }) };
  }
  try {
    // La sede usa a veces otro código de municipio que el INE (p. ej. Madrid: INE 079, Catastro 900).
    // La referencia identifica el inmueble, así que si un código falla se prueba el 900.
    const candidatos = [mun];
    if (mun !== '900') candidatos.push('900');
    let html = null;
    for (const m of candidatos) {
      const res = await fetch(FICHA + '&RefC=' + rc + '&RCCompleta=' + rc + '&del=' + del + '&mun=' + m);
      if (!res.ok) throw new Error('La sede respondió ' + res.status);
      const t = await res.text();
      if (!/OVCError|OVCErrorDatos/i.test(res.url || '') && /Superficie construida|Año construcción/i.test(t)) { html = t; break; }
    }
    if (!html) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: 'La sede no devolvió la ficha. Revisa la referencia y el municipio.' }) };
    }
    const data = parseFicha(html);
    data.lineas = parseLineas(html);
    data.refcat = rc;

    const plano = html.match(/id="ctl00_Contenido_ImgMapa"[^>]*src="([^"]+)"/i) || html.match(/src="([^"]*GeneraGraficoParcela[^"]+)"/i);
    data.plano = plano ? await imagenBase64(absoluta(plano[1])) : null;

    const foto = html.match(/id="ctl00_Contenido_ImgFachada"[^>]*src="([^"]+)"/i);
    data.fachada = foto ? await imagenBase64(absoluta(foto[1])) : null;

    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: e.message }) };
  }
};
