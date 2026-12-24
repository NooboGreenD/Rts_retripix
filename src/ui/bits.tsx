import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { audio } from '../game/audio';
import { DEFS, TOOLS, type Kind, type Tool } from '../game/defs';
import { icon, toolArt, unitArt, type IconName } from '../game/icons';
import { tr } from '../i18n';
import { cn } from '../utils/cn';

const box = (w: number, h: number): CSSProperties => ({ width: `calc(var(--u) * ${w})`, height: `calc(var(--u) * ${h})` });

export function Icon({ name, col, soft, className }: { name: IconName; col?: string; soft?: string; className?: string }) {
  const a = icon(name, col, soft);
  return <img src={a.url} alt="" className={cn('px shrink-0', className)} style={box(a.w, a.h)} draggable={false} />;
}

const isTool = (k: Kind | Tool): k is Tool => k in TOOLS;
/** Name and one-line description of anything the player can order. */
export const about = (k: Kind | Tool) => {
  const d = isTool(k) ? TOOLS[k] : DEFS[k];
  return { name: tr(d.name), blurb: tr(d.blurb), cost: d.cost };
};

export function Art({ of, className }: { of: Kind | Tool; className?: string }) {
  const a = isTool(of) ? toolArt(of) : unitArt(of);
  return <img src={a.url} alt="" className={cn('px max-w-none shrink-0', className)} style={box(a.w, a.h)} draggable={false} />;
}

/** A framed picture with the name and description beside it. */
export function Entry({ of, title }: { of: Kind | Tool; title: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="notch flex h-[calc(var(--u)*29)] w-[calc(var(--u)*38)] shrink-0 items-center justify-center overflow-hidden bg-foam">
        <Art of={of} />
      </span>
      <div className="min-w-0">
        {title}
        <p className="copy mt-1 leading-tight">{about(of).blurb}</p>
      </div>
    </div>
  );
}

type PlateProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'enamel' | 'oil' | 'quiet';
  on?: boolean;
};

export function Plate({ tone = 'enamel', on, className, onClick, type = 'button', ...rest }: PlateProps) {
  return (
    <button
      type={type}
      className={cn('plate notch', tone === 'oil' && 'oil', tone === 'quiet' && 'quiet', on && 'on', className)}
      onClick={(e) => {
        audio.unlock();
        audio.play('click');
        onClick?.(e);
      }}
      {...rest}
    />
  );
}

/** A row of plates where exactly one is pressed in. */
export function Choice<T extends string | number>({ label, value, options, onPick, note }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void; note?: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2">{label}</legend>
      <div className={cn('choice', options.length > 3 && 'four')} role="radiogroup" aria-label={label}>
        {options.map(([v, name]) => (
          <Plate key={v} role="radio" aria-checked={v === value} on={v === value} onClick={() => onPick(v)}>
            {name}
          </Plate>
        ))}
      </div>
      {note && <p className="copy mt-2 leading-tight">{note}</p>}
    </fieldset>
  );
}

/**
 * A button for use mid-battle. It never takes focus, so Space stays with the
 * crosshair, and holding it (or right-clicking) does a second thing.
 */
export function Press({ onTap, onHold, children, className, label, on, disabled }: { onTap: () => void; onHold?: () => void; children: ReactNode; className?: string; label: string; on?: boolean; disabled?: boolean }) {
  const timer = useRef(0);
  const held = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      aria-pressed={on}
      aria-disabled={disabled}
      title={label}
      className={cn('plate notch', on && 'on', disabled && 'opacity-60', className)}
      onPointerDown={(e) => {
        e.preventDefault();
        audio.unlock();
        held.current = false;
        if (!onHold || e.pointerType === 'mouse') return;
        timer.current = window.setTimeout(() => {
          held.current = true;
          navigator.vibrate?.(12);
          onHold();
        }, 430);
      }}
      onPointerUp={() => clearTimeout(timer.current)}
      onPointerLeave={() => clearTimeout(timer.current)}
      onPointerCancel={() => clearTimeout(timer.current)}
      onContextMenu={(e) => {
        e.preventDefault();
        if (onHold && !held.current && (e.nativeEvent as PointerEvent).pointerType !== 'touch') onHold();
      }}
      onClick={() => {
        if (!held.current) onTap();
        held.current = false;
      }}
    >
      {children}
    </button>
  );
}

/** Dimmed backdrop with a chart sheet on it. */
export function Dialog({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/75 p-3" role="dialog" aria-modal="true" aria-label={label}>
      <div className={cn('sheet flex max-h-full w-full flex-col p-[calc(var(--u)*13)]', className)}>{children}</div>
    </div>
  );
}

/** Close a dialog with Escape before anything behind it hears the key. */
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
}
