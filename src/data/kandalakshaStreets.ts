export interface KandalakshaStreet {
  name: string;
  lat: number;
  lng: number;
  district: string;
}

export const KANDALAKSHA_CENTER: [number, number] = [67.1572, 32.4117];

// Bounding box strictly covering Kandalaksha and immediate suburbs
export const KANDALAKSHA_BOUNDS = {
  minLat: 67.115,
  maxLat: 67.205,
  minLng: 32.32,
  maxLng: 32.53,
};

export const KANDALAKSHA_STREETS: KandalakshaStreet[] = [
  { name: 'ул. Советская', lat: 67.1566, lng: 32.4113, district: 'Центр' },
  { name: 'ул. Набережная', lat: 67.1525, lng: 32.4048, district: 'Центр' },
  { name: 'ул. Первомайская', lat: 67.1578, lng: 32.4146, district: 'Центр' },
  { name: 'ул. Спекова', lat: 67.1592, lng: 32.4167, district: 'Центр' },
  { name: 'ул. Комсомольская', lat: 67.1552, lng: 32.4264, district: 'Центр' },
  { name: 'ул. Пронина', lat: 67.1631, lng: 32.4152, district: 'Нива-3 / Центр' },
  { name: 'ул. Путейская', lat: 67.1645, lng: 32.4135, district: 'Нива-3' },
  { name: 'ул. Горького', lat: 67.1612, lng: 32.4215, district: 'Центр' },
  { name: 'ул. Данилова', lat: 67.1544, lng: 32.4192, district: 'Центр' },
  { name: 'ул. Кировская', lat: 67.1561, lng: 32.4178, district: 'Центр' },
  { name: 'Кировская аллея', lat: 67.1585, lng: 32.4125, district: 'Центр' },
  { name: 'ул. Новая', lat: 67.1598, lng: 32.4295, district: 'Центр' },
  { name: 'ул. Наймушина', lat: 67.1538, lng: 32.4352, district: 'Центр' },
  { name: 'ул. Полярных Зорь', lat: 67.1569, lng: 32.4328, district: 'Центр' },
  { name: 'ул. Чкалова', lat: 67.1549, lng: 32.4241, district: 'Центр' },
  { name: 'ул. Беломорская', lat: 67.1502, lng: 32.4142, district: 'Южный район' },
  { name: 'ул. Борисова', lat: 67.1476, lng: 32.4258, district: 'Лесозавод' },
  { name: 'ул. Фрунзе', lat: 67.1518, lng: 32.4188, district: 'Центр' },
  { name: 'ул. Мурманская', lat: 67.1658, lng: 32.4184, district: 'Нива-3' },
  { name: 'ул. Заводская', lat: 67.1458, lng: 32.4321, district: 'Лесозавод' },
  { name: 'ул. Линейная', lat: 67.1672, lng: 32.4105, district: 'ЖД район' },
  { name: 'ул. Локомотивная', lat: 67.1684, lng: 32.4162, district: 'ЖД район' },
  { name: 'ул. Железнодорожная', lat: 67.1636, lng: 32.4089, district: 'ЖД район' },
  { name: 'ул. Путепроводная', lat: 67.1665, lng: 32.4121, district: 'ЖД район' },
  { name: 'ул. Аэронавтов', lat: 67.1618, lng: 32.4384, district: 'Нива-3' },
  { name: 'ул. Питео', lat: 67.1574, lng: 32.4085, district: 'Центр' },
  { name: 'ул. Нижняя Набережная', lat: 67.1515, lng: 32.4018, district: 'Центр' },
  { name: 'ул. Октябрьская', lat: 67.1536, lng: 32.4082, district: 'Центр' },
  { name: 'ул. Партизанская', lat: 67.1528, lng: 32.4124, district: 'Центр' },
  { name: 'ул. Красноармейская', lat: 67.1541, lng: 32.4141, district: 'Центр' },
  { name: 'ул. Речная', lat: 67.1509, lng: 32.4071, district: 'Центр' },
  { name: 'ул. Лесная', lat: 67.1602, lng: 32.4412, district: 'Нива-3' },
  { name: 'ул. Кандалакшское шоссе', lat: 67.1715, lng: 32.4235, district: 'Нива-3' },
  { name: 'ул. Восточная', lat: 67.1575, lng: 32.4445, district: 'Восточный' },
  { name: 'ул. Северная', lat: 67.1642, lng: 32.4315, district: 'Нива-3' },
  { name: 'ул. Гагарина', lat: 67.1489, lng: 32.4295, district: 'Лесозавод' },
  { name: 'ул. Ленина', lat: 67.1558, lng: 32.4102, district: 'Центр' },
  { name: 'ул. Матросова', lat: 67.1495, lng: 32.4198, district: 'Южный район' },
  { name: 'ул. Пионерская', lat: 67.1522, lng: 32.4221, district: 'Центр' },
  { name: 'ул. Шевчука', lat: 67.1547, lng: 32.4291, district: 'Центр' },
  { name: 'пер. Заречный', lat: 67.1504, lng: 32.3988, district: 'Заречье' },
  { name: 'Нивский проспект', lat: 67.1621, lng: 32.4275, district: 'Центр' },
];

export interface AddressSuggestion {
  label: string;
  street: string;
  house?: string;
  lat: number;
  lng: number;
}

export function searchLocalKandalakshaStreets(query: string): AddressSuggestion[] {
  const clean = query
    .toLowerCase()
    .replace(/г\.?\s*кандалакша,?\s*/gi, '')
    .trim();

  if (!clean) {
    return KANDALAKSHA_STREETS.slice(0, 8).map((s) => ({
      label: `г. Кандалакша, ${s.name}`,
      street: s.name,
      lat: s.lat,
      lng: s.lng,
    }));
  }

  // Extract optional house number if user typed e.g. "Набережная 145" or "Советская, д. 5"
  const houseMatch = clean.match(/[\s,]+(?:д\.?\s*)?(\d+[а-яa-z\/\-]*)$/i);
  const streetPart = houseMatch
    ? clean.slice(0, houseMatch.index).trim()
    : clean;
  const housePart = houseMatch ? houseMatch[1] : '';

  const streetToken = streetPart
    .replace(/^(ул\.?|улица|пр\.?|проспект|пер\.?|переулок)\s+/i, '')
    .trim();

  const matches = KANDALAKSHA_STREETS.filter((s) => {
    const normalized = s.name.toLowerCase();
    return (
      normalized.includes(streetToken) ||
      normalized.includes(streetPart)
    );
  });

  return matches.slice(0, 8).map((s) => ({
    label: housePart
      ? `г. Кандалакша, ${s.name}, д. ${housePart}`
      : `г. Кандалакша, ${s.name}`,
    street: s.name,
    house: housePart || undefined,
    lat: s.lat,
    lng: s.lng,
  }));
}

export function isInsideKandalaksha(lat: number, lng: number): boolean {
  return (
    lat >= KANDALAKSHA_BOUNDS.minLat &&
    lat <= KANDALAKSHA_BOUNDS.maxLat &&
    lng >= KANDALAKSHA_BOUNDS.minLng &&
    lng <= KANDALAKSHA_BOUNDS.maxLng
  );
}
