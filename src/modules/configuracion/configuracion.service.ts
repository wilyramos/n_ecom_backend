// File: backend/src/modules/configuracion/configuracion.service.ts

import {
  CLAVES_METODO_PAGO,
  ClaveMetodoPago,
  ConfiguracionPagos,
  ILogoPago,
  IMetodoPagoConfig,
  MP_RECARGO_DEFAULT,
} from './configuracion.model';
import { AppError } from '../../utils/AppError';
import {
  ConfiguracionPagosDTO,
  ICambiosConfiguracionPagos,
  IMetodoPagoDTO,
} from './configuracion.interfaces';

export type { ConfiguracionPagosDTO } from './configuracion.interfaces';

/**
 * Valores por defecto de cada método: son los textos y el orden que tenía el checkout
 * antes de ser configurable. Si el admin no ha guardado nada, el checkout se ve igual que antes.
 */
const METODOS_POR_DEFECTO: Record<ClaveMetodoPago, Omit<IMetodoPagoDTO, 'credenciales' | 'disponible'>> = {
  culqi: {
    clave: 'culqi',
    nombre: 'Tarjetas y billeteras digitales',
    descripcion: '',
    orden: 1,
    habilitado: true,
  },
  powerpay: {
    clave: 'powerpay',
    nombre: 'Powerpay',
    descripcion: '3 cuotas sin intereses con cualquier tarjeta de crédito',
    orden: 2,
    habilitado: true,
  },
  efectivo: {
    clave: 'efectivo',
    nombre: 'Efectivo o transferencia',
    descripcion: 'S/ 100 de descuento por cada equipo iPhone',
    orden: 3,
    habilitado: true,
  },
  mercadopago: {
    clave: 'mercadopago',
    nombre: 'Mercado Pago',
    descripcion: 'Hasta 12 cuotas sin intereses',
    orden: 4,
    habilitado: false,
  },
};

/** Los logos que la tienda mostraba antes de ser configurables (archivos en frontend/public/payments) */
const LOGOS_POR_DEFECTO: ILogoPago[] = [
  { nombre: 'Cuotéalo', imagen: '/payments/cuotealo.webp', activo: true },
  { nombre: 'BCP', imagen: '/payments/bcp.png', activo: true },
  { nombre: 'Interbank', imagen: '/payments/interbank.png', activo: true },
  { nombre: 'Scotiabank', imagen: '/payments/scotiabank.png', activo: true },
  { nombre: 'BBVA', imagen: '/payments/bbva.webp', activo: true },
  { nombre: 'Diners Club', imagen: '/payments/diners.png', activo: true },
];

const tieneEnv = (nombre: string) => Boolean(process.env[nombre]?.trim());

/** Credenciales necesarias para cobrar con cada pasarela (efectivo/transferencia no usa pasarela) */
const credencialesDe = (clave: ClaveMetodoPago): boolean => {
  switch (clave) {
    case 'culqi':
      return tieneEnv('CULQI_API_KEY');
    case 'powerpay':
      return tieneEnv('POWERPAY_SECRET_KEY');
    case 'mercadopago':
      return tieneEnv('MP_ACCESS_TOKEN');
    default:
      return true;
  }
};

const esClaveMetodo = (valor: string): valor is ClaveMetodoPago =>
  (CLAVES_METODO_PAGO as readonly string[]).includes(valor);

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
    const guardados = new Map((doc?.metodos ?? []).map((m) => [m.clave, m]));
    // Mercado Pago tenía su propio interruptor antes de existir la lista de métodos: es la fuente de verdad
    const mercadopagoHabilitado = doc?.mercadopagoHabilitado ?? false;

    const metodos: IMetodoPagoDTO[] = CLAVES_METODO_PAGO.map((clave) => {
      const base = METODOS_POR_DEFECTO[clave];
      const guardado = guardados.get(clave);
      const habilitado = clave === 'mercadopago' ? mercadopagoHabilitado : guardado?.habilitado ?? base.habilitado;
      const credenciales = credencialesDe(clave);
      return {
        clave,
        nombre: guardado?.nombre?.trim() || base.nombre,
        descripcion: guardado?.descripcion !== undefined ? guardado.descripcion : base.descripcion,
        orden: guardado?.orden ?? base.orden,
        habilitado,
        credenciales,
        disponible: habilitado && credenciales,
      };
    }).sort((a, b) => a.orden - b.orden);

    const mp = metodos.find((m) => m.clave === 'mercadopago')!;
    const logosGuardados = Array.isArray(doc?.logos) ? doc!.logos : null;

    return {
      mpRecargoPorcentaje: doc?.mpRecargoPorcentaje ?? MP_RECARGO_DEFAULT,
      mercadopagoHabilitado,
      mercadopagoCredenciales: mp.credenciales,
      mercadopagoDisponible: mp.disponible,
      metodos,
      logos: (logosGuardados ?? LOGOS_POR_DEFECTO).map(({ nombre, imagen, activo }) => ({ nombre, imagen, activo })),
      logosPorDefecto: logosGuardados === null,
    };
  }

  async actualizarConfiguracionPagos(cambios: ICambiosConfiguracionPagos): Promise<ConfiguracionPagosDTO> {
    const doc = await ConfiguracionPagos.findOne({ clave: 'pagos' }).lean();
    const $set: Record<string, unknown> = {};

    if (cambios.mpRecargoPorcentaje !== undefined) $set.mpRecargoPorcentaje = cambios.mpRecargoPorcentaje;
    if (cambios.mercadopagoHabilitado !== undefined) $set.mercadopagoHabilitado = cambios.mercadopagoHabilitado;

    if (cambios.metodos?.length) {
      // Se fusiona con lo guardado: un cambio parcial no borra los demás campos ni métodos
      const actuales = new Map<ClaveMetodoPago, IMetodoPagoConfig>(
        (doc?.metodos ?? []).map((m) => [m.clave, { ...m }])
      );
      for (const cambio of cambios.metodos) {
        if (!esClaveMetodo(cambio.clave)) continue;
        const previo = actuales.get(cambio.clave) ?? {
          clave: cambio.clave,
          habilitado: METODOS_POR_DEFECTO[cambio.clave].habilitado,
        };
        actuales.set(cambio.clave, {
          ...previo,
          ...(cambio.habilitado !== undefined ? { habilitado: cambio.habilitado } : {}),
          ...(cambio.nombre !== undefined ? { nombre: cambio.nombre.trim() } : {}),
          ...(cambio.descripcion !== undefined ? { descripcion: cambio.descripcion.trim() } : {}),
          ...(cambio.orden !== undefined ? { orden: cambio.orden } : {}),
        });
        if (cambio.clave === 'mercadopago' && cambio.habilitado !== undefined) {
          $set.mercadopagoHabilitado = cambio.habilitado;
        }
      }
      $set.metodos = [...actuales.values()];

      // Debe quedar al menos un método disponible: si no, nadie podría comprar
      const simulado = CLAVES_METODO_PAGO.some((clave) => {
        const m = actuales.get(clave);
        const habilitado =
          clave === 'mercadopago'
            ? (($set.mercadopagoHabilitado as boolean | undefined) ?? doc?.mercadopagoHabilitado ?? false)
            : m?.habilitado ?? METODOS_POR_DEFECTO[clave].habilitado;
        return habilitado && credencialesDe(clave);
      });
      if (!simulado) {
        throw new AppError('Debe quedar al menos un método de pago disponible en el checkout.', 400);
      }
    }

    if (cambios.logos !== undefined) {
      $set.logos = cambios.logos.map(({ nombre, imagen, activo }) => ({
        nombre: nombre.trim(),
        imagen: imagen.trim(),
        activo,
      }));
    }

    if (Object.keys($set).length > 0) {
      await ConfiguracionPagos.findOneAndUpdate(
        { clave: 'pagos' },
        { $set },
        { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
      );
    }
    return this.obtenerConfiguracionPagos();
  }

  /** Lanza error si Mercado Pago no está lista para cobrar (validación en servidor). */
  async asegurarMercadoPagoDisponible(): Promise<void> {
    await this.asegurarMetodoDisponible('mercadopago');
  }

  /**
   * Lanza error si el método está deshabilitado o sin credenciales.
   * Los proveedores que no son métodos del checkout (por ejemplo 'transferencia') no se validan aquí.
   */
  async asegurarMetodoDisponible(provider: string): Promise<void> {
    const clave = provider.toLowerCase();
    if (!esClaveMetodo(clave)) return;
    const config = await this.obtenerConfiguracionPagos();
    const metodo = config.metodos.find((m) => m.clave === clave);
    if (!metodo?.disponible) {
      throw new AppError(`${metodo?.nombre ?? 'Este método de pago'} no está disponible en este momento.`, 400);
    }
  }
}

export const configuracionService = new ConfiguracionService();
