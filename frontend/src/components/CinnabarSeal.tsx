import { type CSSProperties, useId } from 'react'

export type SealVariant = 'solid' | 'outline'

type CinnabarSealProps = {
  /** Single or double Chinese character(s), e.g. '阅', '善', '录', '余白' */
  glyph: string
  /** Optional subtitle shown on hover via title */
  title?: string
  /** 'solid' = 朱文(白底红框红字), 'outline' = 白文(红底白字) */
  variant?: SealVariant
  /** Pixel size of the square seal */
  size?: number
  /** Slight hand-stamped tilt in degrees */
  tilt?: number
  /** Trigger stamp animation when mounted or changed */
  stamped?: boolean
  className?: string
}

export function CinnabarSeal({
  glyph,
  title,
  variant = 'solid',
  size = 36,
  tilt = -4,
  stamped = true,
  className = '',
}: CinnabarSealProps) {
  const filterId = useId().replace(/:/g, '')
  const chars = Array.from(glyph.trim()).slice(0, 2)
  const isDouble = chars.length === 2

  const sealStyle = {
    '--seal-size': `${size}px`,
    '--seal-tilt': `${tilt}deg`,
  } as CSSProperties

  return (
    <span
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={[
        'cinnabar-seal',
        variant === 'outline' ? 'cinnabar-seal--invert' : 'cinnabar-seal--frame',
        stamped ? 'cinnabar-seal--stamped' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={sealStyle}
      title={title}
    >
      <svg
        className="cinnabar-seal__svg"
        viewBox="0 0 64 64"
        width={size}
        height={size}
        focusable="false"
      >
        <defs>
          <filter
            id={`seal-stone-${filterId}`}
            x="-12%"
            y="-12%"
            width="124%"
            height="124%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.16"
              numOctaves="3"
              seed="7"
              result="stoneNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="stoneNoise"
              scale="1.8"
              xChannelSelector="R"
              yChannelSelector="G"
              result="chipped"
            />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.45"
              numOctaves="2"
              seed="23"
              result="grain"
            />
            <feColorMatrix
              type="matrix"
              in="grain"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.55 0 0 0 0.68"
              result="grainMask"
            />
            <feComposite in="chipped" in2="grainMask" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#seal-stone-${filterId})`}>
          {variant === 'outline' ? (
            <>
              <rect
                x="5"
                y="5"
                width="54"
                height="54"
                rx="6"
                fill="currentColor"
                fillOpacity="0.9"
              />
              <rect
                x="9"
                y="9"
                width="46"
                height="46"
                rx="3.5"
                fill="none"
                stroke="#fefefb"
                strokeOpacity="0.4"
                strokeWidth="1.2"
              />
            </>
          ) : (
            <>
              <rect
                x="5.5"
                y="5.5"
                width="53"
                height="53"
                rx="6"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.2"
              />
              <rect
                x="10.5"
                y="10.5"
                width="43"
                height="43"
                rx="3"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.34"
                strokeWidth="1"
              />
            </>
          )}
          {isDouble ? (
            <>
              <text
                className="cinnabar-seal__glyph"
                x="41"
                y="34"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="21"
                fill={variant === 'outline' ? '#fefefb' : 'currentColor'}
              >
                {chars[0]}
              </text>
              <text
                className="cinnabar-seal__glyph"
                x="23"
                y="34"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="21"
                fill={variant === 'outline' ? '#fefefb' : 'currentColor'}
              >
                {chars[1]}
              </text>
            </>
          ) : (
            <text
              className="cinnabar-seal__glyph"
              x="32"
              y="33.5"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="30"
              fill={variant === 'outline' ? '#fefefb' : 'currentColor'}
            >
              {chars[0] ?? '印'}
            </text>
          )}
        </g>
      </svg>
    </span>
  )
}
