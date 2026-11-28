import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card, Element, Stack, TextStyle } from '../shared/schema';
import { THEME_TOKENS } from '../shared/schema';
import { assetUrl } from '../images';
import { mediaUrl } from '../media';

/** Validated color ref -> CSS. Tokens map to theme variables; hex is passed through. */
export function colorCss(ref: string | undefined): string | undefined {
  if (!ref) return undefined;
  if ((THEME_TOKENS as readonly string[]).includes(ref)) return `var(--${ref})`;
  return /^#[0-9a-fA-F]{6}$/.test(ref) ? ref : undefined;
}

function textStyle(s: TextStyle): CSSProperties {
  return { fontSize: s.fontSize, color: colorCss(s.textColor), background: colorCss(s.fill) };
}

export type ViewMode = 'edit' | 'run' | 'thumb';

interface Props {
  el: Element;
  assets: Stack['assets'];
  media?: Stack['media'];
  mode: ViewMode;
  /** Run-mode value (interpolated text, field value, selected list item). */
  value?: string;
  onActivate?: () => void;
  onCommit?: (value: string) => void;
}

const asset = (assets: Stack['assets'], id: string | undefined) =>
  id && Object.prototype.hasOwnProperty.call(assets, id) ? assets[id] : undefined;

export function ElementBody({ el, assets, media, mode, value, onActivate, onCommit }: Props) {
  const live = mode === 'run';
  switch (el.type) {
    case 'text':
      return (
        <div
          className={`el-text align-${el.props.align}${el.props.bold ? ' bold' : ''}`}
          style={textStyle(el.props.style)}
        >
          {live ? value : el.props.text}
        </div>
      );
    case 'button':
      return (
        <button
          type="button"
          className={`el-button variant-${el.props.variant}`}
          style={textStyle(el.props.style)}
          tabIndex={live ? 0 : -1}
          onClick={live ? onActivate : undefined}
        >
          {live ? value : el.props.label}
        </button>
      );
    case 'image': {
      const src = assetUrl(asset(assets, el.props.assetId));
      const clickable = live && (el.events.onClick?.length ?? 0) > 0;
      if (!src)
        return (
          <div className="el-image placeholder" role="img" aria-label={el.props.alt || 'Empty image'}>
            {mode === 'edit' ? 'No image' : ''}
          </div>
        );
      const img = (
        <img className="el-image" src={src} alt={el.props.alt} style={{ objectFit: el.props.fit }} draggable={false} />
      );
      return clickable ? (
        <button type="button" className="el-image-button" onClick={onActivate}>
          {img}
        </button>
      ) : (
        img
      );
    }
    case 'field':
      return <FieldBody el={el} live={live} value={value ?? el.props.value} onCommit={onCommit} />;
    case 'list':
      return (
        <div className="el-list" role="listbox" aria-label="List" style={textStyle(el.props.style)}>
          {el.props.items.map((item, i) => (
            <button
              type="button"
              role="option"
              aria-selected={live && value === item}
              key={i}
              className={live && value === item ? 'selected' : ''}
              tabIndex={live ? 0 : -1}
              onClick={live ? () => onCommit?.(item) : undefined}
            >
              {item}
            </button>
          ))}
        </div>
      );
    case 'video':
    case 'audio':
      return <MediaBody el={el} media={media} mode={mode} />;
    case 'hotspot':
      return live ? (
        <button
          type="button"
          className={`el-hotspot${el.props.showOutline ? ' outline' : ''}`}
          aria-label={el.props.label || 'Link'}
          onClick={onActivate}
        />
      ) : (
        <div className={`el-hotspot${mode === 'edit' || el.props.showOutline ? ' outline' : ''}`}>
          {mode === 'edit' ? <span className="hotspot-label">{el.props.label}</span> : null}
        </div>
      );
  }
}

/** Video and audio. Played from the Rust `tgxmedia:` protocol, never as data URLs. */
function MediaBody({ el, media, mode }: { el: Extract<Element, { type: 'video' | 'audio' }>; media?: Stack['media']; mode: ViewMode }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const p = el.props;
  const info = p.mediaId && media && Object.prototype.hasOwnProperty.call(media, p.mediaId) ? media[p.mediaId] : undefined;
  const src = p.mediaId && info ? mediaUrl(p.mediaId) : undefined;
  const live = mode === 'run';
  useEffect(() => setFailed(false), [src]);
  useEffect(() => {
    if (live && p.autoplay && ref.current) void ref.current.play().catch(() => undefined);
  }, [live, p.autoplay, src]);
  const icon = el.type === 'video' ? '▶' : '♪';
  const label = info?.name ?? (el.type === 'video' ? 'No video chosen' : 'No audio chosen');
  if (!src || failed || mode === 'thumb' || (!live && el.type === 'audio')) {
    if (live && !p.controls && !failed) return <span className="el-media-hidden" />;
    return (
      <div className={`el-media placeholder ${el.type}`} role="img" aria-label={`${el.type === 'video' ? 'Video' : 'Audio'}: ${label}`}>
        <span className="media-icon" aria-hidden="true">{icon}</span>
        <span className="media-name">{failed ? `${label} can't be played on this computer` : label}</span>
        {!live && el.type === 'audio' && !p.controls ? <span className="media-note">hidden player</span> : null}
      </div>
    );
  }
  const common = {
    ref,
    src,
    className: `el-media ${el.type}`,
    'data-media-id': live ? el.id : undefined,
    controls: live && p.controls,
    loop: p.loop,
    muted: p.muted || !live,
    preload: 'metadata' as const,
    playsInline: true,
    tabIndex: live ? 0 : -1,
    'aria-label': label,
    onError: () => setFailed(true),
  };
  if (el.type === 'audio') return live && !p.controls ? <audio {...common} hidden /> : <audio {...common} />;
  return <video {...common} />;
}

function FieldBody({
  el,
  live,
  value,
  onCommit,
}: {
  el: Extract<Element, { type: 'field' }>;
  live: boolean;
  value: string;
  onCommit?: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const common = {
    className: 'el-field',
    style: textStyle(el.props.style),
    placeholder: el.props.placeholder,
    'aria-label': el.props.placeholder || 'Input field',
    readOnly: !live,
    tabIndex: live ? 0 : -1,
    value: live ? draft : el.props.value,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value.slice(0, 20_000)),
    onBlur: () => live && draft !== value && onCommit?.(draft),
  };
  return el.props.multiline ? (
    <textarea {...common} />
  ) : (
    <input
      type="text"
      {...common}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && live) onCommit?.(draft);
      }}
    />
  );
}

export function elementBox(el: Element): CSSProperties {
  return { left: el.x, top: el.y, width: el.w, height: el.h, zIndex: el.z + 1 };
}

export function cardBackground(card: Card, assets: Stack['assets']): CSSProperties {
  const img = assetUrl(asset(assets, card.background.assetId));
  return {
    backgroundColor: colorCss(card.background.color) ?? 'var(--surface)',
    backgroundImage: img ? `url("${img}")` : undefined,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
}

export const byZ = (a: Element, b: Element) => a.z - b.z;

/** Static, non-interactive rendering of a card (Card Map thumbnails). */
export function CardThumb({ card, assets, media }: { card: Card; assets: Stack['assets']; media?: Stack['media'] }) {
  return (
    <div className="card-surface thumb" style={cardBackground(card, assets)} aria-hidden="true">
      {[...card.elements]
        .filter((e) => e.visible)
        .sort(byZ)
        .map((el) => (
          <div key={el.id} className={`el el-${el.type}`} style={elementBox(el)}>
            <ElementBody el={el} assets={assets} media={media} mode="thumb" />
          </div>
        ))}
    </div>
  );
}
