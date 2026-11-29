// File: backend/src/modules/configuracion/configuracion.service.ts

import { ConfiguracionPagos, MP_RECARGO_DEFAULT } from './configuracion.model';
import { AppError } from '../../utils/AppError';

export interface ConfiguracionPagosDTO {
  mpRecargoPorcentaje: number;
  /** Interruptor del admin */
  mercadopagoHabilitado: boolean;
  /** Credenciales cargadas en el servidor (MP_ACCESS_TOKEN). Nunca se expone el valor. */
  mercadopagoCredenciales: boolean;
  /** Mercado Pago se ofrece en el checkout solo si está habilitado y con credenciales */
  mercadopagoDisponible: boolean;
}

export class ConfiguracionService {
  /** Porcentaje de recargo de Mercado Pago (ej. 12 para 12%). Si no existe, usa el valor por defecto. */
  async obtenerRecargoMP(): Promise<number> {
    const doc = await ConfiguracionPagos.findOne({ clave: 'pagos' }).lean();
    return doc?.mpRecargoPorcentaje ?? MP_RECARGO_DEFAULT;
  }

  async actualizarRecargoMP(porcentaje: number): Promise<number> {
    const doc = await ConfiguracionPagos.findOneAndUpdate(
      { clave: 'pagos' },
      { $set: { mpRecargoPorcentaje: porcentaje } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return doc?.mpRecargoPorcentaje ?? porcentaje;
  }

  /** Configuración de pagos completa, lista para el admin y el checkout. */
  async obtenerConfiguracionPagos(): Promise<ConfiguracionPagosDTO> {
    const doc = await ConfiguracionPagos.findOne({ clave: 'pagos' }).lean();
    const mercadopagoHabilitado = doc?.mercadopagoHabilitado ?? false;
    const mercadopagoCredenciales = Boolean(process.env.MP_ACCESS_TOKEN?.trim());

    return {
      mpRecargoPorcentaje: doc?.mpRecargoPorcentaje ?? MP_RECARGO_DEFAULT,
      mercadopagoHabilitado,
      mercadopagoCredenciales,
      mercadopagoDisponible: mercadopagoHabilitado && mercadopagoCredenciales,
    };
  }

  async actualizarConfiguracionPagos(cambios: {
    mpRecargoPorcentaje?: number;
    mercadopagoHabilitado?: boolean;
  }): Promise<ConfiguracionPagosDTO> {
    const $set: Record<string, unknown> = {};
    if (cambios.mpRecargoPorcentaje !== undefined) $set.mpRecargoPorcentaje = cambios.mpRecargoPorcentaje;
    if (cambios.mercadopagoHabilitado !== undefined) $set.mercadopagoHabilitado = cambios.mercadopagoHabilitado;

    if (Object.keys($set).length > 0) {
      await ConfiguracionPagos.findOneAndUpdate(
        { clave: 'pagos' },
        { $set },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    return this.obtenerConfiguracionPagos();
  }

  /** Lanza error si Mercado Pago no está lista para cobrar (validación en servidor). */
  async asegurarMercadoPagoDisponible(): Promise<void> {
    const config = await this.obtenerConfiguracionPagos();
    if (!config.mercadopagoDisponible) {
      throw new AppError('Mercado Pago no está disponible en este momento.', 400);
    }
  }
}

export const configuracionService = new ConfiguracionService();
