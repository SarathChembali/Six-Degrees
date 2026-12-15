import { createContext, useContext, useEffect, useState } from 'react';
import type { Category, Entity, EntityId, EntityImage } from '../../core/types';

/** Finds a picture for an entity that doesn't ship one (found live on Wikidata). */
export type ImageLoader = (id: EntityId, category: Category) => Promise<EntityImage | null>;

const ImageLoaderContext = createContext<ImageLoader | null>(null);
export const ImageLoaderProvider = ImageLoaderContext.Provider;

/**
 * The entity's picture: the one shipped with the data, or one looked up live.
 * `undefined` while looking, `null` if there is none.
 */
export function useEntityImage(entity: Entity | undefined): EntityImage | null | undefined {
  const loader = useContext(ImageLoaderContext);
  const [found, setFound] = useState<{ id: EntityId; image: EntityImage | null } | null>(null);
  const needsLookup = !!entity && !entity.image && !!loader;

  useEffect(() => {
    if (!needsLookup || !entity || !loader) return;
    let cancelled = false;
    loader(entity.id, entity.category).then(
      (image) => !cancelled && setFound({ id: entity.id, image }),
      () => !cancelled && setFound({ id: entity.id, image: null }),
    );
    return () => {
      cancelled = true;
    };
  }, [needsLookup, entity, loader]);

  if (!entity) return null;
  if (entity.image) return entity.image;
  if (!loader) return null;
  return found?.id === entity.id ? found.image : undefined;
}
