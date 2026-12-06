// File: backend/src/utils/importacion.ts
//
// Formato común de las importaciones CSV: primero "previsualizar" (no cambia nada)
// y luego "aplicar". Cada fila informa qué cambia o por qué falla.

export type ModoImportacion = 'previsualizar' | 'aplicar';

export type EstadoFilaImportacion =
  | 'cambia' //       previsualizar: se aplicará
  | 'sin_cambios' //  no hay diferencias
  | 'error' //        datos inválidos: no se aplica
  | 'aplicado' //     aplicar: se guardó
  | 'fallo'; //       aplicar: falló al guardar (por ejemplo, el stock cambió en paralelo)

export interface ICambioCampo {
  campo: string;
  antes: string | number | boolean | null;
  despues: string | number | boolean | null;
}

export interface IFilaImportacion {
  /** Número de fila en el archivo (la cabecera es la fila 1) */
  fila: number;
  descripcion: string;
  estado: EstadoFilaImportacion;
  cambios: ICambioCampo[];
  mensaje?: string;
}

export interface IResultadoImportacion {
  modo: ModoImportacion;
  totalFilas: number;
  conCambios: number;
  sinCambios: number;
  errores: number;
  aplicados: number;
  fallos: number;
  filas: IFilaImportacion[];
}

/** Máximo de filas por archivo */
export const MAX_FILAS_IMPORTACION = 5000;

export function resumirImportacion(modo: ModoImportacion, filas: IFilaImportacion[]): IResultadoImportacion {
  const contar = (estado: EstadoFilaImportacion) => filas.filter((f) => f.estado === estado).length;
  return {
    modo,
    totalFilas: filas.length,
    conCambios: contar('cambia') + contar('aplicado') + contar('fallo'),
    sinCambios: contar('sin_cambios'),
    errores: contar('error'),
    aplicados: contar('aplicado'),
    fallos: contar('fallo'),
    filas,
  };
}
