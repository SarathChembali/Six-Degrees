import { motion } from 'motion/react';
import { useState } from 'react';
import type { Entity } from '../../core/types';
import { CATEGORY_STYLE } from '../format';
import { Doodle } from './Doodle';
import { useEntityImage } from './images';
import { tilt } from './tilt';

export type PolaroidSize = 'sm' | 'md' | 'lg';

interface Props {
  entity: Entity;
  size?: PolaroidSize;
  /** Small typed line under the name, e.g. "STARTING POINT". */
  label?: string;
  /** A rubber stamp across the photo. */
  stamp?: 'checking' | 'wanted' | 'found';
  /** The red pin the string ties to. The board finds it by this attribute to draw the string. */
  pinId?: string;
  faded?: boolean;
}

const WIDTH: Record<PolaroidSize, string> = {
  sm: 'w-28 sm:w-36',
  md: 'w-32 sm:w-44',
  lg: 'w-32 sm:w-44 lg:w-52',
};

/** An entity as a pinned polaroid: picture, handwritten name, and the photo credit on request. */
export function Polaroid({ entity, size = 'md', label, stamp, pinId, faded }: Props) {
  const image = useEntityImage(entity);
  const [broken, setBroken] = useState(false);
  const [showCredit, setShowCredit] = useState(false);
  const rotate = tilt(entity.id);
  const showImage = image && !broken;

  return (
    <motion.figure
      initial={{ opacity: 0, y: -14, rotate: rotate - 6, scale: 0.9 }}
      animate={{ opacity: faded ? 0.75 : 1, y: 0, rotate, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      className={`paper relative m-0 shrink-0 p-2.5 pb-3 ${WIDTH[size]}`}
    >
      <span
        data-pin={pinId}
        aria-hidden="true"
        className="absolute -top-2 left-1/2 z-10 h-5 w-5 -translate-x-1/2 rounded-full bg-[#c62f24] shadow-[inset_-2px_-2px_0_rgba(0,0,0,0.25),0_2px_3px_rgba(0,0,0,0.4)]"
      />
      <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-[#d9d2c3]">
        {showImage ? (
          <img
            src={image.url}
            alt={image.pictured ? `${image.pictured} (related to ${entity.name})` : entity.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className={`h-full w-full ${image.kind === 'photo' ? 'object-cover' : 'bg-white object-contain p-2'} [filter:sepia(0.15)_contrast(1.05)]`}
          />
        ) : image === undefined && !broken ? (
          <div className="h-full w-full animate-pulse bg-[#cfc6b4]" aria-label="Loading picture" />
        ) : (
          <Doodle category={entity.category} />
        )}

        {stamp && <Stamp kind={stamp} />}

        {showImage && (
          <button
            type="button"
            onClick={() => setShowCredit((v) => !v)}
            aria-label={showCredit ? 'Hide photo credit' : 'Show photo credit'}
            aria-expanded={showCredit}
            className="absolute right-1 bottom-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 font-type text-xs text-white/90 hover:bg-black/70"
          >
            i
          </button>
        )}
        {showImage && showCredit && (
          <div className="absolute inset-0 flex flex-col justify-end gap-1 bg-[#fbf8f1]/95 p-2 text-left font-type text-[11px] leading-snug text-ink">
            {image.pictured && <span>Pictured: {image.pictured}</span>}
            <span>Photo: {image.credit}</span>
            <span>{image.license}</span>
            <a href={image.page} target="_blank" rel="noreferrer" className="text-string underline">
              Wikimedia Commons
            </a>
          </div>
        )}
      </div>
      <figcaption className="mt-2 text-center">
        <div className={`font-hand leading-tight text-ink ${size === 'lg' ? 'text-base sm:text-xl' : 'text-base sm:text-lg'}`}>{entity.name}</div>
        <div className="mt-0.5 font-type text-[10px] tracking-[0.18em] text-ink-soft uppercase">
          {label ?? CATEGORY_STYLE[entity.category].label}
        </div>
        {image?.pictured && !showCredit && (
          <div className="mt-0.5 font-type text-[10px] text-ink-soft italic">pictured: {image.pictured}</div>
        )}
      </figcaption>
    </motion.figure>
  );
}

function Stamp({ kind }: { kind: 'checking' | 'wanted' | 'found' }) {
  const text = { checking: 'CHECKING…', wanted: 'WANTED', found: 'FOUND' }[kind];
  const color = kind === 'checking' ? 'border-ink text-ink' : 'border-string text-string';
  return (
    <motion.span
      initial={{ scale: 2.2, opacity: 0 }}
      animate={{ scale: 1, opacity: 0.9 }}
      transition={{ type: 'spring', stiffness: 420, damping: 16 }}
      className={`pointer-events-none absolute top-2 left-2 -rotate-12 border-[3px] bg-[#fbf8f1]/70 px-2 py-0.5 font-type text-sm tracking-[0.2em] ${color}`}
    >
      {text}
    </motion.span>
  );
}
