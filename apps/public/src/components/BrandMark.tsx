/** Знак «Статхаб» в форме табло 1:0. Цифры вырезаны в плашках и не зависят от шрифта. */
export default function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 12 111 76" aria-hidden="true" focusable="false" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 12H45V88H10Q0 88 0 78V22Q0 12 10 12Z
           M10 35V47L19 42V72H32V28H22Z"
      />
      <circle cx="55.5" cy="40" r="6" />
      <circle cx="55.5" cy="60" r="6" />
      <path
        fillRule="evenodd"
        d="M66 12H101Q111 12 111 22V78Q111 88 101 88H66Z
           M74 41V59Q74 73 88.5 73T103 59V41Q103 27 88.5 27T74 41Z
           M85 41Q85 37 88.5 37T92 41V59Q92 63 88.5 63T85 59Z"
      />
    </svg>
  )
}
