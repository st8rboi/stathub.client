import first from './broadcast-artwork.png'
import second from './broadcast-artwork-2.png'
import third from './broadcast-artwork-3.png'

const templates = [
  { artwork: first, dateColor: '#e2a9f1', venueColor: '#e2a9f1', venue: '«ЗВЕЗДА-2»', ordinal: 'первый' },
  { artwork: second, dateColor: '#4db5f6', venueColor: '#4db5f6', venue: '«ТЧ-17»', ordinal: 'второй' },
  { artwork: third, dateColor: '#d99163', venueColor: '#d99263', venue: '«ТЧ-17»', ordinal: 'третий' },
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
