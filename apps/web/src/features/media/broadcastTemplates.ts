import first from './broadcast-artwork.png'
import second from './broadcast-artwork-2.png'
import third from './broadcast-artwork-3.png'

const templates = [
  { artwork: first, venue: '«ЗВЕЗДА-2»', ordinal: 'первый' },
  { artwork: second, venue: '«ТЧ-17»', ordinal: 'второй' },
  { artwork: third, venue: '«ТЧ-17»', ordinal: 'третий' },
]

export type BroadcastTemplate = (typeof templates)[number]

export function broadcastTemplate(name: string) {
  const label = name.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ')
  return templates.find(({ ordinal }, index) => {
    const number = index + 1
    return [ordinal + ' дивизион', number + ' дивизион', number + '-й дивизион',
      number + ' див', 'дивизион ' + number, 'дивизион №' + number, 'дивизион № ' + number].includes(label)
  })
}
