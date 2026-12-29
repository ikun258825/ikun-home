import { useId } from 'react'

/** Lightweight vector illustration for the availability and preference cards. */
export function Campus() {
  const prefix = 'campus' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const tree = prefix + 't'
  return (
    <svg
      className="campus"
      viewBox="0 0 252 105"
      aria-hidden="true"
      fill="none"
      stroke="#308965"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <g id={tree}>
          <path d="M0 0v-34M-5-2l5-12 4 12M-1-19l-8-8M1-14l8-12" strokeWidth="1.4" />
          <path
            d="M-9-20c-8-1-8-9-5-11-7-8-2-15 2-16-1-6 3-11 6-10 2-7 11-8 12-2 7-2 8 6 8 8 7 1 8 8 6 11 4 5 1 12-3 12-1 7-7 9-12 7-3 5-11 5-14 1Z"
            fill="#bcf0cf"
            strokeWidth=".7"
          />
          <path d="M-13-31q6 5 9 1t10-2q3-9 10-9m-23-11q4-5 9-3M5-24q5 2 8-4" stroke="#74cba1" />
          <path d="M0-3v-30l-5-10m5 17 8-9m-9 5-8-4" strokeWidth="1.1" />
        </g>
      </defs>
      <path
        d="M0 102Q18 92 31 94l9-12 14 1q5-12 19-11l10-8 18 2 12-9 29-6 35 6 34-11 38 8v51H0"
        fill="#d9f8e3"
        stroke="none"
      />
      <g fill="#f5fff8" strokeWidth=".85">
        <path d="M90 97V50l18-8 21 9v44M84 51l24-12 28 11-5 3-23-10-20 11Z" />
        <path d="M133 96V51l34-16 61 6v54Z" />
        <path d="m132 49 35-17 65 7-2 5-62-6-34 15Z" fill="#e0f6e5" />
        <path d="M169 39v55m-34-31 34-11 58 3m-92 19 34-7 59 2m-93 18 34-4 59 1" />
        {Array.from({ length: 7 }, (_, n) =>
          [0, 1, 2].map((k) => (
            <path
              key={n * 3 + k}
              d={`M${173 + n * 8} ${43 + 14 * k + n * 0.45}v7h3.7v-7z`}
              fill="#addec4"
            />
          ))
        )}
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            d={`M${141 + i * 8} ${54 - i * 3}v7l4-1.6v-7zm0 12v6l4-1v-6zm0 13v6l4-1v-6z`}
            fill="#b7e7c6"
          />
        ))}
        <path d="M110 96V25l15-8 14 7v70Z" fill="#f8fff7" />
        <path d="M125 18v77l14-1V24l-14-7Z" fill="#d1f0d7" />
        <path d="M107 25 125 6l17 18-3 2-14-6-15 7Z" fill="#b2e5c6" />
        <path d="m112 23 13-17 10 15m-10-4V1m-4 8 4-3 4 3m-19 36 15-4 14 4m-29 30 15-2 14 1" />
        <ellipse cx="117.8" cy="33.8" rx="4.7" ry="5.2" />
        <path d="M118 30v4l3 1m7-6 8 3m-8 2 8 3m-8 2 8 3" />
        <path
          d="M114 68V52q3-8 7-2v17Zm15-1V51q4-5 6 2v15Zm-12-16v16m15 0V51M114 94V80q4-7 7 0v13m7 0V80q4-6 7 0v14"
          fill="#bbe7c7"
        />
        <path d="m64 84 36-11 10 3v20H65Z" />
        <path d="m60 85 39-15 11 4m-40 12v8m8-11v11m7-13v13m8-16v15m8-17v18" />
      </g>
      <use href={'#' + tree} transform="translate(93 93) scale(.65)" />
      <use href={'#' + tree} transform="translate(57 98) scale(.62)" />
      <use href={'#' + tree} transform="translate(77 98) scale(1.08)" />
      <g strokeWidth=".9">
        <path
          d="M10 102q1-5 7-4 5-9 11-5 3-8 10-6 3-5 9-3 6 1 7 7 10-4 13 3 8-5 17 1 9-8 18-3 7-7 13-1 12-4 17 1 8-8 15 0 8-5 14 0l11 7m30 1 13-13q5-3 10 0 11-10 24-5"
          fill="#bbf0ca"
        />
        <path d="M5 102h247M44 99h28m10-1h66m57 1h46" />
        <path
          d="M243 102q-4-12 1-43-2-11-16-22l-26-11m38 34-13-18-22-11m45 30-4-30m-6 69q1-25 0-42l-7-22m9 9 8-19"
          strokeWidth="1.6"
        />
        <path
          d="M251 44q-7 5-12-2-7 1-9-6-10 2-11-6-8 4-11-3-13 6-14-2-17 6-13-5-7-2-2-7-6-10 8-8l10-5h55Z"
          fill="#acf0c3"
        />
        <path d="M252 38q-11-9-24-12m21 18q-7-17-27-23l-22-5m27 6-10-11m-11 6-15-5m46 16-2-12" />
        <path d="M192 9q5-9 18 1m17 3q3-8 13-3m-34 16q5-6 11-4m24 7q6 0 9-6" stroke="#5fbf83" />
      </g>
      <g stroke="#006b4e" strokeWidth="2.3">
        <circle cx="173" cy="92" r="10" fill="#ebfff1" />
        <circle cx="209" cy="92" r="10" fill="#ebfff1" />
        <path d="m173 92 10-17 7 17h-17Zm17 0 12-15-19 2m-4-10 4 6m-8-6h9m25 23-10-24 8-3m-7 7h11l-3 7h-5" />
        <circle cx="190" cy="92" r="1.6" />
        <path d="m190 92 5 4h3" strokeWidth="1.4" />
      </g>
    </svg>
  )
}
