// File: backend/src/modules/resenas/resena.service.ts

import crypto from 'crypto';
import { FilterQuery, SortOrder } from 'mongoose';
import Resena, { IResena, OrigenResena } from './resena.model';
import { ActualizarResenaInput, FiltrosResenasAdmin, ResenaEntrada } from './resena.schema';
import { AppError } from '../../utils/AppError';
import { buildPagination } from '../../utils/pagination';
import { textoARegex } from '../../utils/query';

/** Máximo de comentarios que se envían a la portada */
const MAX_PORTADA = 40;

/** Autor + inicio del texto, normalizados: identifica el mismo comentario aunque se pegue otra vez */
const huellaDe = (autor: string, texto: string) => {
  const normalizar = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const base = `${normalizar(autor)}|${normalizar(texto).slice(0, 120)}`;
  return crypto.createHash('sha1').update(base).digest('hex');
};

export class ResenaService {
  /** Portada: solo las visibles, en el orden elegido */
  static async listarPublicas() {
    return Resena.find({ visible: true })
      .sort({ orden: 1, fecha: -1 })
      .limit(MAX_PORTADA)
      .select('autor texto estrellas fecha foto respuesta')
      .lean();
  }

  static async listarAdmin(f: FiltrosResenasAdmin) {
    const filtro: FilterQuery<IResena> = {};
    if (f.visible) filtro.visible = f.visible === 'true';
    if (f.estrellas) filtro.estrellas = f.estrellas;
    if (f.conTexto === 'true') filtro.texto = { $nin: ['', null] };
    if (f.conTexto === 'false') filtro.texto = { $in: ['', null] };
    if (f.q) {
      const regex = textoARegex(f.q);
      filtro.$or = [{ autor: regex }, { texto: regex }];
    }

    const ordenes: Record<FiltrosResenasAdmin['orden'], Record<string, SortOrder>> = {
      recientes: { fecha: -1, _id: -1 },
      antiguas: { fecha: 1, _id: 1 },
      estrellas_desc: { estrellas: -1, fecha: -1 },
      estrellas_asc: { estrellas: 1, fecha: -1 },
      portada: { visible: -1, orden: 1, fecha: -1 },
    };

    const [data, total, totales] = await Promise.all([
      Resena.find(filtro)
        .sort(ordenes[f.orden])
        .skip((f.page - 1) * f.limit)
        .limit(f.limit)
        .lean(),
      Resena.countDocuments(filtro),
      Resena.aggregate<{ total: number; visibles: number; promedio: number }>([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            visibles: { $sum: { $cond: ['$visible', 1, 0] } },
            promedio: { $avg: '$estrellas' },
          },
        },
      ]),
    ]);

    const r = totales[0];
    return {
      data,
      pagination: buildPagination(total, f.page, f.limit),
      resumen: {
        total: r?.total ?? 0,
        visibles: r?.visibles ?? 0,
        promedio: r ? Number(r.promedio.toFixed(2)) : 0,
      },
    };
  }

  /** Lista completa de las visibles en su orden (para reordenar en el admin) */
  static async listarVisiblesAdmin() {
    return Resena.find({ visible: true }).sort({ orden: 1, fecha: -1 }).lean();
  }

  /**
   * Guarda comentarios pegados desde Google (o cargados a mano). Los que ya existen
   * (misma huella) se omiten: no se pisa la selección ni el orden del admin.
   */
  static async importar(resenas: ResenaEntrada[], origen: OrigenResena) {
    // Las visibles nuevas van al final de la portada
    const ultima = await Resena.findOne({ visible: true }).sort({ orden: -1 }).select('orden').lean();
    let siguienteOrden = (ultima?.orden ?? 0) + 1;

    const vistas = new Set<string>();
    const docs = [];
    for (const r of resenas) {
      const huella = huellaDe(r.autor, r.texto);
      if (vistas.has(huella)) continue; // repetida dentro del mismo pegado
      vistas.add(huella);
      docs.push({
        autor: r.autor,
        texto: r.texto,
        estrellas: r.estrellas,
        fecha: r.fecha ?? new Date(),
        foto: r.foto || undefined,
        respuesta: r.respuesta || undefined,
        visible: r.visible ?? false,
        orden: r.visible ? siguienteOrden++ : 0,
        huella,
        origen,
      });
    }

    const existentes = await Resena.find({ huella: { $in: docs.map((d) => d.huella) } })
      .select('huella')
      .lean();
    const yaEstan = new Set(existentes.map((e) => e.huella));
    const nuevas = docs.filter((d) => !yaEstan.has(d.huella));

    if (nuevas.length > 0) {
      try {
        await Resena.insertMany(nuevas, { ordered: false });
      } catch (error: any) {
        // Duplicados por una importación simultánea: se ignoran
        if (error?.code !== 11000 && !error?.writeErrors) throw error;
      }
    }

    return { creadas: nuevas.length, omitidas: resenas.length - nuevas.length };
  }

  static async actualizar(id: string, cambios: ActualizarResenaInput) {
    const resena = await Resena.findById(id);
    if (!resena) throw new AppError('Comentario no encontrado', 404);

    if (cambios.visible === true && !resena.visible) {
      const ultima = await Resena.findOne({ visible: true }).sort({ orden: -1 }).select('orden').lean();
      resena.orden = (ultima?.orden ?? 0) + 1;
    }

    if (cambios.autor !== undefined) resena.autor = cambios.autor;
    if (cambios.texto !== undefined) resena.texto = cambios.texto;
    if (cambios.estrellas !== undefined) resena.estrellas = cambios.estrellas;
    if (cambios.fecha !== undefined) resena.fecha = cambios.fecha;
    if (cambios.foto !== undefined) resena.foto = cambios.foto || undefined;
    if (cambios.respuesta !== undefined) resena.respuesta = cambios.respuesta || undefined;
    if (cambios.visible !== undefined) resena.visible = cambios.visible;

    // La huella sigue al contenido, salvo que choque con otro comentario existente
    if (cambios.autor !== undefined || cambios.texto !== undefined) {
      const nueva = huellaDe(resena.autor, resena.texto);
      const otra = await Resena.exists({ huella: nueva, _id: { $ne: resena._id } });
      if (otra) throw new AppError('Ya existe otro comentario igual.', 409);
      resena.huella = nueva;
    }

    await resena.save();
    return resena;
  }

  /** Orden de la portada: el índice en `ids` pasa a ser la posición */
  static async ordenar(ids: string[]) {
    if (ids.length === 0) return;
    await Resena.bulkWrite(
      ids.map((id, i) => ({
        updateOne: { filter: { _id: id }, update: { $set: { orden: i + 1 } } },
      }))
    );
  }

  static async eliminar(id: string) {
    const r = await Resena.findByIdAndDelete(id);
    if (!r) throw new AppError('Comentario no encontrado', 404);
  }
}
