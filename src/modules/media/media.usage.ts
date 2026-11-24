// File: backend/src/modules/media/media.usage.ts
// Registro de "dónde se usa un medio". El módulo de medios no conoce a los
// consumidores: cada uno se registra con un proveedor de uso. Así el módulo
// sigue siendo independiente y reutilizable.

export interface MediaReference {
    /** Módulo o entidad que referencia el medio (ej. "product", "brand"). */
    module: string;
    /** Identificador del documento que lo referencia. */
    id: string;
    /** Etiqueta legible para mostrar en la UI (ej. nombre del producto). */
    label: string;
    /** Campo donde está la URL (ej. "imagenes", "logo"). */
    field: string;
}

export interface MediaUsageProvider {
    module: string;
    /** Devuelve las referencias existentes para el conjunto de URLs dado. */
    find(urls: string[]): Promise<MediaReference[]>;
}

const providers: MediaUsageProvider[] = [];

export const registerMediaUsageProvider = (provider: MediaUsageProvider): void => {
    if (providers.some((p) => p.module === provider.module)) return;
    providers.push(provider);
};

export const findMediaReferences = async (urls: string[]): Promise<MediaReference[]> => {
    if (urls.length === 0) return [];
    const results = await Promise.all(providers.map((p) => p.find(urls)));
    return results.flat();
};
