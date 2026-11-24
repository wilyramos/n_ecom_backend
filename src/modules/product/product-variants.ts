// File: backend/src/modules/product/product-variants.ts
// Reglas de negocio para atributos de categoría y variantes de producto.
// Una sola fuente de verdad para crear y editar productos.
//
// Modelo:
// - Una categoría define atributos. Los marcados con `isVariant` son los ejes
//   de variante (ej. "Capacidad": 64 GB, 128 GB). Los demás son informativos.
// - Un producto puede NO tener variantes (producto simple) aunque su categoría
//   tenga atributos de variante. Si tiene variantes, cada una debe usar
//   exactamente los atributos de variante de su categoría, con valores válidos.

import { Types } from 'mongoose';
import Product from '../../models/Product';
import { ICategoryAttribute } from '../../models/Category';

export interface VariantInput {
    _id?: string;
    nombre?: string;
    precio?: number | string | null;
    precioComparativo?: number | string | null;
    stock?: number | string | null;
    sku?: string | null;
    barcode?: string | null;
    imagenes?: string[] | null;
    atributos?: Record<string, string> | null;
}

export interface PreparedVariant {
    _id?: Types.ObjectId;
    nombre: string;
    precio?: number;
    precioComparativo?: number;
    stock: number;
    sku?: string;
    barcode?: string;
    imagenes: string[];
    atributos: Record<string, string>;
}

export interface VariantValidationResult {
    variants: PreparedVariant[];
    errors: string[];
}

const clean = (value: unknown): string =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

const toNumberOrUndefined = (value: unknown): number | undefined => {
    if (value === null || value === undefined || value === '') return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
};

/** Atributos de categoría que actúan como eje de variante. */
export const getVariantAxes = (attributes: ICategoryAttribute[] = []): ICategoryAttribute[] =>
    attributes.filter((attr) => attr.isVariant);

/**
 * Valida los atributos de la categoría antes de guardarla.
 * Devuelve mensajes en español, listos para mostrar al administrador.
 */
export const validateCategoryAttributes = (attributes: ICategoryAttribute[] = []): string[] => {
    const errors: string[] = [];
    const names = new Map<string, number>();

    attributes.forEach((attr, index) => {
        const label = `El atributo #${index + 1}`;
        const name = clean(attr.name);

        if (!name) {
            errors.push(`${label} no tiene nombre. Escribe un nombre (ej. "Capacidad").`);
            return;
        }

        const key = name.toLowerCase();
        if (names.has(key)) {
            errors.push(`Ya existe un atributo llamado "${name}". Los nombres de atributo deben ser únicos.`);
        }
        names.set(key, index);

        const values = (attr.values ?? []).map(clean).filter(Boolean);
        const uniqueValues = new Set(values.map((v) => v.toLowerCase()));
        if (uniqueValues.size !== values.length) {
            errors.push(`El atributo "${name}" tiene valores repetidos.`);
        }

        if (attr.isVariant && values.length === 0) {
            errors.push(
                `El atributo "${name}" es de variante, pero no tiene valores. Agrega al menos uno (ej. "64 GB").`
            );
        }
    });

    return errors;
};

/**
 * Valida y normaliza las variantes de un producto contra su categoría.
 *
 * @param attributes     atributos de la categoría efectiva del producto
 * @param variants       variantes recibidas del cliente
 * @param options.productId         id del producto (para excluirlo al validar SKU)
 * @param options.existingVariants  variantes actuales del producto (para conservar sus _id)
 * @param options.categoryName      nombre de la categoría (para mensajes)
 */
/**
 * Una fila "borrador" no tiene ningún dato: es lo que deja el botón "Añadir variante"
 * antes de llenarla. No bloquea el guardado y se descarta.
 */
export const isDraftVariant = (v: VariantInput): boolean => {
    const hasAttribute = Object.values(v.atributos ?? {}).some((value) => clean(value) !== '');
    const hasPrice = toNumberOrUndefined(v.precio) !== undefined && Number(v.precio) !== 0;
    return !hasAttribute && !hasPrice && clean(v.sku) === '' && clean(v.barcode) === '';
};

export const validateProductVariants = async (
    attributes: ICategoryAttribute[],
    rawVariants: VariantInput[],
    options: {
        productId?: string;
        existingVariants?: { _id?: Types.ObjectId | string }[];
        categoryName?: string;
        /**
         * Ejes de variante que usa ESTE producto (subconjunto de los de la categoría).
         * Vacío o ausente = todos los ejes de la categoría (compatibilidad con productos previos).
         */
        variantAxes?: string[];
    } = {}
): Promise<VariantValidationResult> => {
    const errors: string[] = [];
    const categoryName = options.categoryName ? `"${options.categoryName}"` : 'la categoría';

    // Las filas vacías no cuentan: no bloquean ni se guardan.
    const variants = rawVariants.filter((v) => !isDraftVariant(v));

    const categoryAxes = getVariantAxes(attributes);
    const requested = (options.variantAxes ?? []).map(clean).filter(Boolean);
    let axes = categoryAxes;

    if (requested.length > 0) {
        const unknown = requested.filter(
            (name) => !categoryAxes.some((a) => a.name.toLowerCase() === name.toLowerCase())
        );
        if (unknown.length > 0) {
            errors.push(
                `${unknown.map((n) => `"${n}"`).join(', ')} no ${unknown.length > 1 ? 'son atributos' : 'es un atributo'} ` +
                `de variante en ${categoryName}. Revisa los atributos de la categoría.`
            );
        }
        axes = categoryAxes.filter((a) => requested.some((n) => n.toLowerCase() === a.name.toLowerCase()));
    }

    if (variants.length === 0) return { variants: [], errors };

    if (axes.length === 0) {
        errors.push(
            `${categoryName} no tiene atributos de variante. Marca al menos un atributo como "de variante" ` +
            `en la categoría, o quita las variantes de este producto.`
        );
        return { variants: [], errors };
    }

    // Mapa de valores canónicos: "128 gb" -> "128 GB", para aceptar mayúsculas/espacios distintos.
    const canonical = new Map<string, Map<string, string>>();
    axes.forEach((axis) => {
        const valueMap = new Map<string, string>();
        (axis.values ?? []).map(clean).filter(Boolean).forEach((v) => valueMap.set(v.toLowerCase(), v));
        canonical.set(axis.name, valueMap);
    });

    const existingIds = new Set((options.existingVariants ?? []).map((v) => String(v._id)));
    const seenCombinations = new Map<string, number>();
    const seenSkus = new Map<string, number>();
    const prepared: PreparedVariant[] = [];

    variants.forEach((raw, index) => {
        const position = index + 1;
        const label = `La variante #${position}`;
        const rowErrors: string[] = [];

        // 1) Atributos: deben estar todos, con valores válidos y sin claves extra.
        const incoming = raw.atributos ?? {};
        const values: Record<string, string> = {};

        for (const axis of axes) {
            const incomingKey = Object.keys(incoming).find((k) => clean(k).toLowerCase() === axis.name.toLowerCase());
            const rawValue = incomingKey ? clean(incoming[incomingKey]) : '';

            if (!rawValue) {
                rowErrors.push(`${label} no tiene "${axis.name}". Selecciona un valor.`);
                continue;
            }

            const validValue = canonical.get(axis.name)?.get(rawValue.toLowerCase());
            if (!validValue) {
                const allowed = [...(canonical.get(axis.name)?.values() ?? [])].join(', ');
                rowErrors.push(
                    `${label} usa "${rawValue}" en "${axis.name}", que no existe en ${categoryName}. ` +
                    `Valores válidos: ${allowed}.`
                );
                continue;
            }
            values[axis.name] = validValue;
        }

        const extraKeys = Object.keys(incoming).filter(
            (k) => !axes.some((a) => a.name.toLowerCase() === clean(k).toLowerCase())
        );
        if (extraKeys.length) {
            rowErrors.push(
                `${label} tiene atributos que no son de variante en ${categoryName}: ${extraKeys.join(', ')}.`
            );
        }

        // 2) Combinación única dentro del producto (independiente del orden de claves).
        if (Object.keys(values).length === axes.length) {
            const combinationKey = axes.map((a) => `${a.name}=${values[a.name]}`).join('|').toLowerCase();
            const firstPosition = seenCombinations.get(combinationKey);
            if (firstPosition !== undefined) {
                const desc = axes.map((a) => `${a.name}: ${values[a.name]}`).join(', ');
                rowErrors.push(`${label} repite la combinación de la variante #${firstPosition} (${desc}).`);
            } else {
                seenCombinations.set(combinationKey, position);
            }
        }

        // 3) Precios y stock.
        const precio = toNumberOrUndefined(raw.precio);
        const precioComparativo = toNumberOrUndefined(raw.precioComparativo);
        const stockNumber = toNumberOrUndefined(raw.stock);

        if (precio !== undefined && (Number.isNaN(precio) || precio < 0)) {
            rowErrors.push(`${label}: el precio debe ser un número igual o mayor a 0.`);
        }
        if (precioComparativo !== undefined && (Number.isNaN(precioComparativo) || precioComparativo < 0)) {
            rowErrors.push(`${label}: el precio regular debe ser un número igual o mayor a 0.`);
        }
        if (
            precio !== undefined && precioComparativo !== undefined &&
            !Number.isNaN(precio) && !Number.isNaN(precioComparativo) &&
            precioComparativo > 0 && precioComparativo < precio
        ) {
            rowErrors.push(`${label}: el precio regular (S/ ${precioComparativo}) no puede ser menor que el precio de venta (S/ ${precio}).`);
        }
        if (stockNumber !== undefined && (Number.isNaN(stockNumber) || stockNumber < 0 || !Number.isInteger(stockNumber))) {
            rowErrors.push(`${label}: el stock debe ser un número entero igual o mayor a 0.`);
        }

        // 4) SKU único (dentro de la petición y frente a otros productos).
        const sku = clean(raw.sku).toUpperCase();
        if (sku) {
            const firstSkuPosition = seenSkus.get(sku);
            if (firstSkuPosition !== undefined) {
                rowErrors.push(`${label} repite el SKU "${sku}" de la variante #${firstSkuPosition}.`);
            } else {
                seenSkus.set(sku, position);
            }
        }

        errors.push(...rowErrors);

        // Nombre legible: valores en el orden de los atributos de la categoría.
        const nombre = axes.every((a) => values[a.name])
            ? axes.map((a) => values[a.name]).join(' / ')
            : clean(raw.nombre);

        // Conservar el _id original si existe; si no, Mongoose genera uno nuevo.
        const incomingId = raw._id && Types.ObjectId.isValid(raw._id) && existingIds.has(String(raw._id))
            ? new Types.ObjectId(String(raw._id))
            : undefined;

        prepared.push({
            _id: incomingId,
            nombre,
            precio: precio === undefined || Number.isNaN(precio) ? undefined : precio,
            precioComparativo:
                precioComparativo === undefined || Number.isNaN(precioComparativo) || precioComparativo === 0
                    ? undefined
                    : precioComparativo,
            stock: stockNumber === undefined || Number.isNaN(stockNumber) ? 0 : stockNumber,
            sku: sku || undefined,
            barcode: clean(raw.barcode) || undefined,
            imagenes: Array.isArray(raw.imagenes) ? raw.imagenes.filter(Boolean) : [],
            atributos: values,
        });
    });

    // 5) SKU ya usado por OTRO producto.
    const skus = [...seenSkus.keys()];
    if (skus.length > 0) {
        const query: Record<string, unknown> = { 'variants.sku': { $in: skus } };
        if (options.productId && Types.ObjectId.isValid(options.productId)) {
            query._id = { $ne: new Types.ObjectId(options.productId) };
        }
        const owners = await Product.find(query).select('variants.sku').lean();
        const wanted = new Set(skus);
        const taken = new Set<string>();
        owners.forEach((p: any) =>
            (p.variants ?? []).forEach((v: any) => {
                const current = String(v.sku ?? '').trim().toUpperCase();
                if (current && wanted.has(current)) taken.add(current);
            })
        );
        taken.forEach((sku) => errors.push(`El SKU "${sku}" ya está asignado a otro producto.`));
    }

    return { variants: prepared, errors };
};
